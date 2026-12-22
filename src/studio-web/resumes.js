// Ce que l'accueil dit de chaque projet sans l'ouvrir : brouillon, dernière version, erreurs du modèle. Calculé par le
// processus du projet après chaque écriture et à chaque ouverture, puis gardé dans <donnees>/studio/resumes/. Un résumé
// n'est qu'un affichage : perdu ou en retard, il se recalcule, et aucun droit n'en dépend.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ATTENTE = 400;
/** Temps qu'une visite de l'accueil accorde aux résumés en retard, avant de montrer ceux qu'elle a. */
const PATIENCE = 1500;

/** `calculer(projet)` rend { brouillon, version, erreurs }. */
export function creerResumes({ donnees, calculer, attente = ATTENTE }) {
  const dossier = join(donnees, 'studio', 'resumes');
  mkdirSync(dossier, { recursive: true, mode: 0o700 });
  const fichier = (projet) => join(dossier, `${projet}.json`);
  const prevus = new Map(); // projet → minuterie
  let file = Promise.resolve();
  let ferme = false;

  async function refaire(projet) {
    if (ferme) return;
    try {
      const r = await calculer(projet);
      writeFileSync(`${fichier(projet)}.neuf`, JSON.stringify(r), { mode: 0o600 });
      renameSync(`${fichier(projet)}.neuf`, fichier(projet));
    } catch (e) { if (!ferme) console.error(`résumé de ${projet} : ${e.message}`); }
  }
  const lancer = (projet) => { clearTimeout(prevus.get(projet)); prevus.delete(projet); file = file.then(() => refaire(projet)); };

  return {
    lire(projet) { try { return existsSync(fichier(projet)) ? JSON.parse(readFileSync(fichier(projet), 'utf8')) : null; } catch { return null; } },
    /** Recalcule bientôt, un projet à la fois ; des écritures rapprochées n'en font qu'un. */
    prevoir(projet) {
      if (ferme || prevus.has(projet)) return;
      const t = setTimeout(() => lancer(projet), attente);
      t.unref();
      prevus.set(projet, t);
    },
    /** Avant de montrer ces projets : les résumés en retard ou absents, dans la limite de PATIENCE. */
    async aJour(liste) {
      for (const p of liste) if (prevus.has(p) || !existsSync(fichier(p))) lancer(p);
      let t;
      await Promise.race([file, new Promise((ok) => { t = setTimeout(ok, PATIENCE); })]);
      clearTimeout(t);
    },
    /** Recalcule tout de suite : le projet vient d'être créé. */
    refaire(projet) { file = file.then(() => refaire(projet)); return file; },
    async fermer() { ferme = true; for (const t of prevus.values()) clearTimeout(t); await file; },
  };
}
