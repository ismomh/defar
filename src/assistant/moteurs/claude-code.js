// Moteur « claude-code » : lance Claude Code en mode non interactif (`claude -p`) avec le serveur MCP de
// l'assistant, comme dans l'essai pilote (docs/pilote-conges.md) : --mcp-config, --strict-mcp-config,
// --allowedTools "mcp__defar__*", aucun outil intégré (--tools ""), sortie stream-json pour suivre les
// outils appelés et le coût, budget plafonné (--max-budget-usd). Le serveur MCP est lancé avec
// --sans-decision : l'IA n'a pas l'outil accepter ; et avec --mode discuter pour une conversation en mode
// Discuter : aucun outil qui écrit.
//
// Variables : DEFAR_CLAUDE (commande, défaut « claude »), DEFAR_CLAUDE_MODELE (modèle, défaut celui de
// Claude Code).
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { consigneSysteme, PREFIXE_MCP, abregerEntree, abregerResultat, messageAnalyste, nomCourt } from './consigne.js';
import { OUTILS_QUI_ECRIVENT, verifierMode } from '../outils-mcp.js';

const SERVEUR_MCP = fileURLToPath(new URL('../../../bin/assistant-mcp.js', import.meta.url));

/**
 * Arguments de `claude` pour une conversation (exportés pour les tests). En mode Discuter, les outils qui
 * écrivent sont aussi interdits côté Claude Code ; le serveur MCP, lancé avec --mode discuter, ne les sert
 * pas et refuse leur appel (c'est lui qui l'impose).
 */
export function argumentsClaude({ message, configMcp, coutMax, modele, mode = 'proposer' }) {
  const interdits = mode === 'discuter' ? OUTILS_QUI_ECRIVENT : ['accepter'];
  return [
    '-p', message,
    '--append-system-prompt', consigneSysteme(mode),
    '--mcp-config', configMcp,
    '--strict-mcp-config',
    '--allowedTools', `${PREFIXE_MCP}*`,
    '--disallowedTools', interdits.map((n) => `${PREFIXE_MCP}${n}`).join(','),
    '--tools', '',
    '--output-format', 'stream-json',
    '--verbose',
    '--no-session-persistence',
    ...(coutMax ? ['--max-budget-usd', String(coutMax)] : []),
    ...(modele ? ['--model', modele] : []),
  ];
}

/**
 * Lit une ligne de la sortie stream-json de Claude Code et la traduit en événements du studio. Rend
 * { fin } pour la ligne « result ». `etat` garde la correspondance id d'appel → nom d'outil.
 */
export function lireLigneStream(ligne, etat, evenement) {
  let m;
  try { m = JSON.parse(ligne); } catch { return null; }
  if (m.type === 'system' && m.subtype === 'init') {
    const outils = (m.tools ?? []).filter((t) => t.startsWith(PREFIXE_MCP)).length;
    const mcp = (m.mcp_servers ?? []).map((s) => `${s.name} (${s.status})`).join(', ');
    evenement({ type: 'info', texte: `Claude Code démarré${m.model ? ` (${m.model})` : ''} : serveur ${mcp || 'MCP absent'}, ${outils} outil(s) defar.` });
    return null;
  }
  if (m.type === 'assistant') {
    for (const b of m.message?.content ?? []) {
      if (b.type === 'text' && b.text?.trim()) evenement({ type: 'texte', texte: b.text.trim() });
      if (b.type === 'tool_use') {
        etat.appels.set(b.id, b.name);
        evenement({ type: 'outil', outil: nomCourt(b.name), entree: abregerEntree(b.name, b.input) });
        if (nomCourt(b.name) === 'questions_poser') evenement({ type: 'questions', questions: b.input?.questions ?? [] });
      }
    }
    return null;
  }
  if (m.type === 'user') {
    for (const b of Array.isArray(m.message?.content) ? m.message.content : []) {
      if (b.type !== 'tool_result') continue;
      const nom = etat.appels.get(b.tool_use_id) ?? '?';
      const texte = Array.isArray(b.content) ? b.content.map((c) => c.text ?? '').join('') : String(b.content ?? '');
      evenement({ type: 'resultat', outil: nomCourt(nom), erreur: Boolean(b.is_error), resume: abregerResultat(nom, texte, Boolean(b.is_error)) });
    }
    return null;
  }
  if (m.type === 'result') {
    if (typeof m.total_cost_usd === 'number') evenement({ type: 'cout', cout: m.total_cost_usd });
    return { fin: { reponse: m.result ?? '', cout: m.total_cost_usd ?? null, tours: m.num_turns ?? null, erreur: m.is_error ? (m.result || m.subtype) : null, sousType: m.subtype, duree: m.duration_ms ?? null } };
  }
  return null;
}

