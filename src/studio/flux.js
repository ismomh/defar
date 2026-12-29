// Flux poussé du studio (docs/studio.md, « Flux poussé ») : Server-Sent Events sur GET /api/flux.
//
// - diffuseur : les abonnés (réponses text/event-stream ouvertes), l'envoi d'un événement à tous, un
//   battement régulier (la page sait ainsi que le flux vit), la fermeture propre à l'arrêt du studio ;
// - tickets : EventSource ne permet pas d'en-tête, et le jeton du studio ne doit pas figurer dans l'adresse
//   d'une connexion durable ; la page échange donc son jeton (en-tête) contre un ticket à usage unique, valable
//   quelques secondes, qu'elle met dans l'adresse du flux ;
// - veille : compare l'état lisible par la page (statuts des propositions, brouillon et ses étapes, empreinte
//   du projet ou du brouillon) à ce qu'il était, et pousse les différences. Elle est déclenchée par les
//   écritures du studio et par une surveillance du dossier du projet (fs.watch), qui voit aussi ce qu'écrivent
//   le serveur MCP de l'assistant ou l'analyste à la main.
//
// Rien n'est poussé que la page ne puisse déjà lire par l'API : identifiants, statuts, numéros d'étape, chemins
// des fichiers changés du modèle (décision 14 du chantier 14) et la fiche de la conversation (celle de
// GET /api/conversation). Ni contenu de fichier, ni scénario.
import { randomBytes } from 'node:crypto';
import { watch } from 'node:fs';
import { ouvrirSession } from '../assistant/outils.js';
import { empreinteEspace } from '../assistant/propositions.js';
import { empreintesFichiers, fichiersChanges } from '../empreintes.js';
import { etapeCourante, historiqueBrouillons } from '../assistant/brouillon.js';

/** Trame SSE d'un événement nommé ; `data` est du JSON sur une ligne. */
const trame = (id, type, donnees) => `id: ${id}\nevent: ${type}\ndata: ${JSON.stringify(donnees)}\n\n`;

/**
 * Diffuseur des événements aux pages abonnées. `battement` : intervalle (ms) de l'événement « battement » ;
 * `maxAbonnes` : au-delà, un nouvel abonnement est refusé ; `surAbonnes(n)` : appelé quand le nombre d'abonnés change.
 */
export function creerDiffuseur({ battement = 15000, maxAbonnes = 16, surAbonnes = () => {} } = {}) {
  const abonnes = new Set();
  let numero = 0;
  let minuterie = null;
  let ferme = false;

  const ecrire = (res, texte) => { if (!res.writableEnded) res.write(texte); };
  const retirer = (res) => {
    if (!abonnes.delete(res)) return;
    if (!abonnes.size && minuterie) { clearInterval(minuterie); minuterie = null; }
    surAbonnes(abonnes.size);
  };

  return {
    /** Nombre d'abonnés. */
    nombre: () => abonnes.size,
    /** Peut-on encore abonner une page ? (false une fois fermé, ou au-delà du maximum) */
    accepte: () => !ferme && abonnes.size < maxAbonnes,
    /** Ouvre le flux sur la réponse `res` (requête `req`) ; le premier événement est « bonjour ». */
    abonner(req, res) {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive',
        'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-accel-buffering': 'no',
      });
      req.socket.setNoDelay?.(true);
      abonnes.add(res);
      numero += 1;
      ecrire(res, `retry: 5000\n${trame(numero, 'bonjour', { battement })}`);
      const fin = () => retirer(res);
      req.on('close', fin);
      res.on('close', fin);
      if (!minuterie) {
        minuterie = setInterval(() => { numero += 1; for (const r of abonnes) ecrire(r, trame(numero, 'battement', {})); }, battement);
        minuterie.unref?.();
      }
      surAbonnes(abonnes.size);
    },
    /** Envoie l'événement `type` à toutes les pages abonnées. */
    publier(type, donnees) {
      if (!abonnes.size) return;
      numero += 1;
      const t = trame(numero, type, donnees);
      for (const r of abonnes) ecrire(r, t);
    },
    /** Coupe les flux ouverts sans rien annoncer, comme une liaison qui tombe : les pages se reconnectent. */
    deconnecter() {
      for (const r of [...abonnes]) { r.destroy(); retirer(r); }
    },
    /** Arrêt du studio : un dernier événement « fin », puis chaque flux est terminé. */
    fermer() {
      ferme = true;
      numero += 1;
      for (const r of [...abonnes]) {
        ecrire(r, trame(numero, 'fin', { raison: 'studio arrêté' }));
        r.end();
        retirer(r);
      }
      if (minuterie) { clearInterval(minuterie); minuterie = null; }
    },
  };
}

