// Studio, client : brouillon (étapes et retours en arrière, changements par rapport au projet, publier, abandonner).
import * as S from '../interface.js';
import { cellule, date, echapper, entete, page, pluriel } from './commun.js';
import { etat } from './etat.js';

// ---- Brouillon ----------------------------------------------------------------------------------

/** Texte d'une ligne de wf-timeline (« Date | Titre | Détail ») : HTML échappé, « | » protégé, sur une ligne. */
const texteEtape = (v) => echapper(String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim()).replace(/\|/g, '\\|');

/** Étapes du brouillon, avec les retours en arrière, de la plus récente à la plus ancienne. */
function carteEtapes(b) {
  const f = b.ouvert;
  const courante = b.etape ?? 0;
  const occupe = etat.conversation?.statut === 'en cours';
  const bouton = (n) => ` <wf-button ghost icon="arrow-left" data-action="brouillon-revenir" data-etape="${n}"${occupe ? ' disabled' : ''}>Revenir à l'étape ${n}</wf-button>`;
  const evenements = [{ date: f.ouvert, ligne: `${courante === 0 ? '*' : ''}${texteEtape(date(f.ouvert))} | Étape 0 · ouverture${courante === 0 ? ' <wf-badge variant="info">état actuel</wf-badge>' : ''} | Le brouillon tel qu'à son ouverture : une copie du projet.${courante !== 0 ? bouton(0) : ''}` }];
  for (const e of b.etapes) {
    const annulee = e.statut === 'annulée';
    const actuelle = !annulee && e.numero === courante;
    const marque = annulee
      ? ` <wf-badge variant="neutral">annulée le ${texteEtape(date(e.annulee?.date))} (retour à l'étape ${texteEtape(e.annulee?.retour)})</wf-badge>`
      : actuelle ? ' <wf-badge variant="info">état actuel</wf-badge>' : '';
    const depuis = e.precedente !== undefined && e.precedente !== e.numero - 1 ? `, depuis l'étape ${texteEtape(e.precedente)}` : '';
    if (e.saisies) {
      evenements.push({ date: e.date, ligne: `${actuelle ? '*' : ''}${texteEtape(date(e.date))} | <span class="${annulee ? 'studio-annulee' : ''}">${texteEtape(S.titreEtape(e))}${depuis}</span>${marque} | ${detailSaisies(b, e, annulee)}${!annulee && !actuelle ? bouton(e.numero) : ''}` });
      continue;
    }
    // Étape « Modifications hors des étapes » (copie retouchée à la main) : sans proposition, signalée comme telle.
    const titre = e.horsOutillage
      ? `<span class="${annulee ? 'studio-annulee' : ''}" data-etape-hors>${texteEtape(S.titreEtape(e))} (${texteEtape(S.libelleOrigine(e.source))})${depuis}</span>${marque}`
      : `<span class="${annulee ? 'studio-annulee' : ''}">Étape ${texteEtape(e.numero)} · proposition <a href="#/propositions/${texteEtape(e.proposition)}">${texteEtape(e.proposition)}</a>${e.source ? ` (${texteEtape(S.libelleOrigine(e.source))})` : ''}${depuis}</span>${marque}`;
    const resumes = e.changements?.length ? `<div class="studio-resumes-etape">${e.changements.map((c) => `<div>${texteEtape(c)}</div>`).join('')}</div>` : '<span class="studio-petit">Aucun changement des métadonnées.</span>';
    const detail = `<div class="${annulee ? 'studio-annulee' : ''}">${e.horsOutillage && !e.reprise ? texteEtape('Ces changements ne viennent ni d\'une proposition ni d\'une saisie : relisez-les avant de publier.') : e.demande ? `« ${texteEtape(e.demande)} »` : ''}${resumes}</div>${!annulee && !actuelle ? bouton(e.numero) : ''}`;
    evenements.push({ date: e.date, ligne: `${actuelle ? '*' : ''}${texteEtape(date(e.date))} | ${titre} | ${detail}` });
  }
  for (const r of f.retours ?? []) {
    const ecartees = r.horsEtapes?.length ? `<div class="studio-resumes-etape"><strong>Modifications faites hors des étapes, écartées :</strong>${r.horsEtapes.map((c) => `<div>${texteEtape(c)}</div>`).join('')}</div>` : '';
    evenements.push({ date: r.date, ligne: `${texteEtape(date(r.date))} | Retour à l'étape ${texteEtape(r.etape)} | ${r.annulees.length ? `${r.annulees.length > 1 ? 'Étapes annulées' : 'Étape annulée'} : ${r.annulees.map(texteEtape).join(', ')}` : 'Aucune étape annulée'}${ecartees}` });
  }
  evenements.sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const actives = b.etapes.filter((e) => e.statut !== 'annulée').length;
  const annulees = b.etapes.length - actives;
  return `<section class="studio-section studio-etapes" data-etapes aria-labelledby="studio-etapes">
<h2 id="studio-etapes">Étapes <span class="studio-petit" data-compte-etapes>${echapper(`${pluriel(actives, 'active')}${annulees ? `, ${annulees} annulée${annulees > 1 ? 's' : ''}` : ''}`)}</span></h2>
<p class="studio-petit">Chaque proposition acceptée dans le brouillon en est une étape, comme chaque suite de saisies directes. Revenir à une étape remet le brouillon exactement dans son état d'alors ; les étapes suivantes sont annulées et restent consultables.</p>
${confirmationRetour(b)}
<wf-timeline>
${evenements.map((x) => `  ${x.ligne}`).join('\n')}
</wf-timeline>
${occupe ? '<p class="studio-petit">Une conversation de l\'assistant est en cours : attendez sa fin pour revenir en arrière.</p>' : ''}
</section>`;
}

