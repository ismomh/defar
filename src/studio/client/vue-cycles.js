// Studio, client : vue « Cycles de vie » du groupe « Modèle », en liste et fiche : les cycles groupés par module
// dans la colonne d'objet ; dans le détail, la fiche d'un cycle (diagramme, états, transitions), la transition de
// l'adresse mise en évidence avec sa surface de saisie, ou le résumé d'un module. Surfaces : surfaces-cycles.js
// (chantier 13, étape 7).
import { cellule, echapper, flux, pluriel } from './commun.js';
import { route } from './etat.js';
import {
  LEGENDE_DIAGRAMMES_MODELE, blocUtilisePar, boutonProposer, colonneObjets, enteteFiche, entiteDe, ficheDe, ficheIntrouvable, fonctionnalitesAvec, libelleEntite,
  lienCellule, lienElement, ligneObjet, listeEtFiche, listeLiens, moduleIndex, modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { surfacesCycle } from './surfaces-cycles.js';
import { moduleCourant } from './vue-objets.js';
import { adresseDe } from '../adresses.js';

// Garde et condition d'étape : en phrase, calculées par le serveur (lireExpression, section 9 de la conception).
const texteGarde = (g) => g;
/** Circuit d'approbation d'une transition, en une phrase. */
const texteApprobation = (a) => `${a.label} (${a.mode}) : ${a.etapes.map((e, i) => `${i + 1}. ${e.label ? `${e.label}, ` : ''}${e.approbateur}${e.condition ? ` (si ${e.condition})` : ''}`).join(' ; ')}`;
const aDesCycles = (m) => fonctionnalitesAvec(m, 'cycles').length > 0;

/** Élément dont la vue lit la fiche : le cycle (aussi pour une transition), sinon le module du résumé. */
export function fichesCycles(r) {
  const e = r.element;
  if (e?.sorte === 'cycle') return [{ sorte: 'cycle', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom }];
  // État, circuit ou étape (adresses du nouveau studio) : la fiche de leur cycle.
  if (['etat', 'circuit', 'etape'].includes(e?.sorte)) return [{ sorte: 'cycle', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.cycle }];
  // Une transition : le cycle qui la porte, et sa propre fiche (son « Utilisé par » : les boutons qui la déclenchent).
  if (e?.sorte === 'transition') return [{ sorte: 'cycle', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.cycle }, { sorte: 'transition', module: e.module, fonctionnalite: e.fonctionnalite, cycle: e.cycle, nom: e.nom }];
  const m = moduleCourant(r, aDesCycles);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueCycles() {
  const r = route();
  const [ouverte] = fichesCycles(r);
  const groupes = modulesIndex().filter(aDesCycles).map((m) => {
    const lignes = fonctionnalitesAvec(m, 'cycles').flatMap((f) => f.cycles.map((c) => ({
      html: ligneObjet({ element: { sorte: 'cycle', module: m.nom, fonctionnalite: f.nom, nom: c.nom }, titre: c.label, detail: `${f.label} · ${pluriel(c.etats ?? 0, 'état')}`, actif: ouverte?.sorte === 'cycle' && ouverte.module === m.nom && ouverte.fonctionnalite === f.nom && ouverte.nom === c.nom }),
    })));
    return { cle: m.nom, titre: m.label, nombre: String(lignes.length), lignes };
  });
  const total = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  const colonne = colonneObjets({
    vue: 'cycles', titre: 'Cycles de vie', compte: pluriel(total, 'cycle de vie', 'cycles de vie'), groupes, ouvert: moduleCourant(r, aDesCycles),
    vide: '<wf-empty title="Aucun cycle de vie" icon="flow">Aucune fonctionnalité ne décrit de cycle de vie.</wf-empty>',
  });
  return listeEtFiche('cycles', colonne, detailCycles(r, ouverte), 'Fiche du cycle de vie');
}

function detailCycles(r, f) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="flow">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'cycle') return selonFiche(f, (fiche) => ficheCycle(fiche, r.element.sorte === 'transition' ? fichesCycles(r)[1] : null));
  const m = moduleIndex(f.module);
  const cycles = fonctionnalitesAvec(m, 'cycles').flatMap((x) => x.cycles.map((c) => ({ element: { sorte: 'cycle', module: f.module, fonctionnalite: x.nom, nom: c.nom }, titre: c.label, detail: `${x.label} · ${pluriel(c.etats ?? 0, 'état')}`, proposer: { sorte: 'cycle', module: f.module, fonctionnalite: x.nom, nom: c.nom, libelle: c.label } })));
  // Créer un cycle de vie : il appartient à une fonctionnalité, qu'on choisit ou crée dans « Fonctionnalités et
  // règles » ; sa fiche offre « Créer un cycle de vie » (relecture de l'étape 9 du chantier 13, remarque 5).
  const creer = m && !m.catalogue ? `<div class="studio-actions" data-creer-cycle><wf-button icon="plus" href="${echapper(adresseDe({ sorte: 'module', module: f.module, vue: 'regles' }))}">Créer un cycle de vie</wf-button><span class="studio-petit">Un cycle de vie appartient à une fonctionnalité : choisissez-la, ou créez-la, puis « Créer un cycle de vie » sur sa fiche.</span></div>` : '';
  return resumeModule(f.module, ficheDe(f), `${cycles.length ? `<h3>Cycles de vie du module</h3>${listeLiens(cycles, 'data-cycles-module')}` : '<p class="studio-petit">Ce module ne décrit aucun cycle de vie.</p>'}${creer}`);
}