/** Tickets d'accès au flux : à usage unique, valables `duree` ms, au plus `max` en circulation. */
export function creerTickets({ duree = 30000, max = 8 } = {}) {
  const tickets = new Map(); // ticket → échéance
  const purger = () => { const t = Date.now(); for (const [k, e] of tickets) if (e <= t) tickets.delete(k); };
  return {
    emettre() {
      purger();
      while (tickets.size >= max) tickets.delete(tickets.keys().next().value);
      const ticket = randomBytes(24).toString('base64url');
      tickets.set(ticket, Date.now() + duree);
      return { ticket, expire: Math.round(duree / 1000) };
    },
    /** Consomme un ticket : vrai s'il existait et n'avait pas expiré ; il ne vaut plus ensuite. */
    consommer(ticket) {
      purger();
      if (typeof ticket !== 'string' || !tickets.has(ticket)) return false;
      tickets.delete(ticket);
      return true;
    },
  };
}

/** Changement de statut d'une proposition → type d'événement. */
const typeDeStatut = (statut) => ({ 'acceptée': 'decidee', 'refusée': 'decidee', 'périmée': 'perimee', 'en attente': 'reprise' })[statut] ?? 'decidee';

/**
 * Veille sur l'état du projet que lit la page. `publier(type, donnees)` reçoit les différences :
 *   projet       { type: 'modifie', cible: 'projet' | 'brouillon', fichiers: [chemins ajoutés, retirés ou changés] }
 *   brouillon    { type: 'ouvert' | 'etape' | 'retour' | 'publie' | 'abandonne', id, etape }
 *   propositions { type: 'nouvelle' | 'decidee' | 'perimee' | 'reprise' | 'revue', id, statut, source?, acteur? }
 * `demarrer()` prend l'état de référence et surveille le dossier ; `verifier()` compare tout de suite ;
 * `declencher()` compare un peu plus tard (regroupe les écritures rapprochées) ; `arreter()`.
 */
