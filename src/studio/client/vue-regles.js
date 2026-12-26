// Studio, client : vue « Fonctionnalités et règles » du groupe « Modèle » (docs/conception-studio-echelle.md,
// décision 3 : une adresse par élément ; décision 11 : l'étiquette `when` mène à la fiche de sa règle), entrée
// « Fonctionnalités » du menu : un écran ou un cycle de vie naît dans une fonctionnalité (#/modele/regles/<module>/<fonctionnalité>[/<règle>]). La colonne d'objet liste les fonctionnalités groupées par
// module ; le détail montre la fiche d'une fonctionnalité (son cycle de vie, ou de quoi le créer ; ses règles, ses
// écrans), celle d'une règle (usage, objet, niveau, « Utilisé par »), ou le résumé d'un module.
import { echapper, pluriel } from './commun.js';
import { route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, libelleModule, lienElement, ligneObjet, listeEtFiche, listeLiens,
  moduleIndex, modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { surfaceMenuDeLaFonctionnalite } from './surfaces-application.js';
import { surfaceCycleDeLaFonctionnalite } from './surfaces-cycles.js';
import { surfaceNouvelleFonctionnalite, surfacesFonctionnalite, surfacesRegle } from './surfaces-regles.js';
import { lienCreation } from './vue-creation-ecran.js';
import { moduleCourant } from './vue-objets.js';

/** Usage d'une règle (rules.schema.json), dit à l'analyste. */
export const USAGES_REGLE = {
  validation: 'Contrôle d\'une saisie, avec un message', computation: 'Calcul d\'une valeur', condition: 'Condition (vrai ou faux)',
  approver: 'Désigne des approbateurs', filter: 'Restreint les données visibles',
};
const NIVEAUX = { prédéfinie: 'Règle prédéfinie de la plateforme', expression: 'Expression décrite dans le modèle', 'à implémenter': 'À implémenter par un développeur' };
const aDesFonctionnalites = (m) => (m.fonctionnalites ?? []).length > 0;

/** Élément dont la vue lit la fiche : la règle, la fonctionnalité, sinon le module du résumé. */
export function fichesRegles(r) {
  const e = r.element;
  if (e?.sorte === 'regle') return [{ sorte: 'regle', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom }, { sorte: 'fonctionnalite', module: e.module, nom: e.fonctionnalite }];
  if (e?.sorte === 'fonctionnalite') return [{ sorte: 'fonctionnalite', module: e.module, nom: e.nom }];
  const m = moduleCourant(r, aDesFonctionnalites);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueRegles() {
  const r = route();
  const e = r.element;
  const fOuverte = e?.sorte === 'fonctionnalite' ? e.nom : e?.sorte === 'regle' ? e.fonctionnalite : null;
  const groupes = modulesIndex().filter(aDesFonctionnalites).map((m) => ({
    cle: m.nom,
    titre: m.label,
    nombre: String(m.fonctionnalites.length),
    lignes: m.fonctionnalites.map((f) => ({ html: ligneObjet({ element: { sorte: 'fonctionnalite', module: m.nom, nom: f.nom }, titre: f.label, detail: [f.label !== f.nom ? f.nom : '', pluriel((f.ecrans ?? []).length, 'écran')].filter(Boolean).join(' · '), actif: e?.module === m.nom && fOuverte === f.nom }) })),
  }));
  const total = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  const colonne = colonneObjets({
    vue: 'regles', titre: 'Fonctionnalités', compte: pluriel(total, 'fonctionnalité'), groupes, ouvert: moduleCourant(r, aDesFonctionnalites),
    vide: '<wf-empty title="Aucune fonctionnalité" icon="list-check">Une fonctionnalité réunit les écrans, les règles et le cycle de vie d\'un même travail : créez la première à côté.</wf-empty>',
  });
  return listeEtFiche('regles', colonne, detailRegles(r), 'Fiche de la fonctionnalité ou de la règle');
}

function detailRegles(r) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  const [f, fct] = fichesRegles(r);
  if (!f) return '<wf-empty title="Aucun module" icon="list-check">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'regle') return selonFiche(f, (fiche) => ficheRegle(fiche, ficheDe(fct)));
  if (f.sorte === 'fonctionnalite') return selonFiche(f, ficheFonctionnalite);
  const m = moduleIndex(f.module);
  const items = (m?.fonctionnalites ?? []).map((x) => ({ element: { sorte: 'fonctionnalite', module: f.module, nom: x.nom }, titre: x.label, detail: pluriel((x.ecrans ?? []).length, 'écran') }));
  const proposer = `<div class="studio-actions">${boutonProposer({ sorte: 'module', module: f.module, libelle: `Module ${m?.label ?? f.module}` })}</div>`;
  return resumeModule(f.module, ficheDe(f), `${proposer}${items.length ? `<h3>Fonctionnalités du module</h3>${listeLiens(items, 'data-fonctionnalites-module')}` : '<p class="studio-petit">Ce module ne décrit aucune fonctionnalité.</p>'}${surfaceNouvelleFonctionnalite(f.module)}`);
}

function ficheFonctionnalite(f) {
  const regles = (f.regles ?? []).map((x) => ({ element: { sorte: 'regle', module: f.module, fonctionnalite: f.nom, nom: x.nom }, titre: x.label, detail: USAGES_REGLE[x.usage] ?? x.usage ?? '' }));
  const ecrans = (f.ecrans ?? []).map((x) => ({ element: { sorte: 'ecran', module: f.module, fonctionnalite: f.nom, nom: x.nom }, titre: x.label }));
  // Saisies (chantier 13, étape 8) : libellé et description, créer une règle ; « Proposer un changement » (section 14).
  const s = surfacesFonctionnalite(f);
  const proposer = boutonProposer({ sorte: 'fonctionnalite', module: f.module, nom: f.nom, libelle: `Fonctionnalité ${f.label}` });
  return `<div class="studio-fiche" data-modele-fonctionnalite="${echapper(`${f.module}:${f.nom}`)}">
${enteteFiche(f.label, echapper(`fonctionnalité ${f.nom} · ${libelleModule(f.module)}${f.incomplet ? ` · ${f.incomplet}` : ''}`), `<div class="studio-actions-fiche">${s.menu}${proposer}</div>`)}
${f.description ? `<p class="studio-phrase">${echapper(f.description)}</p>` : ''}
${s.tete}
${s.proprietes}
${surfaceCycleDeLaFonctionnalite(f)}
<h3>${echapper(`Règles (${regles.length})`)}</h3>
${regles.length ? listeLiens(regles, 'data-regles-fonctionnalite') : '<p class="studio-petit">Cette fonctionnalité ne nomme aucune règle.</p>'}
<h3>${echapper(`Écrans (${ecrans.length})`)}</h3>
${ecrans.length ? listeLiens(ecrans, 'data-ecrans-fonctionnalite') : '<p class="studio-petit">Cette fonctionnalité n\'a pas d\'écran.</p>'}
<p>${lienCreation(f.module, f.nom)}</p>
${surfaceMenuDeLaFonctionnalite(f)}
${blocUtilisePar(f.utilisePar)}
</div>`;
}

function ficheRegle(x, fct) {
  const fonctionnalite = x.fonctionnalite ? lienElement({ sorte: 'fonctionnalite', module: x.module, nom: x.fonctionnalite }, x.fonctionnaliteLabel ?? fct?.label ?? x.fonctionnalite) : '';
  const objet = x.cible ? lienElement({ sorte: 'entite', module: x.cible.module, nom: x.cible.entite }, x.cible.label) : '';
  // Saisies (chantier 13, étape 8) : libellé, description ou texte, message, paramètres, phrase guidée, supprimer.
  const s = surfacesRegle(x);
  const proposer = boutonProposer({ sorte: 'regle', module: x.module, fonctionnalite: x.fonctionnalite, nom: x.nom, libelle: `Règle ${x.label}` });
  return `<div class="studio-fiche" data-modele-regle="${echapper(`${x.module}:${x.nom}`)}">
${enteteFiche(x.label, `${fonctionnalite ? `règle de ${fonctionnalite}` : 'règle'} · ${echapper(libelleModule(x.module))}${x.label !== x.nom ? ` · ${echapper(x.nom)}` : ''}`, `<div class="studio-actions-fiche">${s?.menu ?? ''}${proposer}</div>`)}
${s ? '' : x.description ? `<p class="studio-phrase">${echapper(x.description)}</p>` : ''}
${s ? `${s.tete}${s.proprietes}` : ''}
<dl class="studio-definitions">
  <dt>Usage</dt><dd>${echapper(USAGES_REGLE[x.usage] ?? x.usage ?? '—')}</dd>
  ${objet ? `<dt>Objet</dt><dd>${objet}</dd>` : ''}
  <dt>Niveau</dt><dd>${echapper(NIVEAUX[x.niveau] ?? x.niveau ?? '—')}</dd>
  ${x.phrase ? `<dt>Ce qu'elle vérifie</dt><dd data-phrase-regle>${echapper(x.phrase)}</dd>` : ''}
</dl>
${blocUtilisePar(x.utilisePar)}
</div>`;
}
