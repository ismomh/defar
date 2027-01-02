// Empreintes par fichier et par élément (docs/conception-studio-echelle.md, décision 14) : de quoi savoir qu'un
// fichier ou un élément a changé sans comparer tout l'espace. Le 14 les calcule et les sert (index du modèle,
// fiche d'un élément, flux poussé) ; la péremption des propositions reste globale (empreinteEspace) jusqu'au 13.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** SHA-256 (hexadécimal) d'un document JSON, tel qu'il est écrit en mémoire. */
export const empreinteDocument = (doc) => createHash('sha256').update(JSON.stringify(doc) ?? 'undefined').digest('hex');

/** Empreinte courte servie par l'index : 12 caractères. */
export const empreinteCourte = (h) => (typeof h === 'string' ? h.slice(0, 12) : null);

/**
 * Empreinte de chaque fichier de l'espace : Map chemin → SHA-256. Une ressource (fichier non JSON, src/ressources.js)
 * y entre par l'empreinte de son contenu, préfixée « ressource: » : la péremption par fichiers, la base du brouillon et
 * les caches qui suivent ces empreintes voient un gabarit ou une image remplacés (docs/conception-documents.md, section 9).
 */
export function empreintesFichiers(espace, textes = null) {
  // `textes` : le JSON de chaque fichier, déjà calculé (même valeur que JSON.stringify), pour ne le faire qu'une fois.
  const empreinte = (f, doc) => (textes?.has(f) ? createHash('sha256').update(textes.get(f) ?? 'undefined').digest('hex') : empreinteDocument(doc));
  return new Map([
    ...[...espace.fichiers].map(([f, doc]) => [f, empreinte(f, doc)]),
    ...[...(espace.illisibles ?? [])].map(([f, x]) => [f, `illisible:${empreinteDocument(x.texte)}`]),
    ...[...(espace.ressources ?? [])].map(([f, r]) => [f, `ressource:${r.empreinte}`]),
  ]);
}

/** Fichiers ajoutés, retirés ou changés entre deux tables d'empreintes, triés. */
export function fichiersChanges(avant, apres) {
  const changes = new Set();
  for (const [f, h] of apres) if (avant?.get(f) !== h) changes.add(f);
  for (const f of avant?.keys() ?? []) if (!apres.has(f)) changes.add(f);
  return [...changes].sort();
}

/**
 * Contenu d'un élément dans l'espace (ce que hache son empreinte), ou undefined s'il n'existe pas. L'élément est
 * désigné comme dans l'index du modèle : { sorte, module, nom, fonctionnalite?, cycle?, entite? }.
 */
