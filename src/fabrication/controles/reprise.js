// Famille « reprise » (docs/conception-reprise.md, section 12 ; docs/execution.md, « Reprise de données ») : chaque
// reprise du modèle, jouée en boîte noire sur les fichiers d'import d'essai que citent les scénarios (ceux tenus à
// l'écart compris : la chaîne n'est pas l'assistant). Aucun rang ne vérifie un fichier réel.
//  - droits : qui n'a aucune rubrique imports qui la cite est refusé (403) au contrôle comme au journal, et ne voit ni
//    la reprise dans GET /api/imports ni ses chemins dans son OpenAPI ; qui l'a la voit, et ses chemins avec ;
//  - fenêtre fermée (importClosed) : contrôle refusé (409 import-closed), journal encore lisible ;
//  - le contrôle à blanc n'écrit rien : deux contrôles du même fichier rendent le même compte rendu, et les
//    enregistrements de l'entité visée, vus par qui la lit, ne changent pas ;
//  - compte rendu égal à celui de la référence (avec un oracle) : comptes, issue de chaque ligne, codes, colonnes et
//    chemins des erreurs, colonnes ignorées, exemptions ;
//  - application refusée sur un lot qui a des refus (import-has-rejections), sur un autre fichier (import-file-changed),
//    sur un autre plan (import-plan-changed), par un autre opérateur (import-not-yours) ;
//  - après l'application d'un lot sans refus : aucun événement, aucune notification, aucun appel sortant ; marque
//    _import et entrée d'historique de source import sur chaque enregistrement créé ; valeurs des membres repris égales
//    à celles de la référence (avec un oracle, par POST /api/essai/observer) ; un second passage du même fichier rend
//    tout inchangé, et le lot appliqué ne s'applique pas deux fois (import-applied).
// Les attendus se déduisent du modèle (rubriques imports des rôles, membres repris) et du jeu d'essai, jamais du moteur
// de référence, sauf la comparaison des comptes rendus et des valeurs, qui ne se joue qu'avec un oracle (comme la
// famille « reference »).
import { cheminDe, dire, droitsSur, sansIdentifiants, premierEcart } from './contexte.js';
import { lireFichier } from '../../tableur/index.js';

const cheminDeReprise = (ref) => `/api/imports/${ref.replace(':', '/')}`;

/** Fichiers d'import d'essai que citent les étapes import des scénarios, par reprise : Map(ref → [{ resource, name, mediaType }]). */
export function fichiersDEssaiParReprise(modele, essai) {
  const par = new Map();
  for (const s of essai.scenarios ?? []) {
    for (const e of s.steps ?? []) {
      if (!e.import || !e.file?.resource) continue;
      const ref = e.import.includes(':') ? e.import : `${s.module}:${e.import}`;
      if (!modele.imports?.[ref]) continue;
      const liste = par.get(ref) ?? [];
      if (!liste.some((f) => f.resource === e.file.resource)) liste.push({ resource: e.file.resource, name: e.file.name, mediaType: e.file.mediaType ?? 'text/csv' });
      par.set(ref, liste);
    }
  }
  return par;
}

/** Personas dont un rôle de module (valant au départ du jeu d'essai) cite la reprise dans sa rubrique imports. */
export const autorisesA = (modele, personas, ref) => personas.filter((p) => p.module.some((r) => (modele.moduleRoles[r]?.imports ?? []).includes(ref)));

/** Membres que la reprise remplit (colonnes, valeurs fixes, états), sans doublon. */
function membresRemplis(reprise) {
  const noms = new Set();
  for (const c of Object.values(reprise.columns ?? {})) if (c.member) noms.add(c.member);
  for (const n of Object.keys(reprise.constants ?? {})) noms.add(n);
  for (const n of Object.keys(reprise.states ?? {})) noms.add(n);
  return [...noms];
}

