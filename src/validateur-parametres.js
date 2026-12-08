// Contrôles des paramètres applicatifs (docs/conception-parametres.md, section 10 ; docs/validateur.md,
// « Paramètres applicatifs ») : déclarations de settings.json, exports.settings, rubrique settings de
// roles.json, lectures par l'opérateur setting (existence, dépendance, export), refus dans les droits
// (y compris à travers une règle appelée), comparaisons de natures différentes dans les cas simples,
// valeurs posées par les scénarios.
//
// Codes : parametre-applicatif-hors-bornes, parametre-applicatif-type-incompatible,
// parametre-applicatif-non-exporte, parametre-applicatif-dans-les-droits ; existants : reference-inconnue,
// valeur-hors-enumeration, dependance-non-declaree, absent-de-uses (avertissement).
import { pointeur } from './anomalies.js';
import { OPERATEURS_DE_LISTE } from './operateurs.js';
import {
  NATURE_DU_TYPE, LIBELLE_NATURE, natureDeLAttribut, natureDuLitteral, controlerValeur, codesDeLEnumeration, parametresDuModule, lecturesDuDocument,
} from './parametres.js';

const COMPARAISONS = new Set(['==', '===', '!=', '!==', '<', '<=', '>', '>=']);
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const ecrire = (x) => JSON.stringify(x) ?? String(x);

/** settings.json du module illisible ou invalide : on ne conclut sur aucun nom. */
const inconnaissable = (m) => Boolean(m.parametresPresents && !m.settings);

/**
 * Déclarations d'un module : énumération, défaut, bornes ; exports.settings ; droits des rôles ; refus d'un
 * paramètre dans les filtres de rôle. Appelé après le domaine et les règles (v.regles).
 */
export function verifierParametres(v, m) {
  const fichier = m.fichiers.settings;
  for (const [nom, def] of parametresDuModule(m)) {
    const base = ['settings', nom];
    if (def.type === 'enum') {
      const codes = codesDeLEnumeration(m.domain, def.enum);
      if (!codes) {
        v.erreur('reference-inconnue', fichier, pointeur(...base, 'enum'), `l'énumération « ${def.enum} » n'existe pas dans le domaine du module « ${m.nom} »`);
      } else if (!codes.includes(def.default)) {
        v.erreur('valeur-hors-enumeration', fichier, pointeur(...base, 'default'), `« ${def.default} » n'est pas une valeur de l'énumération « ${def.enum} » (${codes.join(', ')})`);
      }
      continue;
    }
    const { min, max } = def;
    if (min !== undefined && max !== undefined && controlerValeur({ type: def.type, max }, min) !== null) {
      v.erreur('parametre-applicatif-hors-bornes', fichier, pointeur(...base, 'max'), `le paramètre « ${nom} » a une borne max (${max}) inférieure à sa borne min (${min})`);
      continue;
    }
    const probleme = controlerValeur(def, def.default);
    if (probleme) {
      v.erreur('parametre-applicatif-hors-bornes', fichier, pointeur(...base, 'default'), `le défaut de « ${nom} » sort de ses bornes : ${probleme.message}`);
    }
  }

  if (!inconnaissable(m)) {
    (m.module.exports?.settings ?? []).forEach((nom, i) => {
      if (!Object.hasOwn(m.settings?.settings ?? {}, nom)) {
        v.erreur('reference-inconnue', m.fichiers.module, pointeur('exports', 'settings', i), `le paramètre exporté « ${nom} » n'est pas déclaré dans settings.json du module`);
      }
    });
    for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
      for (const nom of Object.keys(role.settings ?? {})) {
        if (!Object.hasOwn(m.settings?.settings ?? {}, nom)) {
          v.erreur('reference-inconnue', m.fichiers.roles, pointeur('roles', nomRole, 'settings', nom), `le paramètre « ${nom} » n'est pas déclaré dans settings.json du module « ${m.nom} »`);
        }
      }
    }
  }
  verifierDroitsSansParametre(v, m);
}