/**
 * Détail d'une étape « Saisies directes » (chantier 13, section 10) : ses saisies, la plus récente en premier (une
 * saisie annulée barrée), et, tant que l'étape est en cours, « Annuler la dernière saisie » et « Refaire » avec le
 * résumé de la saisie visée. Une étape close le dit : annuler et refaire ne valent plus pour ses saisies.
 */
function detailSaisies(b, e, annulee) {
  const lignes = (b.saisies?.lignes ?? []).filter((l) => l.etape === e.numero).sort((x, y) => y.numero - x.numero);
  const liste = lignes.length
    ? `<div class="studio-resumes-etape" data-saisies-etape="${e.numero}">${lignes.map((l) => `<div class="${l.statut === 'annulée' ? 'studio-annulee' : ''}">${texteEtape((l.resumes?.length ? l.resumes.join(' ; ') : `Modification de « ${l.libelle} »`))}${l.statut === 'annulée' ? ` <span class="studio-petit">(${texteEtape(l.annulee?.par === 'retour' ? 'annulée par un retour en arrière' : 'annulée')})</span>` : ''}</div>`).join('')}</div>`
    : '<span class="studio-petit">Aucune saisie.</span>';
  const enCours = !annulee && b.saisies?.etape === e.numero;
  const occupe = etat.conversation?.statut === 'en cours' && etat.conversation?.mode !== 'discuter';
  // Libellé court (le bouton ne passe pas à la ligne : à 390 px, le résumé déborderait) ; la saisie visée suit en texte.
  const geste = (action, icone, libelle, cible) => (cible ? ` <span data-geste="${action}"><wf-button ghost icon="${icone}" data-action="${action}" data-numero="${cible.numero}" data-brouillon="${echapper(b.ouvert?.id ?? '')}"${occupe ? ' disabled' : ''}>${libelle}</wf-button> <span class="studio-petit">${texteEtape(cible.resume)}</span></span>` : '');
  const gestes = enCours
    ? `<div class="studio-actions" data-saisies-gestes>${geste('annuler-saisie', 'arrow-left', 'Annuler la dernière saisie', b.saisies.annuler)}${geste('refaire-saisie', 'arrow-right', 'Refaire', b.saisies.refaire)}</div>`
    : (!annulee && e.close ? `<span class="studio-petit">${texteEtape('Étape close : ses saisies ne s\'annulent plus une à une ; revenez plutôt à une étape.')}</span>` : '');
  return `<div class="${annulee ? 'studio-annulee' : ''}"><span class="studio-petit">${texteEtape(S.ORIGINE_SAISIES)}</span>${liste}</div>${gestes}`;
}

/** Confirmation explicite d'un retour en arrière : combien d'étapes seront retirées, lesquelles. */
function confirmationRetour(b) {
  if (etat.retourDemande === null) return '';
  const c = S.confirmationRetour({ etapes: b.etapes, courante: b.etape ?? 0, cible: etat.retourDemande });
  return `<div class="studio-confirmation" role="alertdialog" aria-labelledby="studio-confirmation-texte" data-confirmation-retour>
  <span id="studio-confirmation-texte">${echapper(c.texte)}</span>
  <wf-button data-action="brouillon-revenir-annuler">Annuler</wf-button>
  <wf-button class="studio-confirmer" icon="arrow-left" data-action="brouillon-revenir-confirmer" data-etape="${etat.retourDemande}" data-brouillon="${echapper(b.ouvert?.id ?? '')}" data-derniere="${Math.max(0, ...b.etapes.map((e) => e.numero))}" data-journal="${b.ouvert?.journal ?? 0}">${echapper(c.retirees ? `Revenir et retirer ${pluriel(c.retirees, 'étape')}` : `Revenir à l'étape ${etat.retourDemande}`)}</wf-button>
</div>`;
}

/** Changements faits à la main dans la copie de travail depuis la dernière étape (décision 10) : signalés. */
function alerteHorsEtapes(h) {
  if (!h) return '';
  const depuis = h.etape ? `depuis l'étape ${h.etape}` : 'depuis son ouverture';
  return `<wf-alert variant="warning" title="${echapper(h.changements ? `${pluriel(h.changements.length, 'changement fait', 'changements faits')} à la main, hors des étapes (${depuis})` : `Brouillon modifié à la main, hors des étapes (${depuis})`)}" data-hors-etapes>Ils ne viennent d'aucune proposition : la relecture du brouillon les signale, et revenir à une étape les écarterait.${h.changements?.length ? `<ul class="studio-resumes">${h.changements.map((c) => `<li>${echapper(c)}</li>`).join('')}</ul>` : ''}</wf-alert>`;
}