/**
 * Valeurs de cellule d'un fichier d'essai qu'aucun message ne doit citer (décision 9 de la section 0) : les textes
 * d'au moins quatre caractères qui ne paraissent nulle part dans le modèle résolu (un libellé, un en-tête déclaré ou
 * une valeur de la table values peut légitimement figurer dans un message).
 */
function valeursSensibles(octets, reprise, texteDuModele) {
  let lu;
  try {
    lu = lireFichier(octets, reprise.source);
  } catch {
    return [];
  }
  const vues = new Set();
  const visiter = (v) => {
    if (typeof v === 'string') {
      const t = v.trim();
      if (t.length >= 4 && !texteDuModele.includes(t)) vues.add(t);
    } else if (v && typeof v === 'object') Object.values(v).forEach(visiter);
  };
  for (const l of lu.lignes) if (l.cellules) visiter(l.cellules);
  return [...vues];
}

/** Forme comparable d'une ligne du compte rendu : issue, erreurs et avertissements sans message ni enregistrement. */
const formeDeLigne = (l) => ({
  line: l.line,
  outcome: l.outcome,
  errors: (l.errors ?? []).map((e) => ({ column: e.column ?? null, path: e.path ?? null, code: e.code })),
  warnings: (l.warnings ?? []).map((e) => ({ column: e.column ?? null, path: e.path ?? null, code: e.code })),
});

