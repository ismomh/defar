// Famille « agregats » : composants agrégés servis selon les droits, comptes cohérents avec les listes de
// même filtre, et cloisonnement (sans accès à une entité, pas d'agrégat non plus).
import { cheminDe, droitsSur, atteinteParComposition, composantsAgreges, requeteAgregat, dire } from './contexte.js';

/** Premiers membres cités par un composant agrégé (regroupements et mesures ; count n'en cite pas). */
const premiersMembres = (corps) => [...new Set([...[].concat(corps.group ?? []), ...[].concat(corps.measure)]
  .map((c) => c.replace(/^(day|month|year|countDistinct|sum|avg|min|max):/, ''))
  .filter((c) => c !== 'count')
  .map((c) => c.split('.')[0]))];

/**
 * Premier chemin d'un composant agrégé refusé au-delà de son premier membre, déduit du modèle : sur chaque
 * entité traversée, un membre lisible par chacun des rôles du persona qui y donnent accès, ou, sans rôle
 * sur elle, une relation ou l'attribut d'affichage (docs/contrat-api.md, « Agrégat », droits).
 */
function suiteIllisible(modele, roles, ref, corps) {
  const chemins = [...[].concat(corps.group ?? []), ...[].concat(corps.measure)]
    .map((c) => c.replace(/^(day|month|year|countDistinct|sum|avg|min|max):/, '')).filter((c) => c.includes('.'));
  for (const chemin of chemins) {
    const segments = chemin.split('.');
    let m = modele.entities[ref]?.members[segments[0]];
    for (let i = 1; i < segments.length && m?.kind === 'relation'; i++) {
      const e = modele.entities[m.target];
      const droits = droitsSur(modele, roles, m.target);
      m = e?.members[segments[i]];
      if (!m) break;
      const lisible = droits.length ? droits.every((d) => (d.attributes?.[segments[i]] ?? d.access) !== 'none') : m.kind === 'relation' || e.display === segments[i];
      if (!lisible) return segments.slice(0, i + 1).join('.');
    }
  }
  return null;
}

export async function controlerAgregats({ modele, personas, entites, appel, noter, reinitialiser }) {
  await reinitialiser();
  const ecrans = Object.entries(modele.screens ?? {}).map(([ref, e]) => ({ ref, ecran: e, agreges: composantsAgreges(e.content) })).filter((x) => x.agreges.length);
  for (const persona of personas) {
    const meta = ecrans.length ? await appel('GET', '/api/meta/app', { persona: persona.id }) : null;
    for (const { ref, ecran, agreges } of ecrans) {
      const servi = meta?.corps?.screens?.[ref];
      if (!servi) continue; // fonctionnalité hors de portée : rien à attendre
      const servis = composantsAgreges(servi.content);
      for (const [i, { nom, corps }] of agreges.entries()) {
        const entite = corps.entity ?? ecran.entity;
        const nomComposant = `${ref} › ${corps.id ?? `${nom} n° ${i + 1}`}`;
        const droits = droitsSur(modele, persona.module, entite);
        const parRoles = !Array.isArray(corps.roles) || corps.roles.some((r) => persona.module.includes(r));
        const illisible = premiersMembres(corps).find((m) => droits.some((d) => (d.attributes?.[m] ?? d.access) === 'none')) ?? suiteIllisible(modele, persona.module, entite, corps);
        const attendu = parRoles && droits.length > 0 && !illisible;
        const present = servis.some((x) => x.nom === nom && JSON.stringify(x.corps.measure) === JSON.stringify(corps.measure) && JSON.stringify(x.corps.group ?? null) === JSON.stringify(corps.group ?? null) && (x.corps.id ?? null) === (corps.id ?? null));
        noter(`${persona.id} : ${nomComposant} est ${attendu ? 'servi' : 'retiré'} dans /api/meta/app${illisible ? ` (« ${illisible} » illisible pour un de ses rôles)` : ''}`, attendu === present);
        if (!attendu || !present) continue;
        const r = await appel('GET', `${cheminDe(entite)}/aggregate`, { persona: persona.id, requete: requeteAgregat(corps) });
        if (!noter(`${persona.id} : ${nomComposant} se calcule`, r.status === 200 && Array.isArray(r.corps?.rows), `réponse : ${dire(r)}`)) continue;
        // Une source « steps » compte des étapes, pas des enregistrements : la famille « delais » les juge.
        if (corps.source === undefined && [].concat(corps.measure).includes('count') && !r.corps.truncated) {
          const somme = r.corps.rows.reduce((t, x) => t + (x.count ?? 0), 0);
          const liste = await appel('GET', cheminDe(entite), { persona: persona.id, requete: { page: 1, size: 1, filter: corps.filter ? JSON.stringify({ rule: corps.filter }) : undefined } });
          noter(`${persona.id} : ${nomComposant}, la somme des comptes est le total de la liste de même filtre`, liste.status === 200 && liste.corps.total === somme, `somme ${somme}, liste : ${liste.status === 200 ? liste.corps.total : dire(liste)}`);
        }
      }
    }
    // Cloisonnement : sans accès à une entité, pas d'agrégat non plus.
    for (const ref of entites) {
      if (droitsSur(modele, persona.module, ref).length || atteinteParComposition(modele, persona.module, ref)) continue;
      const r = await appel('GET', `${cheminDe(ref)}/aggregate`, { persona: persona.id, requete: { measure: 'count' } });
      noter(`${persona.id} : GET ${ref}/aggregate est refusé (aucun accès à l'entité)`, r.status === 403, `réponse : ${dire(r)}`);
    }
  }
}
