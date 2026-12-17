// Studio, client : besoin et hypothèses (exigences et leur traçabilité, hypothèses à confirmer, scénarios).
import * as S from '../interface.js';
import { cellule, date, echapper, entete, page } from './commun.js';
import { contenuPerime } from './dessin.js';
import { etat } from './etat.js';
import { ajoutExigence, ajoutHypothese, surfacesExigence, teteBesoin } from './surfaces-besoin.js';

// ---- Besoin et hypothèses -----------------------------------------------------------------------

const VERDICTS = { couverte: 'success', 'en échec': 'error', 'non couverte': 'warning', 'non jouée': 'neutral' };
const pastilleScenario = (s) => {
  const variante = !s.existe && s.existe !== undefined ? 'warning' : s.ok === true ? 'success' : s.ok === false ? 'error' : 'neutral';
  const etatTexte = s.existe === false ? 'introuvable' : s.ok === true ? 'vert' : s.ok === false ? 'rouge' : 'non joué';
  return `<wf-badge variant="${variante}">${echapper(s.label)}${s.holdout ? ' · tenu à l\'écart' : ''} : ${etatTexte}</wf-badge>`;
};
const STATUTS_HYPOTHESE = { 'à confirmer': '', confirmée: 'est-confirmee', rejetée: 'est-rejetee' };
const VERDICTS_CLASSES = { couverte: 'est-couverte', 'en échec': 'est-en-echec', 'non couverte': '', 'non jouée': 'est-non-jouee' };

function ligneHypothese(h) {
  const meta = [h.origine && `origine : ${h.origine}`, h.exigences.length && `exigences : ${h.exigences.join(', ')}`].filter(Boolean).join(' · ');
  const enSaisie = etat.rejet === h.id;
  let actions = '';
  if (h.rejetee) {
    actions = `<div class="studio-actions"><wf-button icon="check" data-action="hypothese-confirmer" data-hypothese="${echapper(h.id)}">Confirmer malgré tout</wf-button></div>`;
  } else if (!h.confirmee && enSaisie) {
    actions = `<div class="studio-motif" data-rejet="${echapper(h.id)}">
    <wf-input data-motif="${echapper(h.id)}" label="Pourquoi la rejeter ? Le motif est gardé avec l'hypothèse." value="${echapper(etat.motifs[h.id] ?? '')}" placeholder="Par exemple : ce cas n'existe pas dans le service"></wf-input>
    <div class="studio-actions"><wf-button class="studio-confirmer" icon="x" data-action="hypothese-rejeter" data-hypothese="${echapper(h.id)}">Rejeter</wf-button><wf-button ghost data-action="hypothese-rejet-annuler">Annuler</wf-button></div>
  </div>`;
  } else if (!h.confirmee) {
    actions = `<div class="studio-actions"><wf-button icon="check" data-action="hypothese-confirmer" data-hypothese="${echapper(h.id)}">Confirmer</wf-button><wf-button data-action="hypothese-rejet-saisir" data-hypothese="${echapper(h.id)}">Rejeter…</wf-button></div>`;
  }
  return `<div class="studio-hypothese${h.confirmee || h.rejetee ? ' est-decidee' : ''}" data-hypothese-ligne="${echapper(h.id)}">
  <div class="studio-hypothese-tete"><span class="studio-id">${echapper(h.id)}</span><span class="studio-hypothese-texte">${echapper(h.texte)}${meta ? `<br><span class="studio-petit">${echapper(meta)}</span>` : ''}</span><span class="studio-statut ${STATUTS_HYPOTHESE[h.statut] ?? ''}">${echapper(h.statut)}</span></div>
  ${h.rejetee && h.motif ? `<p class="studio-petit studio-retrait">Motif du rejet : ${echapper(h.motif)}</p>` : ''}
  ${h.scenarios.length ? `<div class="studio-badges studio-retrait">${h.scenarios.map(pastilleScenario).join(' ')}</div>` : ''}
  ${actions}
</div>`;
}

