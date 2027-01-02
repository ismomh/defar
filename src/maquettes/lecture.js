// Lecture en français des éléments du modèle cités dans les annotations : expressions JSON Logic simples,
// règles nommées, approbateurs, contraintes du domaine. Rend du texte ; une expression trop riche n'est pas
// mal traduite : elle est dite par une phrase de repli, jamais en JSON (« Jamais de JSON à l'écran »,
// docs/studio.md ; docs/conception-studio-echelle.md, section 9). Le studio s'en sert aussi (gardes de
// transition, conditions d'étape, fiche d'une règle).

import { familleDe, motDeComparaison } from '../comparaisons-dites.js';

const COMPARATEURS = new Set(['==', '===', '!=', '!==', '<', '<=', '>', '>=']);
/** Opérateurs dont la valeur a toujours la même famille, quels que soient leurs arguments. */
const FAMILLE_RENDUE = { today: 'date', startOf: 'date', endOf: 'date', now: 'instant', currentUser: 'objet', '+': 'nombre', '-': 'nombre', '*': 'nombre', '/': 'nombre', '%': 'nombre', daysBetween: 'nombre', hoursBetween: 'nombre', workingDays: 'nombre', datePart: 'nombre' };
const JOUR = /^(\d{4})-(\d\d)-(\d\d)$/;
/** « 1 500 000 », « 2,5 » : un nombre comme on l'écrit en français. */
const nombreLu = (n) => n.toLocaleString('fr-FR', { maximumFractionDigits: 10 });

/** Libellé d'un chemin d'attribut (« salle.capacite » → « Salle › Capacité »). */
export function libelleDeChemin(modele, entite, chemin) {
  const parts = [];
  let e = modele.entities[entite];
  for (const seg of String(chemin).split('.')) {
    const m = e?.members?.[seg];
    parts.push(m?.label ?? seg);
    e = m?.kind === 'relation' ? modele.entities[m.target] : null;
  }
  return parts.join(' › ');
}

function membreDuChemin(modele, entite, chemin) {
  let e = modele.entities?.[entite];
  let m = null;
  for (const seg of String(chemin).split('.')) {
    m = e?.members?.[seg];
    e = m?.kind === 'relation' ? modele.entities[m.target] : null;
  }
  return m;
}

/** Phrase d'une expression que le studio ne sait pas dire (ni JSON, ni traduction approximative). */
export const REPLI_EXPRESSION = 'une condition que le studio ne sait pas encore dire';

/**
 * Phrase de repli des pages de maquettes (`npm run maquettes`, aperçu) : elle ne nomme pas le studio, puisque
 * les pages se lisent aussi hors de lui.
 */
export const REPLI_MAQUETTES = 'une condition qui ne se dit pas encore en phrase';

/** Libellé d'un paramètre applicatif (settings du modèle résolu), cité par l'opérateur « setting ». */
function libelleDeParametre(modele, module, nom) {
  const ref = String(nom).includes(':') ? String(nom) : `${module}:${nom}`;
  return modele?.settings?.[ref]?.label ?? String(nom).split(':').pop();
}

/** Levée par une sous-expression que la lecture ne sait pas dire : toute l'expression prend la phrase de repli. */
class Illisible extends Error {}
const illisible = () => { throw new Illisible(); };

const ARITHMETIQUE = { '+': '+', '-': '−', '*': '×', '/': '÷', '%': 'modulo' };
/** Variables propres à reduce (élément courant, accumulateur) : jamais dites seules. */
const VARIABLES_DE_REDUCE = new Set(['current', 'accumulator']);

/** Opérateurs dont le résultat est une condition (vrai ou faux), et non une valeur. */
const CONDITIONS = new Set(['and', 'or', '!', '!!', '==', '===', '!=', '!==', '<', '<=', '>', '>=', 'in', 'rule', 'some', 'all', 'none', 'hasRole', 'missing', 'unique']);
const estCondition = (x) => x !== null && typeof x === 'object' && !Array.isArray(x) && CONDITIONS.has(Object.keys(x)[0]);

const cheminDeVar = (v) => (Array.isArray(v) ? v[0] : v);
const estVar = (x, nom) => x && typeof x === 'object' && !Array.isArray(x) && Object.hasOwn(x, 'var') && (nom === undefined || cheminDeVar(x.var) === nom);