export function moteurClaudeCode({ commande = process.env.DEFAR_CLAUDE ?? 'claude', modele = process.env.DEFAR_CLAUDE_MODELE ?? null } = {}) {
  return {
    nom: 'claude-code',
    libelle: 'Claude Code (claude -p, serveur MCP de l\'assistant)',
    async disponibilite() {
      const r = spawnSync(commande, ['--version'], { encoding: 'utf8', timeout: 15000 });
      if (r.error || r.status !== 0) return { disponible: false, raison: `commande « ${commande} » introuvable ou en échec (installez Claude Code, ou réglez DEFAR_CLAUDE)` };
      return { disponible: true, version: r.stdout.trim() };
    },
    lancer({ demande, suite, brouillon, element = null, mode = 'proposer', saisies = null, conversation = null, office = false, dossier, catalogue, signal, evenement = () => {}, limites = {} }) {
      const m = verifierMode(mode);
      const temporaire = mkdtempSync(join(tmpdir(), 'defar-moteur-claude-'));
      const configMcp = join(temporaire, 'mcp.json');
      const args = [SERVEUR_MCP, dossier, ...(catalogue ? ['--catalogue', catalogue] : []), ...(conversation ? ['--conversation', conversation] : []), '--sans-decision', '--mode', m, ...(office ? ['--office'] : [])];
      writeFileSync(configMcp, JSON.stringify({ mcpServers: { defar: { command: process.execPath, args } } }, null, 2));
      const message = messageAnalyste({ demande, suite, brouillon, element, mode: m, saisies, office });
      // Le processus tourne dans un dossier vide : il ne lit ni le CLAUDE.md ni les réglages du dépôt.
      const enfant = spawn(commande, argumentsClaude({ message, configMcp, coutMax: limites.coutMax, modele, mode: m }), { cwd: temporaire, stdio: ['ignore', 'pipe', 'pipe'], env: process.env });
      const etat = { appels: new Map() };
      return new Promise((ok, ko) => {
        let fin = null;
        let tampon = '';
        let erreurs = '';
        const arreter = () => { if (enfant.exitCode === null) enfant.kill('SIGTERM'); };
        signal?.addEventListener('abort', arreter, { once: true });
        enfant.stdout.on('data', (d) => {
          tampon += d.toString('utf8');
          let i;
          while ((i = tampon.indexOf('\n')) >= 0) {
            const ligne = tampon.slice(0, i).trim();
            tampon = tampon.slice(i + 1);
            if (!ligne) continue;
            const r = lireLigneStream(ligne, etat, evenement);
            if (r?.fin) fin = r.fin;
          }
        });
        enfant.stderr.on('data', (d) => { erreurs = (erreurs + d.toString('utf8')).slice(-4000); });
        enfant.on('error', (e) => { rmSync(temporaire, { recursive: true, force: true }); ko(e); });
        enfant.on('close', (code) => {
          if (tampon.trim()) { const r = lireLigneStream(tampon.trim(), etat, evenement); if (r?.fin) fin = r.fin; }
          rmSync(temporaire, { recursive: true, force: true });
          if (signal?.aborted) { ko(signal.reason ?? new Error('arrêté')); return; }
          if (!fin) { ko(new Error(`Claude Code s'est arrêté (code ${code}) sans résultat${erreurs ? ` : ${erreurs.trim().split('\n').slice(-3).join(' ')}` : ''}`)); return; }
          if (fin.erreur && !fin.reponse) { ko(Object.assign(new Error(`Claude Code : ${fin.erreur}`), { cout: fin.cout })); return; }
          ok({ reponse: fin.reponse, cout: fin.cout, tours: fin.tours, ...(fin.sousType && fin.sousType !== 'success' ? { avertissement: `fin : ${fin.sousType}` } : {}) });
        });
      });
    },
  };
}
