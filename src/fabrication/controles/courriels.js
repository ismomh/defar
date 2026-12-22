// Famille « courriels » (docs/conception-courriels.md, section 8) : au fil des scénarios, le courriel de chaque
// notification qui porte le canal email, en boîte noire.
//  - à la fin de chaque scénario, le journal des courriels (GET /api/essai/courriels) en a exactement un par
//    notification au canal email, du même modèle et au même destinataire, et aucun pour les autres ;
//  - son adresse est celle de la fiche de la personne dans le jeu d'essai ; sans adresse, il est marqué ainsi ;
//  - son objet et son texte se déduisent de la notification et du modèle : en email.content « notice », rien de
//    l'enregistrement n'y figure ;
//  - le lien du courriel ne sert la notification qu'à son destinataire : 404 à tout autre persona.
// L'envoi au serveur de messagerie n'est pas de son ressort : rien ne part à l'essai (tests du socle de la cible).
import { dire, premierEcart } from './contexte.js';
import { jouerScenarios } from '../../execution/scenarios.js';
import { ADRESSE_A_L_ESSAI, CANAL_COURRIEL, adresseValable, composerCourriel } from '../../courriels.js';

export async function controlerCourriels({ modele, essai, ressources, personas, appel, noter }) {
  if (!Object.values(modele.notifications ?? {}).some((n) => n.channels.includes(CANAL_COURRIEL))) return;
  const u = modele.app?.auth?.user ?? null;
  // Adresse de chaque personne, d'après les seules données du jeu d'essai ; une personne qu'elles ne portent pas
  // (créée par un scénario) n'est pas jugée sur ce point.
  const adresses = new Map((essai.data ?? []).filter((b) => u && b.entity === u.entity).flatMap((b) => b.rows ?? [])
    .map((ligne) => [ligne[u.login], (u.email && ligne[u.email]) ?? null]));
  const attendue = (n, recu) => {
    if (!u?.email) return null;
    const adresse = adresses.has(n.to) ? adresses.get(n.to) : recu?.address ?? null;
    return adresseValable(adresse) ? adresse : null;
  };
  const liensLus = new Set();

  for (const scenario of essai.scenarios ?? []) {
    await jouerScenarios({ modele, essai, transport: appel, scenarios: [scenario], ressources });
    const notifications = await appel('GET', '/api/essai/notifications');
    const courriels = await appel('GET', '/api/essai/courriels');
    const lisibles = [notifications, courriels].every((r) => r.status === 200 && Array.isArray(r.corps?.items));
    if (!lisibles) {
      noter(`à la fin du scénario ${scenario.id}, le journal des courriels se lit`, false, `notifications ${dire(notifications)}, courriels ${dire(courriels)}`);
      continue;
    }
    const aEnvoyer = notifications.corps.items.filter((n) => n.channels.includes(CANAL_COURRIEL));
    if (!aEnvoyer.length && !courriels.corps.items.length) continue;
    const recus = new Map(courriels.corps.items.map((c) => [c.notification, c]));
    const quoi = `scénario ${scenario.id}`;
    noter(`${quoi} : un courriel et un seul par notification au canal email, au même destinataire`,
      courriels.corps.items.length === aEnvoyer.length && recus.size === aEnvoyer.length
        && aEnvoyer.every((n) => recus.get(n.id)?.to === n.to && recus.get(n.id)?.template === n.template),
      `${aEnvoyer.length} notification(s) ; courriels : ${courriels.corps.items.map((c) => `${c.template} à ${c.to}`).join(', ') || 'aucun'}`);
    let ecart = null;
    for (const n of aEnvoyer) {
      const recu = recus.get(n.id);
      if (!recu) continue; // déjà dit
      const address = attendue(n, recu);
      const message = address ? composerCourriel({ app: modele.app, adressePublique: ADRESSE_A_L_ESSAI, notification: n }) : { subject: null, text: null };
      const e = premierEcart({ status: address ? 'composed' : 'no-address', address, ...message },
        { status: recu.status, address: recu.address, subject: recu.subject, text: recu.text });
      ecart ??= e && `${n.template} à ${n.to} : ${e}`;
    }
    noter(`${quoi} : chaque courriel porte l'adresse de la fiche et le seul texte que le modèle admet`, !ecart, ecart);

    // Le lien : une notification par modèle et destinataire suffit sur l'ensemble des scénarios.
    for (const n of aEnvoyer) {
      const cle = `${n.template} ${n.to}`;
      if (liensLus.has(cle)) continue;
      liensLus.add(cle);
      const fautes = [];
      for (const p of personas) {
        const sienne = (p.login ?? p.id) === n.to;
        const r = await appel('GET', `/api/notifications/${n.id}`, { persona: p.id });
        const attendu = sienne ? 200 : 404;
        if (r.status !== attendu) fautes.push(`${p.id} : ${attendu} attendu, ${dire(r)}`);
      }
      noter(`${quoi} : le lien du courriel ${n.template} à ${n.to} ne sert la notification qu'à cette personne`, !fautes.length, fautes.join(' ; '));
    }
  }
}