/** « Utilisé par » de la transition de l'adresse, sous la table (sa fiche : les écrans dont un bouton la déclenche). */
function utiliseParTransition(t) {
  const f = ficheDe(t);
  if (!f) return '';
  if (f.erreur) return `<p class="studio-petit" data-utilise-transition>${echapper(`« Utilisé par » de la transition illisible : ${f.erreur}`)}</p>`;
  return `<div data-utilise-transition="${echapper(t.nom)}">${blocUtilisePar(f.utilisePar, { titre: `Transition « ${f.label ?? t.nom} » : utilisée par` })}</div>`;
}

/** Fiche d'un cycle de vie ; `ficheTransition` : élément de la transition à mettre en évidence (adresse d'une transition). */
function ficheCycle(w, ficheTransition) {
  const transition = ficheTransition?.nom ?? null;
  const element = { sorte: 'cycle', module: w.module, fonctionnalite: w.fonctionnalite, nom: w.nom, libelle: w.label };
  const hauteur = Math.min(320, 130 + 22 * Math.max(w.transitions.length, 2));
  const qui = (t) => (t.qui.length ? t.qui.join(', ') : (t.approbation ? 'les approbateurs du circuit' : 'tout rôle qui peut modifier l\'objet'));
  // Chaque transition mène à son adresse, où se dessine sa surface de saisie.
  const lignes = w.transitions.map((t) => `    ${t.id === transition ? '*' : ''}${lienCellule({ sorte: 'transition', module: w.module, fonctionnalite: w.fonctionnalite, cycle: w.nom, nom: t.id }, t.label ?? t.id)} | ${cellule(`${(t.deLibelles ?? [].concat(t.de)).join(', ')} → ${t.versLibelle ?? t.vers}`)} | ${cellule(qui(t))} | ${cellule(t.garde ? texteGarde(t.garde) : '—')} | ${cellule(t.exigences.length ? t.exigences.join(', ') : '—')} | ${cellule(t.approbation ? texteApprobation(t.approbation) : '—')} | ${boutonProposer({ sorte: 'transition', module: w.module, fonctionnalite: w.fonctionnalite, cycle: w.nom, nom: t.id, libelle: `${t.label ?? t.id} (${w.label})` }).replace(/\|/g, '\\|')}`);
  const etats = (w.etats ?? []).map((e) => `${e.label}${e.initial ? ' (initial)' : ''}`).join(', ');
  const fct = moduleIndex(w.module)?.fonctionnalites.find((x) => x.nom === w.fonctionnalite)?.label ?? w.fonctionnalite;
  const objet = w.entite ? lienElement({ sorte: 'entite', ...entiteDe(w.entite, w.module) }, libelleEntite(w.module, w.entite)) : '';
  const s = surfacesCycle(w, transition);
  return `<div class="studio-fiche" data-modele-cycle="${echapper(`${w.module}:${w.fonctionnalite}:${w.nom}`)}">
${enteteFiche(w.label, `${echapper(fct)}${objet ? ` · objet ${objet}` : ''}`, s ? `<div class="studio-actions-fiche">${s.menu}${boutonProposer(element)}</div>` : boutonProposer(element))}
${s?.tete ?? ''}
${s?.transition ?? ''}
${flux(w.apres, hauteur)}
<p class="studio-petit">${echapper(`États : ${etats || '—'}`)}</p>
<h3>Transitions</h3>
<wf-table columns="Transition|De → vers|Qui|Garde|Champs exigés|Approbation|" empty="Aucune transition" data-transitions>
${lignes.join('\n')}
</wf-table>
<p class="studio-petit" data-legende-diagrammes>${LEGENDE_DIAGRAMMES_MODELE} « Qui » : les rôles de la transition ; sans rôle, tout rôle qui a le droit de modifier l'objet ; avec un circuit, ses approbateurs.</p>
${ficheTransition ? utiliseParTransition(ficheTransition) : ''}
${s?.proprietes ?? ''}
${s ? `<h3>Circuits d'approbation</h3>${s.circuits}` : ''}
${blocUtilisePar(w.utilisePar, { titre: 'Cycle de vie utilisé par' })}
</div>`;
}