/**
 * Paramètre lu par { "setting": ref } depuis le module m : { def, module } (def null si les métadonnées
 * manquent), ou null. Avec signaler, les erreurs sont signalées (sinon la résolution est silencieuse).
 */
export function resoudreParametre(v, m, ref, fichier, chemin, { signaler = true, sansUses = false } = {}) {
  const erreur = (...args) => { if (signaler) v.erreur(...args); };
  const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  if (prefixe === m.nom) {
    if (inconnaissable(m)) return { def: null, module: m };
    const def = m.settings?.settings?.[nom];
    if (!def) {
      erreur('reference-inconnue', fichier, chemin, `le paramètre applicatif « ${nom} » n'est pas déclaré dans settings.json du module « ${m.nom} »`);
      return null;
    }
    return { def, module: m };
  }
  const dep = (m.module.dependsOn ?? []).find((d) => d.module === prefixe);
  if (!dep) {
    erreur('dependance-non-declaree', fichier, chemin, `« ${ref} » : le module « ${m.nom} » ne déclare pas de dépendance vers « ${prefixe} » dans module.json`);
    return null;
  }
  // Un paramètre non exporté suffit à refuser la lecture : uses n'est regardé qu'ensuite.
  const cible = v.examinable(prefixe);
  if (cible && !(cible.module.exports?.settings ?? []).includes(nom)) {
    erreur('parametre-applicatif-non-exporte', fichier, chemin, `le module « ${prefixe} » n'exporte pas de paramètre applicatif « ${nom} »`);
    return null;
  }
  if (signaler && !sansUses && dep.uses && !dep.uses.includes(`settings.${nom}`)) {
    v.avertissement('absent-de-uses', fichier, chemin, `« ${ref} » est lu mais settings.${nom} ne figure pas dans uses de la dépendance`);
  }
  if (!cible) return { def: null, module: null };
  return { def: cible.settings?.settings?.[nom] ?? null, module: cible };
}

/** Nature de la valeur d'un paramètre lu depuis m, ou null (paramètre inconnu, métadonnées absentes). */
function natureDuParametre(v, m, ref) {
  const r = resoudreParametre(v, m, ref, null, null, { signaler: false });
  return r?.def ? NATURE_DU_TYPE[r.def.type] ?? null : null;
}

const refDe = (operande) => {
  if (!estObjet(operande) || Object.keys(operande).length !== 1 || !Object.hasOwn(operande, 'setting')) return null;
  const arg = Array.isArray(operande.setting) && operande.setting.length === 1 ? operande.setting[0] : operande.setting;
  return typeof arg === 'string' && arg !== '' ? arg : null;
};

/**
 * Comparaisons d'un paramètre à une valeur de nature différente, dans les cas simples (section 10) : un
 * littéral, ou une variable qui nomme un attribut typé de l'entité (ni chemin, ni paramètre de règle, ni
 * élément d'une liste). Le reste (calculs, règles appelées) n'est pas vu.
 */
