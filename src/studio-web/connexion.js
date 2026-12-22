// Connexion par le fournisseur d'identité de l'organisation (W2) : OpenID Connect, code avec PKCE, par la bibliothèque
// certifiée openid-client. Les jetons restent ici, le temps de la connexion ; le navigateur n'en voit aucun.
import * as oidc from 'openid-client';
import { creerMagasin } from './sessions.js';

const DUREE = 10 * 60 * 1000;

export function creerConnexion({ adresse, oidc: reglages }) {
  const retour = `${adresse}/connexion/retour`;
  const demandes = creerMagasin({ duree: DUREE, max: 5000 });
  let decouverte = null;
  const configuration = () => {
    // Fournisseur injoignable au premier essai : la connexion suivante réessaie.
    decouverte ??= oidc.discovery(new URL(reglages.emetteur), reglages.client, reglages.secret ?? undefined, reglages.secret ? undefined : oidc.None(), {
      timeout: 10,
      execute: reglages.emetteur.startsWith('http:') ? [oidc.allowInsecureRequests] : [],
    }).catch((e) => { decouverte = null; throw e; });
    return decouverte;
  };

  return {
    duree: DUREE,
    /** Départ vers le fournisseur : { url, secret } ; le secret va dans un cookie, qui lie le retour à ce navigateur. */
    async commencer(suite) {
      const config = await configuration();
      const verifieur = oidc.randomPKCECodeVerifier();
      const demande = { verifieur, etat: oidc.randomState(), nonce: oidc.randomNonce(), suite };
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: retour, scope: reglages.portee, state: demande.etat, nonce: demande.nonce,
        code_challenge: await oidc.calculatePKCECodeChallenge(verifieur), code_challenge_method: 'S256',
      });
      return { url: url.href, secret: demandes.creer(demande) };
    },
    /** Retour du fournisseur : l'identité vérifiée et la page demandée au départ ; null si la demande est inconnue. */
    async terminer(secret, requete) {
      const demande = demandes.consommer(secret);
      if (!demande) return null;
      const config = await configuration();
      const jetons = await oidc.authorizationCodeGrant(config, new URL(requete, adresse), {
        pkceCodeVerifier: demande.verifieur, expectedState: demande.etat, expectedNonce: demande.nonce, idTokenExpected: true,
      });
      const lues = jetons.claims();
      let infos = lues;
      // Certains fournisseurs ne mettent le courriel et le nom que dans leur service d'information.
      if (!lues[reglages.identifiant] && config.serverMetadata().userinfo_endpoint) infos = { ...await oidc.fetchUserInfo(config, jetons.access_token, lues.sub), iss: lues.iss, sub: lues.sub };
      const brut = infos[reglages.identifiant];
      // Un courriel que le fournisseur n'a pas vérifié peut être celui de quelqu'un d'autre : il n'admet personne.
      const fiable = reglages.identifiant !== 'email' || infos.email_verified === true;
      return {
        suite: demande.suite,
        identite: { emetteur: lues.iss, sujet: lues.sub, identifiant: fiable && typeof brut === 'string' ? brut : null, nom: typeof infos.name === 'string' ? infos.name : null },
        jetonIdentite: jetons.id_token,
      };
    },
    /** Adresse de déconnexion chez le fournisseur, s'il en propose une. */
    async sortie(jetonIdentite) {
      try {
        const config = await configuration();
        if (!config.serverMetadata().end_session_endpoint) return null;
        return oidc.buildEndSessionUrl(config, { post_logout_redirect_uri: `${adresse}/`, ...(jetonIdentite ? { id_token_hint: jetonIdentite } : {}) }).href;
      } catch { return null; }
    },
  };
}