/**
 * Expression JSON Logic → texte. `module` : module de l'expression (sinon celui de l'entité), pour les
 * paramètres applicatifs ; `repli` : phrase d'une expression que la lecture ne sait pas dire. Une seule
 * sous-expression illisible suffit à rendre la phrase de repli pour l'expression entière, jamais un mélange.
 * `fiches` : dans une action, { depart, trouvees } (objets), que lisent « self » et « found ».
 */
export function lireExpression(expr, { modele, entite, module = null, repli = REPLI_MAQUETTES, fiches = null }) {
  const nomDObjet = (ref) => `« ${modele.entities?.[ref]?.label?.singular ?? String(ref).split(':').pop()} »`;
  /** Champ d'une fiche qui n'est pas celle qu'on lit : { entite, chemin, quoi }, ou null. */
  const ailleurs = (op, nom) => {
    if (typeof nom !== 'string') return null;
    if (op === 'self') {
      if (fiches) return { entite: fiches.depart, chemin: nom === 'id' ? null : nom, quoi: 'la fiche de départ' };
      return jugee && { entite: jugee, chemin: nom === 'id' ? null : nom, quoi: 'la fiche jugée' };
    }
    const [fiche, ...reste] = nom.split('.');
    const ref = op === 'found' ? fiches?.trouvees?.[fiche] : null;
    return ref ? { entite: ref, chemin: reste.join('.') || null, quoi: `la fiche ${nomDObjet(ref)} trouvée` } : null;
  };
  const moduleDe = module ?? (typeof entite === 'string' && entite.includes(':') ? entite.split(':')[0] : null);
  /** Entité des éléments d'une liste (relation vers plusieurs) désignée par une variable. */
  const entiteDeListe = (liste, ent) => {
    if (!estVar(liste)) return null;
    const m = membreDuChemin(modele, ent, cheminDeVar(liste.var));
    return m?.kind === 'relation' ? m.target : null;
  };
  const lireVar = (x, ent) => {
    const chemin = cheminDeVar(x.var);
    if (chemin === undefined || chemin === null || chemin === '' || typeof chemin === 'object') illisible();
    if (VARIABLES_DE_REDUCE.has(String(chemin).split('.')[0])) illisible();
    return libelleDeChemin(modele, ent, chemin);
  };
  /** Ce que vaut chaque élément d'une liste : `map` d'une variable (« Date de l'étape des Étapes »), sinon la liste. */
  const lireListe = (liste, ent) => {
    if (liste && typeof liste === 'object' && !Array.isArray(liste) && Array.isArray(liste.map) && liste.map.length === 2 && estVar(liste.map[1])) {
      const cible = entiteDeListe(liste.map[0], ent);
      return { valeur: `${lireVar(liste.map[1], cible)} des ${lire(liste.map[0], ent)}`, liste: lire(liste.map[0], ent) };
    }
    return { valeur: lire(liste, ent), liste: lire(liste, ent) };
  };
  /** reduce : comptage, somme, plus petite ou plus grande valeur ; toute autre forme est illisible. */
  const lireReduce = ([liste, corps, initial], ent) => {
    const [opCorps] = corps && typeof corps === 'object' && !Array.isArray(corps) ? Object.keys(corps) : [];
    const argsCorps = opCorps ? (Array.isArray(corps[opCorps]) ? corps[opCorps] : [corps[opCorps]]) : [];
    if (opCorps === '+' && argsCorps.length === 2 && estVar(argsCorps[0], 'accumulator') && argsCorps[1] === 1 && (initial === 0 || initial === undefined)) {
      return `nombre de ${lire(liste, ent)}`;
    }
    if (opCorps === '+' && argsCorps.length === 2 && estVar(argsCorps[0], 'accumulator') && estVar(argsCorps[1]) && (initial === 0 || initial === undefined)) {
      const champ = String(cheminDeVar(argsCorps[1].var));
      if (champ === 'current') return `somme de ${lireListe(liste, ent).valeur}`;
      if (champ.startsWith('current.')) return `somme de ${libelleDeChemin(modele, entiteDeListe(liste, ent), champ.slice(8))} des ${lire(liste, ent)}`;
    }
    // Plus petite ou plus grande valeur : { if: [{ or: [{ !: acc }, { < : [current, acc] }] }, current, acc] }.
    if (opCorps === 'if' && argsCorps.length === 3 && estVar(argsCorps[1], 'current') && estVar(argsCorps[2], 'accumulator') && (initial === null || initial === undefined)) {
      const test = argsCorps[0]?.or;
      const comparaison = Array.isArray(test) && test.length === 2 && test[0]?.['!'] && estVar(Array.isArray(test[0]['!']) ? test[0]['!'][0] : test[0]['!'], 'accumulator') ? test[1] : null;
      const [opC] = comparaison ? Object.keys(comparaison) : [];
      const c = opC ? comparaison[opC] : null;
      if (Array.isArray(c) && c.length === 2 && estVar(c[0], 'current') && estVar(c[1], 'accumulator') && ['<', '<=', '>', '>='].includes(opC)) {
        return `${opC.startsWith('<') ? 'la plus petite' : 'la plus grande'} valeur de ${lireListe(liste, ent).valeur}`;
      }
    }
    return illisible();
  };
  /** Objet de la fiche jugée, dans la condition d'une mesure (« self ») ; null ailleurs. */
  let jugee = null;
  /** measure : ce que valent, ensemble, les fiches d'un autre objet. */
  const lireMesuree = ([quoi, objet, condition], ent) => {
    const ref = modele?.entities?.[objet] || !moduleDe ? objet : `${moduleDe}:${objet}`;
    const cible = modele?.entities?.[ref] ?? illisible();
    const [fonction, champ] = String(quoi).split(':');
    const objets = `« ${cible.label?.plural ?? cible.name ?? objet} »`;
    const valeur = champ ? libelleDeChemin(modele, ref, champ) : null;
    const dit = { count: `nombre de ${objets}`, sum: `somme de ${valeur} des ${objets}`, min: `la plus petite valeur de ${valeur} des ${objets}`, max: `la plus grande valeur de ${valeur} des ${objets}`, list: `${valeur} des ${objets}` }[fonction] ?? illisible();
    if (condition === undefined) return dit;
    const avant = jugee;
    jugee = ent;
    try { return `${dit} où ${lire(condition, ref)}`; } finally { jugee = avant; }
  };
  const duJour = (x, ent) => { const t = lire(x, ent); return t === "aujourd'hui" ? "d'aujourd'hui" : `de ${t}`; };
  /** Famille de ce que vaut une expression (nombre, date…), ou null : elle choisit les mots de la comparaison. */
  const familleLue = (x, ent) => {
    if (typeof x === 'number') return 'nombre';
    if (typeof x === 'boolean') return 'oui';
    if (typeof x === 'string') return JOUR.test(x) ? 'date' : null;
    if (x === null || typeof x !== 'object' || Array.isArray(x)) return null;
    const [op] = Object.keys(x);
    if (op === 'var' || op === 'self' || op === 'found') {
      const lu = op === 'var' ? { entite: ent, chemin: cheminDeVar(x.var) } : ailleurs(op, [].concat(x[op])[0]);
      if (!lu) return null;
      if (lu.chemin === null) return 'objet';
      const m = membreDuChemin(modele, lu.entite, lu.chemin);
      return m?.kind === 'relation' ? 'objet' : familleDe(m?.type);
    }
    if (op === 'setting') { const nom = String([].concat(x.setting)[0]); return familleDe(modele?.settings?.[nom.includes(':') ? nom : `${moduleDe}:${nom}`]?.type); }
    if (op === 'if' || op === 'min' || op === 'max') return familleLue([].concat(x[op])[op === 'if' ? 1 : 0], ent);
    if (op === 'measure') return /^count$/.test(x.measure?.[0]) ? 'nombre' : null;
    return FAMILLE_RENDUE[op] ?? null;
  };
  const lire = (x, ent = entite) => {
    if (x === null) return 'vide';
    if (typeof x === 'string') return JOUR.test(x) ? x.replace(JOUR, '$3/$2/$1') : `« ${x} »`;
    if (typeof x === 'boolean') return x ? 'oui' : 'non';
    if (typeof x !== 'object') return nombreLu(x);
    if (Array.isArray(x)) return `[${x.map((v) => lire(v, ent)).join(', ')}]`;
    const cles = Object.keys(x);
    if (cles.length !== 1) illisible();
    const [op] = cles;
    const a = Array.isArray(x[op]) ? x[op] : [x[op]];
    const l = (v) => lire(v, ent);
    // Une règle créée pour être composée reste neutre tant qu'elle n'a aucune ligne (src/studio/composeur-regle.js).
    if ((op === '==' && a.length === 2 && a[0] === 1 && a[1] === 1) || (op === '+' && a.length === 1 && a[0] === 0)) return 'pas encore composée';
    if (op === 'var') return lireVar(x, ent);
    if (op === 'measure' && a.length > 1) return `(${lireMesuree(a, ent)})`;
    if (op === 'self' || op === 'found') {
      const { entite: ou, chemin, quoi } = ailleurs(op, a[0]) ?? illisible();
      return chemin ? `${libelleDeChemin(modele, ou, chemin)} de ${quoi}` : quoi;
    }
    if (op === '!=' && estVar(a[0], 'id') && a[1]?.self === 'id' && ailleurs('self', 'id')) return `ce n'est pas ${ailleurs('self', 'id').quoi}`;
    if (op === 'rule') {
      const ref = Array.isArray(x.rule) ? x.rule[0] : x.rule;
      if (typeof ref !== 'string') illisible();
      // Règle du module de l'expression citée sans préfixe : sa clé qualifiée dans le modèle résolu.
      const q = modele?.rules?.[ref] || !moduleDe || !modele?.rules?.[`${moduleDe}:${ref}`] ? ref : `${moduleDe}:${ref}`;
      const parametres = Array.isArray(x.rule) && x.rule[1] && typeof x.rule[1] === 'object' && !Array.isArray(x.rule[1]) ? Object.entries(x.rule[1]) : [];
      return `règle « ${libelleDeRegle(modele, q)} »${parametres.length ? ` (${parametres.map(([k, v]) => `${k} : ${l(v)}`).join(', ')})` : ''}`;
    }
    if (COMPARATEURS.has(op) && a.length === 2) {
      // Code d'énumération comparé à un attribut : on montre son libellé.
      const [g, d] = a;
      const code = (v, autre) => {
        if (typeof v !== 'string' || !autre?.var) return l(v);
        const m = membreDuChemin(modele, ent, cheminDeVar(autre.var));
        const libelle = m?.type === 'enum' ? modele.enums?.[m.enum]?.values?.find((e) => e.code === v)?.label : null;
        return libelle ? `« ${libelle} »` : l(v);
      };
      if (g === null || d === null) { const autre = l(g === null ? d : g); if (/^[!=]/.test(op)) return `${autre} ${op.startsWith('!') ? 'est renseigné' : 'est vide'}`; }
      return `${code(g, d)} ${motDeComparaison(op, familleLue(g, ent) ?? familleLue(d, ent))} ${code(d, g)}`;
    }
    if ((op === '<' || op === '<=') && a.length === 3) return `${l(a[1])} entre ${l(a[0])} et ${l(a[2])}`;
    if (op === 'and' && a.length) return a.map(l).join(' et ');
    if (op === 'or' && a.length) return a.map(l).join(' ou ');
    // Négation d'une valeur (variable, plus petite valeur…) : vide ; double négation : renseignée. Négation d'une
    // condition : « non (…) ».
    if (op === '!' && a.length === 1 && estVar(a[0]) && membreDuChemin(modele, ent, cheminDeVar(a[0].var))?.type === 'boolean') return `${l(a[0])} : non`;
    if (op === '!' && a.length === 1) return estCondition(a[0]) ? `non (${l(a[0])})` : `${l(a[0])} est vide`;
    if (op === '!!' && a.length === 1) return estCondition(a[0]) ? l(a[0]) : `${l(a[0])} est renseigné`;
    if (op === 'in' && a.length === 2) {
      // Attribut parmi une liste de codes d'énumération : leurs libellés.
      const m = a[0]?.var ? membreDuChemin(modele, ent, cheminDeVar(a[0].var)) : null;
      if (m?.type === 'enum' && Array.isArray(a[1])) {
        const valeurs = modele.enums?.[m.enum]?.values ?? [];
        return `${l(a[0])} parmi ${a[1].map((c) => `« ${valeurs.find((e) => e.code === c)?.label ?? c} »`).join(', ')}`;
      }
      return `${l(a[0])} parmi ${l(a[1])}`;
    }
    if (ARITHMETIQUE[op] && a.length >= 1) {
      if (op === '-' && a.length === 1) return `−${l(a[0])}`;
      const termes = a.map((v) => (v && typeof v === 'object' && !Array.isArray(v) && ARITHMETIQUE[Object.keys(v)[0]] ? `(${l(v)})` : l(v)));
      return termes.join(` ${ARITHMETIQUE[op]} `);
    }
    if ((op === 'min' || op === 'max') && a.length) return `${op === 'min' ? 'la plus petite' : 'la plus grande'} valeur parmi ${a.map(l).join(', ')}`;
    if (op === 'if' && a.length === 3) return `${l(a[1])} si ${l(a[0])}, sinon ${l(a[2])}`;
    if (op === 'if' && a.length > 3) {
      const cas = Math.floor(a.length / 2);
      if (cas > 4) return `le premier qui convient parmi ${cas} cas`;
      const dits = Array.from({ length: cas }, (_, i) => `${l(a[2 * i + 1])} si ${l(a[2 * i])}`);
      return `${dits.join(' ; ')}${a.length % 2 && a.at(-1) !== null ? ` ; sinon ${l(a.at(-1))}` : ''}`;
    }
    if (op === 'reduce' && (a.length === 2 || a.length === 3)) return lireReduce(a, ent);
    if (op === 'map' && a.length === 2 && estVar(a[1])) return lireListe(x, ent).valeur;
    if (op === 'map' && a.length === 2 && estVar(a[1]?.normalize?.[0] ?? a[1]?.normalize)) return `${lireListe({ map: [a[0], a[1].normalize[0] ?? a[1].normalize] }, ent).valeur} sans majuscules, accents ni espaces en trop`;
    if (['some', 'all', 'none', 'filter'].includes(op) && a.length === 2) {
      const cible = entiteDeListe(a[0], ent);
      const condition = lire(a[1], cible);
      const liste = l(a[0]);
      return { some: `au moins un élément de ${liste} où ${condition}`, all: `tous les éléments de ${liste} où ${condition}`, none: `aucun élément de ${liste} où ${condition}`, filter: `les éléments de ${liste} où ${condition}` }[op];
    }
    if (op === 'missing' && a.length) {
      const champs = (Array.isArray(a[0]) ? a[0] : a).map((c) => (typeof c === 'string' ? libelleDeChemin(modele, ent, c) : illisible()));
      // Dans une condition (son seul usage dans le modèle), « vrai s'il manque un champ » : « X est vide »,
      // « X ou Y est vide ».
      return `${champs.length > 1 ? `${champs.slice(0, -1).join(', ')} ou ${champs.at(-1)}` : champs[0]} est vide`;
    }
    if (op === 'daysBetween' && a.length === 2) return `nombre de jours entre ${l(a[0])} et ${l(a[1])}`;
    if (op === 'workingDays' && (a.length === 2 || a.length === 3)) return `nombre de jours ouvrés de ${l(a[0])} à ${l(a[1])}${a.length === 3 ? `, hors ${l(a[2])}` : ''}`;
    if ((op === 'startOf' || op === 'endOf') && ['year', 'month'].includes(a[0])) return `${op === 'startOf' ? 'premier' : 'dernier'} jour ${a[0] === 'year' ? 'de l\'année' : 'du mois'} ${duJour(a[1], ent)}`;
    if (op === 'datePart' && ['year', 'month'].includes(a[0])) return `${a[0] === 'year' ? 'année' : 'mois'} ${duJour(a[1], ent)}`;
    if (op === 'unique' && a.length === 1) return `aucun doublon dans ${l(a[0])}`;
    if (op === 'normalize' && a.length === 1) return `${l(a[0])} sans majuscules, accents ni espaces en trop`;
    if (op === 'hoursBetween' && a.length === 2) return `nombre d'heures entre ${l(a[0])} et ${l(a[1])}`;
    if (op === 'currentUser') return 'utilisateur connecté';
    if (op === 'today') return "aujourd'hui";
    if (op === 'now') return 'maintenant';
    if (op === 'hasRole') return `a le rôle ${a.map(l).join(', ')}`;
    if (op === 'setting' && typeof a[0] === 'string') return `la valeur du paramètre « ${libelleDeParametre(modele, moduleDe, a[0])} »`;
    return illisible();
  };
  try {
    return lire(expr);
  } catch {
    return repli;
  }
}

