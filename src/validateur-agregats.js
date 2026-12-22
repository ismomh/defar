// Validateur des agrégats d'écran (group, measure, limit sur table, kpi et chart) : docs/validateur.md,
// codes agregat-composant, agregat-sans-entite, chemin-vers-plusieurs, regroupement-invalide,
// mesure-invalide, tri-hors-agregat, source-sans-circuit, source-ambigue, id-composant-en-double, valeur-ignoree, agregat-illisible.
import { pointeur } from './anomalies.js';
import {
  COMPOSANTS_AGREGES, composantParId, analyserColonne, analyserTri, listeDe, estAgrege, parcourirChemin, problemeRegroupement, problemeMesure, triPrefixe,
} from './agregats.js';
import { MEMBRES_DES_ETAPES, membreAmbigu } from './delais.js';

/** Accès au domaine d'un projet chargé, sous la forme commune des membres (src/agregats.js). */
export function accesProjet(v) {
  return {
    membre(ctx, nom) {
      const e = ctx.entite;
      const a = e?.attributes?.[nom];
      if (a) return { kind: 'attribute', ...a, label: a.label ?? nom };
      const r = e?.relations?.[nom];
      if (r) return { kind: 'relation', relation: r.kind, target: r.target, label: r.label ?? nom };
      return null;
    },
    suivant(ctx, m) {
      const cible = m.target ?? m.reference;
      if (!cible) return null;
      const [prefixe, nomCible] = cible.includes(':') ? cible.split(':') : [ctx.m.nom, cible];
      const mod = prefixe === ctx.m.nom ? ctx.m : v.examinable(prefixe);
      const entite = mod?.domain?.entities?.[nomCible];
      return entite ? { m: mod, entite } : null;
    },
  };
}

/** Accès au domaine quand le composant compte les étapes décidées (source « steps ») : leurs membres s'ajoutent à ceux de l'entité de départ. */
export function accesDeLaSource(acces, source, depart) {
  if (source === undefined) return acces;
  return { ...acces, membre: (ctx, nom) => (ctx === depart && Object.hasOwn(MEMBRES_DES_ETAPES, nom) ? MEMBRES_DES_ETAPES[nom] : acces.membre(ctx, nom)) };
}

/**
 * source-sans-circuit, source-ambigue : compter les étapes décidées demande un circuit sur l'entité, et des noms
 * de membres distincts de ceux d'une étape (src/delais.js).
 */
export function verifierSource(v, source, { m, entite, nomEntite }, fichier, ptr) {
  if (source === undefined || !entite) return;
  const avecCircuit = [...(m.features?.values() ?? [])].some((f) => [...(f.elements?.values() ?? [])]
    .some(({ document: d }) => d?.type === 'workflow' && d.entity === nomEntite && Object.keys(d.approvals ?? {}).length > 0));
  if (!avecCircuit) v.erreur('source-sans-circuit', fichier, ptr, `source « ${source} » : « ${nomEntite} » n'a pas de circuit d'approbation, donc aucune étape à compter`);
  const ambigu = membreAmbigu([...Object.keys(entite.attributes ?? {}), ...Object.keys(entite.relations ?? {})]);
  if (ambigu) v.erreur('source-ambigue', fichier, ptr, `source « ${source} » : « ${ambigu} » désigne à la fois un membre de « ${nomEntite} » et un membre d'une étape ; renommez celui de l'objet`);
}

/**
 * Vérifie un composant en mode agrégé, ou les colonnes préfixées d'un tri hors mode agrégé.
 * local : entité du composant (entiteDuComposant). Rend true si le tri a été vérifié ici.
 */