export function verifierTypesDesParametres(v, m, entite, expr, fichier, base, { params = [] } = {}) {
  if (!m) return;
  const natureDe = (operande, dansListe) => {
    const ref = refDe(operande);
    if (ref) return { nature: natureDuParametre(v, m, ref), quoi: `le paramètre « ${ref} »`, parametre: true };
    if (estObjet(operande)) {
      const [op] = Object.keys(operande);
      if (Object.keys(operande).length !== 1 || op !== 'var' || dansListe || !entite) return null;
      const nom = Array.isArray(operande.var) ? operande.var[0] : operande.var;
      if (typeof nom !== 'string' || nom.includes('.') || params.includes(nom)) return null;
      const attribut = entite.attributes?.[nom];
      return attribut ? { nature: natureDeLAttribut(attribut.type), quoi: `l'attribut « ${nom} » (${attribut.type})` } : null;
    }
    if (Array.isArray(operande)) return null;
    return { nature: natureDuLitteral(operande), quoi: `la valeur ${ecrire(operande)}` };
  };
  const parcourir = (e, chemin, dansListe) => {
    if (Array.isArray(e)) { e.forEach((x, i) => parcourir(x, [...chemin, i], dansListe)); return; }
    if (!estObjet(e) || Object.keys(e).length !== 1) return;
    const [op] = Object.keys(e);
    const args = e[op];
    if (op === 'var' || op === 'setting') return;
    if ((COMPARAISONS.has(op) || op === 'in') && Array.isArray(args)) {
      let operandes = args;
      // in : un paramètre cherché dans une liste écrite (chaque élément compte) ; une sous-chaîne n'est pas vue.
      if (op === 'in') operandes = Array.isArray(args[1]) && refDe(args[0]) ? [args[0], ...args[1]] : [];
      const natures = operandes.map((o) => natureDe(o, dansListe));
      const parametre = natures.find((n) => n?.parametre && n.nature);
      if (parametre) {
        const autre = natures.find((n) => n && n !== parametre && n.nature && n.nature !== parametre.nature);
        if (autre) {
          v.erreur('parametre-applicatif-type-incompatible', fichier, pointeur(...base, ...chemin),
            `« ${op} » compare ${parametre.quoi}, ${LIBELLE_NATURE[parametre.nature]}, à ${autre.quoi}, ${LIBELLE_NATURE[autre.nature]} : la comparaison serait toujours fausse`);
        }
      }
    }
    if (OPERATEURS_DE_LISTE.has(op) && Array.isArray(args)) {
      parcourir(args[0], [...chemin, op, 0], dansListe);
      args.slice(1).forEach((a, i) => parcourir(a, [...chemin, op, i + 1], true));
      return;
    }
    if (op === 'rule') {
      const [, p] = Array.isArray(args) ? args : [args];
      if (estObjet(p)) for (const [nom, x] of Object.entries(p)) parcourir(x, [...chemin, op, 1, nom], dansListe);
      return;
    }
    parcourir(args, [...chemin, op], dansListe);
  };
  parcourir(expr, [], false);
}

/**
 * Un filtre de rôle ne lit aucun paramètre, ni directement ni à travers une règle appelée (paramètres
 * d'appel compris), de proche en proche : des droits doivent se lire dans le modèle seul (décision 5).
 * Une anomalie par filtre, sur le premier paramètre trouvé.
 */
function verifierDroitsSansParametre(v, m) {
  for (const [nomRole, role] of Object.entries(m.roles?.roles ?? {})) {
    for (const [nomEntite, droits] of Object.entries(role.entities ?? {})) {
      const filtre = estObjet(droits) ? droits.filter : null;
      if (!filtre || filtre.rule === 'toImplement') continue;
      const trouve = filtre.rule === 'expr'
        ? chercherDansExpression(v, m, filtre.expr, [], new Set())
        : chercherDansAppel(v, m, filtre.rule, Object.fromEntries(Object.entries(filtre).filter(([k]) => k !== 'rule' && k !== 'description')), [], new Set());
      if (!trouve) continue;
      const chaine = trouve.regles.length ? ` à travers ${trouve.regles.map((r) => `la règle « ${r} »`).join(', puis ')}` : '';
      v.erreur('parametre-applicatif-dans-les-droits', m.fichiers.roles, pointeur('roles', nomRole, 'entities', nomEntite, 'filter'),
        `le filtre du rôle « ${nomRole} » sur « ${nomEntite} » lit le paramètre applicatif « ${trouve.ref} »${chaine} : les droits doivent se lire dans le modèle seul ; écrivez la valeur en clair ou retirez ce filtre`);
    }
  }
}

