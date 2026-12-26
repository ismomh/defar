// Studio, client : vue « Structures » du groupe « Modèle » (décision 12 de docs/conception-studio-echelle.md,
// section 10), présente seulement si le modèle se sert de l'organisation (projet.vues.structures). Colonne d'objet :
// l'arbre des structures du jeu d'essai (composant « Arbre » du système de design : un groupe par racine, chaque
// structure en retrait selon sa profondeur, « sous <parent> » en détail). Dans le détail : la fiche d'une structure
// (niveau, parent, structures rattachées, rôles réservés à elle ou hérités d'un parent, personas rattachés), avec
// « voir en tant que » pour un de ses personas ; sans structure choisie, le résumé (organisation, clés inconnues,
// personas sans rattachement) et « voir en tant que » pour tout persona. Aucun rattachement simulé.
import { adresseDe } from '../adresses.js';
import { echapper, elementFil, pluriel } from './commun.js';
import { etat, route } from './etat.js';
import { colonneObjets, enteteFiche, ficheEnChargement, ficheIntrouvable, libelleModule, lienElement, ligneObjet, listeEtFiche } from './modele.js';
import { champRecherchePersona, panneauPersonne } from './personne.js';

const parCle = (s) => new Map((s?.structures ?? []).map((x) => [x.cle, x]));

/** Structures de l'arbre dans l'ordre de lecture (parcours en profondeur depuis chaque racine). */
function enOrdre(s, racine) {
  const m = parCle(s);
  const sortie = [];
  const visiter = (cle) => {
    const x = m.get(cle);
    if (!x) return;
    sortie.push(x);
    for (const e of x.enfants ?? []) visiter(e);
  };
  visiter(racine);
  return sortie;
}

export function vueStructures() {
  const r = route();
  const s = etat.structures;
  const cle = r.element?.sorte === 'structure' ? r.element.nom : null;
  if (!s || s.indisponible) {
    const colonne = colonneObjets({ vue: 'structures', titre: 'Structures', compte: 'arbre du jeu d\'essai', groupes: [], vide: `<wf-empty title="Aucune structure" icon="building">${echapper(s ? 'Le modèle ne permet pas de montrer l\'arbre.' : 'Lecture de l\'arbre…')}</wf-empty>` });
    const detail = s ? `<wf-alert variant="warning" title="Arbre des structures indisponible" data-structures-indisponible>${echapper(s.indisponible)}</wf-alert>` : ficheEnChargement();
    return listeEtFiche('structures', colonne, detail, 'Fiche de la structure');
  }
  const m = parCle(s);
  const ouverte = cle ? m.get(cle) : null;
  // Groupe ouvert : la racine de la structure choisie, sinon la première.
  let racine = ouverte;
  while (racine?.parent && m.get(racine.parent)) racine = m.get(racine.parent);
  const groupes = s.racines.map((rc) => {
    const noeuds = enOrdre(s, rc);
    return {
      cle: rc,
      titre: m.get(rc)?.libelle ?? rc,
      nombre: pluriel(noeuds.length, 'structure'),
      lignes: noeuds.map((x) => ({
        html: ligneObjet({
          element: { sorte: 'structure', nom: x.cle },
          titre: x.libelle,
          detail: [x.niveauLabel, x.parent ? `sous ${m.get(x.parent)?.libelle ?? x.parent}` : 'racine', x.personas.length ? pluriel(x.personas.length, 'personne') : ''].filter(Boolean).join(' · '),
          actif: x.cle === cle,
          data: ` data-profondeur="${x.profondeur}" style="--profondeur: ${Number(x.profondeur) || 0}"`,
        }),
      })),
    };
  });
  const colonne = colonneObjets({
    vue: 'structures', titre: 'Structures', compte: `${pluriel(s.structures.length, 'structure')} du jeu d'essai`, groupes, ouvert: racine?.cle ?? s.racines[0],
    vide: '<wf-empty title="Aucune structure" icon="building">Le jeu d\'essai ne déclare aucune structure.</wf-empty>',
  });
  const detail = r.adresseInvalide ? ficheIntrouvable('Cette adresse ne désigne aucun élément.')
    : cle && !ouverte ? ficheIntrouvable(`La structure « ${cle} » n'existe pas dans le jeu d'essai.`)
      : ouverte ? ficheStructure(s, ouverte, m) : resumeStructures(s);
  return listeEtFiche('structures', colonne, detail, 'Fiche de la structure');
}