export function verifierAgregat(v, nom, nomWf, corps, chemin, ctx, local) {
  const { fichier } = ctx;
  if (!estAgrege(corps)) {
    (corps.sort ?? []).forEach((t, i) => {
      if (triPrefixe(t)) v.erreur('tri-hors-agregat', fichier, pointeur(...chemin, 'sort', i), `tri « ${t} » : une colonne d'agrégat ne trie qu'un composant agrégé (measure)`);
    });
    return (corps.sort ?? []).some(triPrefixe);
  }
  const bornes = COMPOSANTS_AGREGES[nomWf];
  if (!bornes) {
    v.erreur('agregat-composant', fichier, pointeur(...chemin, 'measure'), `« ${nom} » n'affiche pas d'agrégat : group, measure et limit vont sur un tableau, un indicateur ou un graphique (table, kpi, chart)`);
    return true;
  }
  const groupes = listeDe(corps.group);
  const mesures = listeDe(corps.measure);
  const libelle = { 'wf-table': 'un tableau', 'wf-kpi': 'un indicateur', 'wf-chart': 'un graphique' }[nomWf];
  const [gMin, gMax] = bornes.groupes;
  const [mMin, mMax] = bornes.mesures;
  if (groupes.length < gMin || groupes.length > gMax) {
    v.erreur('agregat-composant', fichier, pointeur(...chemin, corps.group === undefined ? 'measure' : 'group'),
      gMax === 0 ? `${libelle} agrégé n'a pas de regroupement (group) : il affiche une seule valeur` : `${libelle} agrégé a de ${gMin} à ${gMax} regroupement(s) (group), pas ${groupes.length}`);
  }
  if (mesures.length < mMin || mesures.length > mMax) {
    v.erreur('agregat-composant', fichier, pointeur(...chemin, 'measure'), mMax === 1 ? `${libelle} agrégé porte exactement une mesure (measure), pas ${mesures.length}` : `${libelle} agrégé porte de ${mMin} à ${mMax} mesures, pas ${mesures.length}`);
  }
  if (nomWf === 'wf-chart' && corps.kind === 'pie' && groupes.length > 1) {
    v.erreur('agregat-composant', fichier, pointeur(...chemin, 'group'), 'un graphique en secteurs (kind « pie ») a un seul regroupement');
  }
  if (nomWf === 'wf-chart' && groupes.length > 1 && corps.limit !== undefined) {
    v.erreur('agregat-composant', fichier, pointeur(...chemin, 'limit'), 'limit ne s\'applique pas à un graphique à deux regroupements (les séries seraient tronquées)');
  }
  for (const interdit of ['search', 'relation', 'screen']) {
    if (corps[interdit] !== undefined) {
      v.erreur('agregat-composant', fichier, pointeur(...chemin, interdit), `« ${interdit} » ne s'applique pas à un composant agrégé (measure) : ${interdit === 'screen' ? 'l\'exploration d\'un groupe est hors champ' : interdit === 'search' ? 'pas de recherche dans des groupes' : 'un agrégat porte sur une entité (entity)'}`);
    }
  }
  if (nomWf === 'wf-kpi' && corps.value !== undefined) {
    v.avertissement('valeur-ignoree', fichier, pointeur(...chemin, 'value'), 'value est ignoré : la valeur d\'un indicateur agrégé est calculée (measure)');
  }
  if (nomWf === 'wf-table' && corps.columns !== undefined) {
    const n = listeDe(corps.columns).length;
    if (n !== groupes.length + mesures.length) {
      v.avertissement('valeur-ignoree', fichier, pointeur(...chemin, 'columns'), `columns a ${n} libellé(s) pour ${groupes.length + mesures.length} colonne(s) (regroupements puis mesures) : les en-têtes du domaine s'appliquent`);
    }
  }
  const nomEntite = local.nomEntite;
  if (local.sansEntite || (!corps.entity && !nomEntite)) {
    v.erreur('agregat-sans-entite', fichier, pointeur(...chemin, 'measure'), 'un composant agrégé porte sur une entité : attribut entity, ou entité de l\'écran');
    return true;
  }
  if (!local.entite) return true;

  const depart = { m: local.m, entite: local.entite };
  const acces = accesDeLaSource(accesProjet(v), corps.source, depart);
  verifierSource(v, corps.source, local, fichier, pointeur(...chemin, 'source'));
  const cites = new Set();
  const verifierColonne = (texte, sorte, ptr) => {
    const col = analyserColonne(texte, sorte);
    if (!col || !col.chemin) return;
    const { dernier, probleme } = parcourirChemin(col.chemin, depart, nomEntite, acces);
    if (probleme) { v.erreur(probleme.code, fichier, ptr, `${probleme.message} (${sorte} « ${texte} »)`); return; }
    // Les membres d'une étape se lisent avec l'enregistrement, comme son historique : aucun rôle ne les ferme.
    if (corps.source === undefined || !Object.hasOwn(MEMBRES_DES_ETAPES, col.chemin)) cites.add(col.chemin.split('.')[0]);
    if (!dernier) return;
    const p = sorte === 'group' ? problemeRegroupement(col, dernier) : problemeMesure(col, dernier);
    if (p) v.erreur(sorte === 'group' ? 'regroupement-invalide' : 'mesure-invalide', fichier, ptr, p);
  };
  const indice = (attr, i) => pointeur(...chemin, attr, ...(Array.isArray(corps[attr]) ? [i] : []));
  groupes.forEach((g, i) => verifierColonne(g, 'group', indice('group', i)));
  mesures.forEach((g, i) => verifierColonne(g, 'measure', indice('measure', i)));
  const colonnes = new Set([...groupes, ...mesures]);
  (corps.sort ?? []).forEach((t, i) => {
    const { cle } = analyserTri(t);
    if (!colonnes.has(cle)) v.erreur('tri-hors-agregat', fichier, pointeur(...chemin, 'sort', i), `tri « ${t} » : en mode agrégé, on trie sur une colonne de group ou de measure (${[...colonnes].join(', ')})`);
  });
  verifierLisibilite(v, ctx, local, cites, chemin);
  return true;
}

