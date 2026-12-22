// Famille « exports » (docs/conception-rapports.md, section 7 ; docs/execution.md, « Export d'un tableau ») : le
// fichier contient ce que la personne voit, ni plus ni moins. Pour chaque écran servi à chaque persona et chacun de
// ses tableaux exportables (liste ou synthèse) :
//  - les lignes des valeurs canoniques (format=values) sont exactement celles que rend l'API pour ce tableau (toutes
//    les pages de la liste, ou l'agrégat), dans le même ordre et avec les mêmes valeurs : une portée oubliée ajoute
//    des lignes, une troncature silencieuse en retire ;
//  - les colonnes sont celles de l'écran, moins celles que ses rôles ne lisent pas ;
//  - le classeur xlsx, relu par le lecteur de la reprise de données (src/tableur/xlsx.js), porte ces colonnes et ces
//    lignes ;
// et un écran qui n'est pas servi au persona ne s'exporte pas (403, 404).
// Une application qui n'annonce pas d'export (exports absent de /api/meta/app) n'a pas de contrôle ici : la famille
// « reference » compare cette annonce à celle de l'exécution de référence.
// Les attendus se déduisent du modèle et des autres routes de l'application, jamais du moteur de référence.
import { estAgrege } from '../../agregats.js';
import { tableauAExporter, tableauxExportables } from '../../tableaux-exportes.js';
import { lireXlsx } from '../../tableur/xlsx.js';
import { cheminDe, dire, droitsSur, niveauMaximal, premierEcart, requeteAgregat, taille } from './contexte.js';

const A_UN = new Set(['manyToOne', 'oneToOne']);
const NOMBRES = new Set(['integer', 'decimal', 'amount']);
const RELUS_TELS_QUELS = new Set(['text', 'integer', 'decimal', 'amount', 'boolean']);
const PAGES_MAX = 200;
const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const brute = (v) => (v === undefined ? [] : Array.isArray(v) ? v.map(String) : String(v).split('|').map((x) => x.trim()));

/** Dernier membre d'un chemin, et l'entité qui le porte. */
function auBout(modele, ref, chemin) {
  let entite = ref;
  let membre = null;
  for (const [i, nom] of chemin.split('.').entries()) {
    if (i > 0) entite = membre?.target;
    membre = modele.entities[entite]?.members[nom] ?? null;
    if (!membre) return { entite, membre: null };
  }
  return { entite, membre };
}

/** Une valeur servie par une liste ou un agrégat, telle que le fichier doit la porter. */
function attendue(modele, m, v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.length ? v.map((x) => (estObjet(x) ? x._display : String(x))).join(', ') : null;
  if (estObjet(v)) return v._display ?? v.name ?? null;
  if (m.type === 'enum') return modele.enums[m.enum]?.values.find((x) => x.code === v)?.label ?? v;
  if (NOMBRES.has(m.type)) return Number(v);
  if (m.type === 'time') return v.slice(0, 5);
  if (m.type === 'datetime') {
    // « 2027-02-03 09:05 » dans le fuseau de l'application, par la bibliothèque de JavaScript et non par celle du moteur.
    const local = new Intl.DateTimeFormat('sv-SE', { timeZone: modele.app.locale?.timezone ?? 'UTC', dateStyle: 'short', timeStyle: 'short' }).format(new Date(v));
    return local.replace(' ', 'T');
  }
  return v;
}

/** Une colonne que les rôles du persona ne lisent pas ; une ligne qui la porte (approbateur désigné) la montre. */
function illisible(modele, persona, ref, chemin, items) {
  const [premier, ...suite] = chemin.split('.');
  if (niveauMaximal(droitsSur(modele, persona.module, ref), premier) === 'none' && !items.some((x) => Object.hasOwn(x, premier))) return true;
  let m = modele.entities[ref]?.members[premier];
  for (const nom of suite) {
    if (m?.kind !== 'relation' || !A_UN.has(m.relation) || nom === 'id') return false;
    const cible = m.target;
    const e = modele.entities[cible];
    m = e?.members[nom];
    // Au-delà d'une relation vers une entité cloisonnée, rien ne se lit.
    if (!m || e.behaviors?.dataScope) return true;
    const droits = droitsSur(modele, persona.module, cible);
    if (droits.length ? niveauMaximal(droits, nom) === 'none' : m.kind !== 'relation' && e.display !== nom) return true;
  }
  return false;
}

