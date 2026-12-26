// Réglages du Studio Web (docs/studio-web.md) : lus une fois au lancement, dans l'environnement. Un réglage absent ou
// illisible arrête le lancement avec un message qui le nomme ; aucun secret n'est jamais écrit dans un message.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { MODELE_PAR_DEFAUT, TARIFS } from '../assistant/moteurs/api.js';

const MINUTE = 60 * 1000;
export const LIMITES = {
  /** Session : durée totale, et durée sans aucune requête. */
  session: 12 * 60 * MINUTE,
  sessionInactive: 2 * 60 * MINUTE,
  /** Projet ouvert sans requête : son processus est arrêté. */
  projetInactif: 30 * MINUTE,
  /** Main sur un projet, sans écriture : elle se libère. */
  mainInactive: 30 * MINUTE,
  /** Requête d'un projet : au-delà, son processus est tué puis relancé à la demande suivante. */
  requete: 60 * 1000,
  patience: 400, // au-delà, une page dit qu'elle attend : chargement de l'accueil, projet qui s'ouvre
  /** Nouveau contrôle des droits d'un flux ouvert. */
  controleDesFlux: 10 * 1000,
  /** Réglables par l'administrateur (registre.js, BORNES) ; la taille d'un projet est en Mo. */
  projetsOuverts: 20,
  essais: 10,
  tailleProjet: 50,
  personnes: 30,
  projetsParPersonne: 20,
};

const estLocal = (hote) => ['localhost', '127.0.0.1', '[::1]'].includes(hote);

/** Origine (sans chemin) d'une adresse publique ; https exigé hors de la machine. */
function origine(nom, valeur) {
  let url;
  try { url = new URL(valeur); } catch { throw new Error(`${nom} : une adresse est attendue (https://studio.exemple)`); }
  if (url.pathname !== '/' || url.search || url.hash || url.username) throw new Error(`${nom} : l'adresse s'écrit sans chemin (https://studio.exemple)`);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && estLocal(url.hostname))) throw new Error(`${nom} : https est obligatoire hors de cette machine`);
  return url.origin;
}

const port = (nom, valeur) => {
  const n = Number(valeur);
  if (!Number.isInteger(n) || n < 0 || n > 65535) throw new Error(`${nom} : un numéro de port est attendu`);
  return n;
};

/** Assistant partagé : éteint sans clé ; avec elle, un plafond mensuel est obligatoire. */
function lireAssistant(env) {
  const cle = env.DEFAR_STUDIO_IA_CLE?.trim();
  if (!cle) return null;
  const montant = (nom, valeur) => {
    const n = Number(valeur);
    if (!valeur?.trim() || !Number.isFinite(n) || n <= 0) throw new Error(`${nom} : un montant en USD est attendu, supérieur à zéro`);
    return n;
  };
  const plafondMois = montant('DEFAR_STUDIO_IA_PLAFOND_MOIS', env.DEFAR_STUDIO_IA_PLAFOND_MOIS);
  const modele = env.DEFAR_STUDIO_IA_MODELE?.trim() || MODELE_PAR_DEFAUT;
  if (!Object.hasOwn(TARIFS, modele)) throw new Error(`DEFAR_STUDIO_IA_MODELE : modèle sans tarif connu (${Object.keys(TARIFS).join(', ')})`);
  return { cle, modele, plafondMois, plafondProjet: env.DEFAR_STUDIO_IA_PLAFOND_PROJET ? montant('DEFAR_STUDIO_IA_PLAFOND_PROJET', env.DEFAR_STUDIO_IA_PLAFOND_PROJET) : plafondMois };
}

export function lireConfiguration(env = process.env) {
  const exiger = (nom) => {
    const v = env[nom]?.trim();
    if (!v) throw new Error(`réglage absent : ${nom} (docs/studio-web.md, « Réglages »)`);
    return v;
  };
  const adresse = origine('DEFAR_STUDIO_ADRESSE', exiger('DEFAR_STUDIO_ADRESSE'));
  const adresseEssai = origine('DEFAR_STUDIO_ADRESSE_ESSAI', exiger('DEFAR_STUDIO_ADRESSE_ESSAI'));
  if (new URL(adresse).hostname === new URL(adresseEssai).hostname && !estLocal(new URL(adresse).hostname)) {
    // Un cookie ne connaît pas le port : le même nom donnerait à une page à l'essai la session du studio.
    throw new Error('DEFAR_STUDIO_ADRESSE_ESSAI : un nom différent de celui du studio est obligatoire');
  }
  // Comptes du studio par défaut ; le fournisseur d'identité s'y ajoute, ou les remplace si DEFAR_STUDIO_COMPTES=non.
  const emetteur = env.DEFAR_STUDIO_OIDC_EMETTEUR?.trim() || null;
  const comptes = env.DEFAR_STUDIO_COMPTES?.trim() !== 'non';
  if (!comptes && !emetteur) throw new Error('DEFAR_STUDIO_COMPTES=non : sans fournisseur d\'identité (DEFAR_STUDIO_OIDC_EMETTEUR), personne ne pourrait se connecter');
  let e = null;
  try { e = emetteur && new URL(emetteur); } catch { throw new Error('DEFAR_STUDIO_OIDC_EMETTEUR : une adresse est attendue'); }
  if (e && e.protocol !== 'https:' && !estLocal(e.hostname) && env.DEFAR_STUDIO_OIDC_SANS_TLS !== 'oui') throw new Error('DEFAR_STUDIO_OIDC_EMETTEUR : https est obligatoire hors de cette machine');
  const catalogue = env.DEFAR_STUDIO_CATALOGUE?.trim() ? resolve(env.DEFAR_STUDIO_CATALOGUE) : undefined;
  if (catalogue && !existsSync(catalogue)) throw new Error('DEFAR_STUDIO_CATALOGUE : dossier introuvable');
  return {
    donnees: resolve(exiger('DEFAR_STUDIO_DONNEES')),
    adresse,
    adresseEssai,
    hote: env.DEFAR_STUDIO_HOTE?.trim() || '127.0.0.1',
    port: port('DEFAR_STUDIO_PORT', env.DEFAR_STUDIO_PORT ?? '8780'),
    portEssai: port('DEFAR_STUDIO_PORT_ESSAI', env.DEFAR_STUDIO_PORT_ESSAI ?? '8781'),
    comptes,
    oidc: emetteur ? {
      emetteur,
      client: exiger('DEFAR_STUDIO_OIDC_CLIENT'),
      secret: env.DEFAR_STUDIO_OIDC_SECRET || null,
      // Information du jeton d'identité comparée à l'identifiant d'une personne admise.
      identifiant: env.DEFAR_STUDIO_OIDC_IDENTIFIANT?.trim() || 'email',
      portee: env.DEFAR_STUDIO_OIDC_PORTEE?.trim() || 'openid profile email',
    } : null,
    ia: lireAssistant(env),
    administrateur: env.DEFAR_STUDIO_ADMINISTRATEUR?.trim() || null,
    catalogue,
    wf: env.DEFAR_WF?.trim() || null,
    // Dossier partagé avec la fabrique (docs/conception-telechargement.md) ; absent : aucune application à télécharger.
    fabrique: env.DEFAR_STUDIO_FABRIQUE?.trim() ? resolve(env.DEFAR_STUDIO_FABRIQUE) : null,
    limites: LIMITES,
  };
}
