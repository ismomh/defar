// Studio, client : vues d'une liste et ouverture proposée de ses lignes (docs/conception-vues-et-ouverture.md), parmi les
// réglages d'un tableau choisi dans le plan d'un écran. Une vue est un onglet : son nom, la règle nommée qui restreint la
// liste, son tri. Chaque geste réécrit `views` ou `open` par modifierComposant, avec le composant attendu.
import { echapper } from './commun.js';
import { typeDe } from './plan-ecran.js';
import { boutonGeste, boutonSaisie, champ, constructeurs, enLecture, formulaire, optionsDeRegles } from './saisie.js';
import { etat } from './etat.js';
import { zoneNouvelleRegle } from './surfaces-regles.js';

const VUES_MAX = 8;
const OUVERTURES = [
  { valeur: 'side', libelle: 'À côté de la liste' }, { valeur: 'split', libelle: 'En vue partagée' },
  { valeur: 'center', libelle: 'Au centre' }, { valeur: 'page', libelle: 'En pleine page' },
];

/** Nom d'une vue (adresse, scénario) tiré de son libellé, sans doublon ; il ne suit pas un libellé changé ensuite. */
export function nomDeVue(libelle, pris) {
  const mots = libelle.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const base = /^[a-z]/.test(mots) ? mots : `vue${mots ? `-${mots}` : ''}`;
  let nom = base;
  for (let i = 2; pris.includes(nom); i += 1) nom = `${base}-${i}`;
  return nom;
}

/**
 * Geste sur les vues d'une liste : ajouter ({ label, filtre }), libelle, filtre, tri (« chemin » ou « -chemin »), monter,
 * descendre, retirer (la vue `nom`), ouverture. Une liste a au moins deux vues : la première ajoutée vient avec
 * « Toutes », et retirer l'avant-dernière retire les onglets.
 */
constructeurs.vuesDeListe = (f, { pointeur, type, geste, nom }, valeur) => {
  const c = (f?.composants ?? []).find((x) => x.pointeur === pointeur);
  if (!c?.liste || typeDe(c) !== type) return { erreur: 'cette liste a changé depuis l\'ouverture de l\'écran : relisez-la, puis recommencez' };
  const modifier = (changements) => ({ op: 'modifierComposant', module: f.module, ecran: f.nom, composant: pointeur, attendu: c.attendu, changements });
  if (geste === 'ouverture') return modifier({ open: valeur ?? null });
  const vues = structuredClone(c.attendu[type].views ?? []);
  if (geste === 'ajouter') {
    const label = valeur?.label?.trim();
    if (!label || !valeur?.filtre) return { erreur: 'donnez un nom à la vue et choisissez ce qu\'elle montre' };
    if (!vues.length) vues.push({ name: 'toutes', label: 'Toutes' });
    if (vues.length >= VUES_MAX) return { erreur: `une liste a ${VUES_MAX} vues au plus` };
    vues.push({ name: nomDeVue(label, vues.map((v) => v.name)), label, filter: valeur.filtre });
    return modifier({ views: vues });
  }
  const i = vues.findIndex((v) => v.name === nom);
  if (i < 0) return { erreur: 'cette vue n\'existe plus' };
  const poser = (cle, v) => { if (v === null || v === undefined) delete vues[i][cle]; else vues[i][cle] = v; return modifier({ views: vues }); };
  switch (geste) {
    case 'libelle': return poser('label', valeur);
    case 'filtre': return poser('filter', valeur);
    case 'tri': return poser('sort', valeur ? [valeur] : null);
    case 'monter': case 'descendre': {
      const j = i + (geste === 'monter' ? -1 : 1);
      if (j < 0 || j >= vues.length) return { erreur: 'cette vue est déjà à cette extrémité' };
      [vues[i], vues[j]] = [vues[j], vues[i]];
      return modifier({ views: vues });
    }
    case 'retirer': return modifier({ views: vues.length > 2 ? vues.filter((v) => v.name !== nom) : null });
    default: return { erreur: `geste inconnu : ${geste}` };
  }
};