/** Toutes les lignes d'une liste d'écran, page après page, comme la lit le client ; { items } ou { refus }. */
async function lignesDeLaListe(appel, persona, ref, corps, { ecran, filtre }) {
  const requete = {
    fields: corps.bind.join(','), sort: brute(corps.sort).join(',') || undefined, size: taille,
    ...(ecran ? { screen: ecran } : { filter: filtre ? JSON.stringify({ rule: filtre }) : undefined }),
  };
  const items = [];
  for (let page = 1; page <= PAGES_MAX; page += 1) {
    const r = await appel('GET', cheminDe(ref), { persona: persona.id, requete: { ...requete, page } });
    if (r.status !== 200) return { refus: r };
    items.push(...r.corps.items);
    if (!r.corps.items.length || items.length >= r.corps.total) break;
  }
  return { items };
}

/** Colonnes et lignes attendues d'une liste ; { refus } si l'API ne la sert pas. */
async function attenduDeListe({ modele, appel }, persona, refEcran, ecran, corps) {
  const ref = corps.entity ?? ecran.entity;
  // screen désigne le premier tableau de l'écran sur cette entité : les autres se lisent par leur règle.
  const principal = tableauxExportables(ecran.content).find((t) => !estAgrege(t) && (t.entity ?? ecran.entity) === ref) === corps;
  const lu = await lignesDeLaListe(appel, persona, ref, corps, { ecran: principal ? refEcran : null, filtre: corps.filter });
  if (lu.refus) return lu;
  const colonnes = corps.bind.map((chemin) => ({ chemin, membre: auBout(modele, ref, chemin).membre }))
    .filter((c) => c.membre && !c.membre.hidden && !illisible(modele, persona, ref, c.chemin, lu.items));
  return {
    cles: colonnes.map((c) => c.chemin),
    lignes: lu.items.map((x) => colonnes.map(({ chemin, membre }) => {
      const [premier, ...suite] = chemin.split('.');
      return attendue(modele, membre, suite.length ? x[premier]?.[suite.join('.')] : x[premier]);
    })),
  };
}

/** Colonnes et lignes attendues d'une synthèse ; un mois, dont la mise en forme est propre au fichier, n'est pas comparé. */
async function attenduDeSynthese({ modele, appel }, persona, ecran, corps) {
  const r = await appel('GET', `${cheminDe(corps.entity ?? ecran.entity)}/aggregate`, { persona: persona.id, requete: requeteAgregat(corps) });
  if (r.status !== 200) return { refus: r };
  return {
    cles: r.corps.columns.map((c) => c.key),
    lignes: r.corps.rows.map((x) => r.corps.columns.map((c) => (c.granularity === 'month' ? undefined : attendue(modele, c.granularity === 'day' ? { type: 'date' } : c, x[c.key])))),
  };
}

/** Premier écart des lignes ; undefined dans l'attendu : valeur non comparée. */
function ecartDesLignes(attendues, recues, cles) {
  if (attendues.length !== recues.length) return `${attendues.length} ligne(s) attendue(s), ${recues.length} exportée(s)`;
  for (const [i, ligne] of attendues.entries()) {
    for (const [k, v] of ligne.entries()) {
      const e = v === undefined ? null : premierEcart(v, recues[i][k], `ligne ${i + 1}, « ${cles[k]} »`);
      if (e) return e;
    }
  }
  return null;
}

