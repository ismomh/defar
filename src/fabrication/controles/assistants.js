// Famille « assistants » : validation par étape d'un écran wizard, erreurs rendues à leur étape, toutes à
// la dernière.
import { cheminDe, droitsSur, composantsNommes, sansIdentifiants } from './contexte.js';

/**
 * Étape de chaque membre d'un assistant (docs/metamodele.md, « Assistant ») : la première étape qui le lie,
 * premier segment d'un bind d'un composant sans entity, ou relation ; les composants réservés à d'autres
 * rôles ne comptent pas. Map membre → numéro d'étape.
 */
function etapesDesMembres(wizard, roles) {
  const premiere = new Map();
  const lier = (n, k) => {
    if (Array.isArray(n)) { n.forEach((x) => lier(x, k)); return; }
    if (n === null || typeof n !== 'object') return;
    const corps = Object.values(n)[0];
    if (corps === null || typeof corps !== 'object' || Array.isArray(corps)) { lier(corps, k); return; }
    if (Array.isArray(corps.roles) && !corps.roles.some((r) => roles.includes(r))) return;
    const noms = typeof corps.relation === 'string' ? [corps.relation] : corps.entity === undefined ? [].concat(corps.bind ?? []) : [];
    for (const b of noms) if (typeof b === 'string' && !premiere.has(b.split('.')[0])) premiere.set(b.split('.')[0], k);
    lier(corps.content, k);
    for (const c of Object.values(corps.slots ?? {})) lier(c, k);
  };
  [].concat(wizard?.content ?? []).filter((x) => x && typeof x === 'object' && ['step', 'wf-step'].includes(Object.keys(x)[0]))
    .forEach((x, i) => lier(Object.values(x)[0]?.content, i + 1));
  return premiere;
}

/** Membre dont la valeur « ? » est mal formée quel que soit le modèle : nombre, date, heure, composition. */
const malForme = (m) => Boolean(m) && !m.computed && ((m.kind === 'attribute' && ['date', 'datetime', 'time', 'integer', 'decimal', 'amount', 'percent'].includes(m.type)) || (m.kind === 'relation' && m.composition));

export async function controlerAssistants({ modele, personas, appel, noter, dire, reinitialiser }) {
  await reinitialiser();
  const assistants = Object.entries(modele.screens ?? {}).filter(([, e]) => e.template === 'wizard' && e.entity);
  for (const persona of personas) {
    const meta = assistants.length ? await appel('GET', '/api/meta/app', { persona: persona.id }) : null;
    for (const [ref, ecran] of assistants) {
      const chemin = `/api/screens/${ref.replace(':', '/')}/validate`;
      const servi = meta?.corps?.screens?.[ref];
      if (!servi) {
        const r = await appel('POST', chemin, { persona: persona.id, requete: { step: 1 }, corps: {} });
        noter('assistants', `${persona.id} : ${ref}, la validation d'étape est refusée (écran hors de ses fonctionnalités)`, r.status === 403, `réponse : ${dire(r)}`);
        continue;
      }
      if (!droitsSur(modele, persona.module, ecran.entity).some((d) => d.create)) continue;
      const [assistant] = composantsNommes(ecran.content, (n) => n === 'wizard');
      const n = composantsNommes(assistant?.corps.content ?? [], (x) => x === 'step').filter((x) => x.corps !== assistant?.corps).length;
      for (const etape of [0, n + 1]) {
        const r = await appel('POST', chemin, { persona: persona.id, requete: { step: etape }, corps: {} });
        noter('assistants', `${persona.id} : ${ref}, l'étape ${etape} n'existe pas (400)`, r.status === 400, `réponse : ${dire(r)}`);
      }
      const toutes = await appel('POST', `${cheminDe(ecran.entity)}/validate`, { persona: persona.id, corps: {} });
      if (toutes.status !== 200) continue;
      const sans = (l) => l.map(({ step, ...e }) => JSON.stringify(sansIdentifiants(e))).sort();
      for (let etape = 1; etape <= n; etape += 1) {
        const r = await appel('POST', chemin, { persona: persona.id, requete: { step: etape }, corps: {} });
        if (!noter('assistants', `${persona.id} : ${ref}, l'étape ${etape} se valide`, r.status === 200 && Array.isArray(r.corps?.errors), `réponse : ${dire(r)}`)) continue;
        const erreurs = r.corps.errors;
        const horsEtape = erreurs.filter((e) => (e.step === null ? etape !== n : !(Number.isInteger(e.step) && e.step >= 1 && e.step <= etape)));
        noter('assistants', `${persona.id} : ${ref}, l'étape ${etape} ne rend que ses erreurs et celles des étapes précédentes`, horsEtape.length === 0, `hors étape : ${horsEtape.map((e) => e.path ?? e.rule).join(', ')}`);
        const inclus = sans(erreurs).every((e) => sans(toutes.corps.errors).includes(e));
        const complet = etape < n || JSON.stringify(sans(erreurs)) === JSON.stringify(sans(toutes.corps.errors));
        noter('assistants', `${persona.id} : ${ref}, les erreurs de l'étape ${etape} sont ${etape === n ? 'celles' : 'parmi celles'} de la validation à blanc`, inclus && complet, `étape : ${sans(erreurs).length}, validation à blanc : ${toutes.corps.errors.length}`);
      }
      // Une valeur mal formée d'un membre lié pour la première fois à l'étape k : jugée à l'étape k, pas avant.
      const premiere = etapesDesMembres(assistant?.corps, persona.module);
      const droits = droitsSur(modele, persona.module, ecran.entity);
      for (let k = 2; k <= n; k += 1) {
        const nom = [...premiere].find(([x, e]) => e === k && malForme(modele.entities[ecran.entity].members[x])
          && droits.some((d) => d.create && (d.attributes?.[x] ?? d.access) === 'write'))?.[0];
        if (!nom) continue;
        const sur = (l) => l.filter((e) => typeof e.path === 'string' && (e.path === nom || e.path.startsWith(`${nom}.`)));
        const [avant, a] = [await appel('POST', chemin, { persona: persona.id, requete: { step: k - 1 }, corps: { [nom]: '?' } }), await appel('POST', chemin, { persona: persona.id, requete: { step: k }, corps: { [nom]: '?' } })];
        const ok = avant.status === 200 && a.status === 200 && sur(avant.corps.errors ?? []).length === 0 && sur(a.corps.errors ?? []).some((e) => e.step === k);
        noter('assistants', `${persona.id} : ${ref}, une valeur mal formée de « ${nom} » est jugée à l'étape ${k}, pas à l'étape ${k - 1}`, ok, `étape ${k - 1} : ${dire(avant)} ${JSON.stringify(sur(avant.corps?.errors ?? []))} ; étape ${k} : ${dire(a)} ${JSON.stringify(sur(a.corps?.errors ?? []))}`);
      }
    }
  }
}