/** Premier paramètre lu par une expression (ou une règle qu'elle appelle) : { ref (qualifié), regles } ou null. */
function chercherDansExpression(v, m, expr, regles, vues) {
  const [lecture] = lecturesDuDocument(expr);
  if (lecture) return { ref: lecture.ref.includes(':') ? lecture.ref : `${m.nom}:${lecture.ref}`, regles };
  for (const { ref, params } of appelsDeRegles(expr)) {
    const trouve = chercherDansAppel(v, m, ref, params, regles, vues);
    if (trouve) return trouve;
  }
  return null;
}

/** Appels de règles d'une expression : [{ ref, params }]. */
function appelsDeRegles(expr) {
  const appels = [];
  const parcourir = (e) => {
    if (Array.isArray(e)) { e.forEach(parcourir); return; }
    if (!estObjet(e)) return;
    for (const [op, args] of Object.entries(e)) {
      if (op === 'rule') {
        const [ref, params] = Array.isArray(args) ? args : [args];
        if (typeof ref === 'string') appels.push({ ref, params: estObjet(params) ? params : {} });
      }
      if (op !== 'var') parcourir(args);
    }
  };
  parcourir(expr);
  return appels;
}

/** Appel d'une règle depuis le module m, paramètres d'appel compris : { ref, regles } ou null. */
function chercherDansAppel(v, m, ref, params, regles, vues) {
  for (const valeur of Object.values(params ?? {})) {
    if (typeof valeur === 'string') continue; // nom d'attribut (paramètre field)
    const trouve = chercherDansExpression(v, m, valeur, regles, vues);
    if (trouve) return trouve;
  }
  const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  const proprietaire = prefixe === m.nom ? m : v.examinable(prefixe);
  const regle = proprietaire ? v.regles(proprietaire)?.get(nom)?.def : null;
  const cle = `${prefixe}:${nom}`;
  if (!regle || vues.has(cle)) return null;
  vues.add(cle);
  const suite = [...regles, cle];
  if (regle.expr !== undefined) {
    const trouve = chercherDansExpression(v, proprietaire, regle.expr, suite, vues);
    if (trouve) return trouve;
  }
  if (typeof regle.rule === 'string') return chercherDansAppel(v, proprietaire, regle.rule, regle.with ?? {}, suite, vues);
  return null;
}

/**
 * Valeurs de paramètres posées par un scénario : settings du scénario, étape setting. Une valeur hors des
 * bornes, du mauvais type ou hors de l'énumération est refusée (parametre-applicatif-hors-bornes), sauf dans
 * une étape qui attend un refus (refused).
 */
export function verifierParametresDuScenario(v, m, scenario, fichier, base) {
  const controler = (ref, valeur, chemin, cheminValeur) => {
    const r = resoudreParametre(v, m, ref, fichier, pointeur(...chemin), { sansUses: true });
    if (!r?.def) return;
    // Bornes incohérentes (min > max) : déjà signalées sur la déclaration, aucune valeur n'y entrerait.
    if (r.def.min !== undefined && r.def.max !== undefined && controlerValeur({ type: r.def.type, max: r.def.max }, r.def.min) !== null) return;
    const codes = r.def.type === 'enum' ? codesDeLEnumeration(r.module.domain, r.def.enum) ?? [] : [];
    const probleme = controlerValeur(r.def, valeur, codes);
    if (probleme) v.erreur('parametre-applicatif-hors-bornes', fichier, pointeur(...cheminValeur), `« ${ref} » : ${probleme.message}`);
  };
  for (const [ref, valeur] of Object.entries(scenario.settings ?? {})) controler(ref, valeur, [...base, 'settings', ref], [...base, 'settings', ref]);
  scenario.steps.forEach((etape, j) => {
    if (typeof etape.setting !== 'string') return;
    const chemin = [...base, 'steps', j];
    const refuse = etape.expect?.refused !== undefined && etape.expect.refused !== false;
    if (refuse) resoudreParametre(v, m, etape.setting, fichier, pointeur(...chemin, 'setting'), { sansUses: true });
    else controler(etape.setting, etape.value, [...chemin, 'setting'], [...chemin, 'value']);
  });
}