export function vueBrouillon() {
  const b = etat.brouillon;
  if (!b) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
  const historique = b.historique.length
    ? `<section class="studio-section" aria-labelledby="studio-historique"><h2 id="studio-historique">Brouillons précédents</h2><wf-table columns="Brouillon|Nom|Statut|Fermé le|Changements" empty="—">
${b.historique.map((h) => `  ${cellule(h.id)} | ${cellule(h.nom)} | <wf-badge variant="${h.statut === 'publié' ? 'success' : 'neutral'}">${echapper(h.statut)}</wf-badge> | ${cellule(date(h.ferme))} | ${cellule(`${h.changements?.length ?? 0}${h.motif ? ` · motif : ${h.motif}` : ''}`)}`).join('\n')}
</wf-table></section>`
    : '';
  if (!b.ouvert) {
    return page(`${entete('Brouillon', 'Une copie de travail du projet, pour essayer des changements avant de les publier')}
<wf-empty title="Aucun brouillon ouvert" icon="git-branch">Modifiez une fiche du modèle, ou acceptez une proposition « dans un brouillon » : le changement s'écrit dans une copie du projet, que vous essayez (aperçu, maquettes, scénarios) avant de la publier ou de l'abandonner.<wf-button slot="actions" icon="plus" data-action="brouillon-ouvrir">Ouvrir un brouillon vide</wf-button></wf-empty>
${historique}`);
  }
  const f = b.ouvert;
  const v = b.validation;
  const NATURES = { ajout: 'est-ajout', suppression: 'est-suppression' };
  const changements = b.changements.length
    ? `<ul class="studio-changements">${b.changements.map((c) => `<li class="${NATURES[c.nature] ?? ''}">${echapper(c.resume)}</li>`).join('')}</ul>`
    : '<p class="studio-petit">Aucun changement par rapport au projet.</p>';
  const aside = `<aside class="studio-aside" aria-label="Depuis le projet">
  <h2>${echapper(`Changements par rapport au projet (${b.changements.length})`)}</h2>
  ${changements}
  <p class="studio-petit">${echapper(f.propositions.length ? `Propositions acceptées dans ce brouillon : ${f.propositions.join(', ')}` : 'Aucune proposition acceptée pour l\'instant')}</p>
  <wf-button secondary icon="eye" href="#/brouillon/revue">Relire le brouillon</wf-button>
  <p class="studio-petit">La relecture montre le brouillon entier comme une seule proposition : vues du modèle, ce que verra l'utilisateur, et la page de revue à transmettre.</p>
  <hr>
  ${v.erreurs ? `<a class="studio-etat est-erreur" href="#/anomalies">${echapper(`Le brouillon a ${pluriel(v.erreurs, 'erreur')}`)}</a>` : `<span class="studio-etat">${echapper(`Le brouillon est valide${v.avertissements ? `, ${pluriel(v.avertissements, 'point')} d'attention` : ''}`)}</span>`}
  <div class="studio-actions">
    <wf-button secondary icon="play" data-action="essayer">Essayer l'application</wf-button>
    <wf-button ghost icon="image" data-action="maquettes">Voir les maquettes</wf-button>
    <wf-button ghost icon="list-check" href="#/besoin">Jouer les scénarios</wf-button>
  </div>
  <hr>
  <wf-button primary icon="upload" data-action="brouillon-publier"${v.erreurs ? ' disabled' : ''}>Publier dans le projet</wf-button>
  <wf-input data-motif="brouillon" label="Motif (en cas d'abandon, facultatif)" value="${echapper(etat.motifs.brouillon ?? '')}"></wf-input>
  <wf-button danger icon="trash" data-action="brouillon-abandonner">Abandonner le brouillon</wf-button>
  <p class="studio-petit">Publier vérifie de nouveau le brouillon puis reporte ses changements dans le projet. Abandonner ne touche pas au projet. Dans les deux cas, le brouillon reste dans l'historique.</p>
</aside>`;
  return page(`${entete(`Brouillon « ${f.nom} »`, `Brouillon ${f.id} · ouvert le ${date(f.ouvert)} · le projet n'est pas touché tant que vous ne publiez pas`)}
<div class="studio-deux-colonnes">
  <div class="studio-page-principale">${alerteHorsEtapes(b.horsEtapes)}${carteEtapes(b)}${historique}</div>
  ${aside}
</div>`);
}