// Ligne de traçabilité d'une exigence (règle ligneTracabilite d'interface.js, nombres seuls comme
// Besoin.dc.html) ; les noms des éléments et des scénarios sont dans le détail, un par entrée de liste,
// derrière « Détail » (bouton nommé d'après l'exigence, relié au détail par aria-controls) ; ouvert sur place
// (voir deplier). Guillemets français : une espace insécable les tient au nom qu'ils entourent.
const insecables = (t) => t.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»');
const ETATS_SCENARIO = { vert: 'est-vert', rouge: 'est-rouge', introuvable: 'est-introuvable', 'non joué': 'est-non-joue' };
const idDom = (prefixe, id) => `${prefixe}-${String(id).replace(/[^A-Za-z0-9_-]/g, '_')}`;
function ligneTrace(e, joue) {
  const l = S.ligneTracabilite(e, { joue });
  const ouvert = l.detail && etat.tracesDepliees.has(e.id);
  const cible = idDom('studio-trace-detail', e.id);
  const groupe = (g) => `<span class="studio-trace-groupe${g.alerte ? ' est-alerte' : ''}" data-trace-groupe="${g.cle}">${echapper(g.entete)}</span>`;
  const item = (x) => `<li>${insecables(echapper(x.texte))}${x.etat ? ` <span class="studio-trace-etat ${ETATS_SCENARIO[x.etat] ?? ''}">(${echapper([x.holdout && 'tenu à l\'écart', x.etat].filter(Boolean).join(', '))})</span>` : ''}</li>`;
  const detail = l.detail ? `<div class="studio-trace-detail" id="${cible}" data-trace-detail="${echapper(e.id)}"${ouvert ? '' : ' hidden'}>${l.groupes.filter((g) => g.items.length).map((g) => `<p class="studio-petit">${echapper(g.titre)}</p><ul class="studio-trace-liste studio-petit">${g.items.map(item).join('')}</ul>`).join('')}</div>` : '';
  const bouton = l.detail ? `<span aria-hidden="true"> · </span><button type="button" class="studio-voir-autres" data-deplier="trace" data-cle="${echapper(e.id)}" data-voir="${echapper(l.voir)}" data-masquer="${echapper(l.masquer)}" aria-expanded="${ouvert}" aria-controls="${cible}" aria-label="${echapper(l.nomBouton)}">${echapper(ouvert ? l.masquer : l.voir)}</button>` : '';
  return `<span class="studio-petit studio-trace" data-trace="${echapper(e.id)}">${l.groupes.map(groupe).join('<span aria-hidden="true"> · </span>')}${bouton}</span>${detail}`;
}
// Sur place, sans redessiner la page (la position de défilement et le focus restent) ; mémorisé pour les
// redessins suivants (flux poussé, actions). Sert au détail d'une exigence et à la suite de la liste.
export function deplier(bouton) {
  const ensemble = bouton.dataset.deplier === 'trace' ? etat.tracesDepliees : etat.listesDepliees;
  const cle = bouton.dataset.cle;
  const ouvert = !ensemble.has(cle);
  if (ouvert) ensemble.add(cle); else ensemble.delete(cle);
  contenuPerime();
  document.getElementById(bouton.getAttribute('aria-controls'))?.toggleAttribute('hidden', !ouvert);
  bouton.setAttribute('aria-expanded', String(ouvert));
  bouton.textContent = ouvert ? bouton.dataset.masquer : bouton.dataset.voir;
  if (bouton.dataset.nomVoir) bouton.setAttribute('aria-label', ouvert ? bouton.dataset.masquer : bouton.dataset.nomVoir);
}

