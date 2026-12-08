// Contrôles des capacités activables (docs/conception-capacites.md, section 7 ; docs/validateur.md,
// « Capacités ») et relevé rendu par verifierProjet à côté des anomalies (décision 4).
//
// Codes : capacite-non-activee, dependance-de-capacite, activation-hors-catalogue ; le message de
// type-element-inconnu est enrichi par messageTypeInconnu (appelé par resoudreType). Les usages d'un
// module du catalogue comptent, mais l'anomalie va sur ce que l'analyste a écrit (app.json). Sans
// catalogue, les modules du catalogue ne sont pas chargés : aucune anomalie ne porte sur eux.
import { pointeur } from './anomalies.js';
import { CAPACITES_DU_NOYAU, activeeDansLeNoyau, releverCapacites } from './capacites.js';

/** Nombre d'usages cités dans le message de capacite-non-activee. */
const USAGES_CITES = 5;

const citer = (usages) => {
  const cites = usages.slice(0, USAGES_CITES).map((u) => `${u.fichier}${u.chemin ? ` ${u.chemin}` : ''}`).join(' ; ');
  const reste = usages.length - USAGES_CITES;
  return reste > 0 ? `${cites} (et ${reste} autre${reste > 1 ? 's' : ''})` : cites;
};

/** Libellé d'une capacité pour un message : « Libellé » (nom). */
const nommer = (label, nom) => (label ? `« ${label} » (${nom})` : `« ${nom} »`);

/**
 * Vérifie les capacités du projet et rend son relevé. v : la vérification en cours (validateur.js),
 * appelée après les modules.
 */
export function verifierCapacites(v) {
  const { projet, app } = v;
  const releve = releverCapacites(projet, { examinable: (nom) => Boolean(v.examinable(nom)) });

  // Un bloc activation n'apparaît que dans un module du catalogue (comme le code des types).
  for (const m of v.modules.values()) {
    if (m.origine === 'local' && v.examinable(m.nom) && m.module.activation !== undefined) {
      v.erreur('activation-hors-catalogue', m.fichiers.module, '/activation',
        `le module local « ${m.nom} » déclare un bloc activation : seul un module du catalogue est une capacité (le projet l'active en le déclarant dans modules.catalog)`);
    }
  }

  // Capacité du noyau utilisée sans être activée : une anomalie par capacité, sur le premier usage du
  // projet, ou sur app.json si seuls des modules du catalogue s'en servent.
  for (const c of releve.capacites) {
    if (c.origine !== 'noyau' || c.activee || !c.usages.length) continue;
    const def = CAPACITES_DU_NOYAU[c.capacite];
    const locaux = c.usages.filter((u) => v.modules.get(moduleDuFichier(v, u.fichier))?.origine === 'local');
    const etat = c.source === 'activations'
      ? `activations.${c.capacite} vaut false dans app.json`
      : `elle est au besoin et activations.${c.capacite} n'est pas écrit dans app.json`;
    const remede = `activez-la (activerCapacite, capacité « ${c.capacite} ») ou retirez ces usages`;
    if (locaux.length) {
      v.erreur('capacite-non-activee', locaux[0].fichier, locaux[0].chemin,
        `la capacité ${nommer(def.label, c.capacite)} n'est pas activée (${etat}), mais le modèle s'en sert : ${citer(c.usages)} ; ${remede}`);
    } else {
      const fournisseurs = [...new Set(c.usages.map((u) => moduleDuFichier(v, u.fichier)))].map((n) => `« ${n} »`).join(', ');
      v.erreur('capacite-non-activee', 'app.json', pointeur('activations', c.capacite),
        `la capacité ${nommer(def.label, c.capacite)} n'est pas activée (${etat}), mais le module du catalogue ${fournisseurs} s'en sert : ${citer(c.usages)} ; activez-la (activerCapacite, capacité « ${c.capacite} ») ou retirez ce module`);
    }
  }

  // Capacité activée qui en requiert une qui ne l'est pas (pas de cascade : chaque exigence une fois).
  const activeeOuDeclaree = (nom) => {
    if (CAPACITES_DU_NOYAU[nom]) return activeeDansLeNoyau(app, nom);
    return (app.modules.catalog ?? []).some((d) => d.name === nom);
  };
  const libelleRequis = (nom) => {
    if (CAPACITES_DU_NOYAU[nom]) return nommer(CAPACITES_DU_NOYAU[nom].label, nom);
    const dispo = projet.catalogueDisponible?.[nom];
    if (dispo) return nommer(dispo.activation?.label ?? dispo.label, nom);
    return `« ${nom} »`;
  };
  const verifierExigences = (nom, label, requires, fichier, chemin) => {
    for (const requis of requires ?? []) {
      if (activeeOuDeclaree(requis)) continue;
      const introuvable = !CAPACITES_DU_NOYAU[requis] && projet.catalogueFourni && !projet.catalogueDisponible?.[requis];
      v.erreur('dependance-de-capacite', fichier, chemin,
        `la capacité ${nommer(label, nom)} requiert la capacité ${libelleRequis(requis)}, qui n'est pas activée`
        + (introuvable ? ' et que le catalogue ne propose pas' : ` : activez-la d'abord (activerCapacite, capacité « ${requis} »)`));
    }
  };
  for (const [nom, def] of Object.entries(CAPACITES_DU_NOYAU)) {
    if (activeeOuDeclaree(nom)) verifierExigences(nom, def.label, def.requires, 'app.json', pointeur('activations', nom));
  }
  (app.modules.catalog ?? []).forEach(({ name }, i) => {
    const m = v.examinable(name);
    if (m?.origine !== 'catalogue' || !m.module.activation) return;
    verifierExigences(name, m.module.activation.label, m.module.activation.requires, 'app.json', pointeur('modules', 'catalog', i));
  });

  return releve;
}

