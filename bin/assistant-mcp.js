#!/usr/bin/env node
// Serveur MCP (stdio) de l'assistant de cadrage : npm run assistant -- <projet> [--catalogue <dossier>]
// N'importe quel client MCP (Claude Code, Claude Desktop, un autre modèle) y trouve les outils typés
// pour lire un projet defar et lui proposer des changements, que l'analyste accepte ou rejette.
// Protocole : JSON-RPC 2.0, un message par ligne sur l'entrée et la sortie standard.
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { existsSync, mkdirSync } from 'node:fs';
import { ouvrirSession } from '../src/assistant/outils.js';
import { creerOutils, executerOutil, INSTRUCTIONS, INSTRUCTIONS_DISCUTER, MODES, OUTILS_QUI_ECRIVENT, refusModeDiscuter } from '../src/assistant/outils-mcp.js';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { catalogue: { type: 'string', short: 'c' }, 'sans-decision': { type: 'boolean' }, 'avec-decision': { type: 'boolean' }, mode: { type: 'string' }, conversation: { type: 'string' }, office: { type: 'boolean' } } });
if (positionals.length !== 1 || (values.mode !== undefined && !MODES.includes(values.mode)) || (values.conversation !== undefined && !/^c\d+$/.test(values.conversation))) {
  process.stderr.write('Usage : npm run assistant -- <dossier-du-projet> [--catalogue <dossier>] [--avec-decision] [--mode discuter|proposer] [--conversation c<n>] [--office]\n');
  process.exit(2);
}
// Chaque proposition est enregistrée dans <projet>/.defar/propositions/ : l'analyste la retrouve dans le
// studio (npm run studio) et peut y décider ligne par ligne. Si un brouillon est ouvert (.defar/brouillon/),
// les propositions se préparent sur lui.
// Un projet qui n'existe pas encore est créé vide : l'assistant le construit ensuite par ses opérations
// (creerApplication, ajouterModule…), proposées et acceptées comme toute autre.
if (!existsSync(positionals[0])) {
  mkdirSync(positionals[0], { recursive: true });
  process.stderr.write(`Projet ${positionals[0]} créé vide.\n`);
}
// Avec --conversation (moteur « claude-code » du studio), chaque proposition note la conversation qui l'a
// faite : le studio l'attribue à cette conversation seule.
const session = ouvrirSession(positionals[0], { catalogue: values.catalogue, enregistrer: true, source: 'assistant', conversation: values.conversation ?? null });

// L'outil accepter n'est servi qu'avec --avec-decision (décision du 15 décembre 2026, DA-13 et P-05 :
// docs/decisions/arbitrage-revue-registre.md, question 3) : par défaut, c'est l'analyste qui décide, dans le studio.
// --sans-decision, que passe le moteur « claude-code » du studio, reste admis et l'emporte. Avec --mode discuter (conversation du studio en mode Discuter),
// (Avec --office, ce qui est proposé et ne demande pas de relecture s'applique au brouillon : autorisation à donner soi-même.)
// aucun outil qui écrit n'est servi (proposer, refuser, accepter), et leur appel est refusé.
const OUTILS = creerOutils(session, { decision: Boolean(values['avec-decision']) && !values['sans-decision'], mode: values.mode, office: values.office ? {} : null });

const ecrire = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
const repondre = (id, result) => ecrire({ jsonrpc: '2.0', id, result });
const echouer = (id, code, message) => ecrire({ jsonrpc: '2.0', id, error: { code, message } });

async function traiter(message) {
  const { id, method, params } = message;
  // Opérations des types du catalogue (job.planifier…) : chargées avant de lister ou d'appeler les outils.
  await session.types();
  if (method === 'initialize') {
    return repondre(id, {
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'defar-assistant', version: '0.1.0' },
      instructions: OUTILS.mode === 'discuter' ? INSTRUCTIONS_DISCUTER : INSTRUCTIONS,
    });
  }
  if (method === 'ping') return repondre(id, {});
  if (method === 'tools/list') return repondre(id, { tools: OUTILS.map(({ executer, ...o }) => o) });
  if (method === 'tools/call') {
    if (!OUTILS.some((o) => o.name === params?.name)) {
      return echouer(id, -32602, OUTILS.mode === 'discuter' && OUTILS_QUI_ECRIVENT.includes(params?.name) ? refusModeDiscuter(params.name) : `outil inconnu : ${params?.name}`);
    }
    const { texte, erreur } = await executerOutil(OUTILS, params.name, params.arguments ?? {});
    return repondre(id, { ...(erreur ? { isError: true } : {}), content: [{ type: 'text', text: texte }] });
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
