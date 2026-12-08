// Famille « calendriers » : calendriers servis selon les droits ; la fenêtre d'une période retient
// exactement les éléments qui la touchent.
import { fenetre, requeteCalendrier, joursDElement } from '../../calendrier.js';
import { cheminDe, droitsSur, composantsNommes, taille } from './contexte.js';

/**
 * Raison pour laquelle un calendrier n'est pas servi à un persona, déduite du modèle (docs/execution.md,
 * « Modèles d'écran ») : aucun rôle sur l'entité ; premier membre de from ou de to illisible pour un de
 * ses rôles ; lane illisible pour tous (premier membre), ou au-delà (la suite comme pour un filtre de liste).
 * null : servi.
 */
function calendrierRetire(modele, roles, ref, corps) {
  const droits = droitsSur(modele, roles, ref);
  if (!droits.length) return 'aucun rôle sur l\'entité';
  const lit = (d, nom) => (d.attributes?.[nom] ?? d.access) !== 'none';
  for (const c of [corps.from, corps.to].filter((x) => typeof x === 'string')) {
    const premier = c.split('.')[0];
    if (!droits.every((d) => lit(d, premier))) return `« ${premier} » illisible pour un de ses rôles`;
  }
  if (typeof corps.lane === 'string') {
    const segments = corps.lane.split('.');
    if (!droits.some((d) => lit(d, segments[0]))) return `« ${segments[0]} » illisible`;
    let m = modele.entities[ref]?.members[segments[0]];
    for (let i = 1; i < segments.length && m?.kind === 'relation'; i++) {
      const e = modele.entities[m.target];
      const sur = droitsSur(modele, roles, m.target);
      m = e?.members[segments[i]];
      if (!m) break;
      const lisible = sur.length ? sur.some((d) => lit(d, segments[i])) : m.kind === 'relation' || e.display === segments[i];
      if (!lisible) return `« ${segments.slice(0, i + 1).join('.')} » illisible`;
    }
  }
  return null;
}

export async function controlerCalendriers({ modele, personas, appel, noter, dire, reinitialiser }) {
  await reinitialiser();
  const ecrans = Object.entries(modele.screens ?? {}).map(([ref, e]) => ({ ref, ecran: e, calendriers: composantsNommes(e.content, (n) => n === 'calendar') })).filter((x) => x.calendriers.length);
  const horloge = ecrans.length ? await appel('GET', '/api/essai/horloge', {}) : null;
  const fuseau = modele.app?.locale?.timezone ?? 'UTC';
  const jour = horloge?.corps?.instant ? new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(horloge.corps.instant)) : null;
  for (const persona of personas) {
    const meta = ecrans.length ? await appel('GET', '/api/meta/app', { persona: persona.id }) : null;
    for (const { ref, ecran, calendriers } of ecrans) {
      const servi = meta?.corps?.screens?.[ref];
      if (!servi) continue;
      const servis = composantsNommes(servi.content, (n) => n === 'calendar');
      for (const [i, { corps }] of calendriers.entries()) {
        const entite = corps.entity ?? ecran.entity;
        const nomComposant = `${ref} › ${corps.id ?? `calendrier n° ${i + 1}`}`;
        const parRoles = !Array.isArray(corps.roles) || corps.roles.some((r) => persona.module.includes(r));
        const retrait = calendrierRetire(modele, persona.module, entite, corps);
        const attendu = parRoles && !retrait;
        const trouve = servis.find((x) => (x.corps.id ?? null) === (corps.id ?? null) && x.corps.from === corps.from);
        noter('calendriers', `${persona.id} : ${nomComposant} est ${attendu ? 'servi' : 'retiré'} dans /api/meta/app${retrait ? ` (${retrait})` : ''}`, attendu === Boolean(trouve));
        if (!attendu || !trouve || !jour) continue;
        // La liste de la période (règle filter et fenêtre) : les éléments de la règle seule qui touchent la période.
        const periode = fenetre(corps.view ?? 'month', jour);
        const membres = modele.entities[entite].members;
        const r = requeteCalendrier(trouve.corps, membres, periode);
        const fenetree = await appel('GET', cheminDe(entite), { persona: persona.id, requete: { size: r.size, sort: r.sort, fields: r.fields.join(','), filter: JSON.stringify(r.filter) } });
        if (!noter('calendriers', `${persona.id} : ${nomComposant}, la liste de la période ${periode.debut}/${periode.fin} répond`, fenetree.status === 200 && Array.isArray(fenetree.corps?.items), `réponse : ${dire(fenetree)}`)) continue;
        const parRegle = await appel('GET', cheminDe(entite), { persona: persona.id, requete: { size: taille, fields: r.fields.join(','), filter: trouve.corps.filter ? JSON.stringify({ rule: trouve.corps.filter }) : undefined } });
        if (parRegle.status !== 200 || (parRegle.corps.total ?? 0) > taille) continue;
        const type = membres[corps.from]?.type;
        const touche = (x) => x[corps.from] !== null && x[corps.from] !== undefined
          && joursDElement(x[corps.from], corps.to ? x[corps.to] : null, type, fuseau).some((j) => j >= periode.debut && j <= periode.fin);
        const attendus = parRegle.corps.items.filter(touche).map((x) => x.id).sort();
        const recus = fenetree.corps.items.map((x) => x.id).sort();
        const ordonnee = fenetree.corps.items.every((x, k, l) => k === 0 || String(l[k - 1][corps.from]) <= String(x[corps.from]) || type === 'datetime');
        noter('calendriers', `${persona.id} : ${nomComposant}, la fenêtre retient exactement les éléments qui touchent la période (${attendus.length})`, JSON.stringify(attendus) === JSON.stringify(recus) && ordonnee, `attendus ${attendus.length}, reçus ${recus.length}${ordonnee ? '' : ', non triés par début'}`);
      }
    }
  }
}
