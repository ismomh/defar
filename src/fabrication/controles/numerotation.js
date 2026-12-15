// Famille « numerotation » (docs/conception-documents.md, sections 5 et 10 ; docs/execution.md, « Références
// séquentielles ») : chaque attribut à référence séquentielle, joué en boîte noire.
//  - une ligne chargée qui porte déjà un numéro avance le compteur : le jeu d'essai est rechargé avec une ligne
//    numérotée (given), et la première attribution suit son rang ;
//  - deux attributions donnent n et n + 1 ;
//  - une validation à blanc (…/validate, …/transitions/{t}/validate) ne consomme rien ;
//  - un numéro attribué par une transition (assign) est vide avant elle, et un retour en arrière suivi d'une nouvelle
//    soumission le garde (assign ne remplit qu'un attribut vide) ;
//  - un passage de période (année ou mois, horloge d'essai avancée) repart à 1.
// Les attendus se déduisent du modèle (format, transitions qui citent l'attribut), du jeu d'essai et de l'horloge
// d'essai, par src/numerotation.js (rendu et relecture d'un format, période d'un instant), jamais du moteur de
// référence. Les enregistrements sont créés par l'API avec des valeurs remplies d'office ; un attribut dont la
// création ou la transition ne se joue pas ainsi (règle de validation, garde) n'a pas de contrôle.
import { cheminDe, dire, droitsSur, niveauMaximal } from './contexte.js';
import { periodeDe, relireNumero, rendreNumero } from '../../numerotation.js';

const MOTIF = 'Contrôle de la numérotation';
const A_UN = new Set(['manyToOne', 'oneToOne']);
const JOUR = 86_400_000;

/** Attributs numérotés du modèle : [{ ref, nom, format, assign (actions assign, par workflow : { w, t }) }]. */
export function attributsNumerotes(modele) {
  const liste = [];
  for (const [ref, e] of Object.entries(modele.entities ?? {})) {
    for (const [nom, m] of Object.entries(e.members ?? {})) {
      if (m.kind !== 'attribute' || !m.sequence) continue;
      const assign = (modele.workflows ?? []).filter((w) => w.entity === ref)
        .flatMap((w) => w.transitions.filter((t) => (t.onComplete ?? []).some((a) => a.assign === nom)).map((t) => ({ w, t })));
      liste.push({ ref, nom, format: m.sequence.format, assign });
    }
  }
  return liste;
}

/** Période suivante d'une période (« 2027 » → « 2028 », « 2027-12 » → « 2028-01 », « » reste « »). */
function periodeSuivante(periode) {
  if (!periode) return '';
  const [a, m] = periode.split('-').map(Number);
  if (m === undefined) return String(a + 1);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
}

/** Instant (UTC) au milieu de la période : le 15 à midi, dans la période quel que soit le fuseau. */
const milieuDe = (periode) => (periode.length === 4 ? `${periode}-01-15T12:00:00Z` : `${periode}-15T12:00:00Z`);

/**
 * Attribution d'un numéro à un attribut numéroté, jouée par l'API (création remplie d'office, puis la transition qui
 * l'attribue, assign) : { createur, attribuer, fiche, franchir, observer }, ou null si aucun persona ne crée l'entité.
 * attribuer({ blanc }) rend { id, valeur, avant, transition } (avant : valeur entre la création et la transition), ou
 * null si l'attribution ne se joue pas ainsi. Partagée avec la famille « reprise » (compteur porté au rang repris).
 */
