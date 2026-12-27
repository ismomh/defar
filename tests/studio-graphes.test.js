// Schémas du studio (src/studio/graphes.js, docs/refonte-studio-defar.md, sections 5 et 7.3) : calcul pur, et sa route.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ouvrirEspace } from '../src/espace.js';
import { schemaDuModele, SchemaInconnu } from '../src/studio/graphes.js';
import { demarrerStudio } from '../src/studio/serveur.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const espaceDe = (projet) => ouvrirEspace(join(RACINE, 'examples', projet), { catalogue: join(RACINE, 'examples/catalogue') });
const copie = (e) => ({ ...e, fichiers: new Map([...e.fichiers].map(([k, v]) => [k, structuredClone(v)])) });

test('objets d\'un module : ses objets avec leurs attributs, ses voisins sans, un lien par relation', () => {
  const s = schemaDuModele(espaceDe('suivi-achats'), { vue: 'objets', module: 'achats' });
  const demande = s.noeuds.find((n) => n.id === 'achats:DemandeAchat');
  assert.equal(demande.label, 'Demande d\'achat');
  assert.deepEqual(demande.attributs[0], { nom: 'objet', label: 'Objet', type: 'texte', obligatoire: true, affichage: true });
  const engagement = s.noeuds.find((n) => n.id === 'budget:Engagement');
  assert.deepEqual([engagement.voisin, engagement.moduleLabel, engagement.attributs], [true, 'Budget', []]);
  assert.ok(s.noeuds.some((n) => n.id === 'rh-socle:Agent' && n.voisin), 'un objet du catalogue est un voisin');
  const ids = new Set(s.noeuds.map((n) => n.id));
  assert.ok(s.liens.every((l) => ids.has(l.source) && ids.has(l.cible)), 'aucun lien vers un bloc absent');
  assert.equal(new Set(s.liens.map((l) => l.id)).size, s.liens.length);
});

test('écrans d\'un module : ce qui mène de l\'un à l\'autre, et ceux qu\'on n\'atteint pas', () => {
  const espace = copie(espaceDe('suivi-achats'));
  const s = schemaDuModele(espace, { vue: 'ecrans', module: 'achats' });
  const parNom = (x) => Object.fromEntries(x.noeuds.map((n) => [n.nom, n]));
  assert.deepEqual(parNom(s)['demande-list'].menu, ['Achats']);
  assert.ok(parNom(s)['demande-detail'].suivi, '« Mes tâches » ouvre le formulaire de la demande');
  const ouvrir = s.liens.find((l) => l.source === 'achats:demande-list' && l.cible === 'achats:demande-assistant');
  assert.deepEqual([ouvrir.label, ouvrir.type], ['Nouvelle demande', 'button']);
  assert.deepEqual(s.noeuds.filter((n) => n.isole), []);
  const ids = new Set(s.noeuds.map((n) => n.id));
  assert.ok(s.liens.every((l) => ids.has(l.source) && ids.has(l.cible)));
  // Le bouton retiré, plus rien ne mène à l'assistant de saisie.
  const liste = espace.fichiers.get('modules/achats/features/demander-achat/screens/demande-list.json');
  espace.fichiers.set('modules/achats/features/demander-achat/screens/demande-list.json', JSON.parse(JSON.stringify(liste).replace(',"screen":"demande-assistant"', '')));
  const apres = parNom(schemaDuModele(espace, { vue: 'ecrans', module: 'achats' }));
  assert.equal(apres['demande-assistant'].isole, true);
  assert.ok(apres['demande-list'].gestes.some((g) => g.label === 'Nouvelle demande' && !g.vers), 'le bouton reste, à relier');
});

test('automatismes d\'un module : ce qui déclenche, l\'événement, ce qui en découle, et la suite d\'un appel', () => {
  const s = schemaDuModele(espaceDe('epreuve-primitives'), { vue: 'automatismes', module: 'fournitures' });
  const bloc = (sorte, nom) => s.noeuds.find((n) => n.sorte === sorte && n.nom === nom);
  assert.equal(bloc('evenement', 'DemandeCommandee').entiteLabel, 'Demande de fournitures');
  const commande = bloc('reaction', 'passer-commande');
  assert.deepEqual([commande.fait, commande.service.label], ['appel', 'Service de commande du fournisseur']);
  const lie = (a, b) => s.liens.some((l) => l.source === a.id && l.cible === b.id);
  assert.ok(lie(bloc('transition', 'commander'), bloc('evenement', 'DemandeCommandee')));
  assert.ok(lie(bloc('evenement', 'DemandeCommandee'), commande));
  assert.ok(lie(commande, bloc('evenement', 'CommandeConfirmee')) && lie(commande, bloc('evenement', 'CommandeEchouee')), 'les deux issues de l\'appel');
  assert.ok(lie(bloc('automatisme', 'rappel'), bloc('evenement', 'RappelHebdomadaire')));
  const ids = new Set(s.noeuds.map((n) => n.id));
  assert.ok(s.liens.every((l) => ids.has(l.source) && ids.has(l.cible)));
});

