// Famille « reprise » (docs/conception-reprise.md, sections 7, 9 et 12 ; docs/execution.md, « Reprise de données ») :
// chaque reprise déclarée par le modèle, jouée en boîte noire avec les fichiers d'import d'essai que citent les
// scénarios (les octets viennent des ressources du modèle résolu, jamais d'un fichier réel).
//  - droits, pour chaque persona et chaque reprise : GET /api/imports rend les reprises que citent ses rôles (après
//    for) ; le contrôle à blanc sans fichier est refusé (403 forbidden, ou attribute-not-writable) à qui n'a pas la
//    rubrique, pas de rôle écrivain sans for, de portée all et sans filter, ou un membre repris qu'il ne saisit pas, et
//    bute sur le corps (400) pour qui a tout ; le journal des lots se lit par qui cite la reprise ;
//  - fenêtre fermée (importClosed) : 409 import-closed après les droits, journal encore lisible ;
//  - OpenAPI : chemins /api/imports… et schémas de reprise décrits pour qui a une reprise permise, absents pour tout
//    autre persona ; _import au schéma de lecture de chaque entité visée ; imports de /api/meta/session ;
//  - parcours : la suite des fichiers d'un scénario (organigramme puis personnel, fichier puis fichier corrigé), joués
//    par un persona qui a la reprise permise. Pour chaque fichier : un fichier refusé comme lot (422, encodage, feuille
//    absente…, ce que l'étape du scénario attend) n'écrit rien ; sinon, le contrôle à blanc n'écrit rien (liste et
//    versions, événements, notifications, appels) ; un lot avec refus ne s'applique pas (409 import-has-rejections) ;
//    sinon, fichier changé refusé (409 import-file-changed), application sans effet (événement, notification, appel),
//    lot déjà appliqué refusé (409 import-applied), marque _import, _audit (entité auditée) à l'opérateur et à
//    l'instant de la reprise, création comme modification, entrée d'historique created de source import, au nom de
//    l'opérateur, du lot et avec l'état écrit, sans transition, état parmi les états admis, circuit ouvert seulement
//    avec openCircuits, dans un état qui attend une approbation, et sans son auteur parmi les approbateurs ; second
//    passage tout inchangé, versions inchangées ;
//  - en fin de parcours : un enregistrement repris puis modifié dans l'application (une transition annoncée à un
//    persona) est refusé au fichier suivant (modifie-depuis avec onExisting update, existe sinon) ; le compteur d'une
//    référence séquentielle reprise est porté au plus grand rang : l'attribution suivante rend le rang d'après ; un
//    contrôle à blanc n'avance aucun compteur ;
//  - tout ou rien : dans un parcours où un fichier corrige un fichier déjà repris, un lot qui corrige au moins un
//    enregistrement, contrôlé puis rejugé avec un refus (enregistrement avancé ou approuvé entre le contrôle et
//    l'application) rend 422 import-rejected et n'écrit rien ;
//  - comptes rendus (comptes, issue, codes, chemins et colonnes de chaque ligne, colonnes ignorées), valeurs des
//    enregistrements repris et entrée d'historique de la reprise égaux à ceux de l'exécution de référence, quand elle
//    est fournie (vraie cible).
// Les attendus se déduisent du modèle, du jeu d'essai et des comptes rendus servis, jamais du moteur de référence, sauf
// les comparaisons à l'oracle, qui le disent.
import { cheminDe, dire, premierEcart, sansIdentifiants } from './contexte.js';
import { valeursExigees } from './historique.js';
import { attributsNumerotes, preparerAttribution } from './numerotation.js';
import { periodeDe, relireNumero, rendreNumero } from '../../numerotation.js';

const NIVEAUX = { none: 0, read: 1, write: 2 };
const CHEMINS = ['/api/imports', '/api/imports/{module}/{name}/check', '/api/imports/{module}/{name}/runs', '/api/imports/{module}/{name}/runs/{run}', '/api/imports/{module}/{name}/runs/{run}/apply'];
const SCHEMAS = ['Reprise', 'LotDeReprise', 'LigneDeLot'];
const ECART_MAX_DE_L_AUDIT = 60_000;
/** Refus attendus par une étape import qui tiennent à la personne ou à la fenêtre, non au fichier. */
const REFUS_DE_SESSION = new Set(['forbidden', 'attribute-not-writable', 'import-closed']);
const TAILLE = 200;

const base = (id) => `/api/imports/${id.replace(':', '/')}`;

/**
 * Ce que le modèle permet à des rôles de module (ceux qui valent pour le persona, après for) sur une reprise
 * (docs/conception-reprise.md, section 7, contrôles 2), écrit une seconde fois : { cite, permise, refus, membre }.
 * refus : null, 'forbidden' (rubrique absente, ou aucun rôle écrivain sans for, de portée all et sans filter, qui crée,
 * et modifie avec onExisting update) ou 'attribute-not-writable' (membre repris, ni d'état cité par states ni readOnly,
 * qu'aucun rôle écrivain n'a en write).
 */
