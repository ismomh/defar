// Studio, client : vue « Écrans » du groupe « Modèle », en liste et fiche : les écrans groupés par module (et, dans
// un module, par fonctionnalité) dans la colonne d'objet ; dans le détail, l'écran choisi rendu pour un persona du
// jeu d'essai (aperçu calculé à part, après le dessin) et ce qui le cite, ou le résumé d'un module.
import { appeler } from './api.js';
import { amenerEnHaut, echapper, elementFil, fenetreInerte, pluriel } from './commun.js';
import { contenuPerime } from './dessin.js';
import { panneauHistorique, rouvrirHistoriques } from './historique-apercu.js';
import { etat, personaDeLAdresse, route } from './etat.js';
import {
  MODELES_ECRAN, blocUtilisePar, boutonProposer, cleFiche, colonneObjets, entiteDe, ficheDe, ficheIntrouvable, fonctionnalitesAvec, libelleEntite,
  legendeConditions, lienElement, ligneObjet, listeEtFiche, moduleIndex, modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import * as S from '../interface.js';
import { champRecherchePersona, libellePersona, panneauPersonne } from './personne.js';
import { moduleCourant } from './vue-objets.js';
import { rendreLePlanAuRendu, surfacesEcran } from './surfaces-ecrans.js';
import { lienCreation, vueCreationEcran } from './vue-creation-ecran.js';

const aDesEcrans = (m) => fonctionnalitesAvec(m, 'ecrans').length > 0;
const aDesFonctionnalites = (m) => (m?.fonctionnalites ?? []).length > 0;

export function fichesEcrans(r) {
  if (r.creation) return [{ sorte: 'fonctionnalite', module: r.creation.module, nom: r.creation.fonctionnalite }];
  const e = r.element;
  if (e?.sorte === 'ecran') return [{ sorte: 'ecran', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom }];
  const m = moduleCourant(r, aDesEcrans);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueEcrans() {
  const r = route();
  if (r.creation) return vueCreationEcran(r);
  const [ouvert] = fichesEcrans(r);
  // Un module dont aucune fonctionnalité n'a d'écran est montré aussi : c'est là qu'on en crée un.
  const groupes = modulesIndex().filter(aDesFonctionnalites).map((m) => {
    const fcts = fonctionnalitesAvec(m, 'ecrans');
    const lignes = fcts.flatMap((f) => [
      { sousTitre: f.label },
      ...f.ecrans.map((x) => ({ html: ligneObjet({ element: { sorte: 'ecran', module: m.nom, fonctionnalite: f.nom, nom: x.nom }, titre: x.label, actif: ouvert?.sorte === 'ecran' && ouvert.module === m.nom && ouvert.fonctionnalite === f.nom && ouvert.nom === x.nom, data: ` data-modele-ecran="${echapper(`${m.nom}:${x.nom}`)}"` }) })),
    ]);
    if (!fcts.length) lignes.push({ html: ligneObjet({ element: { sorte: 'module', module: m.nom, nom: m.nom, vue: 'ecrans' }, titre: 'Aucun écran', detail: 'Créer le premier', actif: ouvert?.sorte === 'module' && ouvert.module === m.nom }) });
    return { cle: m.nom, titre: m.label, nombre: String(fcts.reduce((n, f) => n + f.ecrans.length, 0)), lignes };
  });
  const total = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  const colonne = colonneObjets({
    vue: 'ecrans', titre: 'Écrans', compte: pluriel(total, 'écran'), groupes, ouvert: moduleCourant(r, aDesEcrans),
    // Planches annotées de tous les écrans, à montrer ou à imprimer ; l'application, elle, s'essaie (barre du haut).
    ajouter: total ? '<div class="studio-actions"><wf-button ghost icon="image" data-action="maquettes">Maquettes à montrer ou à imprimer</wf-button></div>' : '',
    vide: '<wf-empty title="Aucun écran" icon="monitor">Un écran appartient à une fonctionnalité : <a href="#/modele/regles">créez-en une</a> d\'abord.</wf-empty>',
  });
  return listeEtFiche('ecrans', colonne, detailEcrans(r, ouvert), 'Écran choisi');
}

function detailEcrans(r, f) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="monitor">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'ecran') return selonFiche(f, (fiche) => detailEcranModele(f, fiche));
  const m = moduleIndex(f.module);
  const toutes = m?.fonctionnalites ?? [];
  const contenu = toutes.length ? `<h3>Écrans du module, par fonctionnalité</h3><ul class="studio-liens" data-ecrans-module>${toutes.map((x) => { const e = x.ecrans ?? []; return `<li><strong>${echapper(x.label)}</strong> <span class="studio-petit">${echapper(e.length ? pluriel(e.length, 'écran') : 'aucun écran')}</span>${e.length ? ` : ${e.map((y) => lienElement({ sorte: 'ecran', module: f.module, fonctionnalite: x.nom, nom: y.nom }, y.label)).join(', ')}` : ''} ${lienCreation(f.module, x.nom, 'Créer un écran', `dans ${x.label}`)}</li>`; }).join('')}</ul>` : '<p class="studio-petit">Ce module n\'a pas encore de fonctionnalité : <a href="#/modele/regles">créez-en une</a>, puis ses écrans.</p>';
  return resumeModule(f.module, ficheDe(f), contenu);
}