export function vueBesoin() {
  const b = etat.besoin;
  if (!b) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
  const j = b.joue;
  const actions = `<wf-button primary icon="play" data-action="scenarios-jouer">${j ? 'Rejouer' : 'Jouer'} tous les scénarios</wf-button>`;
  const jeu = j
    ? (j.valide && !j.erreurs.length
      ? `<wf-alert variant="${b.scenarios.some((s) => s.ok === false) ? 'warning' : 'success'}" title="Scénarios joués le ${echapper(date(j.date))}">${b.scenarios.filter((s) => s.ok === true).length} verts, ${b.scenarios.filter((s) => s.ok === false).length} rouges${b.scenarios.some((s) => s.ok === null) ? `, ${b.scenarios.filter((s) => s.ok === null).length} non joués` : ''}, sur le moteur de référence${etat.projet.brouillon ? ` (brouillon ${echapper(etat.projet.brouillon.id)})` : ''}.</wf-alert>`
      : `<wf-alert variant="error" title="Les scénarios n'ont pas pu être joués">${echapper(j.erreurs.join(' ; '))}</wf-alert>`)
    : '<wf-alert variant="info" title="Scénarios non joués">Jouez-les pour voir quelles exigences sont couvertes. Les résultats restent valables tant que le modèle ne change pas.</wf-alert>';
  const scenarios = `<wf-table columns="Scénario|Fonctionnalité|Résultat|Action" empty="Aucun scénario">
${b.scenarios.map((s) => `    ${cellule(s.label)} <span class="studio-petit">${cellule(s.id)}${s.holdout ? ' · tenu à l\'écart' : ''}</span> | ${cellule(s.fonctionnalite)} | ${s.ok === true ? '<wf-badge variant="success">vert</wf-badge>' : s.ok === false ? `<wf-badge variant="error">rouge</wf-badge> <span class="studio-petit">${cellule([s.etape !== undefined ? `étape ${s.etape + 1}` : '', s.erreur ?? '', ...(s.ecarts ?? [])].filter(Boolean).join(' ; '))}</span>` : '—'} | <wf-button ghost icon="play" data-action="scenario-jouer" data-scenario="${echapper(s.id)}">Jouer</wf-button>`).join('\n')}
</wf-table>
<p class="studio-petit">Y compris les scénarios tenus à l'écart de l'assistant.</p>`;
  if (!b.present) {
    return page(`${entete('Besoin', 'Ce projet ne décrit pas encore son besoin (exigences et hypothèses)', actions)}
${teteBesoin()}
<wf-alert variant="info" title="Pas de besoin décrit">L'assistant peut le rédiger lors du cadrage : exigences, éléments qui les réalisent, scénarios qui les vérifient, hypothèses à confirmer. Vous pouvez aussi écrire la première exigence.</wf-alert>
${ajoutExigence(b)}
${jeu}
<section class="studio-section" aria-labelledby="studio-scenarios"><h2 id="studio-scenarios">${echapper(`Scénarios · ${b.scenarios.length}`)}</h2>${scenarios}</section>`);
  }
  const k = b.compteurs;
  // Les sept premières exigences, puis « Voir les N autres » en pied de liste (Besoin.dc.html), sur place.
  // Saisies (chantier 13, étape 8) : le menu d'actions de chaque exigence, et son panneau ouvert sous elle.
  const ligneExigence = (e) => {
    const s = surfacesExigence(b, e);
    return `<div class="studio-exigence" data-exigence="${echapper(e.id)}">
  <div class="studio-exigence-tete"><span class="studio-id">${echapper(e.id)}</span><span class="studio-exigence-texte"><span>${echapper(e.texte)}</span>${ligneTrace(e, Boolean(j?.valide && !j.erreurs.length))}${e.note ? `<span class="studio-petit">${echapper(`Note : ${e.note}`)}</span>` : ''}</span><span class="studio-statut ${VERDICTS_CLASSES[e.verdict] ?? ''}">${echapper(e.verdict)}</span>${s.menu}</div>
  ${s.panneau}
</div>`;
  };
  const liste = S.listeExigences(b.exigences.length);
  const suiteOuverte = liste.autres > 0 && etat.listesDepliees.has('exigences');
  const suite = liste.autres ? `<div id="studio-exigences-suite" class="studio-liste-suite"${suiteOuverte ? '' : ' hidden'}>${b.exigences.slice(liste.visibles).map(ligneExigence).join('')}</div>
<div class="studio-liste-pied"><button type="button" class="studio-voir-autres" data-deplier="liste" data-cle="exigences" data-voir="${echapper(liste.voir)}" data-masquer="${echapper(liste.masquer)}" data-nom-voir="${echapper(liste.nomVoir)}" aria-expanded="${suiteOuverte}" aria-controls="studio-exigences-suite" aria-label="${echapper(suiteOuverte ? liste.masquer : liste.nomVoir)}">${echapper(suiteOuverte ? liste.masquer : liste.voir)}</button></div>` : '';
  const exigences = `<div class="studio-liste" data-liste-exigences>${b.exigences.slice(0, liste.visibles).map(ligneExigence).join('')}${suite}</div>${ajoutExigence(b)}`;
  const hypotheses = `${b.hypotheses.length ? `<div class="studio-liste">${b.hypotheses.map(ligneHypothese).join('')}</div>` : '<p class="studio-petit">Aucune hypothèse.</p>'}${ajoutHypothese(b)}`;
  const tuile = (nombre, titre) => `<div class="studio-tuile"><span class="studio-nombre">${nombre}</span><span class="studio-petit">${echapper(titre)}</span></div>`;
  const ouvert = etat.onglets.besoin ?? 0;
  return page(`${entete('Besoin', 'Ce que l\'application doit faire, ce qui le vérifie, et ce que l\'assistant a supposé pour y arriver', actions)}
${teteBesoin()}
<p>${echapper(b.enonce ?? '')}</p>
<div class="studio-tuiles">
  ${tuile(`${k.couvertes}/${k.exigences}`, 'Exigences couvertes')}
  ${tuile(k.enEchec, 'En échec')}
  ${tuile(k.nonCouvertes, 'Non couvertes')}
  ${tuile(`${k.aConfirmer}/${k.hypotheses}`, 'Hypothèses à confirmer')}
</div>
${jeu}
<wf-tabs label="Besoin" data-onglets="besoin">
  <wf-tab label="${echapper(`Exigences (${k.exigences})`)}"${ouvert === 0 ? ' active' : ''}>${exigences}</wf-tab>
  <wf-tab label="${echapper(`Hypothèses (${k.hypotheses})`)}"${ouvert === 1 ? ' active' : ''}><p class="studio-petit">${echapper(`${k.aConfirmer} à confirmer. Confirmer ou rejeter est une décision de l'analyste, tracée comme une proposition d'origine « analyste ». Une hypothèse rejetée reste visible, avec son motif.`)}</p>${hypotheses}</wf-tab>
  <wf-tab label="${echapper(`Scénarios (${b.scenarios.length})`)}"${ouvert === 2 ? ' active' : ''}>${scenarios}</wf-tab>
</wf-tabs>`);
}
