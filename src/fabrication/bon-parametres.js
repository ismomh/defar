// Ce que le bon de livraison dit des paramètres applicatifs (docs/conception-parametres.md, sections 11 et
// 13 ; docs/fabrication.md, « Bon de livraison ») : la section « Paramètres applicatifs » (chaque paramètre
// avec son type, ses bornes, son défaut livré, les rôles qui le modifient, les valeurs jouées par les
// scénarios et le relevé du validateur), les réserves (paramètre lu par une validation, décision 6 ; texte
// qui recopie la valeur livrée) et les lignes de « Hors du champ » propres aux paramètres. Tout se déduit du
// modèle résolu, des scénarios et du relevé ; rien n'est ajouté au bon d'un modèle sans paramètre.
import { parametresLus } from './controles/parametres.js';

const TYPES = { integer: 'entier', decimal: 'décimal', amount: 'montant', boolean: 'booléen', date: 'date', enum: 'énumération' };
const court = (v) => JSON.stringify(v);

/** Validations qui lisent chaque paramètre, de proche en proche : { "module:nom": [lieu] }. */
function validationsQuiLisent(modele) {
  const lieux = {};
  const noter = (ids, lieu) => { for (const id of ids) (lieux[id] ??= []).includes(lieu) || lieux[id].push(lieu); };
  for (const [nom, r] of Object.entries(modele.rules ?? {})) {
    if (r.usage === 'validation') noter(parametresLus(modele, { rule: nom }), nom);
  }
  for (const [ref, e] of Object.entries(modele.entities ?? {})) {
    for (const [i, c] of (e.constraints ?? []).entries()) noter(parametresLus(modele, c), `contrainte n° ${i + 1} de ${ref}`);
  }
  return lieux;
}

/** Motif d'une valeur numérique suivie de son unité (« 10 jours ouvrés », « 1 000 000 F CFA »), ou null. */
function motifDeLaValeur(def) {
  if (!['integer', 'decimal', 'amount'].includes(def.type) || typeof def.unit !== 'string' || !def.unit.trim()) return null;
  const echapper = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const espace = '[\\s\\u00a0\\u202f]+';
  const [entier, decimales] = String(def.default).split('.');
  const groupe = entier.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const formes = [...new Set([String(def.default), `${entier}${decimales ? `,${decimales}` : ''}`, `${groupe}${decimales ? `,${decimales}` : ''}`])]
    .map((f) => f.split(' ').map(echapper).join(espace));
  const unite = def.unit.trim().split(/\s+/).map(echapper).join(espace);
  return new RegExp(`(?<![\\d.,])(?:${formes.join('|')})${espace}${unite}`, 'i');
}

/**
 * Textes du modèle résolu (libellés, descriptions, messages, contenus d'écran) qui recopient la valeur livrée
 * d'un paramètre numérique suivie de son unité : [{ lieu, texte }]. La définition du paramètre n'est pas lue.
 */
function textesQuiRecopient(modele, def) {
  const motif = motifDeLaValeur(def);
  if (!motif) return [];
  const trouves = [];
  const parcourir = (v, chemin) => {
    if (typeof v === 'string') { if (motif.test(v)) trouves.push({ lieu: chemin.join(' › '), texte: v }); return; }
    if (Array.isArray(v)) { v.forEach((x, i) => parcourir(x, [...chemin, String(i)])); return; }
    if (v === null || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) parcourir(x, [...chemin, k]);
  };
  for (const [rubrique, contenu] of Object.entries(modele)) if (rubrique !== 'settings') parcourir(contenu, [rubrique]);
  return trouves;
}

/** Valeurs jouées par les scénarios pour un paramètre (settings d'un scénario, étapes setting sans refus), sans doublon. */
function valeursJouees(essai, id) {
  const valeurs = [];
  const ajouter = (v) => { if (!valeurs.some((x) => court(x) === court(v))) valeurs.push(v); };
  for (const s of essai?.scenarios ?? []) {
    if (s.settings && Object.hasOwn(s.settings, id)) ajouter(s.settings[id]);
    for (const e of s.steps ?? []) {
      const refuse = e.expect?.refused !== undefined && e.expect.refused !== false;
      if (e.setting === id && !refuse) ajouter(e.value);
    }
  }
  return valeurs;
}

/**
 * Section « Paramètres applicatifs », réserves et lignes « Hors du champ ». releve : celui de verifierProjet
 * (rang 0), dont releve.parametresApplicatifs donne lu et exerce (null s'il manque).
 * @returns {{ section: object|null, reserves: string[], horsChamp: string[] }}
 */
