// Connexion d'un agent extérieur (docs/conception-agents-mcp.md, section 4) : le studio est son propre serveur
// d'autorisation OAuth 2.1, comme le demande la spécification MCP. Ce module lit et contrôle ce que l'agent annonce ; la
// page où la personne accepte est dans pages-agents.js, et les accès dans agents.js.
//
// Un agent se présente de deux façons : par l'adresse d'un document qui le décrit (« Client ID Metadata Document »), ou
// en s'enregistrant ; dans ce second cas, l'identifiant rendu porte lui-même ce qu'il a déclaré, signé, et rien n'est gardé.
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { get } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { nomDAgent } from './agents.js';
import { Refus } from './registre.js';

export const PORTEE = 'studio';
const CLIENT_MAX = 4096;
const DOCUMENT_MAX = 64 * 1024;
const DELAI_DOCUMENT = 5000;
const CACHE = 10 * 60 * 1000;
/** Applications installées qui reçoivent le retour par leur propre schéma d'adresse. */
const SCHEMAS_D_APPLICATION = ['cursor:', 'vscode:', 'vscode-insiders:', 'windsurf:'];
const BOUCLE = ['localhost', '127.0.0.1', '[::1]'];

/** Adresses qui ne sont pas sur internet : le studio n'y va jamais chercher un document. */
const PRIVEES = new BlockList();
for (const [reseau, taille] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) PRIVEES.addSubnet(reseau, taille, 'ipv4');
const PUBLIQUES_V6 = new BlockList();
PUBLIQUES_V6.addSubnet('2000::', 3, 'ipv6');
/** Plages de 2000::/3 qui mènent ailleurs qu'à un serveur ordinaire : tunnels (6to4, Teredo) et documentation. */
for (const [reseau, taille] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]]) PRIVEES.addSubnet(reseau, taille, 'ipv6');
export const adressePublique = (ip) => (isIP(ip) === 4 ? !PRIVEES.check(ip, 'ipv4') : isIP(ip) === 6 && PUBLIQUES_V6.check(ip, 'ipv6') && !PRIVEES.check(ip, 'ipv6'));

const lireAdresse = (v) => { try { return new URL(v); } catch { return null; } };

/** Adresse où un agent peut demander à recevoir son code : https, son propre poste, ou une application connue. */
export function retourAdmis(v) {
  const u = typeof v === 'string' && v.length <= 1000 ? lireAdresse(v) : null;
  if (!u || u.hash || u.username || u.password) return false;
  return u.protocol === 'https:' || (u.protocol === 'http:' && BOUCLE.includes(u.hostname)) || SCHEMAS_D_APPLICATION.includes(u.protocol);
}
/** Le retour demandé est-il l'un de ceux déclarés ? Mot pour mot, sauf le port d'un agent sur le poste, choisi à chaque fois. */
export function retourDeclare(demande, declares) {
  if (!retourAdmis(demande)) return false;
  if (declares.includes(demande)) return true;
  const sansPort = (v) => { const u = lireAdresse(v); if (!u || u.protocol !== 'http:' || !BOUCLE.includes(u.hostname)) return null; u.port = ''; return u.href; };
  const d = sansPort(demande);
  return Boolean(d) && declares.some((v) => sansPort(v) === d);
}
/** Ce que la page de consentement nomme : où part l'autorisation. */
export const hoteDuRetour = (v) => { const u = new URL(v); return u.protocol === 'https:' ? u.host : BOUCLE.includes(u.hostname) ? 'votre poste' : `l'application ${u.protocol.slice(0, -1)}`; };

/** Document public d'un agent, lu en https sans suivre de renvoi, à une adresse d'internet, dans des limites. */
export async function lireDocument(adresse) {
  const u = new URL(adresse);
  const ips = await lookup(u.hostname, { all: true });
  if (!ips.length || ips.some((x) => !adressePublique(x.address))) throw new Error('adresse non publique');
  return new Promise((ok, ko) => {
    // L'adresse vérifiée est celle qui sert : un nom ne peut pas en changer entre-temps.
    const r = get(u, { lookup: (_, options, cb) => (options.all ? cb(null, [ips[0]]) : cb(null, ips[0].address, ips[0].family)), headers: { accept: 'application/json', 'user-agent': 'defar-studio' }, signal: AbortSignal.timeout(DELAI_DOCUMENT) }, (rep) => {
      if (rep.statusCode !== 200) { r.destroy(); ko(new Error(`réponse ${rep.statusCode}`)); return; }
      const morceaux = [];
      let taille = 0;
      rep.on('data', (m) => { taille += m.length; if (taille > DOCUMENT_MAX) r.destroy(new Error('document trop grand')); else morceaux.push(m); });
      rep.on('error', ko);
      rep.on('end', () => { try { ok(JSON.parse(Buffer.concat(morceaux).toString('utf8'))); } catch (e) { ko(e); } });
    });
    r.on('error', ko);
  });
}