export function contenuElement(espace, { sorte, module, nom, fonctionnalite, cycle, entite }) {
  const lire = (f) => espace.fichiers.get(f);
  const fct = (f) => `modules/${module}/features/${f}`;
  switch (sorte) {
    case 'module': return lire(`modules/${module}/module.json`);
    case 'fonctionnalite': return lire(`${fct(nom)}/feature.json`);
    case 'entite': return lire(`modules/${module}/domain.json`)?.entities?.[nom];
    case 'membre': {
      const e = lire(`modules/${module}/domain.json`)?.entities?.[entite];
      return e?.attributes?.[nom] ?? e?.relations?.[nom];
    }
    case 'enumeration': return lire(`modules/${module}/domain.json`)?.enums?.[nom];
    case 'cycle': {
      const w = lire(`${fct(fonctionnalite)}/${nom}.json`);
      return w?.type === 'workflow' ? w : undefined;
    }
    case 'transition': {
      const w = lire(`${fct(fonctionnalite)}/${cycle}.json`);
      return w?.type === 'workflow' ? (w.transitions ?? []).find((t) => t?.id === nom) : undefined;
    }
    case 'automatisme': {
      const d = lire(`${fct(fonctionnalite)}/${nom}.json`);
      return typeof d?.type === 'string' && d.type !== 'workflow' ? d : undefined;
    }
    // Numéro automatique : l'attribut numéroté et les transitions qui l'attribuent. Réaction : un abonnement.
    case 'numero': {
      const a = lire(`modules/${module}/domain.json`)?.entities?.[entite]?.attributes?.[nom];
      if (!a?.sequence) return undefined;
      const attributions = [];
      for (const [f, d] of espace.fichiers) {
        if (!f.startsWith(`modules/${module}/features/`) || d?.type !== 'workflow' || d.entity !== entite) continue;
        for (const t of d.transitions ?? []) if ((t.onComplete ?? []).some((x) => x?.assign === nom)) attributions.push([f.split('/')[3], t.id]);
      }
      return { attribut: a, attributions };
    }
    case 'reaction': return lire(`${fct(fonctionnalite)}/subscriptions.json`)?.subscriptions?.find((s) => s?.id === nom);
    case 'ecran': return lire(`${fct(fonctionnalite)}/screens/${nom}.json`);
    case 'regle': {
      if (fonctionnalite) return lire(`${fct(fonctionnalite)}/rules.json`)?.rules?.[nom];
      for (const f of lire(`modules/${module}/module.json`)?.features ?? []) {
        const r = lire(`${fct(f)}/rules.json`)?.rules?.[nom];
        if (r) return r;
      }
      return undefined;
    }
    case 'action': {
      for (const f of fonctionnalite ? [fonctionnalite] : lire(`modules/${module}/module.json`)?.features ?? []) {
        const a = lire(`${fct(f)}/actions.json`)?.actions?.[nom];
        if (a) return a;
      }
      return undefined;
    }
    case 'role': return lire(`modules/${module}/roles.json`)?.roles?.[nom];
    case 'droits': return lire(`modules/${module}/roles.json`);
    case 'roleApplicatif': return lire('app.json')?.roles?.[nom];
    case 'droitsApplication': return lire('app.json')?.roles ?? null;
    case 'parametre': return lire(`modules/${module}/settings.json`)?.settings?.[nom];
    // Document d'un enregistrement (docs/conception-documents.md, étape 7) : sa définition dans documents.json.
    case 'document': return lire(`modules/${module}/documents.json`)?.documents?.[nom];
    // Reprise de données (docs/conception-reprise.md, étape 5) : sa déclaration dans imports.json.
    case 'reprise': return lire(`modules/${module}/imports.json`)?.imports?.[nom];
    case 'scenario': return lire(`${fct(fonctionnalite)}/scenarios.json`)?.scenarios?.find((s) => s?.id === nom);
    // Le besoin (page Besoin, saisies des exigences et des hypothèses, conception-edition-directe.md, section 15).
    case 'besoin': return lire('requirements.json');
    case 'application': return lire('app.json');
    // Jeu d'essai : un projet qui n'en a pas encore a une fiche vide, d'où s'ajoute le premier persona.
    case 'jeuEssai': { const t = lire('trial.json'); return { clock: t?.clock ?? null, personas: t?.personas ?? {} }; }
    // Données d'essai d'un objet : ses jeux du module, et ses lignes de trial.json (objet du catalogue compris).
    case 'donnees': return {
      jeux: Object.fromEntries([...espace.fichiers].filter(([f, d]) => f.startsWith(`modules/${module}/data/`) && d?.entity === nom).sort(([a], [b]) => (a < b ? -1 : 1))),
      essai: (lire('trial.json')?.data ?? []).filter((d) => d?.entity === `${module}:${nom}`),
    };
    default: return undefined;
  }
}

/** Empreinte d'un élément (SHA-256 de son contenu), ou null s'il n'existe pas. */
export function empreinteElement(espace, element) {
  const c = contenuElement(espace, element);
  return c == null ? null : empreinteDocument(c);
}

/**
 * Empreinte d'un dossier lu sur le disque, hors de l'espace (catalogue, parties à implémenter) : chemins, tailles
 * et dates de modification de ses fichiers (dossiers et fichiers cachés exclus) ; null s'il n'existe pas. On ne
 * relit pas les contenus à chaque appel : un fichier réécrit sans changer ni de taille ni de date passerait
 * inaperçu, compromis consigné (docs/conception-studio-echelle.md, note de l'étape 2, écart 9).
 * `filtre(cheminRelatif, estDossier)` peut écarter une partie du dossier.
 */
export function empreinteDossier(dossier, { filtre = () => true } = {}) {
  if (!dossier || !existsSync(dossier)) return null;
  const racine = resolve(dossier);
  const h = createHash('sha256');
  const parcourir = (rep) => {
    for (const nom of readdirSync(rep).sort()) {
      if (nom.startsWith('.')) continue;
      const chemin = join(rep, nom);
      const st = statSync(chemin);
      const rel = chemin.slice(racine.length + 1);
      if (!filtre(rel, st.isDirectory())) continue;
      if (st.isDirectory()) parcourir(chemin);
      else h.update(`${rel}\0${st.size}\0${st.mtimeMs}\0`);
    }
  };
  parcourir(racine);
  return h.digest('hex');
}

/**
 * Empreinte des parties à implémenter d'un projet (modules/<module>/implementations/**), que l'espace ne charge
 * pas (seuls les fichiers JSON y entrent) et que le moteur de l'aperçu importe.
 */
export function empreinteImplementations(dossier) {
  return empreinteDossier(join(dossier ?? '', 'modules'), {
    filtre: (rel, estDossier) => {
      const p = rel.split(/[\\/]/);
      return p.length === 1 ? estDossier : p[1] === 'implementations';
    },
  });
}