export function decrireParametres({ modele, essai, releve = null }) {
  const definitions = modele?.settings ?? {};
  const ids = Object.keys(definitions);
  if (!ids.length) return { section: null, reserves: [], horsChamp: [] };
  const reserves = [];
  const releves = new Map((releve?.parametresApplicatifs ?? []).map((p) => [p.parametre, p]));
  const validations = validationsQuiLisent(modele);

  const parametres = ids.map((id) => {
    const def = definitions[id];
    const r = releves.get(id);
    const modifiablePar = Object.entries(modele.moduleRoles ?? {}).filter(([, role]) => role.settings?.[id] === 'write').map(([nom]) => nom);
    const sortie = { id, label: def.label, type: def.type };
    for (const cle of ['min', 'max', 'enum', 'unit']) if (def[cle] !== undefined) sortie[cle] = def[cle];
    Object.assign(sortie, { defaut: def.default, modifiablePar, valeursJouees: valeursJouees(essai, id), lu: r ? r.lu : null, exerce: r ? r.exerce : null });
    const recopies = textesQuiRecopient(modele, def);
    if (recopies.length) sortie.recopies = recopies;

    // Décision 6 : un changement ne fait réévaluer aucun contrôle ; la validation est jugée à la prochaine écriture.
    if (validations[id]?.length) {
      reserves.push(`Paramètre lu par une validation : « ${def.label} » (${id}), lu par ${validations[id].join(', ')} ; l'abaisser peut bloquer l'écriture d'enregistrements existants (le relever, pour un minimum) : changer un paramètre ne fait réévaluer aucun contrôle, mais la validation est jugée à la prochaine écriture d'un enregistrement dont un membre qu'elle cite change, et à toute écriture de l'enregistrement si la validation appelle une règle.`);
    }
    if (recopies.length) {
      const montres = recopies.slice(0, 3).map((t) => `« ${t.texte.length > 90 ? `${t.texte.slice(0, 87)}…` : t.texte} » (${t.lieu})`);
      reserves.push(`Texte qui recopie la valeur livrée de « ${def.label} » (${id}, ${court(def.default)} ${def.unit}) : ${montres.join(' ; ')}${recopies.length > 3 ? ` ; et ${recopies.length - 3} autre(s)` : ''} ; il deviendra faux sans signal si la valeur change en service.`);
    }
    return sortie;
  });

  const horsChamp = [
    'Valeurs des paramètres applicatifs que ni un scénario ni un contrôle dérivé ne pose : seuls le défaut livré, les valeurs jouées par les scénarios et les valeurs aux bornes posées par les contrôles dérivés sont vérifiés.',
    'Effet d\'une valeur de paramètre changée sur une étape d\'un circuit, une validation, un abonnement ou un minuteur : vérifié par les seuls scénarios ; les contrôles dérivés ne mesurent l\'effet d\'une valeur que sur les conditions d\'affichage, les gardes de transition et les filtres de liste d\'écran, comparés à l\'exécution de référence.',
    'Comparaison d\'un paramètre à une valeur de nature différente à travers une règle ou un calcul : le validateur ne voit que les cas simples ; ailleurs, la comparaison rend faux sans signal.',
    'Libellés, descriptions et messages qui recopient la valeur d\'un paramètre : ils ne suivent pas la valeur changée en service et deviennent faux sans signal ; seuls ceux qui écrivent la valeur livrée suivie de son unité sont relevés en réserve.',
  ];
  return { section: { parametres }, reserves, horsChamp };
}

const cellule = (texte) => String(texte ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ');
/** Une valeur en clair : un code ou une date entre accents graves, le reste tel quel. */
const valeurEnClair = (v) => (typeof v === 'string' ? `\`${cellule(v)}\`` : cellule(String(v)));

/** Bornes d'un paramètre, en clair. */
function bornesEnClair(p) {
  if (p.type === 'enum') return `codes de \`${p.enum}\``;
  if (p.min !== undefined && p.max !== undefined) return `de ${p.min} à ${p.max}`;
  if (p.min !== undefined) return `au moins ${p.min}`;
  if (p.max !== undefined) return `au plus ${p.max}`;
  return '—';
}

/** Le relevé d'un paramètre, en clair. */
function releveEnClair(p) {
  if (p.lu === null) return '—';
  return [p.lu ? 'lu' : 'jamais lu par une expression', p.modifiablePar.length ? null : 'aucun rôle ne le modifie',
    p.exerce ? 'exercé par un scénario hors de son défaut' : 'aucun scénario ne l\'exerce hors de son défaut'].filter(Boolean).join(' ; ');
}

/** La section « Paramètres applicatifs » en Markdown (lignes). */
export function parametresEnMarkdown(section) {
  const l = [];
  l.push('## Paramètres applicatifs');
  l.push('');
  l.push('Des valeurs du modèle qu\'un rôle change en service, sans refabrication, d\'effet immédiat et journalisées. Elles ne sont pas confidentielles : elles sont lisibles par tout utilisateur connecté. Le défaut livré est la valeur de départ de l\'application.');
  l.push('');
  l.push('| Paramètre | Type | Bornes | Défaut livré | Modifié par | Valeurs jouées | Relevé |');
  l.push('|---|---|---|---|---|---|---|');
  for (const p of section.parametres) {
    const unite = p.unit ? ` ${cellule(p.unit)}` : '';
    l.push(`| **${cellule(p.label)}** (\`${p.id}\`) | ${TYPES[p.type] ?? p.type} | ${bornesEnClair(p)}${p.type !== 'enum' && bornesEnClair(p) !== '—' ? unite : ''} | ${valeurEnClair(p.defaut)}${unite} | ${p.modifiablePar.length ? p.modifiablePar.map((r) => `\`${r}\``).join(', ') : 'aucun rôle'} | ${p.valeursJouees.length ? p.valeursJouees.map(valeurEnClair).join(', ') : '—'} | ${releveEnClair(p)} |`);
  }
  l.push('');
  return l;
}