/** Détail d'un écran du modèle : en-tête, persona, rendu avec le jeu d'essai (ou, à défaut, rendu sans données), « Utilisé par ». */
function detailEcranModele(el, e) {
  const element = { sorte: 'ecran', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom, libelle: `Écran ${e.label}` };
  const objet = e.entite ? ` · objet ${lienElement({ sorte: 'entite', ...entiteDe(e.entite, e.module) }, libelleEntite(e.module, e.entite))}` : '';
  // Saisies (chantier 13, étape 8, section 7) : titre et description, plan de l'écran à côté du rendu, supprimer l'écran.
  const s = surfacesEcran(e);
  return `<div class="studio-fiche" data-modele-ecran-fiche="${echapper(`${e.module}:${e.fonctionnalite}:${e.nom}`)}">
<div class="studio-detail-modele-tete"><div><h2 tabindex="-1" data-titre-fiche data-titre-ecran>${echapper(`Écran « ${e.label} »`)}</h2><p class="studio-petit">${echapper([e.fonctionnaliteLabel ?? e.fonctionnalite, MODELES_ECRAN[e.modele] ?? e.modele].filter(Boolean).join(' · '))}${objet}</p></div><div class="studio-actions-fiche">${lienCreation(e.module, e.fonctionnalite)}${s?.menu ?? ''}${boutonProposer(element)}</div></div>
${s ? `${s.tete}${s.proprietes}` : ''}
<div class="studio-ecran-organise" data-ecran-organise><div data-modele-apercu aria-live="polite">${zoneApercuModele(el, e)}</div>${s?.plan ?? ''}</div>
${blocUtilisePar(e.utilisePar)}
</div>`;
}