export function creerVeille(dossier, { catalogue, publier, delai = 120, intervalleRepli = 2000 } = {}) {
  const lecture = ouvrirSession(dossier, { catalogue, enregistrer: true, source: 'studio', tolerant: true });
  let etat = null;
  let surveillance = null;
  let minuterie = null;
  let relecture = false;
  let passager = null; // état lu par une page et pas encore comparé : { empreinte, fichiers }
  // Écritures du studio (saisies) pas encore publiées : { id, fichiers: Map(chemin → empreinte d'après, ou null) } ;
  // leurs identifiants marquent les événements qu'elles expliquent entièrement.
  let ecritures = [];

  const lire = () => {
    const propositions = lecture.propositions(); // relit le projet (ou le brouillon) sur le disque
    const fiche = lecture.brouillon();
    return {
      cible: lecture.cible(),
      empreinte: empreinteEspace(lecture.espace),
      // Empreinte de chaque fichier (décision 14 du chantier 14) : l'événement « projet » dit les fichiers changés.
      fichiers: empreintesFichiers(lecture.espace),
      propositions: new Map(propositions.map((p) => [p.id, { statut: p.statut, source: p.source, acteur: p.acteur ?? null, revue: `${p.revue ? `${p.revue.demandes}/${p.revue.retours}` : ''}|${p.annotations ?? ''}|${p.revision ?? ''}|${p.retouches?.length ?? ''}` }])),
      // `journal` : compteur des écritures du journal des saisies (saisie, annulation, reprise).
      brouillon: fiche ? { id: fiche.id, etape: etapeCourante(fiche), etapes: fiche.etapes?.length ?? 0, retours: fiche.retours?.length ?? 0, derniere: fiche.etapes?.at(-1)?.numero ?? 0, journal: fiche.journal ?? 0, annotations: (fiche.annotations ?? []).map((a) => a.n).join(',') } : null,
    };
  };

  const comparer = (avant, apres) => {
    const sortie = [];
    const a = avant.brouillon;
    const b = apres.brouillon;
    if (a && (!b || b.id !== a.id)) {
      const archive = historiqueBrouillons(lecture.dossier).find((h) => h.id === a.id);
      sortie.push(['brouillon', { type: archive?.statut === 'publié' ? 'publie' : 'abandonne', id: a.id, etape: a.etape }]);
    }
    if (b && (!a || b.id !== a.id)) sortie.push(['brouillon', { type: 'ouvert', id: b.id, etape: 0 }]);
    const depart = a && b && a.id === b.id ? a : { etapes: 0, retours: 0 };
    if (b && b.retours > depart.retours) sortie.push(['brouillon', { type: 'retour', id: b.id, etape: b.etape }]);
    if (b && b.etapes > depart.etapes) sortie.push(['brouillon', { type: 'etape', id: b.id, etape: b.derniere }]);
    // Saisie directe, annulée ou refaite (chantier 13, étape 5) : l'étape « Saisies directes » a changé sans étape de plus.
    else if (b && (b.journal ?? 0) > (depart.journal ?? 0)) sortie.push(['brouillon', { type: 'saisie', id: b.id, etape: b.derniere }]);
    if (a && b && a.id === b.id && a.annotations !== b.annotations) sortie.push(['brouillon', { type: 'annotations', id: b.id, etape: b.derniere }]);
    for (const [id, p] of apres.propositions) {
      const q = avant.propositions.get(id);
      if (!q) sortie.push(['propositions', { type: 'nouvelle', id, statut: p.statut, source: p.source, ...(p.acteur ? { acteur: { nom: p.acteur.nom } } : {}) }]);
      else if (q.statut !== p.statut) sortie.push(['propositions', { type: typeDeStatut(p.statut), id, statut: p.statut }]);
      // Revue demandée, retour d'un relecteur, note sur un schéma, retouche demandée ou version retouchée (attributs, sans changement de statut).
      else if (q.revue !== p.revue) sortie.push(['propositions', { type: 'revue', id, statut: p.statut }]);
    }
    const vuParUnePage = passager && passager.empreinte !== apres.empreinte ? passager : null;
    if (avant.cible !== apres.cible || avant.empreinte !== apres.empreinte || vuParUnePage) {
      const fichiers = new Set(avant.empreinte !== apres.empreinte ? fichiersChanges(avant.fichiers, apres.fichiers) : []);
      if (vuParUnePage) for (const f of fichiersChanges(vuParUnePage.fichiers, apres.fichiers)) fichiers.add(f);
      sortie.push(['projet', { type: 'modifie', cible: apres.cible, fichiers: [...fichiers].sort() }]);
    }
    return sortie;
  };

  const veille = {
    /** Compare l'état à la référence et publie les différences (sans effet si la veille est arrêtée). */
    verifier() {
      if (!etat) return;
      clearTimeout(minuterie);
      minuterie = null;
      let nouveau;
      try { nouveau = lire(); } catch {
        // Un fichier en cours d'écriture par un autre processus (ou laissé illisible à la main) : on relit une
        // fois un peu plus tard ; ensuite, la prochaine écriture relancera la comparaison.
        if (!relecture) { relecture = true; veille.declencher(delai * 3); }
        return;
      }
      relecture = false;
      const differences = comparer(etat, nouveau);
      etat = nouveau;
      passager = null;
      // Les événements qui suivent une saisie du studio portent son identifiant d'écriture : la page qui l'a faite a
      // déjà redessiné depuis la réponse et les ignore (décision 16) ; les autres pages se mettent à jour. Seul est
      // marqué un événement que ces écritures expliquent entièrement (relecture de l'étape 9) : pour « projet », chaque
      // fichier changé a l'empreinte qu'une saisie notée lui a donnée ; pour « brouillon », une saisie (ou l'ouverture
      // d'office). Un fichier écrit dans la même fenêtre par un autre processus laisse l'événement sans marque : la
      // page qui a saisi le relit aussi.
      const notees = ecritures;
      const ids = notees.map((e) => e.id);
      const marque = ids.length ? { ecriture: ids.at(-1), ...(ids.length > 1 ? { ecritures: [...ids] } : {}) } : {};
      const explique = (type, donnees) => {
        if (!ids.length) return false;
        if (type === 'brouillon') return donnees.type === 'saisie' || donnees.type === 'ouvert';
        if (type !== 'projet') return true;
        return (donnees.fichiers ?? []).every((f) => {
          const apres = nouveau.fichiers.get(f) ?? null;
          return notees.some((e) => e.fichiers === null || (e.fichiers.has(f) && e.fichiers.get(f) === apres));
        });
      };
      if (differences.length) ecritures = [];
      for (const [type, donnees] of differences) publier(type, explique(type, donnees) ? { ...donnees, ...marque } : donnees);
    },
    declencher(attente = delai) {
      if (!etat || minuterie) return;
      minuterie = setTimeout(() => { minuterie = null; veille.verifier(); }, attente);
      minuterie.unref?.();
    },
    demarrer() {
      if (etat) return;
      const parIntervalle = () => {
        const t = setInterval(() => veille.verifier(), intervalleRepli);
        t.unref?.();
        return { fermer: () => clearInterval(t) };
      };
      try {
        const w = watch(lecture.dossier, { recursive: true }, (_, nom) => {
          // Les fiches de conversation changent à chaque événement de l'IA : elles sont poussées par ailleurs.
          if (nom && /^\.defar[\\/]conversations([\\/]|$)/.test(String(nom))) return;
          // Verrou et intention de l'écriture commune (battement de cœur chaque seconde) et temporaires d'écriture :
          // seuls comptent les renommages qui suivent, vus sous le nom de leur destination.
          if (nom && (/^\.defar[\\/]ecriture\./.test(String(nom)) || String(nom).includes('.defar-tmp-'))) return;
          veille.declencher();
        });
        w.unref?.();
        w.on('error', () => { w.close(); if (surveillance) surveillance = parIntervalle(); });
        surveillance = { fermer: () => w.close() };
      } catch {
        // Pas de surveillance du système de fichiers ici : on compare à intervalle régulier.
        surveillance = parIntervalle();
      }
      // L'état de référence est lu après la pose de la surveillance (relecture de l'étape 5 du chantier 14) : une
      // écriture faite entre la lecture et la pose n'était vue par personne, et la page qui l'avait lue par
      // ailleurs (un fichier rendu illisible) n'apprenait jamais qu'il était réparé. La surveillance récursive
      // s'installe dossier par dossier : une comparaison de rattrapage suit, un peu plus tard.
      try { etat = lire(); } catch (e) { surveillance?.fermer(); surveillance = null; throw e; }
      veille.declencher(delai * 4);
    },
    arreter() {
      passager = null;
      ecritures = [];
      clearTimeout(minuterie);
      minuterie = null;
      surveillance?.fermer();
      surveillance = null;
      etat = null;
    },
    /**
     * Une page va lire l'état d'empreinte `empreinte` (espace `espace`, lu par le serveur). S'il diffère de la
     * référence de la veille, il est noté et une comparaison suit : la référence ne change pas (les autres pages
     * restent prévenues de ce qui a changé), mais un état passager que la veille n'a pas vu (un fichier lu entre
     * deux écritures rapprochées, la seconde rendant le contenu d'avant) ne reste pas affiché sans qu'aucun
     * événement ne dise qu'il a cessé.
     */
    vu(empreinte, espace) {
      if (!etat || etat.empreinte === empreinte || passager?.empreinte === empreinte) return;
      passager = { empreinte, fichiers: empreintesFichiers(espace) };
      veille.declencher();
    },
    /**
     * Une écriture du studio (identifiant `id`) vient d'avoir lieu ; `fichiers` : { chemin: empreinte du fichier après
     * elle, ou null s'il est retiré } (chemins de l'espace lu, projet ou copie du brouillon). Les prochains événements
     * qu'elle explique entièrement la portent. Sans `fichiers` (appelant d'avant), elle explique tout fichier.
     */
    noterEcriture(id, fichiers = null) {
      if (!etat || !id) return;
      ecritures = [...ecritures, { id, fichiers: fichiers ? new Map(Object.entries(fichiers)) : null }].slice(-8);
    },
    /** La veille est-elle en marche ? */
    active: () => Boolean(etat),
  };
  return veille;
}
