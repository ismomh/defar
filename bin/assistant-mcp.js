#!/usr/bin/env node
// Serveur MCP (stdio) de l'assistant de cadrage : npm run assistant -- <projet> [--catalogue <dossier>]
// N'importe quel client MCP (Claude Code, Claude Desktop, un autre modèle) y trouve les outils typés
// pour lire un projet defar et lui proposer des changements, que l'analyste accepte ou rejette.
// Protocole : JSON-RPC 2.0, un message par ligne sur l'entrée et la sortie standard.
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { existsSync, mkdirSync } from 'node:fs';
import { lireReference, ouvrirSession, SCHEMA_OPERATION } from '../src/assistant/outils.js';
import { appliquerOperations, ErreurEdition } from '../src/edition.js';
import { masquerAnomalies, masquerProposition, masquerTenusAEcart, verifierPourAssistant } from '../src/assistant/scenarios.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { catalogue: { type: 'string', short: 'c' } } });
if (positionals.length !== 1) {
  process.stderr.write('Usage : npm run assistant -- <dossier-du-projet> [--catalogue <dossier>]\n');
  process.exit(2);
}
// Chaque proposition est enregistrée dans <projet>/.defar/propositions/ : l'analyste la retrouve dans le
// studio (npm run studio) et peut y décider ligne par ligne.
// Un projet qui n'existe pas encore est créé vide : l'assistant le construit ensuite par ses opérations
// (creerApplication, ajouterModule…), proposées et acceptées comme toute autre.
if (!existsSync(positionals[0])) {
  mkdirSync(positionals[0], { recursive: true });
  process.stderr.write(`Projet ${positionals[0]} créé vide.\n`);
}
const session = ouvrirSession(positionals[0], { catalogue: values.catalogue, enregistrer: true, source: 'assistant' });

const PERIMETRE = {
  type: 'array',
  description: 'Ce que la demande de l\'analyste touche. Chaque élément : { module } (tout le module), { module, entite | fonctionnalite | role | regle | enumeration }, ou { application: true } pour le manifeste (app.json : application, modules, rôles applicatifs, menu). Tout changement hors de ce périmètre sera signalé à l\'analyste.',
  items: { type: 'object', properties: { application: { type: 'boolean' }, module: { type: 'string' }, entite: { type: 'string' }, fonctionnalite: { type: 'string' }, role: { type: 'string' }, regle: { type: 'string' }, enumeration: { type: 'string' } } },
};