/** Libellé d'une règle nommée (référence qualifiée ou non). */
export function libelleDeRegle(modele, ref) {
  const r = modele.rules?.[ref];
  return r?.label ?? String(ref).split(':').pop();
}

/** Description d'une règle : libellé, puis ce qu'elle fait. */
export function decrireRegle(modele, ref) {
  const r = modele.rules?.[ref];
  if (!r) return String(ref);
  const parts = [r.label ?? r.name];
  if (r.kind === 'expr') parts.push(`: ${lireExpression(r.expr, { modele, entite: r.entity })}`);
  else if (r.kind === 'toImplement') parts.push(` (à implémenter) : ${r.description ?? ''}`);
  else if (r.kind === 'call') parts.push(` (règle ${r.rule})`);
  return parts.join('');
}

/** Libellé d'un rôle de module, et les rôles applicatifs qui l'incluent. */
export function libelleDeRoleModule(modele, ref) {
  const r = modele.moduleRoles?.[ref];
  const applicatifs = Object.values(modele.roles ?? {}).filter((a) => a.includes?.includes(ref)).map((a) => a.label ?? a.name);
  const nom = r?.label ?? String(ref).split(':').pop();
  if (applicatifs.length === 1 && applicatifs[0] === nom) return nom;
  return applicatifs.length ? `${nom} (${applicatifs.join(', ')})` : nom;
}