/**
 * agregat-illisible : pour un rôle applicatif (ou, sans rôles applicatifs, un rôle du module) qui a accès
 * à la fonctionnalité de l'écran, un attribut cité doit être lisible par chacun de ses rôles qui donnent
 * accès à l'entité ; sinon le composant lui sera retiré (docs/contrat-api.md, « Agrégat », droits).
 * options : code et attribut de l'anomalie, message(attribut, rôle, rôle applicatif), et unSuffit (un seul
 * rôle qui le lit suffit : règle des listes). Rend true si une anomalie a été signalée.
 */
export function verifierLisibilite(v, ctx, local, cites, chemin, options = {}) {
  const {
    code = 'agregat-illisible',
    attribut: ptrAttribut = 'measure',
    unSuffit = false,
    message = (attribut, role, groupe) => `« ${attribut} » n'est pas lisible par le rôle « ${role} »${groupe !== role ? ` (rôle applicatif « ${groupe} »)` : ''} : ce composant agrégé ne lui sera pas montré`,
  } = options;
  if (!cites.size || local.m !== ctx.m) return false;
  const roles = ctx.m.roles?.roles ?? {};
  const nomModule = ctx.m.nom;
  const appRoles = v.app?.roles;
  const groupes = appRoles && Object.keys(appRoles).length
    ? Object.entries(appRoles).map(([nom, r]) => [nom, (r.includes ?? []).filter((x) => x.startsWith(`${nomModule}:`)).map((x) => x.slice(nomModule.length + 1))])
    : Object.keys(roles).map((r) => [r, [r]]);
  for (const [nomGroupe, membres] of groupes) {
    const definis = membres.map((r) => [r, roles[r]]).filter(([, r]) => r);
    if (!definis.some(([, r]) => (r.features ?? []).includes(ctx.feature))) continue;
    for (const attribut of cites) {
      const fermants = [];
      let ouverts = 0;
      for (const [nomRole, r] of definis) {
        const droits = r.entities?.[local.nomEntite];
        if (droits === undefined || droits === 'none') continue;
        const access = typeof droits === 'string' ? droits : droits.access ?? 'read';
        if (access === 'none') continue;
        const niveau = typeof droits === 'string' ? droits : droits.attributes?.[attribut] ?? access;
        if (niveau === 'none') fermants.push(nomRole);
        else ouverts += 1;
      }
      if (fermants.length && (!unSuffit || !ouverts)) {
        v.avertissement(code, ctx.fichier, pointeur(...chemin, ptrAttribut), message(attribut, fermants[0], nomGroupe));
        return true;
      }
    }
  }
  return false;
}

/** id-composant-en-double : les id des composants d'un écran sont uniques. */
export function verifierIdsComposants(v, contenu, fichier) {
  const vus = new Set();
  const visiter = (n, chemin) => {
    if (Array.isArray(n)) { n.forEach((x, i) => visiter(x, [...chemin, i])); return; }
    if (n === null || typeof n !== 'object') return;
    const [nom] = Object.keys(n);
    const corps = n[nom];
    if (Array.isArray(corps)) { visiter(corps, [...chemin, nom]); return; }
    if (corps === null || typeof corps !== 'object') return;
    if (corps.id !== undefined) {
      const id = String(corps.id);
      if (vus.has(id)) v.erreur('id-composant-en-double', fichier, pointeur(...chemin, nom, 'id'), `l'identifiant de composant « ${id} » est déjà pris dans cet écran`);
      vus.add(id);
    }
    if (corps.content !== undefined) visiter(corps.content, [...chemin, nom, 'content']);
    for (const [s, c] of Object.entries(corps.slots ?? {})) visiter(c, [...chemin, nom, 'slots', s]);
  };
  visiter(contenu, ['content']);
}

export { composantParId };