export async function controlerReprise({ modele, essai, ressources, personas, appel, reference, noter, reinitialiser, reinitialiserReference, lister }) {
  const reprises = Object.entries(modele.imports ?? {});
  if (!reprises.length) return;
  const fichiers = fichiersDEssaiParReprise(modele, essai);
  const texteDuModele = JSON.stringify(modele);

  const depotDe = (f) => {
    const r = ressources?.get(f.resource);
    return r ? { name: f.name, contentType: f.mediaType, content: Buffer.from(r.octets).toString('base64') } : null;
  };
  const controler = (par, ref, persona, depot) => par('POST', `${cheminDeReprise(ref)}/check`, { persona: persona.id, corps: depot, multipart: true });
  const appliquer = (par, ref, persona, lot, depot, plan) => par('POST', `${cheminDeReprise(ref)}/runs/${lot}/apply`, { persona: persona.id, corps: { ...depot, plan }, multipart: true });
  /** Toutes les lignes d'un lot (outcome=all), page après page. */
  const lignes = async (par, ref, persona, lot) => {
    const items = [];
    for (let page = 1; page <= 60; page += 1) {
      const r = await par('GET', `${cheminDeReprise(ref)}/runs/${lot}`, { persona: persona.id, requete: { outcome: 'all', page, size: 200 } });
      if (r.status !== 200) return null;
      items.push(...(r.corps.items ?? []));
      if (items.length >= (r.corps.total ?? 0) || !(r.corps.items ?? []).length) break;
    }
    return items;
  };
  const journalDe = async (journal) => (await appel('GET', `/api/essai/${journal}`, { requete: {} })).corps?.total ?? 0;
  const resume = (corps) => ({ counts: corps.counts, ignoredColumns: corps.ignoredColumns ?? [], exemptions: (corps.exemptions ?? []).map((x) => ({ kind: x.kind, member: x.member ?? null, rule: x.rule ?? null })) });

  // Droits : liste, journal, contrôle et OpenAPI, pour chaque persona.
  await reinitialiser();
  const openapi = new Map();
  for (const p of personas) {
    const o = await appel('GET', '/api/openapi.json', { persona: p.id });
    openapi.set(p.id, o.status === 200 ? Object.keys(o.corps?.paths ?? {}) : null);
  }
  for (const [ref, reprise] of reprises) {
    const autorises = autorisesA(modele, personas, ref);
    const premier = fichiers.get(ref)?.[0] ?? null;
    const depot = premier ? depotDe(premier) : null;
    for (const p of personas) {
      const admis = autorises.includes(p);
      const liste = await appel('GET', '/api/imports', { persona: p.id });
      const vue = liste.status === 200 && (liste.corps.items ?? []).some((i) => i.id === ref);
      noter(`${p.label ?? p.id} ${admis ? 'voit' : 'ne voit pas'} la reprise « ${reprise.label} » dans GET /api/imports`, vue === admis, `statut ${dire(liste)}, reprise ${vue ? 'servie' : 'absente'}`);
      const chemins = openapi.get(p.id);
      const avecChemins = (chemins ?? []).some((c) => c.startsWith('/api/imports/'));
      if (chemins) {
        if (admis) noter(`OpenAPI de ${p.label ?? p.id} : chemins de reprise présents`, avecChemins, 'aucun chemin /api/imports/…');
        // Qui n'a aucune reprise permise ne voit aucun chemin de reprise.
        else if (!reprises.some(([r]) => autorisesA(modele, [p], r).length)) noter(`OpenAPI de ${p.label ?? p.id} : aucun chemin de reprise`, !avecChemins, 'chemins /api/imports/… servis');
      }
      if (!admis) {
        const runs = await appel('GET', `${cheminDeReprise(ref)}/runs`, { persona: p.id });
        noter(`${p.label ?? p.id} ne lit pas le journal de « ${reprise.label} » (403)`, runs.status === 403, `statut ${dire(runs)}`);
        if (depot) {
          const c = await controler(appel, ref, p, depot);
          noter(`${p.label ?? p.id} ne contrôle pas de fichier pour « ${reprise.label} » (403)`, c.status === 403, `statut ${dire(c)}`);
        }
      }
    }
  }

  // Fenêtre fermée : contrôle refusé, journal encore lisible.
  const fermee = await appel('POST', '/api/essai/reinitialiser', { corps: { importClosed: true } });
  if (fermee.status < 300) {
    for (const [ref, reprise] of reprises) {
      const p = autorisesA(modele, personas, ref)[0];
      const premier = fichiers.get(ref)?.[0];
      const depot = premier ? depotDe(premier) : null;
      if (!p || !depot) continue;
      const c = await controler(appel, ref, p, depot);
      noter(`Fenêtre fermée : le contrôle de « ${reprise.label} » est refusé (409 import-closed)`, c.status === 409 && c.corps?.code === 'import-closed', `statut ${dire(c)}`);
      const runs = await appel('GET', `${cheminDeReprise(ref)}/runs`, { persona: p.id });
      noter(`Fenêtre fermée : le journal de « ${reprise.label} » reste lisible`, runs.status === 200, `statut ${dire(runs)}`);
    }
  }

  // Contrôle, application et second passage, fichier par fichier, sur un jeu d'essai neuf.
  for (const [ref, reprise] of reprises) {
    const autorises = autorisesA(modele, personas, ref);
    const p = autorises[0];
    if (!p) continue;
    const autre = autorises.find((x) => x !== p) ?? null;
    const lecteur = personas.find((x) => droitsSur(modele, x.module, reprise.entity).length) ?? null;
    const remplis = membresRemplis(reprise);
    const liste = fichiers.get(ref) ?? [];
    for (const f of liste) {
      const depot = depotDe(f);
      if (!depot) {
        noter(`« ${f.name} » : fichier d'import d'essai fourni aux contrôles`, false, 'ressource absente');
        continue;
      }
      const titre = `« ${reprise.label} », ${f.name}`;
      await reinitialiser();
      const avant = lecteur ? await lister(lecteur, reprise.entity) : null;
      const c1 = await controler(appel, ref, p, depot);
      if (!noter(`${titre} : contrôle à blanc accepté (201)`, c1.status === 201, `statut ${dire(c1)}`)) continue;
      const c2 = await controler(appel, ref, p, depot);
      noter(`${titre} : deux contrôles à blanc rendent le même compte rendu (rien n'est écrit)`, c2.status === 201 && !premierEcart(resume(c1.corps), resume(c2.corps)), c2.status === 201 ? premierEcart(resume(c1.corps), resume(c2.corps)) : `statut ${dire(c2)}`);
      if (lecteur) {
        const apres = await lister(lecteur, reprise.entity);
        noter(`${titre} : le contrôle à blanc ne change pas les ${modele.entities[reprise.entity].label.plural.toLowerCase()}`, !premierEcart(sansIdentifiants(avant), sansIdentifiants(apres)), premierEcart(sansIdentifiants(avant), sansIdentifiants(apres)));
      }
      const lignesCible = await lignes(appel, ref, p, c1.corps.id);
      noter(`${titre} : le compte rendu se lit ligne par ligne (outcome=all)`, Array.isArray(lignesCible), 'lot illisible');
      // Aucun message du compte rendu ne cite une valeur de cellule du fichier.
      const sensibles = valeursSensibles(ressources.get(f.resource).octets, reprise, texteDuModele);
      const messages = (lignesCible ?? []).flatMap((l) => [...(l.errors ?? []), ...(l.warnings ?? [])]).map((e) => String(e.message ?? ''));
      const citee = sensibles.find((v) => messages.some((m) => m.includes(v)));
      noter(`${titre} : aucun message du compte rendu ne cite une valeur de cellule du fichier`, !citee, citee ? `un message cite une valeur du fichier (${citee.length} caractères)` : null);

      if (reference) {
        await reinitialiserReference();
        const o = await controler(reference, ref, p, depot);
        if (o.status === 201) {
          const lignesRef = await lignes(reference, ref, p, o.corps.id);
          const ecart = premierEcart({ ...resume(o.corps), lignes: (lignesRef ?? []).map(formeDeLigne) }, { ...resume(c1.corps), lignes: (lignesCible ?? []).map(formeDeLigne) });
          noter(`${titre} : compte rendu égal à celui de la référence (comptes, issues, codes, colonnes ignorées, exemptions)`, !ecart, ecart);
        }
      }

      const plan = c1.corps.plan?.sha256;
      const rejetes = c1.corps.counts?.rejected ?? 0;
      // Refus de l'application : autre fichier, autre plan, autre opérateur, lot qui a des refus.
      const autreFichier = liste.find((x) => x.resource !== f.resource);
      if (autreFichier && depotDe(autreFichier)) {
        const r = await appliquer(appel, ref, p, c1.corps.id, depotDe(autreFichier), plan);
        noter(`${titre} : appliquer le lot sur un autre fichier est refusé (import-file-changed)`, r.status === 409 && r.corps?.code === 'import-file-changed', `statut ${dire(r)}`);
      }
      if (autre) {
        const r = await appliquer(appel, ref, autre, c1.corps.id, depot, plan);
        noter(`${titre} : un autre opérateur ne peut pas appliquer le lot (import-not-yours)`, r.status >= 400 && r.corps?.code === 'import-not-yours', `statut ${dire(r)}`);
      }
      if (rejetes > 0) {
        const r = await appliquer(appel, ref, p, c1.corps.id, depot, plan);
        noter(`${titre} : un lot qui a des refus ne s'applique pas (import-has-rejections)`, r.status === 409 && r.corps?.code === 'import-has-rejections', `statut ${dire(r)}`);
        continue;
      }
      const fauxPlan = await appliquer(appel, ref, p, c1.corps.id, depot, '0'.repeat(64));
      noter(`${titre} : appliquer sur un autre plan que celui du contrôle est refusé (import-plan-changed)`, fauxPlan.status === 409 && fauxPlan.corps?.code === 'import-plan-changed', `statut ${dire(fauxPlan)}`);

      const reperes = { evenements: await journalDe('evenements'), notifications: await journalDe('notifications'), appels: await journalDe('appels') };
      const a = await appliquer(appel, ref, p, c1.corps.id, depot, plan);
      if (!noter(`${titre} : le lot sans refus s'applique (200, statut applied)`, a.status === 200 && a.corps?.status === 'applied', `statut ${dire(a)}`)) continue;
      for (const [journal, mot] of [['evenements', 'aucun événement'], ['notifications', 'aucune notification'], ['appels', 'aucun appel sortant']]) {
        const n = await journalDe(journal);
        noter(`${titre} : l'application n'émet ${mot}`, n === reperes[journal], `${n - reperes[journal]} de plus`);
      }
      const appliquees = (await lignes(appel, ref, p, a.corps.id)) ?? [];
      const crees = appliquees.filter((l) => l.outcome === 'created' && l.record);
      noter(`${titre} : chaque ligne créée cite son enregistrement dans le lot appliqué`, crees.length === (a.corps.counts?.created ?? 0), `${crees.length} sur ${a.corps.counts?.created ?? 0}`);
      // Historique : seulement pour une entité à cycle de vie (docs/execution.md, « Historique »).
      const aHistorique = (modele.workflows ?? []).some((w) => w.entity === reprise.entity);
      for (const l of crees.slice(0, 5)) {
        if (aHistorique) {
          const vu = await appel('POST', '/api/essai/observer', { corps: { entity: reprise.entity, id: l.record, paths: [], history: true } });
          const entree = (vu.corps?.history ?? []).find((h) => h.kind === 'created');
          noter(`${titre}, ligne ${l.line} : entrée d'historique de création de source import`, Boolean(entree) && entree.source === 'import', entree ? `source ${entree.source}` : 'aucune entrée de création');
        }
        if (lecteur) {
          const fiche = await appel('GET', `${cheminDe(reprise.entity)}/${l.record}`, { persona: p.id });
          if (fiche.status === 200) noter(`${titre}, ligne ${l.line} : marque _import sur la fiche`, fiche.corps?._import?.import === ref && fiche.corps._import.run === a.corps.id, `_import ${JSON.stringify(fiche.corps?._import ?? null)}`);
        }
      }

      if (reference) {
        // Mêmes valeurs que la référence, ligne par ligne (membres repris, par l'observation de l'essai).
        await reinitialiserReference();
        const o = await controler(reference, ref, p, depot);
        const oa = o.status === 201 ? await appliquer(reference, ref, p, o.corps.id, depot, o.corps.plan?.sha256) : null;
        if (oa?.status === 200) {
          const parLigne = new Map(((await lignes(reference, ref, p, oa.corps.id)) ?? []).filter((l) => l.record).map((l) => [l.line, l.record]));
          let ecart = null;
          for (const l of crees) {
            const idRef = parLigne.get(l.line);
            if (!idRef) { ecart = `ligne ${l.line} : sans enregistrement dans la référence`; break; }
            const x = await appel('POST', '/api/essai/observer', { corps: { entity: reprise.entity, id: l.record, paths: remplis } });
            const y = await reference('POST', '/api/essai/observer', { corps: { entity: reprise.entity, id: idRef, paths: remplis } });
            ecart = premierEcart(sansIdentifiants(y.corps?.values ?? {}), sansIdentifiants(x.corps?.values ?? {}), `ligne ${l.line}`);
            if (ecart) break;
          }
          noter(`${titre} : valeurs des membres repris égales à celles de la référence`, !ecart, ecart);
        }
      }

      const encore = await appliquer(appel, ref, p, c1.corps.id, depot, plan);
      noter(`${titre} : un lot appliqué ne s'applique pas deux fois (import-applied)`, encore.status === 409 && encore.corps?.code === 'import-applied', `statut ${dire(encore)}`);
      const second = await controler(appel, ref, p, depot);
      const n = c1.corps.counts?.created + c1.corps.counts?.updated + c1.corps.counts?.unchanged;
      noter(`${titre} : un second passage du même fichier rend tout inchangé`, second.status === 201 && second.corps.counts?.unchanged === n && (second.corps.counts?.created ?? 0) === 0 && (second.corps.counts?.updated ?? 0) === 0, second.status === 201 ? JSON.stringify(second.corps.counts) : `statut ${dire(second)}`);
    }
  }
  await reinitialiser();
  if (reference) await reinitialiserReference();
}