export function creerOAuth({ adresse, agents, lireDocumentDe = lireDocument, maintenant = Date.now }) {
  const ressource = `${adresse}/mcp`;
  const connus = new Map(); // documents lus : adresse → { quand, client }

  /** Ressource visée : l'adresse du serveur MCP ; quelques agents nomment le studio seul. */
  const ressourceBonne = (v) => v === null || v === undefined || [ressource, `${ressource}/`, adresse, `${adresse}/`].includes(v);

  function declarer(d) {
    const retours = d?.redirect_uris;
    if (!Array.isArray(retours) || !retours.length || retours.length > 10 || !retours.every(retourAdmis)) return null;
    return { nom: nomDAgent(d.client_name) || 'Agent sans nom', retours };
  }

  /** Agent désigné par un identifiant, ou un Refus que la page montre à la personne. */
  async function client(id) {
    if (typeof id !== 'string' || !id || id.length > CLIENT_MAX) throw new Refus(400, 'cet agent n\'a pas dit qui il est', 'agent-inconnu');
    const m = /^dfc_([\w-]+)\.([\w-]{43})$/.exec(id);
    if (m) {
      if (!agents.signatureBonne(`client ${m[1]}`, m[2])) throw new Refus(400, 'ce studio ne connaît pas cet agent : retirez-le chez lui, puis ajoutez-le de nouveau', 'agent-inconnu');
      const [nom, ...retours] = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'));
      return { id, nom, retours };
    }
    const u = lireAdresse(id);
    if (!u || u.protocol !== 'https:' || u.pathname === '/' || u.search || u.hash || u.username || (u.port && u.port !== '443') || u.href !== id) throw new Refus(400, 'ce studio ne connaît pas cet agent : retirez-le chez lui, puis ajoutez-le de nouveau', 'agent-inconnu');
    const garde = connus.get(id);
    if (garde && maintenant() - garde.quand < CACHE) return garde.client;
    let d;
    try { d = await lireDocumentDe(id); } catch (e) {
      console.error(`agent ${u.host} : document non lu (${e.message})`);
      throw new Refus(422, `la fiche de cet agent, sur ${u.host}, n'a pas pu être lue : réessayez, ou connectez-le avec une clé`, 'agent-illisible');
    }
    const lu = d?.client_id === id ? declarer(d) : null;
    if (!lu) throw new Refus(400, `la fiche de cet agent, sur ${u.host}, ne convient pas`, 'agent-refuse');
    const c = { id, ...lu };
    if (connus.size > 200) connus.clear();
    connus.set(id, { quand: maintenant(), client: c });
    return c;
  }

  return {
    ressource,
    /** Descriptions publiques (RFC 9728 et 8414), ou null. */
    description(chemin) {
      if (['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'].includes(chemin)) {
        return { resource: ressource, authorization_servers: [adresse], bearer_methods_supported: ['header'], scopes_supported: [PORTEE], resource_name: 'Studio defar' };
      }
      if (chemin !== '/.well-known/oauth-authorization-server') return null;
      return {
        issuer: adresse,
        authorization_endpoint: `${adresse}/oauth/autoriser`,
        token_endpoint: `${adresse}/oauth/jeton`,
        registration_endpoint: `${adresse}/oauth/enregistrer`,
        revocation_endpoint: `${adresse}/oauth/revoquer`,
        scopes_supported: [PORTEE],
        response_types_supported: ['code'],
        response_modes_supported: ['query'],
        grant_types_supported: ['authorization_code', 'refresh_token'],
        code_challenge_methods_supported: ['S256'],
        token_endpoint_auth_methods_supported: ['none'],
        revocation_endpoint_auth_methods_supported: ['none'],
        client_id_metadata_document_supported: true,
        authorization_response_iss_parameter_supported: true,
      };
    },
    /** Où un agent sans accès apprend comment en demander un. */
    defi: (erreur = null) => `Bearer ${erreur ? `error="${erreur}", ` : ''}resource_metadata="${adresse}/.well-known/oauth-protected-resource/mcp", scope="${PORTEE}"`,

    /** Enregistrement (RFC 7591) : { status, corps }. Seul un client public est admis, sans secret à garder. */
    enregistrer(d) {
      const c = declarer(d);
      if (!c) return { status: 400, corps: { error: 'invalid_redirect_uri', error_description: 'redirect_uris : une à dix adresses https, sur le poste, ou d\'une application connue' } };
      const corps = Buffer.from(JSON.stringify([c.nom, ...c.retours])).toString('base64url');
      const id = `dfc_${corps}.${agents.signer(`client ${corps}`)}`;
      if (id.length > CLIENT_MAX) return { status: 400, corps: { error: 'invalid_client_metadata', error_description: 'trop d\'adresses de retour' } };
      return { status: 201, corps: { client_id: id, client_name: c.nom, redirect_uris: c.retours, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: PORTEE } };
    },

    /**
     * Demande d'autorisation lue et contrôlée. Un agent ou un retour non reconnu est un Refus, montré ici ; toute autre
     * faute se dit à l'agent, par `erreur`.
     */
    async lireDemande(q) {
      const c = await client(q.get('client_id'));
      const retour = q.get('redirect_uri') ?? (c.retours.length === 1 ? c.retours[0] : null);
      if (!retourDeclare(retour, c.retours)) throw new Refus(400, 'l\'adresse de retour de cet agent n\'est pas celle qu\'il a déclarée', 'retour-refuse');
      const defi = q.get('code_challenge');
      const erreur = q.get('response_type') !== 'code' ? 'unsupported_response_type'
        : !/^[\w-]{43}$/.test(defi ?? '') || q.get('code_challenge_method') !== 'S256' ? 'invalid_request'
          : !ressourceBonne(q.get('resource')) ? 'invalid_target' : null;
      return { client: c, retour, etat: q.get('state'), defi, erreur, hote: hoteDuRetour(retour) };
    },
    /** Adresse de retour chez l'agent, avec son code ou une erreur. */
    revenir({ retour, etat }, reponse) {
      const u = new URL(retour);
      for (const [k, v] of Object.entries({ ...reponse, ...(etat ? { state: etat } : {}), iss: adresse })) u.searchParams.set(k, v);
      return u.href;
    },
    /** Le vérificateur est-il celui du défi donné au départ (PKCE) ? */
    preuve: (verificateur, defi) => /^[\w.~-]{43,128}$/.test(verificateur ?? '') && createHash('sha256').update(verificateur).digest('base64url') === defi,
    ressourceBonne,
  };
}