/** Approbateur d'une étape de circuit. */
export function decrireApprobateur(modele, approbateur, entite) {
  if (!approbateur) return '—';
  if (approbateur.role) return `rôle ${libelleDeRoleModule(modele, approbateur.role)}`;
  if (approbateur.rule) return `règle « ${libelleDeRegle(modele, approbateur.rule)} »`;
  if (approbateur.user) return `utilisateur ${approbateur.user}`;
  if (approbateur.expr || approbateur.var) return lireExpression(approbateur.expr ?? approbateur, { modele, entite });
  return REPLI_MAQUETTES;
}

/** Contrainte du domaine (constraints d'une entité) → texte. */
export function decrireContrainte(modele, entite, c) {
  const l = (ch) => libelleDeChemin(modele, entite, ch);
  switch (c.rule) {
    case 'after': return `${l(c.field)} après ${l(c.than)}`;
    case 'before': return `${l(c.field)} avant ${l(c.than)}`;
    case 'greaterThan': return `${l(c.field)} > ${l(c.than)}`;
    case 'lessThan': return `${l(c.field)} < ${l(c.than)}`;
    case 'between': return `${l(c.field)} entre ${c.min ?? '…'} et ${c.max ?? '…'}`;
    case 'requiredIf': return `${l(c.field)} obligatoire si ${lireExpression(c.when, { modele, entite })}`;
    case 'expr': return c.description ?? lireExpression(c.expr, { modele, entite });
    case 'unique': return `combinaison unique : ${(c.fields ?? []).map(l).join(', ')}`;
    default: return c.description ?? c.rule;
  }
}

/** Options d'un attribut qui contraignent la saisie (min, max, longueur, unicité…). */
export function optionsDeSaisie(membre) {
  const o = [];
  if (membre.unique) o.push('unique');
  if (membre.maxLength) o.push(`${membre.maxLength} caractères au plus`);
  if (membre.minLength) o.push(`${membre.minLength} caractères au moins`);
  if (membre.maxItems) o.push(`${membre.maxItems} lignes au plus`);
  if (membre.min !== undefined) o.push(`minimum ${membre.min}`);
  if (membre.max !== undefined) o.push(`maximum ${membre.max}`);
  if (membre.notInPast) o.push('pas dans le passé');
  if (membre.pattern) o.push(`motif ${membre.pattern}`);
  if (membre.accept) o.push(`types ${membre.accept.join(', ')}`);
  if (membre.maxSize) o.push(`${membre.maxSize} au plus`);
  return o;
}