export function droitDeReprise(modele, roles, id) {
  const r = modele.imports[id];
  const cite = roles.some((role) => (modele.moduleRoles[role]?.imports ?? []).includes(id));
  const ecrivains = roles.map((role) => modele.moduleRoles[role]).filter((def) => {
    const d = def?.entities?.[r.entity];
    if (!d || (def.for !== undefined && def.for !== null) || (def.scope !== undefined && def.scope !== null && def.scope !== 'all') || d.filter) return false;
    return d.access === 'write' && d.create && (r.onExisting !== 'update' || d.update);
  }).map((def) => def.entities[r.entity]);
  const refus = (membre = null, code = 'forbidden') => ({ cite, permise: false, refus: code, membre });
  if (!cite || !ecrivains.length) return refus();
  const e = modele.entities[r.entity];
  const etats = new Set(Object.keys(r.states ?? {}));
  const membres = [...Object.values(r.columns).map((c) => c.member), ...Object.keys(r.constants ?? {}), ...(r.lines ? [r.lines.relation] : [])];
  for (const nom of membres) {
    const m = e.members[nom];
    if (!m || etats.has(nom) || m.readOnly) continue;
    const n = Math.max(...ecrivains.map((d) => NIVEAUX[d.attributes?.[nom] ?? d.access]));
    if (n < NIVEAUX.write) return refus(nom, 'attribute-not-writable');
  }
  return { cite, permise: true, refus: null, membre: null };
}

/**
 * Parcours de reprise tirés des scénarios : pour chaque scénario dont la fenêtre est ouverte, la suite de ses étapes
 * import ({ id, fichier, refus }), un même fichier répété de suite compté une fois ; deux scénarios de même suite
 * n'en font qu'un. refus : le code que l'étape attend (expect.refused), null sinon. Rend [{ scenario, etapes }].
 */
export function parcoursDeReprise(modele, essai) {
  const vus = new Map();
  for (const s of essai.scenarios ?? []) {
    if (s.importClosed) continue;
    const etapes = [];
    for (const x of s.steps ?? []) {
      if (x.import === undefined || !x.file?.resource) continue;
      const id = x.import.includes(':') ? x.import : `${s.module}:${x.import}`;
      if (!modele.imports?.[id]) continue;
      const derniere = etapes.at(-1);
      if (derniere && derniere.id === id && derniere.fichier.resource === x.file.resource) continue;
      etapes.push({ id, fichier: x.file, refus: x.expect?.refused ?? null });
    }
    if (!etapes.length) continue;
    const cle = etapes.map((e) => `${e.id}|${e.fichier.resource}`).join(' > ');
    if (!vus.has(cle)) vus.set(cle, { scenario: s.id, etapes });
  }
  return [...vus.values()];
}

/** Ce qui se compare d'un lot entre deux moteurs : statut, comptes, colonnes ignorées, et chaque ligne sans message. */
function resumeDuLot(lot, lignes) {
  const items = (lignes ?? []).map((l) => ({
    line: l.line, ...(l.sheet ? { sheet: l.sheet } : {}), outcome: l.outcome,
    errors: (l.errors ?? []).map((x) => ({ column: x.column ?? null, path: x.path ?? '', code: x.code, ...(x.warning ? { warning: true } : {}) })),
  })).sort((a, b) => ((a.sheet ?? '') < (b.sheet ?? '') ? -1 : (a.sheet ?? '') > (b.sheet ?? '') ? 1 : a.line - b.line));
  return { status: lot?.status ?? null, counts: lot?.counts ?? null, ignoredColumns: lot?.ignoredColumns ?? [], items };
}

/** Une fiche comparée entre deux moteurs : sans identifiants techniques, sans _audit ni _import (contrôlés à part). */
const ficheComparable = (corps) => {
  if (!corps || typeof corps !== 'object') return corps;
  const { _audit: _a, _import: _i, ...reste } = corps;
  return sansIdentifiants(reste);
};

