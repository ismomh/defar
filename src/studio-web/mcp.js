// Protocole MCP sur HTTP (docs/conception-agents-mcp.md, section 3), écrit à la main comme le serveur local
// (bin/assistant-mcp.js) : une requête, une réponse JSON, sans session. Deux générations de clients sont servies : celle
// de la version 2026-07-28, où chaque requête dit sa version, et les précédentes, qui commencent par « initialize ».
// Le protocole seul : qui appelle et ce que fait un outil viennent de `outils` (agents-web.js).

export const VERSION_MODERNE = '2026-07-28';
export const VERSIONS_ANCIENNES = ['2025-11-25', '2025-06-18', '2025-03-26'];
const CLE = 'io.modelcontextprotocol/';
const CORPS_ILLISIBLE = -32700;
const REQUETE_INVALIDE = -32600;
const METHODE_INCONNUE = -32601;
const PARAMETRES_INVALIDES = -32602;
const EN_TETE_DIFFERENT = -32020;
const VERSION_INCONNUE = -32022;

const erreur = (status, id, code, message, data) => ({ status, corps: { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } } });
const objet = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** Valeur d'un en-tête Mcp-Name : du texte simple, ou « =?base64?…?= ». */
export function lireEnTete(v) {
  const m = /^=\?base64\?([A-Za-z0-9+/=]*)\?=$/.exec(v ?? '');
  return m ? Buffer.from(m[1], 'base64').toString('utf8') : v;
}

/**
 * Répond à un message : { status, corps } ; sans corps, rien à dire (notification). `serveur` : { name, title, version } ;
 * `outils` : { lister(), appeler(nom, arguments) → { texte, erreur } ou null si l'outil n'existe pas }.
 */
export async function repondre(texte, entetes, { serveur, instructions, outils }) {
  let m;
  try { m = JSON.parse(texte); } catch { return erreur(400, null, CORPS_ILLISIBLE, 'corps illisible : du JSON est attendu'); }
  // Un lot de messages n'existe que dans une version ancienne, et aucun client connu ne s'en sert.
  if (!objet(m) || m.jsonrpc !== '2.0') return erreur(400, null, REQUETE_INVALIDE, 'un message JSON-RPC 2.0 est attendu');
  const { id, method: methode, params = {} } = m;
  if (typeof methode !== 'string') return 'result' in m || 'error' in m ? { status: 202 } : erreur(400, id, REQUETE_INVALIDE, 'méthode attendue');
  if (id === undefined) return { status: 202 };
  if ((typeof id !== 'string' && typeof id !== 'number') || !objet(params)) return erreur(400, id, REQUETE_INVALIDE, 'requête mal formée');

  const meta = objet(params._meta) ? params._meta : {};
  const annoncee = entetes['mcp-protocol-version'];
  const moderne = meta[`${CLE}protocolVersion`] !== undefined || annoncee === VERSION_MODERNE || methode === 'server/discover';
  if (moderne) {
    const version = meta[`${CLE}protocolVersion`];
    if (typeof version !== 'string' || !objet(meta[`${CLE}clientCapabilities`])) return erreur(400, id, PARAMETRES_INVALIDES, `_meta doit porter ${CLE}protocolVersion et ${CLE}clientCapabilities`);
    if (annoncee !== version) return erreur(400, id, EN_TETE_DIFFERENT, 'l\'en-tête MCP-Protocol-Version diffère du message');
    if (version !== VERSION_MODERNE) return erreur(400, id, VERSION_INCONNUE, 'version du protocole inconnue', { supported: [VERSION_MODERNE], requested: version });
    if (entetes['mcp-method'] !== methode) return erreur(400, id, EN_TETE_DIFFERENT, 'l\'en-tête Mcp-Method diffère du message');
    if (methode === 'tools/call' && lireEnTete(entetes['mcp-name']) !== params.name) return erreur(400, id, EN_TETE_DIFFERENT, 'l\'en-tête Mcp-Name diffère du message');
  } else if (annoncee && methode !== 'initialize' && !VERSIONS_ANCIENNES.includes(annoncee)) return erreur(400, id, REQUETE_INVALIDE, `version du protocole inconnue : ${VERSIONS_ANCIENNES.join(', ')}`);

  const bon = (resultat) => ({ status: 200, corps: { jsonrpc: '2.0', id, result: { ...(moderne ? { resultType: 'complete' } : {}), ...resultat } } });
  // La liste dépend du droit de l'accès : à garder pour lui seul.
  const garder = moderne ? { ttlMs: 5 * 60 * 1000, cacheScope: 'private' } : {};
  if (moderne && methode === 'server/discover') return bon({ supportedVersions: [VERSION_MODERNE], capabilities: { tools: {} }, instructions, ...garder, _meta: { [`${CLE}serverInfo`]: serveur } });
  if (!moderne && methode === 'initialize') {
    const version = VERSIONS_ANCIENNES.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS_ANCIENNES[0];
    return bon({ protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: serveur, instructions });
  }
  if (!moderne && methode === 'ping') return bon({});
  if (methode === 'tools/list') return bon({ tools: outils.lister(), ...garder });
  if (methode === 'tools/call') {
    if (typeof params.name !== 'string' || (params.arguments !== undefined && !objet(params.arguments))) return erreur(moderne ? 400 : 200, id, PARAMETRES_INVALIDES, 'nom d\'outil et arguments attendus');
    const r = await outils.appeler(params.name, params.arguments ?? {});
    if (!r) return erreur(moderne ? 400 : 200, id, PARAMETRES_INVALIDES, `outil inconnu : ${params.name.slice(0, 100)}`);
    return bon({ content: [{ type: 'text', text: r.texte }], isError: r.erreur });
  }
  return erreur(moderne ? 404 : 200, id, METHODE_INCONNUE, `méthode inconnue : ${methode.slice(0, 100)}`);
}
