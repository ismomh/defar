// Studio, client : vue « Paramètres » du groupe « Modèle » (docs/conception-parametres.md), en liste et fiche :
// les paramètres applicatifs groupés par module ; dans le détail, la fiche d'un paramètre (type, défaut, bornes,
// rôles qui le modifient, lectures), ou le résumé d'un module. Atteinte à l'étape 4 par son adresse, la recherche
// et les liens ; son entrée au menu et sa colonne « Paramètres » dans la matrice viennent à l'étape 5. Saisies
// (chantier 13, étape 7, surfaces-droits.js) : la fiche d'un paramètre, et « Ajouter un paramètre » sur le résumé
// d'un module ; un module sans paramètre s'atteint par le lien « Autres modules » du résumé.
import { echapper, pluriel } from './commun.js';
import { route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, libelleModule, lienElement, ligneObjet, listeEtFiche, listeLiens, moduleIndex,
  modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { surfaceModuleParametres, surfacesParametre, TYPES_PARAMETRE } from './surfaces-droits.js';
import { moduleCourant } from './vue-objets.js';

const aDesParametres = (m) => (m.parametres ?? []).length > 0;

export function fichesParametres(r) {
  const e = r.element;
  if (e?.sorte === 'parametre') return [{ sorte: 'parametre', module: e.module, nom: e.nom }];
  // Sans paramètre nulle part, le premier module local : sa fiche offre « Ajouter un paramètre ».
  const m = r.element?.module ?? (modulesIndex().find(aDesParametres) ?? modulesIndex().find((x) => !x.catalogue))?.nom ?? moduleCourant(r, aDesParametres);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueParametres() {
  const r = route();
  const [ouvert] = fichesParametres(r);
  const groupes = modulesIndex().filter(aDesParametres).map((m) => ({
    cle: m.nom,
    titre: m.label,
    nombre: String(m.parametres.length),
    lignes: m.parametres.map((p) => ({ html: ligneObjet({ element: { sorte: 'parametre', module: m.nom, nom: p.nom }, titre: p.label, detail: p.label !== p.nom ? p.nom : '', actif: ouvert?.sorte === 'parametre' && ouvert.module === m.nom && ouvert.nom === p.nom }) })),
  }));
  const total = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  const colonne = colonneObjets({
    vue: 'parametres', titre: 'Paramètres', compte: pluriel(total, 'paramètre'), groupes, ouvert: moduleCourant(r, aDesParametres),
    vide: '<wf-empty title="Aucun paramètre" icon="settings">Le modèle ne déclare aucun paramètre applicatif : « Ajouter un paramètre », sur la fiche du module, crée le premier.</wf-empty>',
  });
  return listeEtFiche('parametres', colonne, detailParametres(r, ouvert), 'Fiche du paramètre');
}

function detailParametres(r, f) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="settings">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'parametre') return selonFiche(f, ficheParametre);
  const params = (moduleIndex(f.module)?.parametres ?? []).map((p) => ({ element: { sorte: 'parametre', module: f.module, nom: p.nom }, titre: p.label }));
  // Les modules locaux sans paramètre, où en ajouter un (la colonne ne liste que ceux qui en ont).
  const autres = modulesIndex().filter((m) => m.nom !== f.module && !aDesParametres(m) && !m.catalogue);
  const ailleurs = autres.length ? `<p class="studio-petit" data-autres-modules-parametres>Autres modules : ${autres.map((m) => lienElement({ sorte: 'module', module: m.nom, vue: 'parametres' }, m.label)).join(', ')}.</p>` : '';
  return resumeModule(f.module, ficheDe(f), `${params.length ? `<h3>Paramètres du module</h3>${listeLiens(params, 'data-parametres-module')}` : '<p class="studio-petit">Ce module ne déclare aucun paramètre.</p>'}${surfaceModuleParametres(f.module, ficheDe(f))}${ailleurs}`);
}

const valeur = (v) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

/** Type d'un paramètre dans les mots de l'analyste (relecture de l'étape 9 du chantier 13, remarque 4). */
const libelleType = (t) => (t === 'enum' ? 'Liste' : Object.fromEntries(TYPES_PARAMETRE)[t] ?? t ?? '—');

function ficheParametre(p) {
  const s = surfacesParametre(p);
  const bornes = [p.min !== undefined && `minimum ${p.min}`, p.max !== undefined && `maximum ${p.max}`, p.unite && `unité ${p.unite}`].filter(Boolean).join(', ');
  const roles = (p.modifiablePar ?? []).map((x) => ({ element: { sorte: 'role', module: p.module, nom: x.role }, titre: x.label }));
  return `<div class="studio-fiche" data-modele-parametre="${echapper(`${p.module}:${p.nom}`)}">
${enteteFiche(p.label, echapper(`${p.module}:${p.nom} · ${libelleModule(p.module)}`), `<div class="studio-actions-fiche">${s?.menu ?? ''}${boutonProposer({ sorte: 'parametre', module: p.module, nom: p.nom, libelle: `Paramètre ${p.label}` })}</div>`)}
${s?.tete ?? ''}
${p.description ? `<p class="studio-phrase">${echapper(p.description)}</p>` : ''}
<dl class="studio-definitions">
  <dt>Type</dt><dd>${echapper(libelleType(p.type))}</dd>
  <dt>Valeur par défaut</dt><dd>${echapper(valeur(p.defaut))}</dd>
  ${bornes ? `<dt>Bornes</dt><dd>${echapper(bornes)}</dd>` : ''}
  ${p.valeurs ? `<dt>Valeurs possibles</dt><dd>${echapper(p.valeurs.join(', '))}</dd>` : ''}
  <dt>Lu par</dt><dd>${echapper(p.lectures ? pluriel(p.lectures, 'expression') : 'aucune expression')}</dd>
</dl>
${s?.proprietes ?? ''}
<h3>Qui peut le modifier</h3>
${roles.length ? listeLiens(roles) : '<p class="studio-petit">Aucun rôle : seul l\'exploitant change sa valeur.</p>'}
${s?.roles ?? ''}
${blocUtilisePar(p.utilisePar)}
</div>`;
}
