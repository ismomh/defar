// L'application à côté (docs/conception-aider-l-analyste.md, section 3) : l'essai suit le modèle. Après une saisie, le
// moteur est rebâti sur le brouillon et reprend ce que l'analyste y avait fait, sans changer d'adresse ni de session.
// Rien ici n'écrit dans le projet : un essai vit en mémoire.
import { noterLesGestes } from './gestes-essai.js';

const egal = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const photo = (moteur) => ({ horloge: moteur.horlogeFigee, tables: new Map([...moteur.magasin.tables].map(([n, t]) => [n, new Map(t)])) });
const aChange = (moteur, depart) => moteur.horlogeFigee !== depart.horloge || [...moteur.magasin.tables].some(([n, t]) => { const d = depart.tables.get(n) ?? new Map(); return t.size !== d.size || [...t].some(([id, x]) => d.get(id) !== x); });

/** Membre vide du nouveau modèle. */
const vide = (m) => (m.kind === 'relation' ? (['oneToMany', 'manyToMany'].includes(m.relation) ? [] : null) : ['string', 'number', 'boolean'].includes(typeof m.default) ? m.default : null);

/**
 * Porte dans `neuf` les enregistrements de `ancien`, tels qu'ils étaient : un membre disparu est oublié, un membre nouveau
 * est vide, une valeur qui n'a plus de sens l'est aussi. Rend null, ou la raison de repartir des données de départ.
 */
function porter(ancien, neuf) {
  const donnees = ({ moteur }) => [moteur.modele.seed, moteur.essai?.data, moteur.essai?.personas];
  if (!egal(donnees(ancien), donnees(neuf))) return 'Les données d\'essai ont changé.';
  const [avant, apres] = [ancien.moteur, neuf.moteur];
  const [ma, mb] = [avant.modele, apres.modele];
  const codes = (ref) => new Set((mb.enums?.[ref]?.values ?? []).map((v) => v.code));
  for (const a of avant.magasin.tous('_approvals')) if (a.status === 'open' && !egal(ma.workflows[a.workflow]?.approvals?.[a.circuit], mb.workflows[a.workflow]?.approvals?.[a.circuit])) return 'Un circuit d\'approbation en cours a changé.';
  const tables = new Map();
  for (const [nom, t] of avant.magasin.tables) {
    if (nom.startsWith('_')) {
      if (nom === '_timers') { const la = new Map(apres.magasin.table(nom)); for (const [id, x] of t) if (la.has(id)) la.set(id, x); tables.set(nom, la); continue; }
      tables.set(nom, new Map([...t].filter(([, x]) => !x.entity || mb.entities[x.entity])));
      continue;
    }
    const e = mb.entities[nom];
    if (!e) continue;
    const eAvant = ma.entities[nom];
    const lignes = new Map();
    for (const [id, x] of t) {
      const y = {};
      for (const [cle, v] of Object.entries(x)) if (cle === 'id' || cle.startsWith('_')) y[cle] = v;
      for (const [cle, m] of Object.entries(e.members)) {
        const v = x[cle];
        const ma1 = eAvant?.members[cle];
        if (v === undefined || !ma1) { y[cle] = vide(m); continue; }
        const meme = ma1.kind === m.kind && ma1.type === m.type && ma1.target === m.target && Boolean(ma1.composition) === Boolean(m.composition) && Array.isArray(v) === Array.isArray(vide(m));
        const sens = m.type !== 'enum' || v === null || !m.enum || [v].flat().every((c) => codes(m.enum).has(c));
        if (m.state && !sens) return 'Un état du cycle de vie a disparu.';
        y[cle] = v === null || (meme && sens) ? v : vide(m);
      }
      lignes.set(id, y);
    }
    tables.set(nom, lignes);
  }
  for (const [nom, t] of apres.magasin.tables) if (!tables.has(nom)) tables.set(nom, t);
  const m = apres.magasin;
  m.tables = tables;
  m.compteur = Math.max(m.compteur, avant.magasin.compteur);
  m.sequence = Math.max(m.sequence, avant.magasin.sequence);
  for (const [cle, n] of avant.magasin.compteurs) m.porterCompteur(cle, n);
  apres.horlogeFigee = avant.horlogeFigee;
  // Tout se relit, sinon l'essai repart : il ne montre jamais un dossier à moitié repris.
  for (const [nom, t] of tables) if (!nom.startsWith('_')) for (const x of t.values()) if (!x._deleted) apres.vue(nom, x);
  return null;
}

/**
 * Essai d'une personne : `api` garde la même identité d'un modèle à l'autre, le serveur n'a donc pas à changer.
 * `demarrer()` rend un moteur neuf sur l'état courant ; `studio` est ce que la page de l'application apprend du studio.
 * `pourquoi(contexte, question)` répond à une question, `corriger(geste, demande)` applique une correction ou l'annule
 * (studio local seulement : dans le Studio Web, la passerelle s'en charge). Sans studio, ces adresses n'existent pas.
 */
export async function ouvrirEssai({ demarrer, studio = () => null, pourquoi = null, corriger = null }) {
  const batir = async (avant = null) => {
    const { api: nue, modele, moteur } = await demarrer();
    const note = noterLesGestes(nue, avant);
    const e = { modele, moteur, note, depart: photo(moteur) };
    return e;
  };
  let courant = await batir();
  const auStudio = async (faire) => {
    try { return { status: 200, corps: await faire() }; } catch (e) {
      const status = e.status ?? 500;
      return { status, type: 'application/problem+json', corps: { type: 'about:blank', title: 'Le studio n\'a pas répondu', status, code: e.details?.code ?? 'studio', detail: status === 500 ? 'le studio n\'a pas pu répondre' : e.message, errors: [] } };
    }
  };
  const api = {
    traiter(demande) {
      const { note, moteur, modele } = courant;
      const pour = demande.methode === 'POST' ? /^\/api\/essai\/(pourquoi|corriger|annuler)$/.exec(demande.chemin)?.[1] : null;
      if (pour === 'pourquoi' && pourquoi && studio()) return auStudio(() => pourquoi({ modele, moteur, essai: moteur.essai }, { ...demande.corps, personne: demande.identifiant }));
      if (pour && pour !== 'pourquoi' && corriger && studio()) return auStudio(() => corriger(pour, { ...demande.corps, personne: demande.identifiant }, demande.origine ?? null));
      const r = note.api.traiter(demande);
      const chemin = String(demande.chemin).replace(/\/+$/, '');
      if (chemin === '/api/essai/reinitialiser' && r.status < 300) courant.depart = photo(moteur);
      const s = chemin === '/api/meta/public' && r.status === 200 ? studio() : null;
      return s ? { ...r, corps: { ...r.corps, studio: s } } : r;
    },
  };
  return {
    api,
    get modele() { return courant.modele; },
    get moteur() { return courant.moteur; },
    gestes: () => courant.note.gestes(),
    /** Suit le modèle : { etat: 'suivi' } ; { etat: 'reparti', raison } quand ce qui avait été fait ne tient plus. */
    async suivre() {
      const avant = courant;
      const touche = aChange(avant.moteur, avant.depart);
      let neuf = await batir(touche ? avant.note : null);
      let raison = null;
      if (touche) {
        const depart = neuf.depart;
        try { raison = porter(avant, neuf); } catch { raison = 'Ce que vous aviez saisi ne se relit plus.'; }
        if (raison) neuf = await batir(); else neuf.depart = depart;
      }
      courant = neuf;
      return raison ? { etat: 'reparti', raison } : { etat: 'suivi' };
    },
  };
}
