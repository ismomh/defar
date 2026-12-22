// Famille de contrôles « remplacements » (docs/conception-remplacements.md, section 11, étape 4) : le moteur de référence
// passe tous ses contrôles, et chaque mutant (une cible qui manque à l'une des règles D3, D7, D8, D9 ou D10) est pris.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { decrireRemplacements, remplacementsEnMarkdown } from '../src/fabrication/bon-remplacements.js';
import { jouerControles, rapportControles, FAMILLES } from '../src/fabrication/controles.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const resoudre = async (projet) => resoudreProjet(await chargerProjet(join(racine, 'examples', projet), { catalogue: join(racine, 'examples/catalogue') }));
const sorties = await resoudre('epreuve-documents');
const salles = await resoudre('gestion-salles');

/**
 * Contrôles d'un modèle joués sur une cible qui exécute, elle, le modèle « fautif » (le même par défaut) ; apres : vu et
 * corrigé après chaque requête, { requete, reponse, moteur } → une autre réponse, ou rien.
 */
function controler({ modele, essai, ressources }, { fautif = modele, apres = () => {} } = {}) {
  const moteur = creerMoteur(fautif, { essai, ressources });
  const api = creerApi(moteur);
  const { traiter } = api;
  api.traiter = (requete) => { const reponse = traiter.call(api, requete); return apres({ requete, reponse, moteur }) ?? reponse; };
  return jouerControles({ modele, essai, transport: transportLocal(api), familles: ['remplacements'], ressources });
}
const modifie = (projet, fn) => { const modele = structuredClone(projet.modele); fn(modele.workflows[0].approvals, modele); return modele; };
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);
const pris = (vus, motif) => assert.ok(vus.some((d) => motif.test(d)), vus.join('\n') || 'aucun échec');

const declare = ({ requete: q, reponse: r }) => q.methode === 'POST' && q.chemin === '/api/replacements' && r.status === 201;
const arrete = ({ requete: q, reponse: r }) => q.methode === 'POST' && /^\/api\/replacements\/.+\/stop$/.test(q.chemin) && r.status === 200;
const etapes = (moteur, fn) => {
  for (const a of moteur.magasin.tous('_approvals')) moteur.magasin.remplacer('_approvals', { ...structuredClone(a), steps: a.steps.map((s) => fn(structuredClone(s), a)) });
};

