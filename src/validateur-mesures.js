// « measure » et « self » dans les expressions du modèle (docs/expressions.md, « Mesurer d'autres enregistrements » ;
// docs/conception-regles-avancees.md, section 6). L'objet mesuré suit les règles de toute référence à une entité : du
// module, ou exportée par une dépendance déclarée. Codes propres :
// - mesure-invalide : champ qui ne se mesure pas ainsi (somme d'un texte, chemin vers plusieurs enregistrements…) ;
// - cycle-de-mesures : un attribut calculé qui, de mesure en mesure, a besoin de lui-même ;
// - cycle-de-calculs : un attribut calculé qui se lit lui-même sur la même fiche, seul ou par d'autres calculs ;
// - mot-invalide : unité de startOf, endOf ou datePart écrite en clair et inconnue.
import { pointeur } from './anomalies.js';
import { lireMesure, OPERATEURS_DE_LISTE } from './operateurs.js';

const VERS_UN = new Set(['manyToOne', 'oneToOne']);
const NOMBRES = new Set(['integer', 'decimal', 'amount']);
const ORDONNES = new Set([...NOMBRES, 'date', 'datetime', 'time']);
const NON_LISTES = new Set(['file', 'image', 'reference']);
const UNITES = ['year', 'month'];
const estObjet = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Entité désignée depuis le module m : { module, entite, nom } ou null, sans rien signaler. */
function entiteDe(v, m, ref) {
  if (!m || typeof ref !== 'string') return null;
  const [prefixe, nom] = ref.includes(':') ? ref.split(':') : [m.nom, ref];
  const module = prefixe === m.nom ? m : v.examinable(prefixe);
  const entite = module?.domain?.entities?.[nom];
  return entite ? { module, entite, nom } : null;
}

/** Entité au bout d'un membre (relation, ou attribut de type reference), ou null. */
function suivante(v, courant, segment) {
  const attribut = courant.entite.attributes?.[segment];
  const cible = courant.entite.relations?.[segment]?.target ?? (attribut?.type === 'reference' ? attribut.reference : null);
  return cible ? entiteDe(v, courant.module, cible) : null;
}

/** « id » se lit dans une mesure, pour écarter l'enregistrement qu'on juge. */
export const estIdentifiant = (nom) => nom === 'id';

/** Champ mesuré : ce qui l'empêche de l'être, ou null. Un chemin inconnu est dit par problemeDeChemin. */
function problemeDuChamp(v, depart, { fonction, champ }) {
  let courant = depart;
  const segments = champ.split('.');
  for (const [i, segment] of segments.entries()) {
    if (!courant) return null;
    const relation = courant.entite.relations?.[segment];
    if (i === segments.length - 1) {
      const type = courant.entite.attributes?.[segment]?.type;
      if (relation) return `« ${champ} » désigne un enregistrement : une mesure prend un champ`;
      if (fonction === 'sum' && !NOMBRES.has(type)) return `« ${champ} » n'est pas un nombre : il ne s'additionne pas`;
      if ((fonction === 'min' || fonction === 'max') && !ORDONNES.has(type)) return `« ${champ} » n'est ni un nombre, ni une date, ni une heure : il n'a ni plus petite ni plus grande valeur`;
      if (fonction === 'list' && NON_LISTES.has(type)) return `« ${champ} » n'est pas une valeur simple : il ne se met pas en liste`;
      return null;
    }
    if (relation && !VERS_UN.has(relation.kind)) return `« ${segment} » désigne plusieurs enregistrements : une mesure ne suit que les relations vers un seul`;
    courant = suivante(v, courant, segment);
  }
  return null;
}

/** Vérifie une mesure écrite dans le module m ; ptr : pointeur de l'objet { measure: … }. */
export function verifierMesure(v, m, mesure, fichier, ptr) {
  const cible = v.resoudreEntite(m, mesure.entite, fichier, `${ptr}/measure/1`);
  const depart = cible?.entite && mesure.champ ? entiteDe(v, m, mesure.entite) : null;
  if (!depart) return;
  const inconnu = v.problemeDeChemin(depart.module, depart.entite, mesure.entite, mesure.champ);
  if (inconnu) {
    v.erreur('reference-inconnue', fichier, `${ptr}/measure/0`, `${inconnu} (mesure « ${mesure.fonction}:${mesure.champ} »)`);
    return;
  }
  const probleme = problemeDuChamp(v, depart, mesure);
  if (probleme) v.erreur('mesure-invalide', fichier, `${ptr}/measure/0`, probleme);
}

/** Variable lue sur l'enregistrement mesuré. */
export function verifierVariableMesuree(v, m, { nom, entite }, fichier, ptr, params) {
  if (estIdentifiant(nom) || params.includes(nom.split('.')[0])) return;
  const depart = entiteDe(v, m, entite);
  if (!depart) return; // l'objet mesuré est signalé une fois, sur la mesure
  const inconnu = v.problemeDeChemin(depart.module, depart.entite, entite, nom);
  if (inconnu) v.erreur('reference-inconnue', fichier, ptr, `${inconnu} (dans la condition de la mesure)`);
}

/** Unités écrites en clair de startOf, endOf et datePart. */
export function verifierUnites(v, expr, fichier, base) {
  const visiter = (e, chemin) => {
    if (Array.isArray(e)) { e.forEach((x, i) => visiter(x, [...chemin, i])); return; }
    if (!estObjet(e)) return;
    for (const [op, args] of Object.entries(e)) {
      if (['startOf', 'endOf', 'datePart'].includes(op) && Array.isArray(args) && args.length === 2 && !estObjet(args[0]) && !UNITES.includes(args[0])) {
        v.erreur('mot-invalide', fichier, pointeur(...base, ...chemin, op, 0), `« ${op} » attend « year » (l'année) ou « month » (le mois) en premier`);
      }
      visiter(args, [...chemin, op]);
    }
  };
  visiter(expr, []);
}

