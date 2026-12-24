// Studio, client : vue « Objets gérés » du groupe « Modèle », en liste et fiche (docs/conception-studio-echelle.md,
// décision 2) : les entités groupées par module dans la colonne d'objet ; dans le détail, la fiche d'une entité
// (attributs, relations, ce qui la valide, relations entrantes, cycles de vie, accès, « Utilisé par »), ou le
// résumé d'un module.
import { adresseDe } from '../adresses.js';
import { cellule, echapper, pluriel, technique } from './commun.js';
import { etat, route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, libelleModule, lienCellule, lienElement,
  ligneObjet, listeEtFiche, listeLiens, modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { caseAuJournal, ficheEnumeration, surfacesEntite, surfacesModule } from './surfaces-objets.js';

/** Module dont la vue montre le résumé, ou dont le groupe est ouvert : celui de l'élément, sinon le premier qui a `avec`. */
export function moduleCourant(r, avec = () => true) {
  const e = r.element;
  if (e?.module) return e.module;
  return (modulesIndex().find(avec) ?? modulesIndex()[0])?.nom ?? null;
}

/** Entités du catalogue que vise une relation du projet (index, `entitesCatalogue`), groupées par module du catalogue. */
function groupesDuCatalogue() {
  const parModule = new Map();
  for (const x of etat.index?.entitesCatalogue ?? []) {
    if (!parModule.has(x.module)) parModule.set(x.module, []);
    parModule.get(x.module).push(x);
  }
  return [...parModule].map(([module, entites]) => ({ module, entites }));
}
const estModuleDuCatalogue = (module) => !modulesIndex().some((m) => m.nom === module) && groupesDuCatalogue().some((g) => g.module === module);

/** Éléments dont la vue « Objets gérés » lit la fiche. */
export function fichesObjets(r) {
  const e = r.element;
  if (e?.sorte === 'entite' || e?.sorte === 'membre') return [{ sorte: 'entite', module: e.module, nom: e.sorte === 'membre' ? e.entite : e.nom }];
  // Liste de valeurs (fiche `enumeration`, chantier 13) : ouverte depuis l'attribut qui l'utilise, le résumé du module
  // ou la recherche.
  if (e?.sorte === 'enumeration') return [{ sorte: 'enumeration', module: e.module, nom: e.nom }];
  if (e?.sorte === 'module' && estModuleDuCatalogue(e.module)) return []; // résumé tiré de l'index, sans fiche
  const m = moduleCourant(r, (x) => x.entites.length);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueObjets() {
  const r = route();
  const e = r.element;
  const entiteOuverte = e?.sorte === 'entite' ? e.nom : e?.sorte === 'membre' ? e.entite : null;
  const groupes = modulesIndex().filter((m) => m.entites.length).map((m) => ({
    cle: m.nom,
    titre: m.label,
    nombre: String(m.entites.length),
    lignes: m.entites.map((x) => ({ html: ligneObjet({ element: { sorte: 'entite', module: m.nom, nom: x.nom }, titre: x.label, detail: x.label !== x.nom ? x.nom : '', actif: e?.module === m.nom && entiteOuverte === x.nom }) })),
  }));
  // Le compte de l'en-tête est celui du menu et de la vue d'ensemble : les objets que l'application gère (modules
  // locaux) ; les entités du catalogue, en lecture, sont dites à part.
  const locaux = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  // Puis les entités du catalogue que vise une relation du projet, en lecture, sous un groupe par module du catalogue.
  for (const g of groupesDuCatalogue()) {
    groupes.push({
      cle: g.module,
      catalogue: true,
      titre: libelleModule(g.module),
      nombre: String(g.entites.length),
      lignes: g.entites.map((x) => ({ html: ligneObjet({ element: { sorte: 'entite', module: g.module, nom: x.nom }, titre: x.label, detail: 'en lecture, visée par une relation', actif: e?.module === g.module && entiteOuverte === x.nom }) })),
    });
  }
  const duCatalogue = groupes.reduce((n, g) => n + Number(g.nombre), 0) - locaux;
  const colonne = colonneObjets({
    vue: 'objets', titre: 'Objets gérés', compte: `${pluriel(locaux, 'objet géré', 'objets gérés')}${duCatalogue ? ` · ${duCatalogue} du catalogue en lecture` : ''}`, groupes, ouvert: moduleCourant(r, (x) => x.entites.length),
    vide: '<wf-empty title="Aucun objet géré" icon="box">Le modèle ne décrit encore aucune entité.</wf-empty>',
  });
  return listeEtFiche('objets', colonne, detailObjets(r), 'Fiche de l\'objet');
}

function detailObjets(r) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (r.element?.sorte === 'module' && estModuleDuCatalogue(r.element.module)) {
    const g = groupesDuCatalogue().find((x) => x.module === r.element.module);
    const entites = g.entites.map((x) => ({ element: { sorte: 'entite', module: g.module, nom: x.nom }, titre: x.label, detail: x.label !== x.nom ? x.nom : '' }));
    return `<div class="studio-fiche" data-resume-module="${echapper(g.module)}">${enteteFiche(libelleModule(g.module), echapper(`module du catalogue ${g.module}, en lecture`))}<p class="studio-petit">Seules les entités que vise une relation du projet sont montrées.</p><h3>Objets gérés visés</h3>${listeLiens(entites, 'data-objets-module')}</div>`;
  }
  const [f] = fichesObjets(r);
  if (!f) return '<wf-empty title="Aucun module" icon="box">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'entite') return selonFiche(f, (fiche) => ficheEntite(fiche, r.element.sorte === 'membre' ? r.element.nom : null));
  if (f.sorte === 'enumeration') return selonFiche(f, ficheEnumeration);
  const m = modulesIndex().find((x) => x.nom === f.module);
  const entites = (m?.entites ?? []).map((x) => ({ element: { sorte: 'entite', module: f.module, nom: x.nom }, titre: x.label, detail: x.label !== x.nom ? x.nom : '', proposer: { sorte: 'entite', module: f.module, nom: x.nom, libelle: x.label } }));
  const fiche = ficheDe(f);
  return resumeModule(f.module, fiche, `${entites.length ? `<h3>Objets gérés du module</h3>${listeLiens(entites, 'data-objets-module')}` : '<p class="studio-petit">Ce module ne décrit aucun objet.</p>'}${surfacesModule(f.module, fiche)}`);
}

/** Fiche d'une entité ; `membre` : attribut ou relation à mettre en évidence (adresse ?membre=). */
export function ficheEntite(f, membre) {
  const element = { sorte: 'entite', module: f.module, nom: f.nom, libelle: f.label };
  // Surfaces de saisie d'une entité locale (chantier 13, section 6) ; une entité du catalogue reste en lecture.
  const s = surfacesEntite(f, membre);
  const lienMembre = (a) => (s ? `<a href="${echapper(adresseDe({ sorte: 'membre', module: f.module, entite: f.nom, nom: a.nom }))}">${cellule(a.label ?? a.nom)}</a>` : cellule(a.label ?? a.nom));
  const nomMembre = (a) => `${lienMembre(a)}${a.label && a.label !== a.nom ? ` <span class="studio-petit">${cellule(a.nom)}</span>` : ''}`;
  const marque = (a) => (membre && a.nom === membre ? '*' : '');
  const listeDe = (a) => { const n = f.definition?.attributes?.[a.nom]?.enum; return typeof n === 'string' && !n.includes(':') ? n : null; };
  const valeurs = (a) => {
    if (!a.liste) return '—';
    const texte = a.liste.sorte === 'reference' ? `les éléments de la liste de référence « ${a.liste.libelle} »` : a.liste.valeurs.join(', ');
    const n = s && a.liste.sorte !== 'reference' ? listeDe(a) : null;
    return n ? lienCellule({ sorte: 'enumeration', module: f.module, nom: n }, texte) : cellule(texte);
  };
  const journal = Boolean(s && f.suivi?.suivie);
  const auJournal = (a) => (journal ? ` | ${caseAuJournal(f, a.nom)}` : '');
  const attributs = (f.attributs ?? []).map((a) => `    ${marque(a)}${nomMembre(a)} | ${cellule(a.type ?? '—')} | ${a.obligatoire ? 'oui' : '—'} | ${valeurs(a)}${auJournal(a)}`);
  const versRelation = (x) => (x.cible ? lienCellule({ sorte: 'entite', module: x.cible.module, nom: x.cible.entite }, x.type ?? x.vers) : cellule(x.type ?? x.vers ?? '—'));
  const relations = (f.relations ?? []).map((x) => `    ${marque(x)}${nomMembre(x)} | ${versRelation(x)} | ${x.obligatoire ? 'oui' : '—'}${auJournal(x)}`);
  // Avec les surfaces, les contraintes ont leur propre liste (phrase, message, retirer) : ici les seules règles.
  const regles = (f.regles ?? []).filter((x) => !s || x.sorte !== 'contrainte');
  // En clair : module, liste de référence, attribut d'affichage par son libellé ; les noms techniques dans le détail replié.
  const sousTitre = [f.catalogue ? `module du catalogue « ${libelleModule(f.module)} », en lecture` : `module « ${libelleModule(f.module)} »`, f.referenceList && 'liste de référence', typeof f.affichage === 'string' && `chaque fiche se nomme par « ${f.affichageLabel ?? f.affichage} »`].filter(Boolean).join(' · ');
  const noms = technique([`${f.module}:${f.nom}`, typeof f.affichage === 'string' ? `display : ${f.affichage}` : null].filter(Boolean), 'Noms techniques');
  const entrantes = (f.relationsEntrantes ?? []).map((x) => `<li>${lienElement({ sorte: 'entite', module: x.module, nom: x.entite }, x.label)} <span class="studio-petit">${echapper(`par ${x.relations.map((y) => y.label).join(', ')}`)}</span></li>`).join('');
  const cycles = (f.cycles ?? []).map((c) => ({ element: { sorte: 'cycle', module: f.module, fonctionnalite: c.fonctionnalite, nom: c.nom }, titre: c.label }));
  const acces = (f.acces ?? []).map((a) => ({ element: { sorte: 'role', module: f.module, nom: a.role }, titre: a.label, detail: a.acces }));
  return `<div class="studio-fiche" data-modele-entite="${echapper(`${f.module}:${f.nom}`)}">
${enteteFiche(f.label, echapper(sousTitre), `<div class="studio-actions-fiche">${f.catalogue ? '' : s?.menu ?? ''}${boutonProposer(element)}</div>`)}
${noms}
${s ? `${s.tete}${s.membre}${s.proprietes}` : ''}
<h3>Attributs</h3>
<wf-table columns="Attribut|Type|Obligatoire|Valeurs possibles${journal ? '|Au journal' : ''}" empty="Aucun attribut" data-attributs>
${attributs.join('\n')}
</wf-table>
${relations.length ? `<h3>Relations</h3>
<wf-table columns="Relation|Vers|Obligatoire${journal ? '|Au journal' : ''}" data-relations>
${relations.join('\n')}
</wf-table>` : ''}
${journal ? '<p class="studio-petit" data-note-journal>« Dire seulement qu\'il a changé » convient à un texte qui peut contenir une raison personnelle : santé, famille, sanction.</p>' : ''}
${f.catalogue ? '' : `<h3>Ce qui la valide</h3>
<p class="studio-petit">Contraintes du domaine et règles de validation, appliquées d'office à chaque création ou modification.</p>
${s ? `<h4>Contraintes</h4>${s.contraintes}${regles.length ? '<h4>Règles de validation</h4>' : ''}` : ''}
${regles.length ? `<ul class="studio-regles" data-regles>${regles.map((x) => `<li><span class="studio-etiquette est-neutre">${x.sorte === 'contrainte' ? 'Contrainte' : 'Règle'}</span> ${echapper(x.texte)}${x.sorte === 'regle' ? ` <span class="studio-petit">${echapper([x.niveau, x.message && `message : ${x.message}`].filter(Boolean).join(' · '))}</span>` : ''}</li>`).join('')}</ul>` : s ? '' : '<p class="studio-petit">Aucune contrainte ni règle de validation.</p>'}`}
${entrantes ? `<h3>Objets qui la citent</h3><ul class="studio-liens" data-relations-entrantes>${entrantes}</ul>` : ''}
${cycles.length ? `<h3>Cycle de vie</h3>${listeLiens(cycles)}` : ''}
${acces.length ? `<h3>Accès des rôles</h3>${listeLiens(acces, 'data-acces')}` : ''}
${f.cloisonnement ? blocCloisonnement(f) : ''}
${blocUtilisePar(f.utilisePar)}
</div>`;
}

/**
 * Chemin du cloisonnement d'une entité (décision 12 de docs/conception-studio-echelle.md, section 10) : la phrase,
 * puis le chemin pas à pas (entité, relation suivie, entité suivante… jusqu'à l'organisation), chaque entité en lien,
 * et la portée de chaque rôle qui y accède (pour une ligne cloisonnée d'office, celle des rôles de son parent).
 */
function blocCloisonnement(f) {
  const c = f.cloisonnement;
  const lien = (x) => lienElement({ sorte: 'entite', module: x.module, nom: x.entite }, x.label);
  const pas = (c.etapes ?? []).map((x) => `<li>${lien(x)} <span class="studio-petit">${echapper(`par « ${x.membreLabel ?? x.membre} »`)}</span></li>`).join('');
  const fin = c.organisation ? `<li>${lien(c.organisation)} <span class="studio-petit">organisation</span></li>` : '';
  const roles = (c.roles ?? []).map((r) => `    ${lienCellule({ sorte: 'role', module: f.module, nom: r.role }, r.label)} | ${cellule(r.acces ?? '—')} | ${cellule(r.portee ?? 'aucune portée')}${r.parLeParent ? ' <span class="studio-petit">(par son parent)</span>' : ''}`);
  return `<h3>Cloisonnement par structure</h3>
<div data-cloisonnement>
<p class="studio-phrase">${echapper(c.phrase)}</p>
${pas ? `<ol class="studio-chemin" data-chemin-cloisonnement aria-label="Chemin du cloisonnement">${pas}${fin}</ol>` : ''}
${roles.length ? `<wf-table columns="Rôle|Accès|Portée" data-portees-entite>
${roles.join('\n')}
</wf-table>` : '<p class="studio-petit">Aucun rôle n\'y accède.</p>'}
</div>`;
}