/** Vues et ouverture de la liste choisie `c` ; `k` : préfixe des clés de champ ; `element` : la fiche de l'écran. */
export function reglagesDeListe(e, c, k, element) {
  const type = typeDe(c);
  const props = c.attendu[type];
  const vues = props.views ?? [];
  const s = (geste, nom) => ({ element, construire: 'vuesDeListe', args: { pointeur: c.pointeur, type, geste, ...(nom ? { nom } : {}) } });
  const regles = (e.reglesFiltre ?? []).filter((r) => !r.entite || r.entite === c.liste.entite);
  const filtres = optionsDeRegles(regles, (r) => r.nom);
  // Les chemins connus de la fiche sont ceux de l'objet de l'écran : ses champs, et les colonnes de la liste venues d'ailleurs.
  const colonnes = new Set([...props.bind, ...vues.flatMap((v) => v.sort ?? []).map((x) => x.replace(/^-/, ''))]);
  const chemins = c.liste.entite === e.entite || c.liste.entite === e.entiteLocale ? (e.chemins ?? []).filter((x) => !x.chemin.includes('.') || colonnes.has(x.chemin)) : [];
  const tris = chemins.flatMap((x) => [{ valeur: x.chemin, libelle: `${x.label}, croissant` }, { valeur: `-${x.chemin}`, libelle: `${x.label}, décroissant` }]);

  const vue = (v, i) => {
    const cle = `${k}:vue:${v.name}`;
    const ecrite = v.filter !== undefined && typeof v.filter !== 'string';
    const choix = typeof v.filter === 'string' && !filtres.some((o) => o.valeur === v.filter) ? [{ valeur: v.filter, libelle: `Règle : ${v.filter}` }, ...filtres] : filtres;
    const tri = v.sort?.length === 1 ? v.sort[0] : null;
    const reglee = ecrite ? 'une règle avec ses paramètres' : v.filter === undefined ? 'toute la liste' : regles.find((r) => r.nom === v.filter)?.label ?? v.filter;
    const quoi = `la vue « ${v.label} »`;
    return `<li class="studio-plan-vue" data-plan-vue="${echapper(v.name)}"><details><summary>${echapper(v.label)} ${reglee === v.label ? '' : `<span class="studio-petit">${echapper(reglee)}</span>`}</summary><div class="studio-plan-vue-reglages">
${champ({ cle: `${cle}:libelle`, label: 'Nom de l\'onglet', valeur: v.label, vide: 'refus', saisie: s('libelle', v.name) })}
${ecrite ? '<p class="studio-petit">Règle écrite avec des paramètres : en choisir une autre la remplace.</p>' : ''}
${champ({ cle: `${cle}:filtre`, type: 'choix', label: 'Elle montre', valeur: ecrite ? null : v.filter ?? null, placeholder: 'Toute la liste', options: choix, saisie: s('filtre', v.name) })}
${tris.length ? `${v.sort?.length > 1 ? '<p class="studio-petit">Triée sur plusieurs champs : choisir un tri les remplace.</p>' : ''}
${champ({ cle: `${cle}:tri`, type: 'choix', label: 'Triée par', valeur: tri, placeholder: 'Le tri de la liste', options: tris, saisie: s('tri', v.name) })}` : ''}
<div class="studio-actions">${i > 0 ? boutonSaisie({ libelle: 'Avancer', sujet: quoi, ...s('monter', v.name) }) : ''}${i < vues.length - 1 ? boutonSaisie({ libelle: 'Reculer', sujet: quoi, ...s('descendre', v.name) }) : ''}${boutonGeste({ libelle: 'Retirer…', sujet: quoi, cle: `composant:${c.pointeur}`, ...s('retirer', v.name), titre: vues.length > 2 ? `Retirer ${quoi} ?` : `Retirer ${quoi} ? Il n'en resterait qu'une : les onglets disparaissent.`, verbe: 'Retirer', sansUtilise: true })}</div>
</div></details></li>`;
  };

  const id = `vues:${e.nom}:${c.pointeur}`;
  const plein = vues.length >= VUES_MAX;
  const ajout = etat.panneau === id ? formulaire({
    id, titre: 'Ajouter une vue', element, bouton: 'Ajouter', niveau: 5,
    champs: [
      champ({ cle: `${id}:label`, nom: 'label', label: 'Nom de l\'onglet', requis: true }),
      champ({ cle: `${id}:filtre`, nom: 'filtre', type: 'choix', label: 'Elle montre', requis: true, placeholder: 'Choisir une règle', options: filtres }),
    ],
    aide: vues.length ? undefined : 'Un premier onglet, « Toutes », est ajouté avec elle.',
    op: { ...s('ajouter'), element: undefined, valeur: { label: '$label', filtre: '$filtre' } },
  }) : '';
  const ouvrir = !plein && etat.panneau !== id && filtres.length
    ? `<div class="studio-actions"><wf-button ghost icon="plus" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>Ajouter une vue</wf-button></div>` : '';
  // Une règle créée d'ici fait aussi la vue, à son nom ; la fonctionnalité de l'écran la reçoit.
  const regle = plein || !e.entiteLocale || c.liste.entite !== e.entiteLocale || etat.panneau === id ? '' : `<p class="studio-petit">Aucune règle ne convient ? La règle créée ici donne aussi une vue, à son nom.</p>
${zoneNouvelleRegle({ id: `regle:${id}`, module: e.module, fonctionnalite: e.fonctionnalite, usage: 'filter', entite: e.entiteLocale, element, sujet: 'une nouvelle vue', suite: { construire: 'vuesDeListe', args: s('ajouter').args, valeur: { label: '$label', filtre: '$nomRegle' } } })}`;
  return `<div class="studio-plan-colonnes" role="group" aria-label="Vues" data-plan-vues><h5>Vues</h5>
<p class="studio-petit">${vues.length ? 'Des onglets au-dessus de la liste ; le premier est ouvert d\'office.' : 'Des onglets au-dessus de la liste, par exemple « À traiter » ou « En retard ».'} Une vue ne donne aucun droit : chacun n'y voit que ce qu'il peut déjà lire.</p>
${vues.length ? `<ul>${vues.map(vue).join('')}</ul>` : ''}
${ajout}${ouvrir}
${regle}</div>
${c.liste.ouvre ? champ({ cle: `${k}:ouverture`, type: 'choix', label: 'Une ligne s\'ouvre', valeur: props.open ?? null, placeholder: 'Comme d\'habitude : à côté', options: OUVERTURES, saisie: s('ouverture'), aide: 'Une proposition : chacun peut choisir autrement, et son choix est gardé.' }) : ''}`;
}
