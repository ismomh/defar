// Processus des projets ouverts (W1) : un par projet, lancé à la première requête, arrêté après un temps sans requête,
// relancé s'il tombe. Un projet lent ou en panne n'arrête pas les autres.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Refus } from './registre.js';

const OUVRIER = fileURLToPath(new URL('./ouvrier.js', import.meta.url));
/** Variables transmises à un processus de projet : aucun secret de la passerelle n'en fait partie. */
const TRANSMISES = ['PATH', 'HOME', 'TMPDIR', 'TMP', 'TEMP', 'LANG', 'LC_ALL', 'TZ', 'SystemRoot', 'DEFAR_THEMES', 'DEFAR_MODELES_DE_CYCLE'];
export const environnementDUnProjet = (env = process.env) => Object.fromEntries(TRANSMISES.filter((k) => env[k] !== undefined).map((k) => [k, env[k]]));

/** Essai sans requête depuis ce temps : il cède sa place quand le studio est plein. */
const ESSAI_AU_REPOS = 10 * 60 * 1000;

export function creerProcessus({ dossierDuProjet, catalogue, wf, limites, plafonds = () => limites, relais = null, modelesDeCycle = null }) {
  const ouverts = new Map(); // projet → { pret (promesse), enfant, vu, enCours }
  let ferme = false;

  const occuper = (o) => { o.enCours += 1; let rendu = false; return () => { if (!rendu) { rendu = true; o.enCours -= 1; o.vu = Date.now(); } }; };

  function lancer(projet) {
    const assistant = relais?.ouvrir(projet, () => occuper(o)) ?? null;
    const enfant = fork(OUVRIER, [JSON.stringify({ dossier: dossierDuProjet(projet), catalogue, wf, assistant })], { env: { ...environnementDUnProjet(), ...(modelesDeCycle ? { DEFAR_MODELES_DE_CYCLE: modelesDeCycle } : {}) }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'], execArgv: [] });
    // essais : personne → ce que dit l'en-tête de son essai ; porte : port de ce processus où ils répondent tous.
    const o = { enfant, vu: Date.now(), enCours: 0, porte: null, essais: new Map() };
    let erreurs = '';
    enfant.stderr.on('data', (d) => { erreurs = (erreurs + d).slice(-2000); });
    o.fini = new Promise((ok) => {
      const finir = () => { if (ouverts.get(projet) === o) ouverts.delete(projet); if (assistant) relais.fermerAcces(assistant.cle); ok(); };
      enfant.once('exit', finir);
      enfant.once('error', finir);
    });
    o.pret = new Promise((ok, ko) => {
      enfant.once('message', (m) => ok({ ...m, projet: o }));
      o.fini.then(() => { if (!ferme && erreurs) console.error(`projet ${projet} : ${erreurs}`); ko(new Refus(503, 'le projet n\'a pas pu s\'ouvrir : réessayez', 'projet-indisponible')); });
    });
    o.pret.catch(() => {});
    ouverts.set(projet, o);
    return o;
  }

  /** Commande par message (ouvrier.js) ; un refus revient comme un Refus, un délai dépassé tue le processus. */
  function demander(o, commande, donnees) {
    return new Promise((ok, ko) => {
      const id = `${Date.now()}-${Math.random()}`;
      const liberer = occuper(o);
      const delai = setTimeout(() => this.tuer(o), limites.requete);
      const finir = (f, v) => { clearTimeout(delai); o.enfant.off('message', surMessage); liberer(); f(v); };
      const surMessage = (m) => { if (m.id === id) finir(...(m.refus ? [ko, new Refus(m.refus.status, m.refus.message, m.refus.code)] : [ok, m.rendu])); };
      o.enfant.on('message', surMessage);
      o.fini.then(() => finir(ko, new Refus(503, 'le projet a été interrompu : réessayez', 'projet-indisponible')));
      o.enfant.send({ id, commande, donnees }, (e) => { if (e) finir(ko, new Refus(503, 'le projet a été interrompu : réessayez', 'projet-indisponible')); });
    });
  }

  const arreter = async (o) => {
    o.enfant.kill('SIGTERM');
    const force = setTimeout(() => o.enfant.kill('SIGKILL'), 5000);
    await o.fini;
    clearTimeout(force);
  };

  const horloge = setInterval(() => {
    for (const o of ouverts.values()) if (!o.enCours && Date.now() - o.vu > limites.projetInactif) arreter(o);
  }, Math.min(limites.projetInactif, 60 * 1000));
  horloge.unref();

  return {
    /** Projet ouvert (lancé au besoin) : { port, jeton, projet }. Plein : le plus anciennement servi, s'il est au repos, cède la place. */
    async ouvrir(projet) {
      if (ferme) throw new Refus(503, 'le studio s\'arrête', 'arret');
      let o = ouverts.get(projet);
      if (!o) {
        const max = plafonds().projetsOuverts;
        // Une limite baissée depuis se retrouve ici : plusieurs projets au repos peuvent céder la place.
        while (ouverts.size >= max && !ouverts.has(projet)) {
          const repos = [...ouverts.values()].filter((x) => !x.enCours).sort((a, b) => a.vu - b.vu)[0];
          if (!repos) throw new Refus(503, 'trop de projets sont ouverts en ce moment : réessayez dans quelques minutes', 'trop-de-projets-ouverts');
          await arreter(repos);
        }
        o = ouverts.get(projet) ?? lancer(projet);
      }
      o.vu = Date.now();
      return o.pret;
    },
    /** Le projet répond-il dans ce délai ? Lancé au besoin ; un refus est jeté, comme par `ouvrir`. */
    async pretSous(projet, ms) {
      let t;
      try { return await Promise.race([this.ouvrir(projet).then(() => true), new Promise((ok) => { t = setTimeout(ok, ms, false); })]); } finally { clearTimeout(t); }
    },
    /** Compte une requête en cours : un projet qui travaille n'est jamais arrêté pour inactivité. */
    occuper,
    demander,
    /** Tue le processus d'un projet qui ne répond plus ; le brouillon est sur le disque. */
    tuer(o) {
      // Retiré tout de suite : la requête suivante en lance un neuf, sans tomber sur celui qui meurt.
      for (const [projet, x] of ouverts) if (x === o) ouverts.delete(projet);
      o.enfant.kill('SIGKILL');
      return o.fini;
    },
    /** Place pour l'essai de cette personne ; plein, un essai sans requête depuis `ESSAI_AU_REPOS` cède la sienne. */
    async placerEssai(projet, personne) {
      const tous = [...ouverts].flatMap(([p, o]) => [...o.essais].map(([qui, e]) => ({ p, o, qui, vu: e.vu })));
      if (tous.some((e) => e.p === projet && e.qui === personne) || tous.length < plafonds().essais) return;
      const vieux = tous.sort((a, b) => a.vu - b.vu)[0];
      if (Date.now() - vieux.vu < ESSAI_AU_REPOS) throw new Refus(503, 'trop d\'essais sont en cours dans le studio : réessayez dans quelques minutes', 'trop-d-essais-ouverts');
      vieux.o.essais.delete(vieux.qui);
      await this.demander(vieux.o, 'quitterEssai', { personne: vieux.qui });
    },
    ouvert: (projet) => ouverts.get(projet) ?? null,
    async fermer() { ferme = true; clearInterval(horloge); await Promise.all([...ouverts.values()].map(arreter)); },
  };
}