describe('famille « remplacements »', () => {
  test('la référence passe, une fois par règle', async () => {
    assert.ok(FAMILLES.remplacements);
    const bilan = await controler(sorties);
    assert.deepEqual(echecs(bilan), [], rapportControles(bilan));
    assert.equal(bilan.controles.filter((c) => / circuit « /.test(c.description)).length, 9);
  });

  test('en parallèle, et avec un rôle exigé du remplaçant', async () => {
    for (const fn of [(a) => { a.visas.mode = 'parallel'; }, (a) => { a.visas.delegation = { role: 'materiel:demandeur' }; }]) {
      const bilan = await controler({ ...sorties, modele: modifie(sorties, fn) });
      assert.deepEqual(echecs(bilan), [], rapportControles(bilan));
      assert.ok(bilan.total >= 8);
    }
  });

  test('accès : la gestion par un rôle, sur le projet cloisonné', async () => {
    const bilan = await controler(await resoudre('epreuve-cloisonnement'));
    assert.deepEqual(echecs(bilan), [], rapportControles(bilan));
    assert.ok(bilan.controles.some((c) => /^nora voit les remplacements des modules à gérer/.test(c.description)));
    assert.ok(bilan.controles.some((c) => /^nora, qui gère les remplacements, arrête/.test(c.description)));
  });

  test('mutants D5 : liste ouverte à tous, arrêt et déclaration pour autrui par n\'importe qui', async () => {
    const vus = echecs(await controler(sorties, { apres: ({ requete: q, reponse: r, moteur }) => {
      if (q.methode === 'GET' && q.chemin === '/api/replacements' && r.status === 200) return { ...r, corps: { ...r.corps, items: moteur.magasin.tous('_replacements') } };
      if (q.methode === 'GET' && q.chemin === '/api/replacements/candidates' && r.status === 403) return { status: 200, corps: { items: [] } };
      if (/^\/api\/replacements/.test(q.chemin) && q.methode === 'POST' && [403, 404].includes(r.status)) return { status: 200, corps: {} };
      return null;
    } }));
    for (const motif of [/ne voit pas le remplacement de .* parmi les siens/, /ne peut pas chercher \(403\) une personne/, /ne nomme pas de remplaçant pour .* \(403\)/, /n'arrête pas le remplacement/]) pris(vus, motif);
  });

  test('un circuit sans remplaçant n\'a aucun contrôle', async () => {
    assert.equal((await controler(salles)).total, 0);
  });

  test('personne ne peut remplacer : dit en échec, au lieu de se taire', async () => {
    const bilan = await controler({ ...sorties, modele: modifie(sorties, (a) => { a.visas.delegation = { role: 'materiel:chef' }; }) });
    assert.equal(bilan.ok, false);
    assert.match(bilan.controles.find((c) => !c.ok).detail, /aucun persona ne peut remplacer moussa : donnez à un autre le rôle materiel:chef/);
  });

  test('mutant D3 « demande déjà en attente ignorée » : le remplaçant n\'est attendu que plus tard', async () => {
    const vus = echecs(await controler(sorties, { apres: (x) => {
      if (declare(x)) for (const r of x.moteur.magasin.tous('_replacements')) x.moteur.magasin.remplacer('_replacements', { ...structuredClone(r), from: '2099-01-01', to: '2099-01-02' });
    } }));
    pris(vus, /déjà en attente de moussa est attendue de qui le remplace/);
  });

  test('mutant D3 « remplaçant recopié dans le circuit » : l\'arrêt ne lui retire rien', async () => {
    const vus = echecs(await controler(sorties, { apres: (x) => {
      if (!declare(x)) return;
      const { absent, replacement } = x.reponse.corps;
      etapes(x.moteur, (s) => (s.approvers.includes(absent.login) && !s.approvers.includes(replacement.login) ? { ...s, approvers: [...s.approvers, replacement.login] } : s));
    } }));
    assert.ok(vus.length, 'mutant non pris');
  });

  test('mutant D7 « chaîne » : le remplaçant du remplaçant décide', async () => {
    const vus = echecs(await controler(sorties, { apres: (x) => {
      if (!declare(x)) return;
      const cree = x.moteur.magasin.tous('_replacements').find((r) => r.id === x.reponse.corps.id);
      for (const r of x.moteur.magasin.tous('_replacements')) {
        if (r.replacement === cree.absent && !r.stoppedAt) x.moteur.magasin.inserer('_replacements', { ...structuredClone(cree), id: `chaine-${r.id}`, absent: r.absent });
      }
    } }));
    assert.equal(vus.length, 1, vus.join('\n'));
    pris(vus, /pas de chaîne/);
  });

  test('mutant D8 « personne écartée admise comme remplaçante »', async () => {
    const vus = echecs(await controler(sorties, { fautif: modifie(sorties, (a) => { delete a.visas.excludeApprovers; }) }));
    assert.equal(vus.length, 1, vus.join('\n'));
    pris(vus, /que « beneficiaire » écarte/);
  });

  test('mutant D9 « deux étapes pour qui remplace » : le tour oublie qui a déjà décidé', async () => {
    const vus = echecs(await controler(sorties, { apres: (x) => {
      if (declare(x)) etapes(x.moteur, (s) => (s.by ? { ...s, by: 'A999', onBehalfOf: null } : s));
    } }));
    pris(vus, /ne décide aucune autre étape du même tour/);
  });

  test('mutant D10 « lecture gardée » : après l\'arrêt, la demande reste lisible', async () => {
    const lues = new Map();
    const vus = echecs(await controler(sorties, { apres: ({ requete: q, reponse: r }) => {
      if (q.methode !== 'GET' || !q.chemin.startsWith('/api/data/')) return undefined;
      const cle = `${q.identifiant} ${q.chemin}`;
      if (r.status === 200) lues.set(cle, r);
      return lues.get(cle);
    } }));
    pris(vus, /redevient pour .* ce qu'elle était avant/);
  });

  test('mutant D10 « décision oubliée » : après l\'arrêt, le remplaçant ne lit plus ce qu\'il a décidé', async () => {
    const vus = echecs(await controler(sorties, { apres: (x) => {
      if (arrete(x)) etapes(x.moteur, (s) => (s.by ? { ...s, by: 'A999', onBehalfOf: null } : s));
    } }));
    assert.equal(vus.length, 1, vus.join('\n'));
    pris(vus, /lit encore, tout remplacement arrêté/);
  });
});

describe('section « Remplacements » du bon', () => {
  test('circuits, qui peut remplacer, rôles qui nomment pour autrui et scénarios où un remplaçant décide', async () => {
    const d = decrireRemplacements(sorties);
    assert.deepEqual(d.section.circuits.map((c) => [c.circuit, c.role, c.scenarios.length]), [['materiel:demander-sortie/workflow/visas', null, 1]]);
    assert.deepEqual(d.section.gestionnaires, []);
    assert.deepEqual(d.reserves, []);
    assert.match(remplacementsEnMarkdown(d.section).join('\n'), /\| tout utilisateur \|.*aucun rôle ne peut le faire/s);

    const c = decrireRemplacements(await resoudre('epreuve-cloisonnement'));
    assert.deepEqual(c.section.circuits.map((x) => x.role.role), ['acces:responsable-materiel']);
    assert.deepEqual(c.section.gestionnaires.map((x) => x.role), ['acces:controleur-materiel']);
    assert.match(remplacementsEnMarkdown(c.section).join('\n'), /un porteur du rôle « Responsable des moyens d'une structure ».*nomment aussi.*Contrôleur des moyens/s);
  });

  test('un circuit où aucun remplaçant ne décide est en réserve ; rien pour un modèle sans remplacement', () => {
    const essai = structuredClone(sorties.essai);
    // Le remplaçant est nommé, mais plus aucune attente ne dit à la place de qui la décision est prise.
    for (const s of essai.scenarios) for (const e of s.steps) delete e.expect?.history;
    const { section, reserves } = decrireRemplacements({ modele: sorties.modele, essai });
    assert.deepEqual(section.circuits[0].scenarios, []);
    assert.equal(reserves.length, 1);
    assert.match(reserves[0], /aucun scénario ne montre un remplaçant décider dans le circuit « Visas de la sortie »/);
    assert.deepEqual(decrireRemplacements(salles), { section: null, reserves: [] });
  });
});