function zoneApercuModele(el, e) {
  // Un aperçu calculé pour un autre écran (on vient d'en changer) ne vaut rien ici.
  const a = etat.modeleApercu?.pour === cleFiche(el) ? etat.modeleApercu : null;
  const sansDonnees = `<p class="studio-petit">Rendu sans données, tel qu'écrit (rangées fictives) :</p>${fenetreInerte(e.html ?? '', e.label)}${legendeConditions(e.conditions)}`;
  if (!a) return '<p class="studio-petit" data-apercu-chargement>Calcul de l\'aperçu : le modèle est exécuté avec le jeu d\'essai…</p>';
  if (a.erreur) return `<wf-alert variant="error" title="Aperçu impossible">${echapper(a.erreur)}</wf-alert>${sansDonnees}`;
  if (a.indisponible) return `<wf-alert variant="info" title="Aperçu avec le jeu d'essai indisponible">${echapper(a.indisponible)}.</wf-alert>${sansDonnees}`;
  const persona = a.personas.find((x) => x.id === a.persona);
  const options = a.personas.map((x) => `${x.id === a.persona ? '*' : ''}${elementFil(`${libellePersona(x)} (${x.visibles ? 'voit cet écran' : 'ne voit pas cet écran'})`)}`).join('|');
  const rendu = a.ecrans[0];
  // Écran que ce persona voit, sans page à lui montrer (aucun enregistrement à ouvrir, pas de droit de création…).
  const nonMontre = a.nonMontres?.[0];
  const masques = rendu ? S.phraseMasques(rendu.masques) : '';
  return `<div class="studio-vu-par">${champRecherchePersona(a.personas.length)}<wf-select data-persona-modele label="Vu par" options="${echapper(options)}"></wf-select>${a.horloge ? `<span class="studio-petit">${echapper(`Jeu d'essai au ${S.horlogeEnClair(a.horloge)}`)}</span>` : ''}</div>
${panneauPersonne(a.personne)}
${rendu ? `<section class="studio-apercu-ecran" data-apercu-ecran="${echapper(rendu.ref)}">
  <p class="studio-petit">${echapper(`${rendu.page} · tel que le voit ${persona?.label ?? a.persona}`)}</p>
  ${fenetreInerte(rendu.html, e.label)}
  ${legendeConditions(rendu.conditions)}
  ${masques ? `<p class="studio-petit" data-masques>${echapper(`${masques}.`)}</p>` : ''}
  ${rendu.sansEnregistrement ? `<p class="studio-petit" data-sans-enregistrement>${echapper(`Pour ${persona?.label ?? a.persona}, le jeu d'essai n'a aucune ligne dans cet écran : la fiche n'apparaît pas ici. Essayez une autre personne.`)}</p>` : ''}
  ${panneauHistorique(rendu.historique, { ref: rendu.ref, persona: a.persona, qui: persona?.label ?? a.persona })}
</section>` : nonMontre ? `<wf-alert variant="info" title="${echapper(`${persona?.label ?? a.persona} voit cet écran, mais il n'y a pas de page à lui montrer`)}" data-non-montre>${echapper(`${S.majuscule(nonMontre.raison)}.${nonMontre.autres.length ? ` ${S.phraseVoientAussi(nonMontre)}` : ''}`)}</wf-alert>${sansDonnees}` : `<wf-empty title="${echapper(`${persona?.label ?? a.persona} ne voit pas cet écran`)}" icon="shield">Ses rôles n'ouvrent pas la fonctionnalité de cet écran. Choisissez une autre personne.</wf-empty>`}
<p class="studio-petit">Aperçu rendu par le moteur de référence avec le jeu d'essai, figé : champs, boutons et liens désactivés.</p>`;
}

/** Aperçu de l'écran choisi pour le persona choisi : calculé à part, après le dessin. */
let apercuEnVol = null;
export async function chargerApercuModele() {
  const r = route();
  if (r.vue !== 'ecrans' || r.element?.sorte !== 'ecran') return;
  const [el] = fichesEcrans(r);
  const e = ficheDe(el);
  if (!e || e.erreur) return;
  // Persona de l'adresse (lien partagé, rechargement), s'il n'en a pas été choisi un autre depuis.
  etat.personaModele ??= personaDeLAdresse();
  const cle = JSON.stringify([cleFiche(el), etat.personaModele, etat.signatureProjet]);
  if (cle === etat.modeleApercuCle && etat.modeleApercu) {
    // Aperçu déjà calculé, redessiné avec la page (retour sur la fiche) : les panneaux d'historique dépliés le restent.
    rouvrirHistoriques(document.querySelector('[data-modele-apercu]'));
    return;
  }
  // Déjà demandé pour cette page (dessinée d'avance, puis relue) : la réponse en route la complétera.
  if (apercuEnVol === cle && etat.modeleApercuCle === cle) return;
  apercuEnVol = cle;
  etat.modeleApercuCle = cle;
  etat.modeleApercu = null;
  const attente = document.querySelector('[data-modele-apercu]');
  if (attente) { attente.innerHTML = zoneApercuModele(el, e); contenuPerime(); }
  let a;
  try {
    a = await appeler('GET', `/api/modele/apercu?module=${encodeURIComponent(el.module)}&fonctionnalite=${encodeURIComponent(el.fonctionnalite)}&ecran=${encodeURIComponent(el.nom)}${etat.personaModele ? `&persona=${encodeURIComponent(etat.personaModele)}` : ''}`);
  } catch (x) { a = { erreur: x.message }; }
  if (apercuEnVol === cle) apercuEnVol = null;
  if (etat.modeleApercuCle !== cle) return;
  etat.modeleApercu = { ...a, pour: cleFiche(el) };
  if (a.persona) etat.personaModele = a.persona;
  const zone = document.querySelector('[data-modele-apercu]');
  if (zone) { zone.innerHTML = zoneApercuModele(el, e); rouvrirHistoriques(zone); contenuPerime(); rendreLePlanAuRendu(); }
  if (etat.amenerEcran) {
    etat.amenerEcran = false;
    amenerEnHaut(document.querySelector('[data-titre-fiche]'));
  }
}