const OUTILS = [
  {
    name: 'projet_resume',
    description: 'Résumé du projet : modules, entités avec leurs attributs et relations, énumérations, rôles et leurs fonctionnalités, fichiers des fonctionnalités. À appeler en premier.',
    inputSchema: { type: 'object', properties: {} },
    executer: () => session.resumer(),
  },
  {
    name: 'projet_fichiers',
    description: 'Liste des fichiers de métadonnées du projet (chemins relatifs).',
    inputSchema: { type: 'object', properties: {} },
    executer: () => session.fichiers(),
  },
  {
    name: 'projet_lire',
    description: 'Contenu d\'un fichier de métadonnées du projet (JSON), par exemple modules/reservations/domain.json.',
    inputSchema: { type: 'object', properties: { fichier: { type: 'string' } }, required: ['fichier'] },
    // Les scénarios tenus à l'écart (holdout) ne sont pas montrés à l'IA.
    executer: ({ fichier }) => masquerTenusAEcart(fichier, session.lire(fichier)),
  },
  {
    name: 'catalogue_resume',
    description: 'Modules du catalogue réutilisables par une dépendance : version, éléments exportés (entités, rôles, règles, événements), types d\'éléments fournis (ex. workflow), points d\'extension et fichiers.',
    inputSchema: { type: 'object', properties: {} },
    executer: () => session.catalogue(),
  },
  {
    name: 'catalogue_lire',
    description: 'Contenu d\'un fichier du catalogue (chemin relatif au catalogue, ex. rh-socle/domain.json ou business-lifecycle/schemas/workflow.schema.json).',
    inputSchema: { type: 'object', properties: { fichier: { type: 'string' } }, required: ['fichier'] },
    executer: ({ fichier }) => session.lireCatalogue(fichier),
  },
  {
    name: 'reference_lire',
    description: 'Documentation de la plateforme, en lecture seule : sans argument, la liste des fichiers ; avec « fichier », son contenu. On y trouve la spécification du métamodèle (docs/metamodele.md), les scénarios (docs/scenarios.md), les schémas JSON de chaque bloc (schemas/*.schema.json) et les applications d\'exemple (examples/gestion-salles, examples/suivi-achats), à imiter.',
    inputSchema: { type: 'object', properties: { fichier: { type: 'string' } } },
    // Les exemples de référence ont aussi des scénarios tenus à l'écart : masqués de même.
    executer: ({ fichier }) => masquerTenusAEcart(fichier, lireReference(fichier)),
  },
  {
    name: 'projet_valider',
    description: 'Anomalies du projet tel qu\'il est (erreurs et points d\'attention du validateur).',
    inputSchema: { type: 'object', properties: {} },
    // Les anomalies d'un scénario tenu à l'écart sont masquées (une mention générique).
    executer: async () => {
      const v = await session.valider();
      return { ...v, anomalies: masquerAnomalies(v.anomalies, session.espace) };
    },
  },
  {
    name: 'scenarios_jouer',
    description: 'Joue les scénarios du projet sur le moteur de référence (aperçu, données en mémoire, rien n\'est écrit) : tous, ceux d\'une fonctionnalité, ou un seul. Rend les scénarios réussis et, pour chaque échec, l\'étape et les écarts constatés, ainsi que les parties à implémenter encore absentes (leur comportement par défaut a servi). Avec « proposition », joue sur le projet tel que cette proposition en attente le laisserait, avant que l\'analyste ne l\'accepte. Sert aussi à sonder le modèle : un scénario ajouté par une proposition se joue avant acceptation.',
    inputSchema: {
      type: 'object',
      properties: {
        fonctionnalite: { type: 'string', description: 'Fonctionnalité dont jouer les scénarios (ex. saisir-demandes ou conges:saisir-demandes)' },
        scenario: { type: 'string', description: 'Identifiant d\'un seul scénario (ex. demande-nominale)' },
        proposition: { type: 'string', description: 'Identifiant d\'une proposition en attente : jouer sur le projet tel qu\'elle le laisserait' },
      },
    },
    executer: (entree) => session.jouerScenarios(entree),
  },
  {
    name: 'proposer',
    description: 'Propose des changements, sous forme d\'opérations typées, pour répondre à une demande de l\'analyste. Rien n\'est écrit : la plateforme applique les opérations sur une copie, calcule un résumé par changement, signale ce qui sort du périmètre déclaré, ce qui est supposé et ce qui supprime, et valide le résultat. Si des anomalies sont introduites, corrigez-les par une nouvelle proposition complète. Quand un point est ambigu, demandez un exemple concret à l\'analyste plutôt que de supposer.',
    inputSchema: {
      type: 'object',
      properties: {
        demande: { type: 'string', description: 'La demande de l\'analyste, telle qu\'il l\'a formulée.' },
        perimetre: PERIMETRE,
        operations: { type: 'array', items: SCHEMA_OPERATION, minItems: 1 },
      },
      required: ['demande', 'perimetre', 'operations'],
    },
    // La réponse ne répète pas les opérations (l'assistant vient de les écrire) : une grosse proposition
    // resterait sinon illisible pour le client, qui n'y verrait plus la validité ni les anomalies.
    executer: async (entree) => {
      verifierPourAssistant(entree, session.actualiser());
      const proposee = await session.proposer(entree);
      // Un renommage met à jour les scénarios tenus à l'écart : ces changements et leurs anomalies sont masqués.
      const avant = session.espace;
      const { espace: apres } = appliquerOperations(avant, entree.operations.map(({ pourquoi, hypothese, ...op }) => op));
      const { lignes, ...p } = masquerProposition(proposee, avant, apres);
      return { ...p, lignes: lignes.map(({ operation, ...l }) => ({ ...l, op: operation.op })) };
    },
  },
  {
    name: 'accepter',
    description: 'Écrit dans le projet une proposition acceptée par l\'analyste, en entier ou seulement certaines de ses lignes (indices). À n\'appeler que sur décision explicite de l\'analyste ; il peut aussi décider dans le studio (npm run studio), où chaque proposition est visible.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, indices: { type: 'array', items: { type: 'integer' } } }, required: ['id'] },
    executer: async ({ id, indices }) => {
      const r = await session.accepter(id, indices ?? null);
      return { ...r, erreurs: masquerAnomalies(r.erreurs, session.espace) };
    },
  },
  {
    name: 'refuser',
    description: 'Refuse une proposition en attente (rien n\'est écrit) : par exemple celle qu\'une nouvelle proposition complète remplace après des anomalies. Elle reste visible, refusée, dans le studio.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    executer: ({ id }) => session.refuser(id),
  },
];

const ecrire = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const repondre = (id, result) => ecrire({ jsonrpc: '2.0', id, result });
const echouer = (id, code, message) => ecrire({ jsonrpc: '2.0', id, error: { code, message } });

async function traiter(message) {
  const { id, method, params } = message;
  if (method === 'initialize') {
    return repondre(id, {
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'defar-assistant', version: '0.1.0' },
      instructions: 'Outils pour faire évoluer une application defar décrite par un modèle. Lisez le projet (projet_resume), proposez des changements par opérations typées (proposer), jouez les scénarios (scenarios_jouer, au besoin sur la proposition avant acceptation), présentez à l\'analyste les résumés calculés et les signalements, puis appliquez seulement ce qu\'il accepte (accepter).',
    });
  }
  if (method === 'ping') return repondre(id, {});
  if (method === 'tools/list') return repondre(id, { tools: OUTILS.map(({ executer, ...o }) => o) });
  if (method === 'tools/call') {
    const outil = OUTILS.find((o) => o.name === params?.name);
    if (!outil) return echouer(id, -32602, `outil inconnu : ${params?.name}`);
    try {
      const resultat = await outil.executer(params.arguments ?? {});
      return repondre(id, { content: [{ type: 'text', text: JSON.stringify(resultat, null, 2) }] });
    } catch (e) {
      const precision = e instanceof ErreurEdition && e.indice !== undefined ? ` (opération ${e.indice})` : '';
      return repondre(id, { isError: true, content: [{ type: 'text', text: `${e.message}${precision}` }] });
    }
  }
  if (id !== undefined && id !== null) return echouer(id, -32601, `méthode inconnue : ${method}`);
  return undefined; // notification
}

const lignes = createInterface({ input: process.stdin });
let file = Promise.resolve();
lignes.on('line', (ligne) => {
  if (!ligne.trim()) return;
  let message;
  try { message = JSON.parse(ligne); } catch { echouer(null, -32700, 'message illisible'); return; }
  file = file.then(() => traiter(message)).catch((e) => echouer(message.id ?? null, -32603, e.message));
});
lignes.on('close', () => { file.then(() => process.exit(0)); });