/** Module qui contient un fichier du projet (par le préfixe de ses fichiers affichés), ou undefined. */
function moduleDuFichier(v, fichier) {
  for (const m of v.modules.values()) if (m.affiche && fichier.startsWith(`${m.affiche}/`)) return m.nom;
  return undefined;
}

/**
 * Complément du message de type-element-inconnu quand un module du dossier du catalogue fournit le type
 * (décision 6) : capacité disponible mais non activée (activerCapacite), ou module déclaré par le projet
 * mais absent des dépendances du module (ajouterDependance). Chaîne vide sinon.
 */
export function messageTypeInconnu(v, m, type) {
  const disponibles = Object.entries(v.projet.catalogueDisponible ?? {}).filter(([, d]) => d.elementTypes.includes(type));
  if (!disponibles.length) return '';
  const declares = new Set((v.app.modules.catalog ?? []).map((d) => d.name));
  const phrases = disponibles.map(([nom, d]) => {
    const contrainte = d.version ? `^${d.version.split('.').slice(0, 2).join('.')}` : null;
    if (declares.has(nom)) {
      return `le module du catalogue « ${nom} », déclaré par le projet, le fournit : ajoutez-le aux dépendances du module « ${m.nom} » (ajouterDependance, module « ${m.nom} », dependance « ${nom} », utilise ["elementTypes.${type}"])`;
    }
    if (d.activation) {
      return `il vient de la capacité ${nommer(d.activation.label, nom)}, disponible au catalogue mais non activée : activez-la d'abord (activerCapacite, capacité « ${nom} », module « ${m.nom} »${contrainte ? `, version « ${contrainte} »` : ''})`;
    }
    return `il vient du module du catalogue « ${nom} », que le projet ne déclare pas : déclarez-le (ajouterDependance, module « ${m.nom} », dependance « ${nom} »${contrainte ? `, version « ${contrainte} »` : ''}, utilise ["elementTypes.${type}"])`;
  });
  return ` ; ${phrases.join(' ; ')}`;
}