export function preparerAttribution({ modele, personas, appel, lister }, a) {
  const e = modele.entities[a.ref];
  const createur = personas.find((p) => droitsSur(modele, p.module, a.ref).some((d) => d.create));
  if (!createur) return null;
  const droits = droitsSur(modele, createur.module, a.ref);
  const saisissable = (nom, m) => !m.hidden && !m.readOnly && !m.state && !(m.kind === 'attribute' && m.computed) && niveauMaximal(droits, nom) === 'write';
  const directe = e.behaviors?.dataScope?.length === 1 ? e.behaviors.dataScope[0] : null;
  const horloge = async () => Date.parse((await appel('GET', '/api/essai/horloge', {})).corps?.instant ?? '');
  let cree = 0;

  /** Valeurs d'une création remplies d'office : membres obligatoires saisissables, sans défaut. */
  async function valeursDeCreation(maintenant) {
    const valeurs = {};
    for (const [nom, m] of Object.entries(e.members)) {
      if (!(m.required || nom === e.key) || m.default !== undefined || nom === directe || !saisissable(nom, m)) continue;
      if (m.kind === 'relation') {
        if (m.composition || !modele.entities[m.target]) return null;
        const cible = ((await lister(createur, m.target)) ?? [])[0];
        if (!cible) return null;
        valeurs[nom] = A_UN.has(m.relation) ? cible.id : [cible.id];
      } else if (nom === e.key && ['text', 'string'].includes(m.type)) valeurs[nom] = `CTRL-NUM-${++cree}`;
      else if (['text', 'string', 'longText'].includes(m.type)) valeurs[nom] = MOTIF.slice(0, m.maxLength ?? MOTIF.length);
      else if (m.type === 'date') valeurs[nom] = new Date(maintenant + 30 * JOUR).toISOString().slice(0, 10);
      else if (m.type === 'datetime') valeurs[nom] = new Date(maintenant + 30 * JOUR).toISOString().slice(0, 16);
      else if (['integer', 'decimal', 'amount', 'percent'].includes(m.type)) valeurs[nom] = typeof m.min === 'number' ? m.min : 1;
      else if (m.type === 'boolean') valeurs[nom] = false;
      else if (m.type === 'enum' && Array.isArray(m.values) && m.values.length) valeurs[nom] = m.values[0];
      else return null;
    }
    return valeurs;
  }

  /** Valeurs exigées par une transition, remplies d'office ; null si l'une ne se remplit pas. */
  async function valeursExigees(t, persona) {
    const valeurs = {};
    for (const nom of t.requires ?? []) {
      const m = e.members[nom];
      if (m?.kind === 'attribute' && ['text', 'string', 'longText'].includes(m.type)) valeurs[nom] = MOTIF;
      else if (m?.kind === 'attribute' && m.type === 'date') valeurs[nom] = '2027-06-15';
      else if (m?.kind === 'relation' && !m.composition && modele.entities[m.target]) {
        const cible = ((await lister(persona, m.target)) ?? [])[0];
        if (!cible) return null;
        valeurs[nom] = A_UN.has(m.relation) ? cible.id : [cible.id];
      } else return null;
    }
    return valeurs;
  }

  const fiche = async (persona, id) => {
    const r = await appel('GET', `${cheminDe(a.ref)}/${id}`, { persona: persona.id });
    return r.status === 200 ? r.corps : null;
  };
  const observer = async (id) => (await appel('POST', '/api/essai/observer', { corps: { entity: a.ref, id, paths: [a.nom] } })).corps?.values?.[a.nom] ?? null;

  /** Franchit la transition t sur id par le premier persona à qui elle est annoncée ; rend la réponse, ou null. */
  async function franchir(id, t, { valider = false } = {}) {
    for (const persona of [createur, ...personas.filter((p) => p !== createur)]) {
      const x = await fiche(persona, id);
      if (!x?._allowed?.transitions?.includes(t.id)) continue;
      const valeurs = await valeursExigees(t, persona);
      if (valeurs === null) return null;
      const corps = { _version: x._version, ...(Object.keys(valeurs).length ? { values: valeurs } : {}) };
      return appel('POST', `${cheminDe(a.ref)}/${id}/transitions/${t.id}${valider ? '/validate' : ''}`, { persona: persona.id, corps });
    }
    return null;
  }

  /**
   * Une attribution : création, puis (assign) la première transition qui attribue l'attribut et que le créateur ou
   * un autre persona peut franchir sur l'enregistrement créé. Rend { id, valeur, avant } ou null si elle ne se joue pas.
   * avant : valeur observée entre la création et la transition (assign).
   */
  async function attribuer({ blanc = false } = {}) {
    const valeurs = await valeursDeCreation(await horloge());
    if (valeurs === null) return null;
    if (blanc && !a.assign.length) {
      const r = await appel('POST', `${cheminDe(a.ref)}/validate`, { persona: createur.id, corps: valeurs });
      return r.status === 200 ? { blanc: true } : null;
    }
    const c = await appel('POST', cheminDe(a.ref), { persona: createur.id, corps: valeurs });
    if (c.status < 200 || c.status >= 300 || !c.corps?.id) return null;
    if (!a.assign.length) return { id: c.corps.id, valeur: await observer(c.corps.id) };
    const avant = await observer(c.corps.id);
    for (const { t } of a.assign) {
      if (blanc) {
        const v = await franchir(c.corps.id, t, { valider: true });
        if (v?.status === 200) return { blanc: true, id: c.corps.id };
        continue;
      }
      const r = await franchir(c.corps.id, t);
      if (r && r.status >= 200 && r.status < 300) return { id: c.corps.id, valeur: await observer(c.corps.id), avant, transition: t };
    }
    return null;
  }
  return { createur, attribuer, fiche, franchir, observer };
}