/** Écart entre le classeur et les valeurs canoniques ; une date, écrite en numéro de série, doit seulement être un nombre. */
function ecartDuClasseur(octets, tableau) {
  // Titre avec la devise, booléen en toutes lettres : ce que porte la feuille « Données ».
  const titres = tableau.columns.map((c) => (c.currency ? `${c.label} (${c.currency})` : c.label));
  let lu;
  try {
    lu = lireXlsx(octets, { sheet: 'Données' }, { lignesMax: Infinity });
  } catch (e) {
    // Deux colonnes de même titre se lisent dans un tableur, pas par la reprise : le reste n'est pas comparé.
    return e.code === 'colonne-en-double' && new Set(titres).size < titres.length ? null : `classeur illisible : ${e.message}`;
  }
  const ecartDesTitres = premierEcart(titres, lu.entetes.map((x) => x.nom), 'titres');
  if (ecartDesTitres) return ecartDesTitres;
  // Le lecteur saute les rangées vides.
  const ecrite = (v, type) => (type === 'boolean' && v !== null ? (v ? 'Oui' : 'Non') : v);
  const pleines = tableau.rows.filter((r) => r.some((v) => v !== null && v !== ''));
  if (pleines.length !== lu.lignes.length) return `${pleines.length} ligne(s) attendue(s), ${lu.lignes.length} dans le classeur`;
  for (const [i, ligne] of pleines.entries()) {
    for (const [k, valeur] of ligne.entries()) {
      const v = ecrite(valeur, tableau.columns[k].type);
      const cellule = lu.lignes[i].cellules[k] ?? null;
      const { type, label } = tableau.columns[k];
      if (v === null || v === '' ? cellule !== null && cellule !== '' : RELUS_TELS_QUELS.has(type) ? cellule !== v : typeof cellule !== 'number') {
        return `ligne ${i + 1}, « ${label} » : attendu ${JSON.stringify(v)}, lu ${JSON.stringify(cellule)}`;
      }
    }
  }
  return null;
}

export async function controlerExports(contexte) {
  const { modele, personas, appel, noter, reinitialiser } = contexte;
  await reinitialiser();
  const exportables = Object.keys(modele.screens).filter((ref) => tableauxExportables(modele.screens[ref].content).length);
  for (const persona of exportables.length ? personas : []) {
    const meta = await appel('GET', '/api/meta/app', { persona: persona.id });
    if (!Array.isArray(meta.corps?.exports)) continue;
    for (const refEcran of exportables) {
      const chemin = `/api/screens/${refEcran.replace(':', '/')}/export`;
      const ecran = meta.corps.screens?.[refEcran];
      if (!ecran) {
        const r = await appel('GET', chemin, { persona: persona.id, requete: { format: 'values' } });
        noter(`${persona.id} : l'écran ${refEcran}, qui ne lui est pas servi, ne s'exporte pas`, [403, 404].includes(r.status), dire(r));
        continue;
      }
      const parDefaut = tableauAExporter(ecran.content);
      for (const corps of tableauxExportables(ecran.content)) {
        if (corps.id === undefined && corps !== parDefaut) continue; // aucun bouton ne peut le désigner
        const quoi = `${persona.id} : l'export de ${refEcran}${corps.id === undefined ? '' : ` › ${corps.id}`}`;
        const attendu = await (estAgrege(corps) ? attenduDeSynthese(contexte, persona, ecran, corps) : attenduDeListe(contexte, persona, refEcran, ecran, corps));
        const requete = { table: corps.id };
        const r = await appel('GET', chemin, { persona: persona.id, requete: { ...requete, format: 'values' } });
        if (attendu.refus || !attendu.cles.length) {
          noter(`${quoi} est refusé, comme son tableau`, r.status >= 400 && r.status < 500, dire(r));
          continue;
        }
        if (r.status !== 200) {
          noter(`${quoi} est servi`, false, dire(r));
          continue;
        }
        const cles = r.corps.columns.map((c) => c.key);
        const ecartDesColonnes = premierEcart(attendu.cles, cles, 'colonnes');
        if (!noter(`${quoi} a les colonnes que l'écran lui montre`, !ecartDesColonnes, ecartDesColonnes)) continue;
        const ecart = ecartDesLignes(attendu.lignes, r.corps.rows, cles);
        noter(`${quoi} a exactement les lignes du tableau, dans le même ordre`, !ecart, ecart);
        const fichier = await appel('GET', chemin, { persona: persona.id, requete: { ...requete, format: 'xlsx' } });
        const ecartDuFichier = fichier.status === 200 ? ecartDuClasseur(Buffer.from(fichier.corps, 'base64'), r.corps) : dire(fichier);
        noter(`${quoi} en Excel se relit, avec les mêmes colonnes et les mêmes lignes`, !ecartDuFichier, ecartDuFichier);
      }
    }
  }
}