test('une relation et son inverse sont un seul lien, celui qui contient', () => {
  const s = schemaDuModele(espaceDe('suivi-achats'), { vue: 'objets', module: 'achats' });
  const entre = s.liens.filter((l) => [l.source, l.cible].sort().join() === 'achats:DemandeAchat,achats:LigneDemande');
  assert.equal(entre.length, 1);
  assert.equal(entre[0].composition, true);
});

test('ce qu\'une relation peut viser, et ce qui manque pour l\'atteindre', () => {
  const s = schemaDuModele(espaceDe('suivi-achats'), { vue: 'objets', module: 'achats' });
  const [ici, budget] = ['achats', 'budget'].map((m) => s.modules.find((x) => x.module === m));
  assert.ok(!ici.aDeclarer && ici.objets.every((o) => !o.aExposer));
  assert.equal(budget.aDeclarer, true);
  assert.ok(budget.objets.some((o) => o.aExposer));
  const rh = s.modules.find((x) => x.module === 'rh-socle');
  assert.ok(rh.catalogue && rh.objets.length && rh.objets.every((o) => !o.aExposer), 'le catalogue n\'offre que ce qu\'il expose');
});

test('même modèle, même empreinte ; un libellé la change ; un domaine incomplet ne fait pas tomber le schéma', () => {
  const espace = copie(espaceDe('suivi-achats'));
  const lire = () => schemaDuModele(espace, { vue: 'objets', module: 'achats' });
  const avant = lire().empreinte;
  assert.equal(lire().empreinte, avant);
  const domaine = espace.fichiers.get('modules/achats/domain.json');
  domaine.entities.DemandeAchat.label.singular = 'Demande';
  assert.notEqual(lire().empreinte, avant);
  domaine.entities.Vide = {};
  domaine.entities.DemandeAchat.relations.perdue = { kind: 'manyToOne' };
  assert.ok(lire().noeuds.some((n) => n.id === 'achats:Vide' && n.label === 'Vide'));
  espace.fichiers.delete('modules/achats/domain.json');
  assert.ok(lire().noeuds.every((n) => n.voisin));
});

test('une vue ou un module inconnus sont refusés', () => {
  const espace = espaceDe('gestion-salles');
  assert.throws(() => schemaDuModele(espace, { vue: 'nuage', module: 'reservations' }), SchemaInconnu);
  assert.throws(() => schemaDuModele(espace, { vue: 'objets', module: 'absent' }), SchemaInconnu);
  assert.throws(() => schemaDuModele(espace, { vue: 'objets' }), SchemaInconnu);
});

test('GET /api/modele/schema : ETag, 304, et 404 en français', async () => {
  const dossier = mkdtempSync(join(tmpdir(), 'defar-graphes-'));
  cpSync(join(RACINE, 'examples/gestion-salles'), dossier, { recursive: true });
  const studio = await demarrerStudio(dossier, { catalogue: join(RACINE, 'examples/catalogue'), port: 0, moteur: 'simule' });
  try {
    const url = new URL(studio.adresse);
    const lire = (q, entetes = {}) => fetch(`${url.origin}/api/modele/schema?${q}`, { headers: { 'x-defar-jeton': url.searchParams.get('jeton'), ...entetes } });
    const r = await lire('vue=objets&module=reservations');
    assert.equal(r.status, 200);
    assert.equal((await r.json()).noeuds.filter((n) => !n.voisin).length, 3);
    assert.equal((await lire('vue=objets&module=reservations', { 'if-none-match': r.headers.get('etag') })).status, 304);
    const absent = await lire('vue=objets&module=absent');
    assert.equal(absent.status, 404);
    assert.match((await absent.json()).erreur ?? '', /module inconnu/);
  } finally {
    await studio.fermer();
    rmSync(dossier, { recursive: true, force: true });
  }
});

test('carte du projet : ses modules, ceux du catalogue, et par où l\'un se sert de l\'autre', () => {
  const s = schemaDuModele(espaceDe('suivi-achats'), { vue: 'modules' });
  assert.deepEqual(s.noeuds.map((n) => [n.id, Boolean(n.voisin)]), [['achats', false], ['budget', false], ['rh-socle', true], ['business-lifecycle', true]]);
  assert.deepEqual([s.noeuds[0].objets, s.noeuds[0].fonctionnalites, s.noeuds[0].ecrans], [6, 5, 12]);
  const lien = (id) => s.liens.find((l) => l.id === id);
  assert.ok(lien('achats>rh-socle').usages.relations.length > 0);
  assert.deepEqual(lien('achats>business-lifecycle').usages, { relations: [], messages: [] }, 'une dépendance sans relation garde son lien');
  assert.ok(s.liens.some((l) => l.usages.messages.length), 'un module écoute les messages de l\'autre');
  const grand = schemaDuModele(espaceDe('guichet-epreuve'), { vue: 'modules' });
  assert.ok(grand.noeuds.length <= 40);
  const vide = copie(espaceDe('gestion-salles'));
  vide.fichiers.set('app.json', { name: 'x', modules: {} });
  assert.deepEqual([schemaDuModele(vide, { vue: 'modules' }).noeuds, schemaDuModele(vide, { vue: 'modules' }).liens], [[], []]);
});
