// Studio, client : conversation avec l'assistant (fil, chronologie des outils, propositions préparées) et
// compositeur (modes Discuter et Proposer, cible d'un élément du modèle).
import * as S from '../interface.js';
import { badgeStatut, date, echapper, entete, page, pluriel } from './commun.js';
import { contenuPerime } from './dessin.js';
import { etat } from './etat.js';

// ---- Conversation avec l'assistant --------------------------------------------------------------

const OUTILS = {
  projet_resume: 'Lit le résumé du projet', projet_fichiers: 'Liste les fichiers', projet_lire: 'Lit un fichier',
  catalogue_resume: 'Consulte le catalogue', catalogue_lire: 'Lit un module du catalogue', reference_lire: 'Lit la référence du métamodèle',
  projet_valider: 'Valide le projet', scenarios_jouer: 'Joue des scénarios', proposer: 'Prépare une proposition',
  refuser: 'Retire une proposition', questions_poser: 'Pose des questions',
};
const STATUTS_CONVERSATION = { 'en cours': 'warning', terminée: 'success', arrêtée: 'neutral', échouée: 'error' };
const texteLigne = (v) => echapper(String(v ?? '').replace(/\*\*/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\|/g, '¦').trim());
/** Réponse de l'IA : texte échappé, seuls le gras (**…**) et le code (`…`) du Markdown sont rendus ; les retours à la ligne sont gardés (CSS). */
const texteRiche = (v) => echapper(v).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`\n]+)`/g, '<code>$1</code>');
const secondes = (ms) => `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`;
const dollars = (c) => (typeof c === 'number' ? `${c.toFixed(c < 1 ? 3 : 2)} USD` : '—');

/** Événements du moteur en lignes de wf-timeline : chaque outil appelé avec son résultat. */
function chronologie(c) {
  const ev = c.evenements ?? [];
  const lignes = [];
  for (let i = 0; i < ev.length; i += 1) {
    const e = ev[i];
    if (e.type === 'outil') {
      const j = ev.findIndex((x, k) => k > i && x.type === 'resultat' && x.outil === e.outil);
      const r = j >= 0 ? ev[j] : null;
      const enCours = !r && c.statut === 'en cours';
      const detail = [e.entree, r ? `→ ${r.erreur ? 'refus : ' : ''}${r.resume ?? ''}` : (enCours ? '→ en cours…' : '')].filter(Boolean).join(' ');
      lignes.push(`${enCours ? '*' : ''}${secondes(e.t)} | ${texteLigne(OUTILS[e.outil] ?? e.outil)}${r?.erreur ? ' (refusé)' : ''} | ${texteLigne(detail)}`);
    } else if (e.type === 'texte' && c.reponse?.trim() === e.texte.trim()) continue; // la réponse finale est montrée à part
    else if (e.type === 'texte') lignes.push(`${secondes(e.t)} | L'assistant écrit | ${texteLigne(e.texte.length > 300 ? `${e.texte.slice(0, 298)}…` : e.texte)}`);
    else if (e.type === 'info') lignes.push(`${secondes(e.t)} | ${texteLigne(e.titre ?? 'Démarrage')} | ${texteLigne(e.texte)}`);
  }
  return lignes;
}

/** Carte d'une proposition préparée par l'assistant : mène à sa revue. */
function carteProposition(id) {
  const x = etat.propositions.find((p) => p.id === id);
  const detail = x
    ? [x.introduites ? `${pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites')}` : (x.valide ? 'Le modèle reste valide' : 'Aucune anomalie introduite'), x.aTrancher ? `${pluriel(x.aTrancher, 'point')} à trancher` : 'aucun point à trancher'].join(' · ')
    : '';
  const statut = x?.statut ?? 'en attente';
  return `<a class="studio-carte-proposition" href="#/propositions/${echapper(id)}" data-carte-proposition="${echapper(id)}"><span class="studio-icone"><wf-icon name="inbox"></wf-icon></span><span><strong>${echapper(`Proposition ${id}${x ? ` · ${pluriel(x.lignes, 'ligne')}` : ''}`)}</strong><span class="studio-petit">${echapper(detail)}</span></span>${statut === 'en attente' ? '<span class="studio-relire">Relire</span>' : badgeStatut(statut)}</a>`;
}

