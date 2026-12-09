// L'assistant lit au grain de l'élément (docs/conception-studio-echelle.md, décision 13, sections 11 et 15) :
// résultats d'outils en JSON compact, projet_resume filtrable par module, element_lire qui rend la même fiche que
// le studio (GET /api/modele/element) sans le rendu HTML, point de cache sur le dernier résultat d'outil dans la
// requête du moteur « api ». Sans navigateur : joué par npm test.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirSession, resumerProjet } from '../src/assistant/outils.js';
import { creerOutils, executerOutil } from '../src/assistant/outils-mcp.js';
import { messagesAvecPointDeCache, moteurApi } from '../src/assistant/moteurs/api.js';
import { CONSIGNE_DISCUTER, CONSIGNE_SYSTEME } from '../src/assistant/moteurs/consigne.js';
import { elementsDeLIndex } from '../src/studio/index-modele.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { CIBLES } from './studio-echelle/cibles.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const cible = (cle) => CIBLES.find((c) => c.cle === cle).cible;
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-grain-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (exemple, nom = exemple) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const outilsSur = (dossier, options = {}) => {
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true });
  return { session, outils: creerOutils(session, { decision: false, ...options }) };
};
const requete = (e) => new URLSearchParams(Object.entries(e).filter(([k, v]) => ['sorte', 'module', 'nom', 'fonctionnalite', 'cycle'].includes(k) && v !== undefined)).toString();

