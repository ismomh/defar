#!/usr/bin/env node
// Serveur MCP (stdio) de l'assistant de cadrage : npm run assistant -- <projet> [--catalogue <dossier>]
// N'importe quel client MCP (Claude Code, Claude Desktop, un autre modèle) y trouve les outils typés
// pour lire un projet defar et lui proposer des changements, que l'analyste accepte ou rejette.
// Protocole : JSON-RPC 2.0, un message par ligne sur l'entrée et la sortie standard.
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { ouvrirSession, SCHEMA_OPERATION } from '../src/assistant/outils.js';
import { ErreurEdition } from '../src/edition.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { catalogue: { type: 'string', short: 'c' } } });
if (positionals.length !== 1) {
  process.stderr.write('Usage : npm run assistant -- <dossier-du-projet> [--catalogue <dossier>]\n');
  process.exit(2);
}
// Chaque proposition est enregistrée dans <projet>/.defar/propositions/ : l'analyste la retrouve dans le
// studio (npm run studio) et peut y décider ligne par ligne.
const session = ouvrirSession(positionals[0], { catalogue: values.catalogue, enregistrer: true, source: 'assistant' });

const PERIMETRE = {
  type: 'array',
  description: 'Ce que la demande de l\'analyste touche. Chaque élément : { module } (tout le module) ou { module, entite | fonctionnalite | role | regle | enumeration }. Tout changement hors de ce périmètre sera signalé à l\'analyste.',
  items: { type: 'object', properties: { module: { type: 'string' }, entite: { type: 'string' }, fonctionnalite: { type: 'string' }, role: { type: 'string' }, regle: { type: 'string' }, enumeration: { type: 'string' } }, required: ['module'] },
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
    executer: ({ fichier }) => session.lire(fichier),
  },
  {
    name: 'projet_valider',
    description: 'Anomalies du projet tel qu\'il est (erreurs et points d\'attention du validateur).',
    inputSchema: { type: 'object', properties: {} },
    executer: async () => session.valider(),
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
    executer: (entree) => session.proposer(entree),
  },
  {
    name: 'accepter',
    description: 'Écrit dans le projet une proposition acceptée par l\'analyste, en entier ou seulement certaines de ses lignes (indices). À n\'appeler que sur décision explicite de l\'analyste ; il peut aussi décider dans le studio (npm run studio), où chaque proposition est visible.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' }, indices: { type: 'array', items: { type: 'integer' } } }, required: ['id'] },
    executer: ({ id, indices }) => session.accepter(id, indices ?? null),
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
      instructions: 'Outils pour faire évoluer une application defar décrite par un modèle. Lisez le projet (projet_resume), proposez des changements par opérations typées (proposer), présentez à l\'analyste les résumés calculés et les signalements, puis appliquez seulement ce qu\'il accepte (accepter).',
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