/**
 * Attributs calculés dont a besoin une expression du module, évaluée sur l'entité de ctx : [{ ctx, membre, mesure, soi }],
 * règles appelées comprises ; mesure : vrai si l'on y arrive par une mesure ; soi : vrai s'il est lu sur la fiche même.
 */
function calculsLus(v, module, expr, ctx, vues) {
  const trouves = [];
  const chemin = (nom, depart, mesure) => {
    let courant = depart;
    for (const [i, segment] of nom.split('.').entries()) {
      if (!courant) return;
      if (courant.entite.attributes?.[segment]?.computed) trouves.push({ ctx: courant, membre: segment, mesure, soi: i === 0 && depart === ctx && !mesure });
      courant = suivante(v, courant, segment);
    }
  };
  const visiter = (e, ici, soi, mesure) => {
    if (Array.isArray(e)) { e.forEach((x) => visiter(x, ici, soi, mesure)); return; }
    if (!estObjet(e)) return;
    for (const [op, args] of Object.entries(e)) {
      const premier = Array.isArray(args) ? args[0] : args;
      const lue = op === 'measure' ? lireMesure(args) : null;
      if (op === 'var' || op === 'self') {
        if (typeof premier === 'string' && premier !== '') chemin(premier, op === 'var' ? ici : soi, mesure);
      } else if (lue) {
        const cible = entiteDe(v, module, lue.entite);
        if (lue.champ) chemin(lue.champ, cible, true);
        visiter(lue.condition, cible, ici, true);
      } else if (op === 'rule' && typeof premier === 'string') {
        if (Array.isArray(args) && estObjet(args[1])) Object.values(args[1]).forEach((x) => visiter(x, ici, soi, mesure));
        const [prefixe, nom] = premier.includes(':') ? premier.split(':') : [module.nom, premier];
        const autre = prefixe === module.nom ? module : v.examinable(prefixe);
        const regle = autre ? v.regles(autre)?.get(nom)?.def?.expr : undefined;
        const cle = `${prefixe}:${nom}`;
        if (regle !== undefined && !vues.has(cle)) {
          for (const c of calculsLus(v, autre, regle, ici, new Set([...vues, cle]))) trouves.push({ ...c, mesure: c.mesure || mesure, soi: c.soi && ici === ctx && !mesure });
        }
      } else if (OPERATEURS_DE_LISTE.has(op) && Array.isArray(args)) {
        visiter(args[0], ici, soi, mesure);
        const liste = estObjet(args[0]) && typeof args[0].var === 'string' && !args[0].var.includes('.') ? args[0].var : null;
        const element = liste && ici ? suivante(v, ici, liste) : null;
        args.slice(1).forEach((x) => visiter(x, element, soi, mesure));
      } else visiter(args, ici, soi, mesure);
    }
  };
  visiter(expr, ctx, null, false);
  return trouves;
}

/**
 * Attributs calculés du module qui ont besoin d'eux-mêmes, à travers une mesure ou sur la même fiche : le calcul ne
 * finirait jamais. Une boucle qui passe par une autre fiche sans mesure (le niveau du supérieur) finit avec les données.
 */
export function verifierCyclesDeMesures(v, m) {
  const cleDe = ({ ctx, membre }) => `${ctx.module.nom}:${ctx.nom}.${membre}`;
  for (const [nom, entite] of Object.entries(m.domain?.entities ?? {})) {
    for (const [membre, attribut] of Object.entries(entite.attributes ?? {})) {
      if (attribut.computed?.expr === undefined) continue;
      const depart = { ctx: { module: m, entite, nom }, membre };
      const vus = new Set(); // un même calcul se visite une fois avec mesure et une fois sans
      const file = [{ ...depart, mesure: false, soi: true, chaine: [`${nom}.${membre}`] }];
      let boucle = null;
      let surPlace = null;
      while (file.length && !boucle) {
        const courant = file.shift();
        const { expr } = courant.ctx.entite.attributes[courant.membre].computed;
        if (expr === undefined) continue;
        for (const c of calculsLus(v, courant.ctx.module, expr, courant.ctx, new Set())) {
          const mesure = courant.mesure || c.mesure;
          const chaine = [...courant.chaine, `${c.ctx.nom}.${c.membre}`];
          const soi = courant.soi && c.soi;
          const cle = `${cleDe(c)}|${mesure}|${soi}`;
          if (cleDe(c) === cleDe(depart) && mesure) { boucle = chaine; break; }
          if (cleDe(c) === cleDe(depart) && soi) surPlace ??= chaine;
          if (!vus.has(cle)) { vus.add(cle); file.push({ ...c, mesure, soi, chaine }); }
        }
      }
      if (boucle) {
        v.erreur('cycle-de-mesures', m.fichiers.domain, pointeur('entities', nom, 'attributes', membre, 'computed', 'expr'),
          `ce calcul a besoin de lui-même, de mesure en mesure : ${boucle.join(' → ')}`);
      }
      if (surPlace && !boucle) {
        const label = (n) => entite.attributes?.[n]?.label ?? n;
        const etapes = surPlace.map((x) => `« ${label(x.split('.')[1])} »`);
        v.erreur('cycle-de-calculs', m.fichiers.domain, pointeur('entities', nom, 'attributes', membre, 'computed', 'expr'),
          `le calcul de ${etapes[0]} se sert de ${etapes.length > 2 ? `${etapes.slice(1, -1).join(', qui se sert de ')}, qui se sert de ${etapes[0]}` : 'lui-même'} : il ne finirait jamais`);
      }
    }
  }
}