export async function controlerNumerotation({ modele, essai, personas, appel, noter, reinitialiser, lister }) {
  const fuseau = modele.app?.locale?.timezone ?? 'UTC';
  const lignesDe = (ref) => (essai.data ?? []).filter((b) => b.entity === ref).flatMap((b) => b.rows ?? []);
  const horloge = async () => Date.parse((await appel('GET', '/api/essai/horloge', {})).corps?.instant ?? '');

  for (const a of attributsNumerotes(modele)) {
    const e = modele.entities[a.ref];
    const preparee = preparerAttribution({ modele, personas, appel, lister }, a);
    if (!preparee) continue;
    const { attribuer, fiche, franchir, observer } = preparee;
    const rangs = new Map(); // période → plus grand rang lu dans les lignes chargées
    const lire = (valeur) => {
      const lu = relireNumero(a.format, valeur);
      if (lu) rangs.set(lu.periode, Math.max(rangs.get(lu.periode) ?? 0, lu.n));
    };
    for (const ligne of lignesDe(a.ref)) lire(ligne[a.nom]);
    // Ligne chargée : un enregistrement déjà numéroté (rang du jeu d'essai + 40) dans la période de l'horloge.
    await reinitialiser();
    const instant = await horloge();
    if (Number.isNaN(instant)) continue;
    const periode = periodeDe(a.format, instant, fuseau);
    const charge = (rangs.get(periode) ?? 0) + 40;
    const ligne = { [a.nom]: rendreNumero(a.format, periode, charge) };
    if (e.key && e.key !== a.nom) ligne[e.key] = 'CTRL-NUM-CHARGEE';
    await reinitialiser({ given: [{ entity: a.ref, rows: [ligne] }] });
    lire(ligne[a.nom]);
    const quoi = `${a.ref}.${a.nom} (${a.format})`;
    let n = rangs.get(periode) ?? 0;

    const premier = await attribuer();
    if (!premier) continue;
    if (a.assign.length) {
      noter(`${quoi} : vide à la création, le numéro n'est attribué que par la transition « ${premier.transition.id} »`, premier.avant === null, `valeur avant la transition : ${JSON.stringify(premier.avant)}`);
    }
    n += 1;
    noter(`${quoi} : une ligne chargée qui porte « ${ligne[a.nom]} » avance le compteur ; l'attribution suivante rend « ${rendreNumero(a.format, periode, n)} »`,
      premier.valeur === rendreNumero(a.format, periode, n), `valeur attribuée : ${JSON.stringify(premier.valeur)}`);

    const second = await attribuer();
    if (second) {
      n += 1;
      noter(`${quoi} : deux attributions successives donnent n et n + 1 (« ${rendreNumero(a.format, periode, n)} »)`, second.valeur === rendreNumero(a.format, periode, n), `valeur attribuée : ${JSON.stringify(second.valeur)}`);
    }

    const blanc = await attribuer({ blanc: true });
    if (blanc) {
      const apres = await attribuer();
      if (apres) {
        n += 1;
        noter(`${quoi} : une validation à blanc ne consomme aucun numéro ; l'attribution suivante rend « ${rendreNumero(a.format, periode, n)} »`, apres.valeur === rendreNumero(a.format, periode, n), `valeur attribuée : ${JSON.stringify(apres.valeur)}`);
      }
    }

    // Retour en arrière puis nouvelle soumission : de proche en proche, des transitions annoncées (autres que celles qui
    // attribuent) jusqu'à ce qu'une transition qui attribue soit de nouveau annoncée ; elle garde le numéro.
    if (a.assign.length) {
      const attribuantes = new Set(a.assign.map(({ t }) => t.id));
      const w = a.assign[0].w;
      const faites = new Set();
      for (let pas = 0; pas < 4; pas += 1) {
        const annoncees = new Set();
        for (const p of personas) for (const tid of (await fiche(p, premier.id))?._allowed?.transitions ?? []) annoncees.add(tid);
        const reprise = [...annoncees].find((tid) => attribuantes.has(tid));
        if (reprise && pas > 0) {
          const r = await franchir(premier.id, w.transitions.find((t) => t.id === reprise));
          if (r && r.status >= 200 && r.status < 300) {
            const valeur = await observer(premier.id);
            noter(`${quoi} : après un retour en arrière, une nouvelle soumission (« ${reprise} ») garde le numéro « ${premier.valeur} »`, valeur === premier.valeur, `valeur après la nouvelle soumission : ${JSON.stringify(valeur)}`);
          }
          break;
        }
        const suivante = [...annoncees].find((tid) => !attribuantes.has(tid) && !faites.has(tid));
        if (!suivante) break;
        faites.add(suivante);
        const r = await franchir(premier.id, w.transitions.find((t) => t.id === suivante));
        if (!r || r.status < 200 || r.status >= 300) break;
      }
    }

    // Passage de période : l'horloge d'essai avance au milieu de la période suivante ; le compteur y repart.
    if (periode !== '') {
      const suivante = periodeSuivante(periode);
      const h = await appel('POST', '/api/essai/horloge', { corps: { instant: milieuDe(suivante) } });
      if (h.status === 200) {
        const nouveau = await attribuer();
        if (nouveau) {
          const attendu = rendreNumero(a.format, suivante, (rangs.get(suivante) ?? 0) + 1);
          noter(`${quoi} : au passage de la période ${periode} à ${suivante}, le compteur repart (« ${attendu} »)`, nouveau.valeur === attendu, `valeur attribuée : ${JSON.stringify(nouveau.valeur)} ; horloge : ${dire(h)}`);
        }
      }
    }
    await reinitialiser();
  }
}