export function zoneConversation() {
  const c = etat.conversation;
  if (!c) return `<wf-empty title="Aucune conversation" icon="message" data-vide-mode>${echapper(S.saisieAssistant({ modes: etat.moteur?.modes, choisi: etat.conv.mode }).vide)}</wf-empty>`;
  const lignes = chronologie(c);
  const enCours = c.statut === 'en cours';
  const discuter = c.mode === 'discuter';
  // En clair : la date plutôt que l'identifiant (gardé dans data-conversation), le moteur par son libellé.
  const moteur = etat.moteur?.nom === c.moteur && etat.moteur?.libelle ? etat.moteur.libelle : c.moteur;
  const meta = [`Conversation du ${date(c.debut)}`, `mode ${discuter ? 'Discuter' : 'Proposer'}`, `assistant : ${moteur}`, c.duree !== null && c.duree !== undefined ? `${c.duree} s` : null, `coût ${dollars(c.cout)}`, c.tours ? pluriel(c.tours, 'tour') : null, `sur le ${c.cible === 'brouillon' ? 'brouillon' : 'projet'}`, c.suite ? 'suite de la conversation précédente' : null].filter(Boolean).join(' · ');
  const questions = c.questions?.length
    ? `<wf-alert variant="info" title="L'assistant vous pose ${pluriel(c.questions.length, 'question')}"><ol class="studio-resumes">${c.questions.map((q) => `<li>${echapper(q.question)}${q.exemple ? ` <span class="studio-petit">(par exemple : ${echapper(q.exemple)})</span>` : ''}</li>`).join('')}</ol>${!enCours ? '<p class="studio-petit">Répondez en choisissant « Suite de la conversation » ci-dessous.</p>' : ''}</wf-alert>`
    : '';
  // En mode Discuter, le moteur n'a aucun outil qui propose : le fil le dit au lieu de compter les propositions.
  const propositions = c.propositions?.length
    ? c.propositions.map(carteProposition).join('')
    : `<p class="studio-petit"${discuter ? ' data-sans-modification' : ''}>${discuter ? 'Mode Discuter : aucune proposition, rien n\'a été modifié.' : (enCours ? 'Pas encore de proposition.' : 'Aucune proposition préparée.')}</p>`;
  return `<div class="studio-bulle-analyste">${echapper(c.demande)}</div>
<div class="studio-bulle-meta"><span class="studio-mode-envoye${discuter ? ' est-discuter' : ''}" data-mode-envoye="${discuter ? 'discuter' : 'proposer'}">${discuter ? 'Mode Discuter' : 'Mode Proposer'}</span>${c.element ? `<span class="studio-puce-cible est-envoyee" data-cible-envoyee>${echapper(`Ciblé sur ${c.element.libelle}`)}</span>` : ''}</div>
<div class="studio-reponse-assistant">
  <div class="studio-actions"><wf-badge variant="${STATUTS_CONVERSATION[c.statut] ?? 'neutral'}">${echapper(c.statut)}</wf-badge><span class="studio-petit" data-conversation="${echapper(c.id)}">${echapper(meta)}</span></div>
  ${enCours && c.limites ? `<wf-progress value="${Math.min(100, Math.round((((Date.now() - Date.parse(c.debut)) / 1000) / c.limites.dureeMax) * 100))}" max="100" label="Temps écoulé sur ${c.limites.dureeMax} s"></wf-progress>` : ''}
  ${c.erreur ? `<wf-alert variant="${c.statut === 'arrêtée' ? 'warning' : 'error'}" title="${c.statut === 'arrêtée' ? 'Conversation arrêtée' : 'Le moteur a échoué'}">${echapper(c.erreur)}</wf-alert>` : ''}
  <details class="studio-activite"${enCours ? ' open' : ''}><summary>${echapper(`Ce qu'a fait l'assistant (${pluriel(lignes.length, 'étape')})`)}</summary>${lignes.length ? `<wf-timeline>\n${lignes.join('\n')}\n</wf-timeline>` : '<p class="studio-petit">Le moteur démarre…</p>'}</details>
  ${c.reponse ? `<div><div class="studio-petit">Réponse de l'assistant</div><p class="studio-reponse">${texteRiche(c.reponse)}</p></div>` : ''}
  ${questions}
  ${propositions}
</div>`;
}

export function vueAssistant() {
  const m = etat.moteur;
  const c = etat.conversation;
  const enCours = c?.statut === 'en cours';
  const indispo = m && !m.disponible;
  const brouillon = etat.projet.brouillon;
  const mode = c && !etat.conv.element ? `<wf-segmented data-conv-mode label="Type de message" items="${etat.conv.suite ? '' : '*'}Nouvelle demande|${etat.conv.suite ? '*' : ''}Suite de la conversation"></wf-segmented>` : '';
  // Mode de l'assistant (composant Saisie) : contrôle segmenté au-dessus du champ, dont le libellé dit ce que fait le mode.
  const saisie = S.saisieAssistant({ modes: m?.modes, choisi: etat.conv.mode, conversation: c, brouillon });
  return page(`${entete('Assistant', m ? `Moteur : ${m.libelle ?? m.nom}${m.detail ? ` · ${m.detail}` : ''}` : 'Moteur : …')}
${indispo ? `<wf-alert variant="warning" title="Moteur « ${echapper(m.nom)} » indisponible">${echapper(m.raison ?? '')}. Relancez le studio avec --moteur (claude-code, api ou simule).</wf-alert>` : ''}
<div class="studio-fil-conversation" data-zone-conversation>${zoneConversation()}</div>
<div class="studio-compositeur" data-mode="${saisie.mode}">
  <wf-segmented data-conv-mode-ia label="Mode de l'assistant" items="${echapper(saisie.items)}"></wf-segmented>
  <wf-input data-conv="demande" label="${echapper(saisie.aide)}" rows="3" value="${echapper(etat.conv.demande)}" placeholder="${echapper(saisie.indication)}"></wf-input>
  <div class="studio-compositeur-pied">
    ${mode}
    <span class="studio-cible">${echapper(brouillon ? `Sur le brouillon ${brouillon.id}` : 'Sur le projet')}</span>
    ${etat.conv.element ? `<span class="studio-puce-cible" data-cible>${echapper(`Ciblé sur ${etat.conv.element.libelle}`)}<button type="button" data-action="cible-retirer" aria-label="Retirer la cible"><wf-icon name="x"></wf-icon></button></span>` : ''}
    <div class="studio-envoyer">
      ${enCours ? '<wf-button danger icon="x" data-action="conv-arreter">Arrêter</wf-button>' : ''}
      <wf-button primary icon="arrow-right" data-action="conv-envoyer"${enCours || indispo ? ' disabled' : ''}>Envoyer</wf-button>
    </div>
  </div>
  <p class="studio-petit"><span data-aide-mode>${echapper(saisie.explication)}</span> ${m ? `Limites : ${m.limites.dureeMax} s et ${m.limites.coutMax} USD par conversation, une conversation à la fois. ` : ''}L'assistant ne peut ni accepter ses propositions, ni confirmer une hypothèse : c'est vous qui décidez.</p>
</div>`);
}

/**
 * Mode de l'assistant choisi (wf-segmented « Discuter | Proposer ») : le libellé du champ (ce que fait le
 * mode) et son indication changent sur place, sans redessiner la page (la saisie et le focus restent).
 * Permis à tout moment, y compris pour la suite d'une conversation commencée dans l'autre mode.
 */
export function changerMode(index) {
  const modes = etat.moteur?.modes?.length ? etat.moteur.modes : [{ mode: 'discuter' }, { mode: 'proposer' }];
  etat.conv.mode = modes[index]?.mode ?? null;
  const saisie = S.saisieAssistant({ modes: etat.moteur?.modes, choisi: etat.conv.mode, conversation: etat.conversation, brouillon: etat.projet?.brouillon ?? null });
  const compositeur = document.querySelector('.studio-compositeur');
  if (!compositeur) return;
  // Aide sous le compositeur et état vide : ce que fait le mode, sur place.
  const aide = compositeur.querySelector('[data-aide-mode]');
  contenuPerime();
  if (aide) aide.textContent = saisie.explication;
  const vide = document.querySelector('wf-empty[data-vide-mode]');
  const texteVide = vide?.querySelector('.wf-empty-text, .wf-empty-body, p');
  if (texteVide) texteVide.textContent = saisie.vide;
  compositeur.dataset.mode = saisie.mode;
  const champ = compositeur.querySelector('wf-input[data-conv="demande"]');
  const libelle = champ?.querySelector('label');
  if (libelle) libelle.textContent = saisie.aide;
  const zone = champ?.querySelector('textarea');
  if (zone) zone.placeholder = saisie.indication;
}