const lienStructure = (x) => `<a href="${echapper(adresseDe({ sorte: 'structure', nom: x.cle }))}">${echapper(x.libelle)}</a>`;
const lienRole = (x) => lienElement({ sorte: 'role', module: x.module, nom: x.nom }, x.label);

/** Choix du persona de « voir en tant que » parmi `ids` (le dernier choisi s'il en fait partie, sinon le premier). */
function voirEnTantQue(s, ids) {
  if (!ids.length) return '';
  const choisi = ids.includes(etat.personneChoisie) ? etat.personneChoisie : ids[0];
  const options = ids.map((id) => `${id === choisi ? '*' : ''}${elementFil(s.personas?.[id] ?? id)}`).join('|');
  return `<div class="studio-vu-par">${champRecherchePersona(ids.length)}<wf-select data-personne-structures data-ids="${echapper(ids.join(' '))}" label="Voir en tant que" options="${echapper(options)}"></wf-select></div>
${panneauPersonne(s.personnes?.[choisi])}`;
}

function ficheStructure(s, x, m) {
  const parent = x.parent ? m.get(x.parent) : null;
  const enfants = (x.enfants ?? []).map((c) => m.get(c)).filter(Boolean);
  const reserves = x.reserves.map((r) => `<li>${lienRole(r)} <span class="studio-petit">${echapper([libelleModule(r.module), r.descendants ? 'elle et les structures en dessous' : 'elle seule'].join(' · '))}</span></li>`).join('');
  const herites = x.herites.map((r) => `<li>${lienRole(r)} <span class="studio-petit">${echapper(`${libelleModule(r.module)} · réservé à ${m.get(r.depuis)?.libelle ?? r.depuis} et en dessous`)}</span></li>`).join('');
  return `<div class="studio-fiche" data-modele-structure="${echapper(x.cle)}">
${enteteFiche(x.libelle, echapper([x.cle, x.niveauLabel && `niveau « ${x.niveauLabel} »`, s.organisation?.label].filter(Boolean).join(' · ')))}
<dl class="studio-definitions">
  <dt>Rattachée à</dt><dd>${parent ? lienStructure(parent) : 'aucune : racine de l\'arbre'}</dd>
  <dt>Structures rattachées</dt><dd data-enfants>${enfants.length ? enfants.map(lienStructure).join(', ') : 'aucune'}</dd>
</dl>
<h3>Rôles réservés</h3>
${reserves || herites ? `<ul class="studio-liens" data-roles-reserves>${reserves}${herites}</ul>` : '<p class="studio-petit">Aucun rôle n\'est réservé à cette structure.</p>'}
<h3>${echapper(x.personas.length ? `Personnes rattachées (${x.personas.length})` : 'Personnes rattachées')}</h3>
${x.personas.length ? voirEnTantQue(s, x.personas) : '<p class="studio-petit">Aucune personne du jeu d\'essai n\'y est rattachée.</p>'}
</div>`;
}

function resumeStructures(s) {
  const inconnues = s.clesInconnues?.length
    ? `<wf-alert variant="warning" title="Clés de structure inconnues">${echapper(`Des rôles sont réservés à des structures absentes du jeu d'essai : ${s.clesInconnues.map((x) => `${x.label} (${libelleModule(x.module)}) réservé à ${x.structure}`).join(' ; ')}.`)}</wf-alert>` : '';
  const sans = s.sansRattachement?.length
    ? `<p class="studio-petit" data-sans-rattachement>${echapper(`Personnes sans rattachement : ${s.sansRattachement.map((id) => s.personas?.[id] ?? id).join(' ; ')}.`)}</p>` : '';
  const ids = Object.keys(s.personas ?? {});
  return `<div class="studio-fiche" data-resume-structures>
${enteteFiche('Structures', echapper(`${pluriel(s.structures.length, 'structure')} · objet ${s.organisation?.entite ?? '—'} · jeu d'essai`))}
<p class="studio-petit">L'arbre vient du jeu d'essai, tel que le moteur de référence le lit. Choisissez une structure pour voir ses rôles réservés et ses personnes, ou une personne pour voir sa structure et la portée de chacun de ses rôles.</p>
${inconnues}
${sans}
${ids.length ? `<h3>Voir en tant que</h3>\n${voirEnTantQue(s, ids)}` : ''}
</div>`;
}