describe('résultats et résumé', () => {
  test('résultats en JSON compact, pour chaque outil qui lit', async () => {
    const { outils } = outilsSur(copie('gestion-salles', 'compact'));
    for (const [nom, entree] of [['projet_resume', {}], ['projet_resume', { module: 'reservations' }], ['projet_lire', { fichier: 'modules/reservations/domain.json' }], ['element_lire', { sorte: 'entite', module: 'reservations', nom: 'Salle' }], ['projet_valider', {}], ['catalogue_resume', {}]]) {
      const r = await executerOutil(outils, nom, entree);
      assert.equal(r.erreur, false, `${nom} : ${r.texte}`);
      assert.equal(r.texte, JSON.stringify(r.resultat), nom);
      assert.equal(r.texte.includes('\n  '), false, `${nom} : pas d'indentation`);
    }
  });

  test('projet_resume filtrable par module : un module, une liste, un module inconnu ; sans filtre, la forme du projet entier', async () => {
    const { session, outils } = outilsSur(copie('guichet-epreuve', 'resume'));
    const entier = (await executerOutil(outils, 'projet_resume', {})).resultat;
    assert.deepEqual(Object.keys(entier).sort(), ['app', 'capacites', 'differees', 'modules']);
    assert.deepEqual({ app: entier.app, modules: entier.modules }, resumerProjet(session.espace));
    const r = await executerOutil(outils, 'projet_resume', { module: 'acces' });
    assert.equal(r.erreur, false, r.texte);
    assert.deepEqual(Object.keys(r.resultat.modules), ['acces']);
    assert.deepEqual(r.resultat.modules.acces, entier.modules.acces, 'le module en entier, tel que dans le résumé du projet');
    assert.deepEqual(r.resultat.autresModules, ['finances', 'guichet', 'monetique', 'moyens', 'personnel', 'sante']);
    // Capacités en abrégé : nom, niveau, activée, contrainte d'une capacité du catalogue.
    assert.equal(r.resultat.capacites.length, entier.capacites.length);
    for (const c of r.resultat.capacites) assert.deepEqual(Object.keys(c).filter((k) => !['capacite', 'level', 'activee', 'contrainte'].includes(k)), [], c.capacite);
    assert.ok(r.resultat.capacites.some((c) => c.contrainte), 'une capacité du catalogue garde sa contrainte de version');
    assert.ok(Buffer.byteLength(r.texte) <= cible('assistant.resumeModule.octets'), `résumé du module acces : ${Buffer.byteLength(r.texte)} octets`);
    const deux = (await executerOutil(outils, 'projet_resume', { module: ['sante', 'acces'] })).resultat;
    assert.deepEqual(Object.keys(deux.modules), ['sante', 'acces']);
    assert.equal(deux.autresModules.length, 5);
    const inconnu = await executerOutil(outils, 'projet_resume', { module: 'absent' });
    assert.equal(inconnu.erreur, true);
    assert.match(inconnu.texte, /module inconnu : « absent » \(modules du projet : acces, finances/);
    // Le schéma de l'outil dit le paramètre ; celui de proposer ne change pas (décision 13).
    const schema = outils.find((o) => o.name === 'projet_resume').inputSchema;
    assert.deepEqual(Object.keys(schema.properties), ['module']);
    assert.equal(schema.required, undefined);
  });
});

describe('element_lire : la fiche du studio, sans rendu', () => {
  for (const projet of ['gestion-salles', 'conges', 'epreuve-cloisonnement']) {
    test(`${projet} : chaque élément de l'index, les droits de chaque module et la matrice des rôles applicatifs`, async () => {
      const dossier = copie(projet, `fiches-${projet}`);
      const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
      try {
        const appeler = async (chemin) => {
          const r = await fetch(`${studio.base}${chemin}`, { headers: { 'x-defar-jeton': studio.jeton } });
          return { status: r.status, corps: await r.json() };
        };
        const index = (await appeler('/api/modele/index')).corps;
        const demandes = [
          ...elementsDeLIndex(index).map(({ sorte, module, nom, fonctionnalite }) => ({ sorte, module, nom, fonctionnalite })),
          ...index.modules.map((m) => ({ sorte: 'droits', module: m.nom })),
          { sorte: 'droitsApplication' },
        ];
        const { outils } = outilsSur(dossier);
        const sortes = new Set();
        for (const d of demandes) {
          const studioFiche = await appeler(`/api/modele/element?${requete(d)}`);
          assert.equal(studioFiche.status, 200, JSON.stringify(d));
          const r = await executerOutil(outils, 'element_lire', d);
          assert.equal(r.erreur, false, `${JSON.stringify(d)} : ${r.texte}`);
          const { html, ...attendue } = studioFiche.corps;
          assert.deepEqual(r.resultat, attendue, JSON.stringify(d));
          assert.equal('html' in r.resultat, false);
          sortes.add(d.sorte);
          // Les transitions d'un cycle (absentes de l'index) : lues aussi, depuis la fiche du cycle.
          if (d.sorte === 'cycle') for (const t of attendue.transitions ?? []) demandes.push({ sorte: 'transition', module: d.module, fonctionnalite: d.fonctionnalite, cycle: d.nom, nom: t.id });
          // Par l'adresse du studio, la même fiche.
          if (attendue.adresse) assert.deepEqual((await executerOutil(outils, 'element_lire', { adresse: attendue.adresse })).resultat, attendue, attendue.adresse);
        }
        for (const s of ['module', 'fonctionnalite', 'entite', 'cycle', 'transition', 'role', 'ecran', 'droits', 'droitsApplication']) assert.ok(sortes.has(s), `${projet} : sorte ${s} lue`);
      } finally {
        await studio.fermer();
      }
    });
  }

  test('règle, transition, paramètre et rôle applicatif ; membre par son adresse ; erreurs lisibles', async () => {
    const { outils } = outilsSur(copie('conges', 'sortes'));
    const lire = async (e) => executerOutil(outils, 'element_lire', e);
    const entite = (await lire({ sorte: 'entite', module: 'conges', nom: 'DemandeConge' })).resultat;
    assert.equal(entite.sorte, 'entite');
    const regle = entite.regles?.find?.((x) => x.nom) ?? null;
    if (regle) assert.equal((await lire({ sorte: 'regle', module: 'conges', nom: regle.nom })).erreur, false);
    // Un membre désigne son entité ; une structure n'a pas de fiche.
    assert.deepEqual((await lire({ adresse: `${entite.adresse}?membre=${entite.attributs[0].nom}` })).resultat, entite);
    const structure = await lire({ adresse: '#/modele/structures/DG' });
    assert.equal(structure.erreur, true);
    assert.match(structure.texte, /donnée du jeu d'essai/);
    const absent = await lire({ sorte: 'entite', module: 'conges', nom: 'Absente' });
    assert.equal(absent.erreur, true);
    assert.match(absent.texte, /n'existe pas dans le module « conges »/);
    assert.match((await lire({ sorte: 'inconnue', module: 'conges', nom: 'x' })).texte, /sorte d'élément inconnue/);
    assert.match((await lire({ adresse: 'pas une adresse' })).texte, /adresse illisible/);
    // Rôle applicatif et matrice, sans module.
    const app = (await lire({ sorte: 'droitsApplication' })).resultat;
    assert.equal(app.sorte, 'droitsApplication');
  });

  test('scénarios tenus à l\'écart : jamais nommés dans « Utilisé par »', async () => {
    const { outils } = outilsSur(copie('gestion-salles', 'tenus'));
    const caches = ['creneaux-qui-se-suivent', 'reservations-closes-ne-bloquent-pas', 'planning-bornes'];
    for (const nom of ['Reservation', 'Salle']) {
      const r = await executerOutil(outils, 'element_lire', { sorte: 'entite', module: 'reservations', nom });
      assert.equal(r.erreur, false, r.texte);
      assert.ok(r.resultat.utilisePar.some((l) => l.sorte === 'scenario'), `${nom} : des scénarios ordinaires le citent`);
      for (const c of caches) assert.equal(r.texte.includes(c), false, `${nom} : ${c}`);
    }
  });

  test('mode Discuter : element_lire est servi (lecture seule) ; les consignes le nomment', async () => {
    const { outils } = outilsSur(copie('gestion-salles', 'discuter'), { mode: 'discuter' });
    assert.ok(outils.some((o) => o.name === 'element_lire'));
    for (const consigne of [CONSIGNE_SYSTEME, CONSIGNE_DISCUTER]) {
      assert.match(consigne, /projet_resume avec « module »/);
      assert.match(consigne, /element_lire/);
      assert.ok(consigne.indexOf('element_lire') < consigne.indexOf('projet_lire'), 'l\'élément avant le fichier entier');
    }
  });
});

describe('moteur « api » : point de cache sur le dernier résultat d\'outil', () => {
  test('messagesAvecPointDeCache : un seul point, mobile, sans toucher l\'historique', () => {
    const historique = [
      { role: 'user', content: 'demande' },
      { role: 'assistant', content: [{ type: 'tool_use', id: 'a', name: 'projet_resume', input: {} }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'a', content: '{}' }] },
    ];
    const copie1 = JSON.parse(JSON.stringify(historique));
    const envoi = messagesAvecPointDeCache(historique);
    assert.deepEqual(historique, copie1, 'l\'historique gardé n\'est pas modifié');
    assert.deepEqual(envoi[2].content[0].cache_control, { type: 'ephemeral' });
    assert.equal(envoi[0], historique[0]);
    assert.equal(messagesAvecPointDeCache([{ role: 'user', content: 'seul' }])[0].cache_control, undefined);
    assert.deepEqual(messagesAvecPointDeCache([]), []);
  });

  test('requêtes envoyées : consigne en cache, puis le dernier résultat d\'outil de chaque tour, résultats compacts', async () => {
    const corps = [];
    const reponses = [
      { content: [{ type: 'tool_use', id: 't1', name: 'projet_resume', input: { module: 'reservations' } }], stop_reason: 'tool_use' },
      { content: [{ type: 'tool_use', id: 't2', name: 'element_lire', input: { sorte: 'entite', module: 'reservations', nom: 'Salle' } }, { type: 'tool_use', id: 't3', name: 'projet_lire', input: { fichier: 'modules/reservations/module.json' } }], stop_reason: 'tool_use' },
      { content: [{ type: 'text', text: 'Fini.' }], stop_reason: 'end_turn' },
    ];
    const serveur = createServer((req, res) => {
      let texte = '';
      req.on('data', (d) => { texte += d; });
      req.on('end', () => {
        corps.push(JSON.parse(texte));
        const r = reponses[corps.length - 1];
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ model: 'claude-opus-5-5', usage: { input_tokens: 10, output_tokens: 5 }, ...r }));
      });
    });
    await new Promise((ok) => serveur.listen(0, '127.0.0.1', ok));
    try {
      const moteur = moteurApi({ cle: 'essai', base: `http://127.0.0.1:${serveur.address().port}` });
      const fin = await moteur.lancer({ demande: 'Quelles salles ?', mode: 'discuter', dossier: copie('gestion-salles', 'moteur-api'), catalogue: CATALOGUE });
      assert.equal(fin.reponse, 'Fini.');
      assert.equal(corps.length, 3);
      const points = (c) => JSON.stringify(c).split('"cache_control"').length - 1;
      for (const c of corps) {
        assert.deepEqual(c.system.at(-1).cache_control, { type: 'ephemeral' }, 'la consigne (et les outils avant elle) en cache');
        assert.ok(points(c) <= 4, 'quatre points au plus');
      }
      // Tour 1 : la demande seule, aucun point dans les messages.
      assert.equal(points(corps[0].messages), 0);
      // Tour 2 : le résultat de projet_resume porte le point.
      assert.equal(points(corps[1].messages), 1);
      assert.deepEqual(corps[1].messages.at(-1).content.at(-1).cache_control, { type: 'ephemeral' });
      // Tour 3 : le point a suivi le dernier résultat (deux résultats dans un message : sur le second) ; l'ancien est retiré.
      assert.equal(points(corps[2].messages), 1);
      const dernier = corps[2].messages.at(-1).content;
      assert.deepEqual(dernier.map((b) => [b.tool_use_id, b.cache_control?.type ?? null]), [['t2', null], ['t3', 'ephemeral']]);
      assert.equal(corps[2].messages[2].content[0].cache_control, undefined);
      // Les outils servis disent element_lire et le filtre du résumé ; les résultats sont compacts.
      assert.ok(corps[0].tools.some((t) => t.name === 'element_lire'));
      assert.deepEqual(Object.keys(corps[0].tools.find((t) => t.name === 'projet_resume').input_schema.properties), ['module']);
      for (const b of dernier) assert.equal(b.content.includes('\n  '), false);
      assert.deepEqual(Object.keys(JSON.parse(corps[1].messages.at(-1).content[0].content).modules), ['reservations']);
      // Le préfixe d'un tour se retrouve tel quel au tour suivant, points de cache mis à part.
      const sansPoints = (m) => JSON.parse(JSON.stringify(m, (k, v) => (k === 'cache_control' ? undefined : v)));
      assert.deepEqual(sansPoints(corps[2].messages.slice(0, corps[1].messages.length)), sansPoints(corps[1].messages));
    } finally {
      serveur.close();
    }
  });
});