export async function controlerReprise(contexte) {
  const { modele, essai, ressources, personas, appel, reference, noter, reinitialiser, reinitialiserReference, lister } = contexte;
  const ids = Object.keys(modele.imports ?? {});
  if (!ids.length) return;
  const fuseau = modele.app?.locale?.timezone ?? 'UTC';
  const u = modele.app?.auth?.user ?? null;
  const loginDe = (p) => p.login ?? p.id;
  const droits = new Map(personas.map((p) => [p.id, new Map(ids.map((id) => [id, droitDeReprise(modele, p.module, id)]))]));
  const droitDe = (p, id) => droits.get(p.id).get(id);
  const workflowDe = (ref) => (modele.workflows ?? []).find((w) => w.entity === ref) ?? null;

  // ---------------------------------------------------------------- droits, fenêtre ouverte
  await reinitialiser();
  for (const p of personas) {
    const citees = ids.filter((id) => droitDe(p, id).cite);
    const liste = await appel('GET', '/api/imports', { persona: p.id });
    const servies = (liste.corps?.items ?? []).map((x) => x.id).sort();
    noter(`${p.id} : GET /api/imports rend les reprises que citent ses rôles (${citees.join(', ') || 'aucune'}), fenêtre ouverte à l'essai`,
      liste.status === 200 && JSON.stringify(servies) === JSON.stringify([...citees].sort()) && liste.corps?.window?.open === true,
      `${dire(liste)} ; servies : ${servies.join(', ') || 'aucune'} ; fenêtre : ${JSON.stringify(liste.corps?.window ?? null)}`);
    for (const id of ids) {
      const d = droitDe(p, id);
      const r = await appel('POST', `${base(id)}/check`, { persona: p.id });
      noter(d.refus
        ? `${p.id} : le contrôle à blanc de « ${id} » est refusé (403 ${d.refus}${d.membre ? `, ${d.membre}` : ''})`
        : `${p.id} : le contrôle à blanc de « ${id} » passe les droits et la fenêtre, et bute sur le corps sans fichier (400)`,
      d.refus ? r.status === 403 && r.corps?.code === d.refus : r.status === 400, dire(r));
      const runs = await appel('GET', `${base(id)}/runs`, { persona: p.id });
      noter(`${p.id} : le journal des lots de « ${id} » est ${d.cite ? 'lisible (200)' : 'refusé (403)'}`, d.cite ? runs.status === 200 : runs.status === 403, dire(runs));
    }
  }

  // ---------------------------------------------------------------- fenêtre fermée par l'exploitant (importClosed)
  await reinitialiser({ importClosed: true });
  for (const p of personas) {
    const citees = ids.filter((id) => droitDe(p, id).cite);
    if (!citees.length) continue;
    const liste = await appel('GET', '/api/imports', { persona: p.id });
    noter(`${p.id} : fenêtre fermée, GET /api/imports le dit (window.open faux)`, liste.status === 200 && liste.corps?.window?.open === false, `${dire(liste)} ; fenêtre : ${JSON.stringify(liste.corps?.window ?? null)}`);
    for (const id of citees) {
      const d = droitDe(p, id);
      const r = await appel('POST', `${base(id)}/check`, { persona: p.id });
      noter(`${p.id} : fenêtre fermée, le contrôle à blanc de « ${id} » est refusé (${d.refus ? `403 ${d.refus}, les droits d'abord` : '409 import-closed'})`,
        d.refus ? r.status === 403 && r.corps?.code === d.refus : r.status === 409 && r.corps?.code === 'import-closed', dire(r));
      const runs = await appel('GET', `${base(id)}/runs`, { persona: p.id });
      noter(`${p.id} : fenêtre fermée, le journal des lots de « ${id} » reste lisible (200)`, runs.status === 200, dire(runs));
    }
  }
  await reinitialiser();

  // ---------------------------------------------------------------- OpenAPI et métadonnées de la session
  const entitesVisees = [...new Set(ids.map((id) => modele.imports[id].entity))];
  for (const p of personas) {
    const permise = ids.some((id) => droitDe(p, id).cite);
    const doc = await appel('GET', '/api/openapi.json', { persona: p.id });
    const chemins = Object.keys(doc.corps?.paths ?? {}).filter((c) => c.startsWith('/api/imports'));
    const schemas = SCHEMAS.filter((s) => doc.corps?.components?.schemas?.[s]);
    noter(permise
      ? `${p.id}, à qui une reprise est permise : l'OpenAPI décrit les chemins /api/imports… et les schémas ${SCHEMAS.join(', ')}`
      : `${p.id}, sans reprise permise : l'OpenAPI ne décrit ni chemin /api/imports… ni schéma de reprise`,
    doc.status === 200 && (permise ? CHEMINS.every((c) => chemins.includes(c)) && schemas.length === SCHEMAS.length : !chemins.length && !schemas.length),
    `${dire(doc)} ; chemins : ${chemins.join(', ') || 'aucun'} ; schémas : ${schemas.join(', ') || 'aucun'}`);
    for (const ref of entitesVisees) {
      const lu = doc.corps?.components?.schemas?.[ref.replace(':', '.')];
      if (!lu) continue;
      noter(`${p.id} : le schéma de lecture de ${ref}, entité visée par une reprise, porte la marque _import`, Boolean(lu.properties?._import), `propriétés : ${Object.keys(lu.properties ?? {}).filter((k) => k.startsWith('_')).join(', ')}`);
    }
    const session = await appel('GET', '/api/meta/session', { persona: p.id });
    noter(`${p.id} : /api/meta/session ${permise ? 'annonce imports: true' : 'n\'annonce pas imports'}`, session.status === 200 && (permise ? session.corps?.imports === true : !session.corps?.imports), `imports : ${JSON.stringify(session.corps?.imports)}`);
  }

  // ---------------------------------------------------------------- parcours
  const parcours = parcoursDeReprise(modele, essai);
  const fichierDe = (citation, plus = null) => {
    const octets = ressources?.get(citation.resource)?.octets;
    if (!octets) return null;
    return { name: citation.name, mediaType: citation.mediaType, octets: plus ? Buffer.concat([Buffer.from(octets), Buffer.from(plus)]) : octets };
  };
  /** Toutes les lignes d'un lot (GET …/runs/{lot}?outcome=all, paginé). */
  const lignesDuLot = async (t, id, lot, persona) => {
    const lignes = [];
    for (let page = 1; page <= 60; page += 1) {
      const r = await t('GET', `${base(id)}/runs/${lot}`, { persona, requete: { outcome: 'all', page, size: TAILLE } });
      if (r.status !== 200) return null;
      lignes.push(...(r.corps.items ?? []));
      if (lignes.length >= (r.corps.total ?? 0) || !(r.corps.items ?? []).length) break;
    }
    return lignes;
  };
  /** Contrôle à blanc ou application, lot et lignes relus : { r, lot, lignes }. */
  const controler = async (t, id, fichier, persona) => {
    const r = await t('POST', `${base(id)}/check`, { persona, fichier });
    const lot = r.status === 201 ? r.corps : null;
    return { r, lot, lignes: lot ? await lignesDuLot(t, id, lot.id, persona) : null };
  };
  const appliquer = async (t, id, lotId, fichier, persona) => {
    const r = await t('POST', `${base(id)}/runs/${lotId}/apply`, { persona, fichier });
    const lot = r.status === 200 ? r.corps : r.status === 422 ? r.corps?.run ?? null : null;
    return { r, lot, lignes: lot && r.status === 200 ? await lignesDuLot(t, id, lot.id, persona) : lot?.items ?? null };
  };
  /** Compare une réponse de la cible à celle de l'oracle (statut, code, compte rendu). */
  const comparer = (quoi, cible, oracle) => {
    if (!oracle) return;
    const forme = (x) => ({ status: x.r.status, code: x.r.status >= 400 ? x.r.corps?.code ?? null : null, ...(x.lot ? { lot: resumeDuLot(x.lot, x.lignes) } : {}) });
    const ecart = premierEcart(forme(oracle), forme(cible));
    noter(`${quoi} : même réponse et même compte rendu que l'exécution de référence`, !ecart, ecart);
  };
  const etat = async (persona, ref) => {
    const items = await lister(persona, ref);
    return items ? JSON.stringify(items.map((x) => [x.id, x._version ?? null]).sort()) : null;
  };
  const avecAppels = Object.keys(modele.services ?? {}).length > 0;
  const journaux = ['evenements', 'notifications', ...(avecAppels ? ['appels'] : [])];
  const totaux = async () => {
    const t = {};
    for (const j of journaux) t[j] = (await appel('GET', `/api/essai/${j}`, { requete: { depuis: 0 } })).corps?.total ?? null;
    return t;
  };
  const nouveaux = async (avant) => {
    const n = {};
    for (const j of journaux) {
      const r = await appel('GET', `/api/essai/${j}`, { requete: { depuis: avant[j] ?? 0 } });
      if (r.corps?.items?.length) n[j] = r.corps.items.length;
    }
    return n;
  };
  const observer = async (t, ref, id, extra = {}) => (await t('POST', '/api/essai/observer', { corps: { entity: ref, id, ...extra } })).corps ?? {};
  const fiche = async (t, ref, id, persona) => t('GET', `${cheminDe(ref)}/${id}`, { persona });

  /**
   * Une transition annoncée à un persona sur l'enregistrement (la première qui se joue, valeurs exigées remplies
   * d'office), puis la même, par le même persona, sur l'enregistrement correspondant de l'oracle : { persona, transition }.
   */
  async function agir(ref, id, idOracle) {
    const w = workflowDe(ref);
    if (!w) return null;
    const e = modele.entities[ref];
    for (const p of personas) {
      const x = await fiche(appel, ref, id, p.id);
      for (const tid of x.status === 200 ? x.corps._allowed?.transitions ?? [] : []) {
        const t = w.transitions.find((tt) => tt.id === tid);
        if (!t) continue;
        const valeurs = await valeursExigees(modele, e, t, p, lister);
        if (valeurs === null) continue;
        const corps = { _version: x.corps._version, ...(Object.keys(valeurs).length ? { values: valeurs } : {}) };
        const r = await appel('POST', `${cheminDe(ref)}/${id}/transitions/${tid}`, { persona: p.id, corps });
        if (r.status < 200 || r.status >= 300) continue;
        if (reference && idOracle) {
          const y = await fiche(reference, ref, idOracle, p.id);
          const v = await valeursExigees(modele, e, t, p, (q, cible) => lister(q, cible, reference));
          await reference('POST', `${cheminDe(ref)}/${idOracle}/transitions/${tid}`, { persona: p.id, corps: { _version: y.corps?._version, ...(v && Object.keys(v).length ? { values: v } : {}) } });
        }
        return { persona: p, transition: tid };
      }
    }
    return null;
  }

  /** Lignes de la feuille principale munies d'un enregistrement, par numéro de ligne. */
  const parLigne = (lignes) => new Map((lignes ?? []).filter((l) => !l.sheet && l.record).map((l) => [l.line, l]));

  /** L'état ouvre-t-il un circuit (départ d'une transition à approbation du workflow) ? */
  const attendUneApprobation = (w, etat) => w.transitions.some((t) => t.approval && (t.from ?? []).includes(etat));
  /** Entrée d'historique comparée entre deux moteurs : sans identifiant, instant ni lot. */
  const entreeComparable = (x) => {
    if (!x || typeof x !== 'object') return x ?? null;
    const { id: _i, at: _a, run: _r, ...reste } = x;
    return reste;
  };

  /** Contrôles d'un lot appliqué sur chaque enregistrement qu'il a écrit (marque, audit, historique, état, circuit, valeurs). */
  async function apresApplication({ id, nom, op, app, ora }) {
    const r = modele.imports[id];
    const ref = r.entity;
    const w = workflowDe(ref);
    const oracleParLigne = ora ? parLigne(ora.lignes) : new Map();
    const admis = w && r.states?.[w.stateField] ? r.states[w.stateField] : null;
    const auteur = r.openCircuits?.author ?? null;
    const audite = Boolean(modele.entities[ref]?.behaviors?.audit);
    for (const l of app.lignes.filter((x) => !x.sheet && x.record && ['created', 'updated'].includes(x.outcome))) {
      const quoi = `« ${id} », ${nom}, ligne ${l.line} (${l.outcome === 'created' ? 'créée' : 'modifiée'})`;
      const f = await fiche(appel, ref, l.record, op.id);
      if (f.status !== 200) {
        noter(`${quoi} : l'enregistrement écrit se lit par l'opérateur`, false, dire(f));
        continue;
      }
      const marque = f.corps._import;
      noter(`${quoi} : la fiche porte la marque _import de ce lot (reprise, lot, issue, personne)`,
        marque && marque.import === id && marque.run === app.lot.id && marque.outcome === l.outcome && marque.by?.login === loginDe(op),
        `_import : ${JSON.stringify(marque ?? null)}`);
      // _audit à l'opérateur et à l'instant de la reprise, exigé du modèle (entité auditée), non de la réponse.
      if (audite) {
        const a = f.corps._audit;
        const [qui, quand] = l.outcome === 'created' ? ['createdBy', 'createdAt'] : ['updatedBy', 'updatedAt'];
        const ecart = a ? Math.abs(Date.parse(a[quand]) - Date.parse(app.lot.appliedAt)) : NaN;
        noter(l.outcome === 'created'
          ? `${quoi} : _audit n'est pas falsifié, créé par l'opérateur à l'instant de la reprise`
          : `${quoi} : _audit dit la modification par l'opérateur à l'instant de la reprise`,
        Boolean(a) && a[qui]?.login === loginDe(op) && ecart <= ECART_MAX_DE_L_AUDIT,
        a ? `${qui} : ${JSON.stringify(a[qui] ?? null)}, ${quand} : ${a[quand]}, lot appliqué : ${app.lot.appliedAt}` : 'la fiche d\'une entité auditée ne porte pas _audit');
      }
      const vu = await observer(appel, ref, l.record, { paths: [...(w ? [w.stateField] : []), ...(auteur && u ? [`${auteur}.${u.login}`] : [])], history: Boolean(w) });
      const etatEcrit = w ? vu.values?.[w.stateField] : undefined;
      if (w && l.outcome === 'created') {
        const h = vu.history ?? [];
        const x = h[0];
        noter(`${quoi} : l'historique s'ouvre par une entrée created de source import, au nom de l'opérateur, du lot, avec l'état écrit, et ne compte aucune transition`,
          x?.kind === 'created' && x?.source === 'import' && x?.import === id && x?.by?.login === loginDe(op) && x?.run === app.lot.id && x?.to === etatEcrit
          && !h.some((y) => y.kind === 'transition'),
          `historique : ${h.map((y) => `${y.kind}${y.source ? `/${y.source}` : ''}${y.transition ? ` ${y.transition}` : ''}`).join(', ') || 'vide'} ; première entrée : ${JSON.stringify(x ?? null)}`);
      }
      if (admis) {
        noter(`${quoi} : l'état écrit sans transition est un état admis (${admis.join(', ')})`, admis.includes(etatEcrit), `état : ${JSON.stringify(etatEcrit)}`);
      }
      if (w) {
        const attendus = vu.awaiting ?? [];
        if (!auteur) noter(`${quoi} : sans openCircuits, aucun circuit n'est ouvert`, !attendus.length, `en attente de : ${attendus.join(', ')}`);
        else if (!attendUneApprobation(w, etatEcrit)) {
          noter(`${quoi} : dans l'état ${JSON.stringify(etatEcrit)}, qui n'attend aucune approbation, aucun circuit n'est ouvert`, !attendus.length, `en attente de : ${attendus.join(', ')}`);
        } else if (u) {
          const login = vu.values?.[`${auteur}.${u.login}`];
          noter(`${quoi} : un circuit est ouvert (openCircuits), et l'auteur déclaré du circuit (${auteur}) n'est pas parmi les approbateurs attendus`,
            attendus.length > 0 && (!login || !attendus.includes(login)), `auteur : ${login}, en attente de : ${attendus.join(', ') || 'personne'}`);
        }
      }
      const o = oracleParLigne.get(l.line);
      if (ora && o) {
        const [fo, vo] = [await fiche(reference, ref, o.record, op.id), await observer(reference, ref, o.record, { history: Boolean(w) && l.outcome === 'created' })];
        const vc = await observer(appel, ref, l.record);
        const ecart = premierEcart(ficheComparable(fo.corps), ficheComparable(f.corps), 'fiche') ?? premierEcart([...(vo.awaiting ?? [])].sort(), [...(vc.awaiting ?? [])].sort(), 'en attente de');
        noter(`${quoi} : valeurs, lignes et approbateurs attendus égaux à ceux de l'exécution de référence`, !ecart, ecart);
        if (w && l.outcome === 'created') {
          const ecartH = premierEcart(entreeComparable(vo.history?.[0]), entreeComparable(vu.history?.[0]), 'entrée de reprise');
          noter(`${quoi} : l'entrée d'historique de la reprise est celle de l'exécution de référence (hors identifiant, instant et lot)`, !ecartH, ecartH);
        }
      }
    }
  }

  /**
   * Joue une étape (un fichier) d'un parcours : contrôle à blanc, puis application s'il n'a aucun refus, avec les
   * contrôles de chaque issue ; leger : seulement contrôle et application, sans noter (préparation d'une variante).
   * Un fichier refusé comme lot (422 et le code de l'erreur de lot, sans lot) est une issue admise quand l'étape attend
   * un refus : rien n'est écrit, et le code est celui que l'étape attend, quand il tient au fichier (non à la personne
   * ni à la fenêtre).
   * Rend { applique, app, ora } (dernier lot appliqué de l'étape).
   */
  async function jouerEtape({ id, fichier: citation, refus = null }, op, { leger = false } = {}) {
    const r = modele.imports[id];
    const fichier = fichierDe(citation);
    if (!fichier) {
      if (!leger) noter(`« ${id} » : le fichier d'import d'essai ${citation.name} est transmis à la famille`, false, 'ressource absente');
      return { applique: false };
    }
    const quoi = `« ${id} », ${citation.name}`;
    const avant = await etat(op, r.entity);
    const journal = await totaux();
    const app = await controler(appel, id, fichier, op.id);
    const ora = reference ? await controler(reference, id, fichier, op.id) : null;
    if (leger) {
      if (!app.lot || app.lot.counts?.rejected) return { applique: false };
      const a = await appliquer(appel, id, app.lot.id, fichier, op.id);
      if (ora?.lot) await appliquer(reference, id, ora.lot.id, fichier, op.id);
      return { applique: a.r.status === 200 };
    }
    if (app.r.status === 422 && !app.r.corps?.run) {
      const code = app.r.corps?.code ?? null;
      const attendu = refus && !REFUS_DE_SESSION.has(refus) ? refus : null;
      const ecrits = await nouveaux(journal);
      noter(`${quoi} : le fichier est refusé comme lot (422 ${attendu ?? code}), rien n'est écrit`,
        refus !== null && (!attendu || code === attendu) && (await etat(op, r.entity)) === avant && !Object.keys(ecrits).length, `${dire(app.r)} ; nouveaux : ${JSON.stringify(ecrits)}`);
      comparer(`${quoi}, contrôle à blanc`, app, ora);
      return { applique: false };
    }
    noter(`${quoi} : le contrôle à blanc rend le lot contrôlé (201)`, app.r.status === 201 && app.lot?.status === 'checked' && Array.isArray(app.lignes), dire(app.r));
    comparer(`${quoi}, contrôle à blanc`, app, ora);
    if (!app.lot) return { applique: false };
    const ecritsAuControle = await nouveaux(journal);
    noter(`${quoi} : le contrôle à blanc n'écrit rien (enregistrements et versions, événements, notifications${avecAppels ? ', appels' : ''})`,
      (await etat(op, r.entity)) === avant && !Object.keys(ecritsAuControle).length, `nouveaux : ${JSON.stringify(ecritsAuControle)}`);

    if (app.lot.counts?.rejected > 0) {
      const a = await appliquer(appel, id, app.lot.id, fichier, op.id);
      const o = ora?.lot ? await appliquer(reference, id, ora.lot.id, fichier, op.id) : null;
      noter(`${quoi} : un lot contrôlé avec ${app.lot.counts.rejected} refus ne s'applique pas (409 import-has-rejections), rien n'est écrit`,
        a.r.status === 409 && a.r.corps?.code === 'import-has-rejections' && (await etat(op, r.entity)) === avant, dire(a.r));
      if (o) comparer(`${quoi}, application d'un lot avec refus`, a, o);
      return { applique: false };
    }

    const change = await appel('POST', `${base(id)}/runs/${app.lot.id}/apply`, { persona: op.id, fichier: fichierDe(citation, '\n') });
    noter(`${quoi} : un autre fichier que celui du contrôle est refusé (409 import-file-changed), rien n'est écrit`,
      change.status === 409 && change.corps?.code === 'import-file-changed' && (await etat(op, r.entity)) === avant, dire(change));
    const avantApplication = await totaux();
    const a = await appliquer(appel, id, app.lot.id, fichier, op.id);
    const o = ora?.lot ? await appliquer(reference, id, ora.lot.id, fichier, op.id) : null;
    noter(`${quoi} : le lot contrôlé sans refus s'applique (200, applied)`, a.r.status === 200 && a.lot?.status === 'applied' && Array.isArray(a.lignes), dire(a.r));
    comparer(`${quoi}, application`, a, o);
    if (a.r.status !== 200 || !a.lignes) return { applique: false };
    const effets = await nouveaux(avantApplication);
    noter(`${quoi} : l'application n'a aucun effet (aucun événement, aucune notification${avecAppels ? ', aucun appel sortant' : ''})`, !Object.keys(effets).length, `nouveaux : ${JSON.stringify(effets)}`);
    const encore = await appel('POST', `${base(id)}/runs/${app.lot.id}/apply`, { persona: op.id, fichier });
    noter(`${quoi} : un lot déjà appliqué ne s'applique pas deux fois (409 import-applied)`, encore.status === 409 && encore.corps?.code === 'import-applied', dire(encore));
    await apresApplication({ id, nom: citation.name, op, app: a, ora: o });

    // Second passage du même fichier : tout inchangé, versions inchangées.
    const apres = await etat(op, r.entity);
    const second = await controler(appel, id, fichier, op.id);
    const secondOracle = reference ? await controler(reference, id, fichier, op.id) : null;
    const c = second.lot?.counts ?? {};
    noter(`${quoi} : au second passage, le contrôle à blanc ne trouve rien à créer ni à modifier`, second.r.status === 201 && c.created === 0 && c.updated === 0 && c.rejected === 0 && c.unchanged > 0, `${dire(second.r)} ; comptes : ${JSON.stringify(second.lot?.counts ?? null)}`);
    if (second.lot && !c.rejected) {
      const s = await appliquer(appel, id, second.lot.id, fichier, op.id);
      if (secondOracle?.lot) await appliquer(reference, id, secondOracle.lot.id, fichier, op.id);
      noter(`${quoi} : le second passage appliqué ne change rien (versions inchangées)`, s.r.status === 200 && (await etat(op, r.entity)) === apres, dire(s.r));
    }
    return { applique: true, app: a, ora: o };
  }

  /** Un persona qui a toutes les reprises d'un parcours permises (le premier du jeu d'essai). */
  const operateur = (etapes) => personas.find((p) => etapes.every((x) => droitDe(p, x.id).permise)) ?? null;

  /** Attributs numérotés repris par une reprise : [{ a, id }]. */
  const numerotes = (etapes) => {
    const liste = [];
    for (const a of attributsNumerotes(modele)) {
      const id = etapes.map((x) => x.id).find((x) => modele.imports[x].entity === a.ref && Object.values(modele.imports[x].columns).some((c) => c.member === a.nom));
      if (id) liste.push({ a, id });
    }
    return liste;
  };
  const horloge = async () => Date.parse((await appel('GET', '/api/essai/horloge', {})).corps?.instant ?? '');
  /** Plus grand rang lu dans les valeurs de l'attribut, pour la période de l'horloge. */
  const plusGrandRang = async (op, a, periode) => {
    let n = 0;
    for (const x of (await lister(op, a.ref)) ?? []) {
      const lu = relireNumero(a.format, (await observer(appel, a.ref, x.id, { paths: [a.nom] })).values?.[a.nom]);
      if (lu && lu.periode === periode) n = Math.max(n, lu.n);
    }
    return n;
  };
  const controlerCompteur = async (op, a, quand) => {
    const instant = await horloge();
    if (Number.isNaN(instant)) return;
    const periode = periodeDe(a.format, instant, fuseau);
    const attendu = rendreNumero(a.format, periode, (await plusGrandRang(op, a, periode)) + 1);
    const preparee = preparerAttribution(contexte, a);
    const attribution = preparee ? await preparee.attribuer() : null;
    if (!attribution) return;
    noter(`${a.ref}.${a.nom} : ${quand}, l'attribution suivante rend « ${attendu} »`, attribution.valeur === attendu, `valeur attribuée : ${JSON.stringify(attribution.valeur)}`);
  };

  const blancsVus = new Set(); // attribut numéroté et fichier déjà contrôlés à blanc avant une attribution
  for (const { scenario, etapes } of parcours) {
    const op = operateur(etapes);
    if (!op) continue;
    const nom = `parcours de ${scenario}`;
    const numeros = numerotes(etapes);

    // Un contrôle à blanc n'avance aucun compteur : contrôles seuls, puis une attribution (une fois par fichier).
    const nouveauxBlancs = numeros.flatMap(({ a }) => etapes.map((x) => `${a.ref}.${a.nom}|${x.fichier.resource}`)).filter((k) => !blancsVus.has(k));
    if (nouveauxBlancs.length) {
      for (const k of nouveauxBlancs) blancsVus.add(k);
      await reinitialiser();
      for (const x of etapes) {
        const f = fichierDe(x.fichier);
        if (f) await appel('POST', `${base(x.id)}/check`, { persona: op.id, fichier: f });
      }
      for (const { a } of numeros) await controlerCompteur(op, a, `après les seuls contrôles à blanc du ${nom} (aucun compteur avancé)`);
    }

    await reinitialiser();
    if (reference) await reinitialiserReference();
    let dernier = null;
    for (const x of etapes) {
      const joue = await jouerEtape(x, op);
      if (joue.applique) dernier = { ...x, ...joue };
    }

    // Enregistrement repris puis modifié dans l'application : refusé au fichier suivant.
    const r = dernier ? modele.imports[dernier.id] : null;
    const w = r ? workflowDe(r.entity) : null;
    if (r && w && r.states?.[w.stateField]) {
      const membres = [...new Set([...Object.values(r.columns).map((c) => c.member), ...Object.keys(r.constants ?? {})])];
      const oracleParLigne = dernier.ora ? parLigne(dernier.ora.lignes) : new Map();
      for (const l of parLigne(dernier.app.lignes).values()) {
        const avant = (await observer(appel, r.entity, l.record, { paths: membres })).values;
        const acte = await agir(r.entity, l.record, oracleParLigne.get(l.line)?.record);
        if (!acte) continue;
        const apres = (await observer(appel, r.entity, l.record, { paths: membres })).values;
        const change = JSON.stringify(avant) !== JSON.stringify(apres);
        const app = await controler(appel, dernier.id, fichierDe(dernier.fichier), op.id);
        const ora = reference ? await controler(reference, dernier.id, fichierDe(dernier.fichier), op.id) : null;
        const ligne = (app.lignes ?? []).find((y) => !y.sheet && y.line === l.line);
        const code = r.onExisting === 'update' ? 'modifie-depuis' : 'existe';
        const quoi = `« ${dernier.id} », ${dernier.fichier.name}, ligne ${l.line} reprise puis ${acte.transition} par ${acte.persona.id}`;
        noter(change
          ? `${quoi} : le même fichier repris de nouveau refuse la ligne (${code})`
          : `${quoi} : sans changement des membres repris, le même fichier la dit inchangée`,
        change ? ligne?.outcome === 'rejected' && (ligne.errors ?? []).some((x) => x.code === code) : ligne?.outcome === 'unchanged',
        `ligne : ${JSON.stringify(ligne ?? null)}`);
        comparer(`${quoi}, contrôle à blanc`, app, ora);
        break;
      }
    }
    // Compteur porté au plus grand rang repris.
    for (const { a } of numeros) if (dernier) await controlerCompteur(op, a, `après le ${nom}`);

    // Tout ou rien : un fichier qui corrige un fichier déjà repris, contrôlé, puis rejugé avec un refus à l'application.
    for (let j = 1; j < etapes.length; j += 1) {
      const x = etapes[j];
      if (modele.imports[x.id].onExisting !== 'update' || !etapes.slice(0, j).some((y) => y.id === x.id)) continue;
      await reinitialiser();
      if (reference) await reinitialiserReference();
      for (const y of etapes.slice(0, j)) await jouerEtape(y, op, { leger: true });
      const fichier = fichierDe(x.fichier);
      const lot0 = await controler(appel, x.id, fichier, op.id);
      const lot0Oracle = reference ? await controler(reference, x.id, fichier, op.id) : null;
      // La variante agit sur une ligne corrigée : un lot qui ne fait que créer ne la joue pas (le changement concurrent
      // d'une valeur unique reste aux tests des moteurs).
      if (!lot0.lot || lot0.lot.counts?.rejected || !lot0.lot.counts?.updated) continue;
      const oracleParLigne = lot0Oracle ? parLigne(lot0Oracle.lignes) : new Map();
      const corrigees = (lot0.lignes ?? []).filter((l) => !l.sheet && l.record && l.outcome === 'updated');
      const ref = modele.imports[x.id].entity;
      let acte = null;
      let ligne = null;
      for (const l of corrigees) {
        acte = await agir(ref, l.record, oracleParLigne.get(l.line)?.record);
        if (acte) { ligne = l; break; }
      }
      if (!acte) continue;
      const quoi = `« ${x.id} », ${x.fichier.name} après ${etapes.slice(0, j).map((y) => y.fichier.name).join(', ')}`;
      const recontrole = await controler(appel, x.id, fichier, op.id);
      const recontroleOracle = reference ? await controler(reference, x.id, fichier, op.id) : null;
      const rejugee = (recontrole.lignes ?? []).find((y) => !y.sheet && y.line === ligne.line);
      noter(`${quoi} : la ligne ${ligne.line}, reprise puis ${acte.transition} par ${acte.persona.id} dans l'application, ne se corrige plus par le fichier (modifie-depuis)`,
        rejugee?.outcome === 'rejected' && (rejugee.errors ?? []).some((y) => y.code === 'modifie-depuis'), `ligne : ${JSON.stringify(rejugee ?? null)}`);
      comparer(`${quoi}, contrôle après une transition`, recontrole, recontroleOracle);
      const avant = await etat(op, ref);
      const a = await appliquer(appel, x.id, lot0.lot.id, fichier, op.id);
      const o = lot0Oracle?.lot ? await appliquer(reference, x.id, lot0Oracle.lot.id, fichier, op.id) : null;
      noter(`${quoi} : le lot contrôlé avant la transition, rejugé à l'application avec un refus, rend 422 import-rejected et n'écrit rien, ni ses ${lot0.lot.counts.created} création(s) ni ses autres modifications`,
        a.r.status === 422 && a.r.corps?.code === 'import-rejected' && a.lot?.counts?.rejected > 0 && (await etat(op, ref)) === avant, `${dire(a.r)} ; comptes : ${JSON.stringify(a.lot?.counts ?? null)}`);
      if (o) comparer(`${quoi}, application rejugée`, a, o);
    }
  }
  await reinitialiser();
  if (reference) await reinitialiserReference();
}
