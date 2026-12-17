// Contrôles des capacités activables (docs/conception-capacites.md, section 7 ; docs/validateur.md,
// « Capacités ») et relevé rendu par verifierProjet à côté des anomalies (décision 4).
//
// Codes : capacite-non-activee, dependance-de-capacite, activation-hors-catalogue, capacite-homonyme, notion-differee ;
// le message de dependance-absente-du-manifeste est enrichi par messageDependanceAbsente, celui de
// type-element-inconnu est enrichi par messageTypeInconnu (appelé par resoudreType). Les usages d'un
// module du catalogue comptent, mais l'anomalie va sur ce que l'analyste a écrit (app.json). Sans
// catalogue, les modules du catalogue ne sont pas chargés : aucune anomalie ne porte sur eux.
import { pointeur } from './anomalies.js';
import {
  CAPACITES_DU_NOYAU, NOTIONS_DIFFEREES, activeeDansLeNoyau, contrainteProposee, modulesExamines, notionsDifferees, releverCapacites,
} from './capacites.js';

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

  // Un module du catalogue qui porte un bloc activation sous le nom d'une capacité du noyau : les deux se
  // confondraient (activations, requires, relevé). L'analyste ne peut pas modifier le module : l'anomalie
  // va sur sa déclaration dans app.json.
  (app.modules.catalog ?? []).forEach(({ name }, i) => {
    const m = v.examinable(name);
    if (m?.origine !== 'catalogue' || !m.module.activation || !CAPACITES_DU_NOYAU[name]) return;
    v.erreur('capacite-homonyme', 'app.json', pointeur('modules', 'catalog', i),
      `le module du catalogue « ${name} » se déclare capacité sous le nom d'une capacité du noyau ${nommer(CAPACITES_DU_NOYAU[name].label, name)} : `
      + `un nom de capacité du noyau est réservé ; retirez ce module ou prenez-en une version renommée`);
  });

  // Capacité du noyau utilisée sans être activée : une anomalie par capacité, sur le premier usage du
  // projet, ou sur app.json si seuls des modules du catalogue s'en servent.
  for (const c of releve.capacites) {
    if (c.origine !== 'noyau' || c.activee || !c.usages.length) continue;
    const def = CAPACITES_DU_NOYAU[c.capacite];
    // Organisation et cloisonnement (docs/conception-cloisonnement.md, section 9, cascade) : un lieu déjà en
    // anomalie (segment de dataScope inconnu : reference-inconnue) ne reçoit pas capacite-non-activee.
    const enAnomalie = (u) => c.capacite === 'organization' && v.anomalies.some((a) => a.gravite === 'erreur' && a.fichier === u.fichier && a.chemin === u.chemin);
    if (c.usages.every(enAnomalie)) continue;
    const locaux = c.usages.filter((u) => !enAnomalie(u) && v.modules.get(moduleDuFichier(v, u.fichier))?.origine === 'local');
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

  // Notion différée bloquante (section 8) : elle promet une restriction qu'aucune cible n'applique. Pas
  // de cascade : un lieu déjà en anomalie (cloisonnement sur un membre inconnu) n'en reçoit pas d'autre.
  // Dans un module du catalogue, l'anomalie va sur sa déclaration dans app.json, qui le nomme.
  const examine = (nom) => Boolean(v.examinable(nom));
  const dejaSignale = (fichier, chemin) => v.anomalies.some((a) => a.gravite === 'erreur' && a.fichier === fichier && a.chemin === chemin);
  for (const d of notionsDifferees(projet, modulesExamines(projet, examine))) {
    if (d.effet !== 'bloquante' || dejaSignale(d.fichier, d.chemin)) continue;
    const def = NOTIONS_DIFFEREES[d.notion];
    const promesse = `la notion « ${def.label} » (${d.notion}) est acceptée par le schéma, mais ni l'application de référence ni aucune cible ne l'applique (${def.sonde})`;
    const suite = def.executeePar ? ` ; elle viendra avec le ${def.executeePar}` : '';
    const m = d.module ? v.modules.get(d.module) : null;
    if (m?.origine === 'catalogue') {
      const i = (app.modules.catalog ?? []).findIndex((x) => x.name === d.module);
      v.erreur('notion-differee', 'app.json', pointeur('modules', 'catalog', Math.max(i, 0)),
        `le module du catalogue « ${d.module} » se sert d'une notion différée (${d.fichier} ${d.chemin}) : ${promesse}${suite} ; retirez ce module ou prenez une version qui ne s'en sert pas`);
    } else {
      v.erreur('notion-differee', d.fichier, d.chemin, `${promesse}${suite} ; retirez-la`);
    }
  }

  return releve;
}

/** Module qui contient un fichier du projet (par le préfixe de ses fichiers affichés), ou undefined. */
function moduleDuFichier(v, fichier) {
  for (const m of v.modules.values()) if (m.affiche && fichier.startsWith(`${m.affiche}/`)) return m.nom;
  return undefined;
}

/** Contrainte de version proposée pour un module du catalogue disponible : « ^majeure.mineure », ou null. */
const contrainteDe = (d) => contrainteProposee(d.version);

/**
 * Phrase qui nomme une capacité du catalogue disponible mais non activée (décision 6) : « il vient de la
 * capacité « Libellé » (nom), disponible au catalogue mais non activée : activez-la (activerCapacite…) ».
 * nomModule : module dont l'usage est en cause, cité dans l'opération quand il est connu.
 */
function phraseCapaciteDisponible(nom, d, nomModule) {
  const contrainte = contrainteDe(d);
  return `il vient de la capacité ${nommer(d.activation.label, nom)}, disponible au catalogue mais non activée : activez-la`
    + `${nomModule ? ' d\'abord' : ''} (activerCapacite, capacité « ${nom} »${nomModule ? `, module « ${nomModule} »` : ''}${contrainte ? `, version « ${contrainte} »` : ''})`;
}

/**
 * Complément du message de dependance-absente-du-manifeste quand le module visé est une capacité du
 * dossier du catalogue (bloc activation) : la dépendance écrite est un usage de cette capacité, non
 * activée faute de déclaration dans modules.catalog. Chaîne vide sinon (module de contenu, inconnu, ou
 * catalogue non fourni).
 */
export function messageDependanceAbsente(projet, nom) {
  const d = projet.catalogueDisponible?.[nom];
  return d?.activation ? ` ; ${phraseCapaciteDisponible(nom, d)}` : '';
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
    const contrainte = contrainteDe(d);
    if (declares.has(nom)) {
      return `le module du catalogue « ${nom} », déclaré par le projet, le fournit : ajoutez-le aux dépendances du module « ${m.nom} » (ajouterDependance, module « ${m.nom} », dependance « ${nom} », utilise ["elementTypes.${type}"])`;
    }
    if (d.activation) return phraseCapaciteDisponible(nom, d, m.nom);
    return `il vient du module du catalogue « ${nom} », que le projet ne déclare pas : déclarez-le (ajouterDependance, module « ${m.nom} », dependance « ${nom} »${contrainte ? `, version « ${contrainte} »` : ''}, utilise ["elementTypes.${type}"])`;
  });
  return ` ; ${phrases.join(' ; ')}`;
}
