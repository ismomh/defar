// Famille « voies » : les voies d'accès que les autres familles n'exercent pas (docs/matrice-acces.md), pour chaque
// persona, d'après les fonctionnalités de ses rôles de module :
//  - conditions d'affichage d'un écran hors de ses fonctionnalités : 403 ;
//  - API déclarées (rubrique api d'une fonctionnalité), internes et externes : 403 hors de ses fonctionnalités ; une
//    liste ne sert que les champs déclarés ; un enregistrement qu'il ne voit pas reste introuvable (404) par elles ;
//  - son OpenAPI ne décrit que les entités, écritures et API auxquelles il a droit.
import { atteinteParComposition, cheminDe, dire, droitsSur } from './contexte.js';

const METHODES = { list: 'GET', read: 'GET', create: 'POST', update: 'PATCH', delete: 'DELETE', transition: 'POST', custom: 'POST' };
const SUR_ENREGISTREMENT = new Set(['read', 'update', 'delete', 'transition']);

const cheminDeLApi = (api) => {
  const suite = api.id.replace(':', '/');
  return api.visibility === 'external' ? `/api/external/v${api.version ?? 1}/${suite}` : `/api/services/${suite}`;
};

export async function controlerVoies({ modele, personas, entites, appel, noter, reinitialiser, lister }) {
  await reinitialiser();
  const apis = Object.entries(modele.features).flatMap(([feature, f]) => (f.api ?? []).map((api) => ({ feature, api })));
  const ecrans = Object.entries(modele.screens);
  // Enregistrements que voit au moins un persona, par entité citée par une API qui porte sur un enregistrement.
  const vus = new Map();
  for (const ref of new Set(apis.filter(({ api }) => SUR_ENREGISTREMENT.has(api.operation)).map(({ api }) => api.entity))) {
    const parPersona = new Map();
    for (const p of personas) parPersona.set(p, new Set(((await lister(p, ref)) ?? []).map((x) => x.id)));
    vus.set(ref, parPersona);
  }

  for (const persona of personas) {
    const ouvertes = new Set(persona.module.flatMap((r) => modele.moduleRoles[r]?.features ?? []));

    for (const [ref, ecran] of ecrans) {
      if (ouvertes.has(ecran.feature)) continue;
      const r = await appel('POST', `/api/screens/${ref.replace(':', '/')}/conditions`, { persona: persona.id, corps: {} });
      noter(`${persona.id} : les conditions de l'écran ${ref}, hors de ses fonctionnalités, lui sont refusées (403)`, r.status === 403, `réponse : ${dire(r)}`);
    }

    for (const { feature, api } of apis) {
      const surEnregistrement = SUR_ENREGISTREMENT.has(api.operation);
      const appeler = (id) => appel(METHODES[api.operation], `${cheminDeLApi(api)}${surEnregistrement ? `/${id}` : ''}`, { persona: persona.id, corps: ['GET', 'DELETE'].includes(METHODES[api.operation]) ? null : {} });
      if (!ouvertes.has(feature)) {
        const id = surEnregistrement ? [...(vus.get(api.entity)?.values() ?? [])].flatMap((s) => [...s])[0] ?? 'inconnu' : null;
        const r = await appeler(id);
        noter(`${persona.id} : l'API ${api.id} (${api.operation}), hors de ses fonctionnalités, lui est refusée (403)`, r.status === 403, `réponse : ${dire(r)}`);
        if (r.status >= 200 && r.status < 300 && METHODES[api.operation] !== 'GET') await reinitialiser();
        continue;
      }
      if (api.operation === 'list') {
        const r = await appeler();
        const permis = droitsSur(modele, persona.module, api.entity).length > 0;
        noter(`${persona.id} : l'API ${api.id} lui est ${permis ? 'servie (200)' : 'refusée faute de droit sur l\'entité (403)'}`, r.status === (permis ? 200 : 403), `réponse : ${dire(r)}`);
        if (r.status === 200 && api.fields) {
          const enTrop = [...new Set((r.corps?.items ?? []).flatMap((x) => Object.keys(x)))].filter((n) => n !== 'id' && !n.startsWith('_') && !api.fields.includes(n));
          noter(`${persona.id} : l'API ${api.id} ne sert que ses champs déclarés`, enTrop.length === 0, `en trop : ${enTrop.join(', ')}`);
        }
      } else if (surEnregistrement) {
        const parPersona = vus.get(api.entity);
        const cache = [...parPersona.values()].flatMap((s) => [...s]).find((id) => !parPersona.get(persona).has(id));
        if (cache === undefined) continue;
        const attendu = droitsSur(modele, persona.module, api.entity).length ? 404 : 403;
        const r = await appeler(cache);
        noter(`${persona.id} : l'API ${api.id} (${api.operation}) n'atteint pas un enregistrement qu'il ne voit pas (${attendu})`, r.status === attendu, `réponse : ${dire(r)}`);
        if (r.status >= 200 && r.status < 300 && METHODES[api.operation] !== 'GET') await reinitialiser();
      }
    }

    const doc = await appel('GET', '/api/openapi.json', { persona: persona.id });
    if (!noter(`${persona.id} : son OpenAPI est servie`, doc.status === 200 && doc.corps?.paths, `réponse : ${dire(doc)}`)) continue;
    const { paths } = doc.corps;
    const enTrop = [];
    const manquants = [];
    for (const ref of entites) {
      const droits = droitsSur(modele, persona.module, ref);
      const base = cheminDe(ref);
      if (!droits.length) {
        // Une ligne de composition n'a pas de route propre : elle se sert avec son parent.
        if (!atteinteParComposition(modele, persona.module, ref)) enTrop.push(...Object.keys(paths).filter((c) => c === base || c.startsWith(`${base}/`)));
      } else if (!droits.some((d) => d.create) && paths[base]?.post) enTrop.push(`POST ${base}`);
      else if (!modele.entities[ref].compositionOf && !paths[base]?.get) manquants.push(`GET ${base}`);
    }
    for (const { feature, api } of apis) {
      const cite = Object.keys(paths).some((c) => c === cheminDeLApi(api) || c.startsWith(`${cheminDeLApi(api)}/`));
      if (cite && !ouvertes.has(feature)) enTrop.push(cheminDeLApi(api));
    }
    noter(`${persona.id} : son OpenAPI ne décrit que ce à quoi il a droit`, enTrop.length === 0, `en trop : ${enTrop.slice(0, 5).join(', ')}`);
    noter(`${persona.id} : son OpenAPI décrit chaque liste qu'il peut lire`, manquants.length === 0, `absentes : ${manquants.slice(0, 5).join(', ')}`);
  }
}
