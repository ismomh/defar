// Famille « reference » : la seule exception au principe des contrôles dérivés (docs/fabrication.md,
// rang 4), et elle le dit. Au lieu de déduire l'attendu du modèle, elle compare ce que sert l'application
// à ce que sert l'exécution de référence sur le même modèle et le même jeu d'essai (métadonnées, listes de
// chaque persona, agrégats, tâches, tentatives d'appel de chaque scénario). Elle ne se joue que si un
// oracle est fourni — donc pour une vraie cible.
import { jouerScenarios } from '../../execution/scenarios.js';
import { cheminDe, composantsAgreges, requeteAgregat, sansIdentifiants, premierEcart, dire } from './contexte.js';

/**
 * Famille « reference », étendue aux appels sortants : chaque scénario est rejoué sur l'application et
 * sur l'exécution de référence, et les tentatives d'appel de chacun sont comparées (service, opération,
 * corps, issue ; ensemble avec répétitions, sans ordre).
 */
async function comparerAppels({ modele, essai, transport, oracle, noter, ressources }) {
  const resume = (items) => (items ?? []).map((x) => ({ service: x.service, operation: x.operation, body: x.body ?? null, outcome: x.outcome }))
    .map((x) => [JSON.stringify(x), x]).sort((p, q) => (p[0] < q[0] ? -1 : p[0] > q[0] ? 1 : 0)).map(([, x]) => x);
  for (const scenario of essai.scenarios ?? []) {
    const tentatives = async (t) => {
      try {
        await jouerScenarios({ modele, essai, transport: t, scenarios: [scenario], ressources });
        const r = await t('GET', '/api/essai/appels', { requete: { depuis: 0 } });
        return r.status === 200 ? resume(r.corps?.items) : { status: r.status };
      } catch (e) {
        return { erreur: e.message };
      }
    };
    const [attendues, recues] = [await tentatives(oracle), await tentatives(transport)];
    const ecart = premierEcart(attendues, recues, 'tentatives');
    noter(`scénario ${scenario.id} : mêmes tentatives d'appel que l'exécution de référence`, !ecart, ecart);
  }
}

export async function controlerReference({ modele, essai, ressources, reference, personas, entites, appel, noter, reinitialiser, reinitialiserReference, lister }) {
  if (!reference) return;
  await reinitialiser();
  await reinitialiserReference();
  const [h1, h2] = [await reference('GET', '/api/essai/horloge'), await appel('GET', '/api/essai/horloge')];
  const ecartHorloge = h1.status !== h2.status ? `statut attendu ${h1.status}, reçu ${dire(h2)}` : premierEcart(h1.corps, h2.corps);
  noter('GET /api/essai/horloge répond comme l\'exécution de référence', !ecartHorloge, ecartHorloge);
  const trie = (liste) => liste.map(sansIdentifiants).map((x) => [JSON.stringify(x), x]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, x]) => x);
  for (const persona of personas) {
    // Les métadonnées pilotent le client : elles se comparent telles quelles, ordre compris.
    for (const chemin of ['/api/meta/session', '/api/meta/app']) {
      const [attendu, recu] = [await reference('GET', chemin, { persona: persona.id }), await appel('GET', chemin, { persona: persona.id })];
      const ecart = attendu.status !== recu.status ? `statut attendu ${attendu.status}, reçu ${dire(recu)}`
        : chemin.endsWith('session') ? premierEcart(sansIdentifiants(attendu.corps), sansIdentifiants(recu.corps)) : premierEcart(attendu.corps, recu.corps);
      noter(`${persona.id} : GET ${chemin} répond comme l'exécution de référence`, !ecart, ecart);
    }
    // Les listes : mêmes enregistrements, mêmes valeurs, mêmes actions permises (l'ordre par défaut n'est pas comparé).
    for (const ref of entites) {
      const [attendus, recus] = [await lister(persona, ref, reference), await lister(persona, ref)];
      if (attendus === null || recus === null) {
        noter(`${persona.id} : ${ref} est ${attendus === null ? 'refusée' : 'servie'}, comme par l'exécution de référence`, (attendus === null) === (recus === null));
        continue;
      }
      const [a, b] = [trie(attendus), trie(recus)];
      const ecart = a.length !== b.length
        ? `${a.length} enregistrement(s) attendu(s), ${b.length} reçu(s)${b.length > a.length ? ` — en trop, par exemple : ${b.find((x) => !a.some((y) => JSON.stringify(y) === JSON.stringify(x)))?._display ?? '?'}` : ''}`
        : a.map((x, i) => premierEcart(x, b[i], `« ${x._display ?? i} »`)).find(Boolean);
      noter(`${persona.id} : la liste de ${ref} est celle de l'exécution de référence`, !ecart, ecart);
    }
    // Les agrégats servis au persona : mêmes colonnes, mêmes rangées dans le même ordre.
    const metaRef = await reference('GET', '/api/meta/app', { persona: persona.id });
    for (const [refEcran, ecran] of Object.entries(metaRef.corps?.screens ?? {})) {
      for (const [i, { nom, corps }] of composantsAgreges(ecran.content).entries()) {
        const chemin = `${cheminDe(corps.entity ?? ecran.entity)}/aggregate`;
        const options = { persona: persona.id, requete: requeteAgregat(corps) };
        const [a, b] = [await reference('GET', chemin, options), await appel('GET', chemin, options)];
        const ecart = a.status !== b.status ? `statut attendu ${a.status}, reçu ${dire(b)}` : premierEcart(sansIdentifiants(a.corps), sansIdentifiants(b.corps));
        noter(`${persona.id} : l'agrégat ${refEcran} › ${corps.id ?? `${nom} n° ${i + 1}`} est celui de l'exécution de référence`, !ecart, ecart);
      }
    }
    const [attendues, recues] = [await reference('GET', '/api/tasks', { persona: persona.id }), await appel('GET', '/api/tasks', { persona: persona.id })];
    const ecart = attendues.status !== recues.status ? `statut attendu ${attendues.status}, reçu ${dire(recues)}`
      : premierEcart(trie(attendues.corps?.items ?? []), trie(recues.corps?.items ?? []), 'tâches');
    noter(`${persona.id} : ses tâches sont celles de l'exécution de référence`, !ecart, ecart);
  }
  // Les appels sortants de chaque scénario : mêmes tentatives que l'exécution de référence.
  if (Object.keys(modele.services ?? {}).length) await comparerAppels({ modele, essai, transport: appel, oracle: reference, noter, ressources });
}
