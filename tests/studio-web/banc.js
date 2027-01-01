// Studio Web complet pour les tests : fournisseur d'identité d'essai, passerelle sur deux adresses, données temporaires
// et un navigateur minimal (cookies par adresse). Personnes et projets fictifs.
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LIMITES } from '../../src/studio-web/configuration.js';
import { creerPasserelle } from '../../src/studio-web/passerelle.js';
import { demarrerFournisseur } from './fournisseur.js';

export const RACINE = fileURLToPath(new URL('../..', import.meta.url));
const portLibre = () => new Promise((ok) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
export const compte = (nom) => ({ sub: `sujet-${nom}`, email: `${nom}@exemple.test`, email_verified: true, name: `${nom[0].toUpperCase()}${nom.slice(1)} Exemple` });

export async function ouvrirBanc({ limites = {}, wf = null, comptes = false, organisation = true, ia = null, fabrique = null, agents = {}, memeSite = false } = {}) {
  const donnees = mkdtempSync(join(tmpdir(), 'defar-test-studio-web-'));
  const fournisseur = await demarrerFournisseur();
  const [port, portEssai] = [await portLibre(), await portLibre()];
  const config = {
    donnees, adresse: `http://127.0.0.1:${port}`, adresseEssai: `http://${memeSite ? '127.0.0.1' : 'localhost'}:${portEssai}`, hote: '127.0.0.1', port, portEssai,
    comptes, ia, fabrique, ...agents,
    oidc: organisation ? { emetteur: fournisseur.emetteur, client: 'studio', secret: 'secret-d-essai', identifiant: 'email', portee: 'openid profile email' } : null,
    administrateur: 'oumar@exemple.test', catalogue: join(RACINE, 'examples/catalogue'), wf, limites: { ...LIMITES, ...limites },
  };
  let passerelle = creerPasserelle(config);
  await passerelle.demarrer();
  const { registre } = passerelle;

  /** Navigateur d'une personne : garde les cookies de chaque adresse et suit les renvois lui-même. */
  function navigateur() {
    const cookies = new Map();
    const n = {
      cookies,
      async aller(adresse, { methode = 'GET', corps, formulaire = null, entetes = {}, suivre = false } = {}) {
        const url = new URL(adresse, config.adresse);
        const pot = cookies.get(url.host) ?? new Map();
        cookies.set(url.host, pot);
        const r = await fetch(url, {
          method: methode, redirect: 'manual',
          headers: { ...(pot.size ? { cookie: [...pot].map(([k, v]) => `${k}=${v}`).join('; ') } : {}), ...(corps !== undefined ? { 'content-type': 'application/json' } : {}), ...entetes },
          body: formulaire ? new URLSearchParams(formulaire) : corps !== undefined ? JSON.stringify(corps) : undefined,
        });
        for (const c of r.headers.getSetCookie()) {
          const [, k, v] = /^([^=]+)=([^;]*)/.exec(c);
          if (/Max-Age=0/.test(c)) pot.delete(k); else pot.set(k, v);
        }
        if (suivre && (r.status === 302 || r.status === 303)) return n.aller(new URL(r.headers.get('location'), url).href, { suivre });
        const texte = await r.text();
        let lu = null;
        try { lu = JSON.parse(texte); } catch { /* page */ }
        return { status: r.status, texte, corps: lu, entetes: r.headers };
      },
      /** Appel comme le fait la page du studio : origine et en-tête du client. */
      appeler: (methode, chemin, corps) => n.aller(chemin, { methode, corps: methode === 'GET' || methode === 'DELETE' ? undefined : corps ?? {}, entetes: { 'x-defar-jeton': '', ...(methode === 'GET' ? {} : { origin: config.adresse }) } }),
      /** Envoi ou réception d'une archive. */
      async archive(methode, chemin, octets, entetes = {}) {
        const r = await fetch(new URL(chemin, config.adresse), { method: methode, body: octets, headers: { cookie: [...cookies.get(new URL(config.adresse).host)].map(([k, v]) => `${k}=${v}`).join('; '), 'x-defar-jeton': '', origin: config.adresse, ...(octets ? { 'content-type': 'application/zip' } : {}), ...entetes } });
        const recu = Buffer.from(await r.arrayBuffer());
        return { status: r.status, entetes: r.headers, octets: recu, corps: /json/.test(r.headers.get('content-type')) ? JSON.parse(recu) : null };
      },
      /** Envoi d'un formulaire d'une page du studio. */
      envoyer: (chemin, formulaire, entetes = {}) => n.aller(chemin, { methode: 'POST', formulaire, entetes: { origin: config.adresse, ...entetes } }),
      async connecter(personne) { fournisseur.connecte = personne; return n.aller('/connexion', { suivre: true }); },
    };
    return n;
  }
  const connecter = async (nom) => { const n = navigateur(); n.reponse = await n.connecter(compte(nom)); return n; };
  const idDe = (nom) => registre.personnes().find((p) => p.identifiant === `${nom}@exemple.test`).id;
  return {
    config, donnees, fournisseur, get passerelle() { return passerelle; }, registre, navigateur, connecter, idDe,
    admettre: (...noms) => { for (const n of noms) registre.admettre({ identifiant: `${n}@exemple.test` }); },
    /** Installe un projet d'exemple ; `membres` : { nom: droit }, le premier responsable en est l'auteur. */
    async installer(exemple, membres, libelle = exemple) {
      const auteur = Object.keys(membres).find((k) => membres[k] === 'responsable');
      const p = await registre.creerProjet({ libelle }, registre.personne(idDe(auteur)), (d) => cpSync(join(RACINE, 'examples', exemple), d, { recursive: true, filter: (f) => !/[\\/]\.defar($|[\\/])/.test(f) }));
      for (const [nom, droit] of Object.entries(membres)) if (nom !== auteur) registre.definirMembre(p.id, { identifiant: `${nom}@exemple.test`, droit });
      return p.id;
    },
    /** Panne : le studio s'arrête ; `relancer` le remet en marche sur les mêmes données, sans ses sessions. */
    async couper() { await passerelle.fermer(); passerelle = null; },
    async relancer() { passerelle = creerPasserelle(config); await passerelle.demarrer(); },
    async fermer() { await passerelle?.fermer(); await fournisseur.fermer(); rmSync(donnees, { recursive: true, force: true }); },
  };
}
