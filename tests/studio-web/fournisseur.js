// Fournisseur d'identité d'essai, pour les tests du Studio Web seulement : découverte, autorisation (la personne est
// choisie par `connecte`), jeton (PKCE vérifié, code à usage unique) et clés. Comptes fictifs.
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { createServer } from 'node:http';

const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');

export async function demarrerFournisseur({ client = 'studio', secret = 'secret-d-essai' } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const codes = new Map();
  const f = { connecte: null, alterer: (jeton) => jeton };
  const serveur = createServer(async (req, res) => {
    const url = new URL(req.url, f.emetteur);
    const rendre = (status, corps) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(corps)); };
    if (url.pathname === '/.well-known/openid-configuration') {
      return rendre(200, { issuer: f.emetteur, authorization_endpoint: `${f.emetteur}/autoriser`, token_endpoint: `${f.emetteur}/jeton`, jwks_uri: `${f.emetteur}/cles`, response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'], code_challenge_methods_supported: ['S256'] });
    }
    if (url.pathname === '/cles') return rendre(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'essai', alg: 'RS256', use: 'sig' }] });
    if (url.pathname === '/autoriser') {
      const q = url.searchParams;
      const code = randomBytes(16).toString('hex');
      codes.set(code, { defi: q.get('code_challenge'), nonce: q.get('nonce'), retour: q.get('redirect_uri'), personne: f.connecte });
      const vers = new URL(q.get('redirect_uri'));
      vers.searchParams.set('code', code);
      vers.searchParams.set('state', q.get('state'));
      res.writeHead(302, { location: vers.href });
      return res.end();
    }
    if (url.pathname === '/jeton') {
      let corps = '';
      for await (const m of req) corps += m;
      const q = new URLSearchParams(corps);
      const c = codes.get(q.get('code'));
      codes.delete(q.get('code'));
      const defi = createHash('sha256').update(q.get('code_verifier') ?? '').digest('base64url');
      if (!c || c.defi !== defi || c.retour !== q.get('redirect_uri') || q.get('client_id') !== client || q.get('client_secret') !== secret) return rendre(400, { error: 'invalid_grant' });
      const maintenant = Math.floor(Date.now() / 1000);
      const contenu = `${b64({ alg: 'RS256', kid: 'essai' })}.${b64(f.alterer({ iss: f.emetteur, aud: client, iat: maintenant, exp: maintenant + 300, nonce: c.nonce, ...c.personne }))}`;
      return rendre(200, { access_token: 'acces', token_type: 'Bearer', expires_in: 300, id_token: `${contenu}.${sign('sha256', Buffer.from(contenu), privateKey).toString('base64url')}` });
    }
    return rendre(404, {});
  });
  await new Promise((ok) => { serveur.listen(0, '127.0.0.1', ok); });
  f.emetteur = `http://127.0.0.1:${serveur.address().port}`;
  f.fermer = () => new Promise((ok) => { serveur.close(ok); serveur.closeAllConnections(); });
  return f;
}
