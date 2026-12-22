// Ce que le bon de livraison dit des courriels (docs/conception-courriels.md, section 7 ; docs/fabrication.md,
// « Bon de livraison ») : la section « Courriels », dès qu'un message du modèle peut partir par ce canal, et ses
// réserves. Tout se déduit du modèle résolu et des scénarios ; rien n'est ajouté au bon d'un autre modèle.
import { CANAL_COURRIEL, contenuTu } from '../courriels.js';

/** Hors du champ, pour une cible qui envoie : le serveur accepte un message, il n'en garantit pas l'arrivée. */
export const HORS_CHAMP_REMISE = 'Remise des courriels : l\'application les confie au serveur de messagerie de l\'organisation, dont ni la configuration ni la livraison dans la boîte ne sont vérifiées ; les retours d\'erreur arrivent à l\'adresse d\'envoi, que quelqu\'un doit relever.';
/** Hors du champ, pour une cible qui n'envoie pas (contrat courriels des cibles). */
export const HORS_CHAMP_ENVOI = 'Envoi réel des notifications hors de l\'application (courriel).';

/** Variables que fournit l'exploitant pour que les courriels partent. */
export const VARIABLES_DES_COURRIELS = ['DEFAR_COURRIEL_SERVEUR', 'DEFAR_COURRIEL_EXPEDITEUR', 'DEFAR_ADRESSE_PUBLIQUE'];

/** Modèles de notification que quelque chose envoie : cités par une action, ou intégrés dès qu'un circuit existe. */
function modelesEnvoyes(modele) {
  const cites = new Set();
  const visiter = (v) => {
    if (Array.isArray(v)) v.forEach(visiter);
    else if (v && typeof v === 'object') {
      if (typeof v.template === 'string') cites.add(v.template);
      Object.values(v).forEach(visiter);
    }
  };
  visiter([modele.workflows, modele.subscriptions]);
  const circuit = (modele.workflows ?? []).some((w) => Object.keys(w.approvals ?? {}).length);
  return Object.entries(modele.notifications ?? {}).filter(([ref, n]) => (n.builtin ? circuit : cites.has(ref)));
}

/**
 * Section « Courriels » et réserves : { section, reserves } (section null si aucun message ne part par courriel).
 * envoie : la cible fabriquée envoie les courriels (la référence les compose seulement) ; null si elle n'est pas chargée.
 */
export function decrireCourriels({ modele, essai, envoie }) {
  const messages = modelesEnvoyes(modele).filter(([, n]) => n.channels.includes(CANAL_COURRIEL));
  if (!messages.length) return { section: null, reserves: [] };
  const constates = new Set((essai?.scenarios ?? []).flatMap((s) => s.steps ?? []).flatMap((e) => e.expect?.emailed ?? []).map((c) => c.template));
  const section = {
    contenu: contenuTu(modele.app) ? 'notice' : 'full',
    messages: messages.map(([ref, n]) => ({ modele: ref, libelle: n.label ?? ref, constate: constates.has(ref) })),
    envoyes: envoie,
    variables: envoie ? VARIABLES_DES_COURRIELS : [],
  };
  const reserves = [];
  const u = modele.app?.auth?.user;
  const attribut = u?.email ? modele.entities?.[u.entity]?.members?.[u.email] : null;
  if (!u?.email) {
    reserves.push('Courriels : le manifeste ne dit pas où lire l\'adresse des personnes (auth.user.email) ; aucun courriel ne partira, les notifications restent dans l\'application.');
  } else if (attribut && !attribut.required) {
    reserves.push(`Courriels : l'adresse « ${attribut.label ?? u.email} » (\`${u.entity}.${u.email}\`) est facultative ; une personne sans adresse valable n'est prévenue que dans l'application.`);
  }
  const jamais = section.messages.filter((m) => !m.constate);
  if (jamais.length) {
    reserves.push(`Courriels : message(s) dont aucun scénario ne constate l'envoi (emailed) : ${jamais.map((m) => `« ${m.libelle} »`).join(', ')}.`);
  }
  return { section, reserves };
}

/** La section en Markdown. */
export function courrielsEnMarkdown(section) {
  const l = ['## Courriels', ''];
  l.push(section.contenu === 'notice'
    ? 'Un courriel annonce qu\'une notification attend, sans rien citer de la demande (`email.content` : `notice`) : objet neutre et lien vers l\'application.'
    : 'Un courriel reprend l\'objet et le texte de la notification, avec un lien vers l\'application. Son contenu sort donc de l\'application, dans la messagerie de l\'organisation ; `email.content` : `notice` dans `app.json` ne citerait rien.');
  l.push('');
  l.push('| Message | Envoi constaté par un scénario |');
  l.push('|---|---|');
  for (const m of section.messages) l.push(`| ${m.libelle.replaceAll('|', '\\|')} (\`${m.modele}\`) | ${m.constate ? 'oui' : 'non'} |`);
  l.push('');
  if (section.envoyes === null) return l;
  l.push(section.envoyes
    ? `Rien ne part sans configuration : sans \`${section.variables[0]}\`, les notifications restent dans l'application. À fournir pour envoyer : ${section.variables.map((v) => `\`${v}\``).join(', ')} (réglages complets : README de l'application, « Courriels »).`
    : 'Cette cible n\'envoie pas de courriel : les notifications restent dans l\'application.');
  l.push('');
  return l;
}
