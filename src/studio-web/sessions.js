// Sessions de la passerelle (W2) : un identifiant au hasard dans un cookie que la page ne peut pas lire ; tout le reste
// est ici, en mémoire. Un redémarrage déconnecte tout le monde, sans perte : le brouillon est sur le disque.
import { createHash, randomBytes } from 'node:crypto';

const cleDe = (secret) => createHash('sha256').update(secret).digest('hex');

/** Magasin de valeurs à durée bornée, désignées par un secret au hasard dont seule l'empreinte est gardée. */
export function creerMagasin({ duree, inactivite = duree, max = 10000, maintenant = Date.now }) {
  const table = new Map();
  const perime = (x) => maintenant() - x.cree >= duree || maintenant() - x.vu >= inactivite;
  const purger = () => { for (const [k, x] of table) if (perime(x)) table.delete(k); };
  return {
    creer(valeur) {
      if (table.size >= max) purger();
      // Plein malgré la purge : la plus ancienne cède la place (une Map garde l'ordre d'insertion).
      if (table.size >= max) table.delete(table.keys().next().value);
      const secret = randomBytes(32).toString('base64url');
      table.set(cleDe(secret), { valeur, cree: maintenant(), vu: maintenant() });
      return secret;
    },
    lire(secret) {
      if (!secret) return null;
      const x = table.get(cleDe(secret));
      if (!x) return null;
      if (perime(x)) { table.delete(cleDe(secret)); return null; }
      x.vu = maintenant();
      return x.valeur;
    },
    /** Encore valable ? Ne prolonge pas : un flux ouvert ne garde pas une session en vie. */
    valable(secret) { const x = secret ? table.get(cleDe(secret)) : null; return Boolean(x) && !perime(x); },
    /** Lit et retire : usage unique. */
    consommer(secret) { const v = this.lire(secret); if (v) table.delete(cleDe(secret)); return v; },
    retirer(secret) { if (secret) table.delete(cleDe(secret)); },
    retirerSi(f) { for (const [k, x] of table) if (f(x.valeur)) table.delete(k); },
  };
}

export function lireCookies(entete) {
  const lus = new Map();
  for (const morceau of (entete ?? '').split(';')) {
    const i = morceau.indexOf('=');
    if (i > 0) lus.set(morceau.slice(0, i).trim(), morceau.slice(i + 1).trim());
  }
  return lus;
}

/** Cookie de session : préfixe __Host- et Secure en https ; Lax, pour revenir du fournisseur d'identité. */
export const nomDuCookie = (nom, adresse) => (adresse.startsWith('https:') ? `__Host-${nom}` : nom);
export const ecrireCookie = (nom, valeur, { adresse, duree = null }) => [
  `${nomDuCookie(nom, adresse)}=${valeur}`, 'Path=/', 'HttpOnly', 'SameSite=Lax',
  ...(adresse.startsWith('https:') ? ['Secure'] : []),
  ...(duree !== null ? [`Max-Age=${Math.floor(duree / 1000)}`] : []),
].join('; ');
