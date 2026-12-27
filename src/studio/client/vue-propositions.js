// Studio, client : liste des propositions.
import { badgeStatut, cellule, date, entete, page, pluriel } from './commun.js';
import { etat, sansAssistant } from './etat.js';
import { libelleOrigine } from '../interface.js';

function badgesAbreges(x) {
  const b = [];
  if (x.horsPerimetre) b.push(`<wf-badge variant="warning">${x.horsPerimetre} hors de la demande</wf-badge>`);
  if (x.hypotheses) b.push(`<wf-badge variant="info">${pluriel(x.hypotheses, 'hypothèse')}</wf-badge>`);
  if (x.suppressions) b.push(`<wf-badge variant="error">${pluriel(x.suppressions, 'suppression')}</wf-badge>`);
  if (x.introduites) b.push(`<wf-badge variant="error">${pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites')}</wf-badge>`);
  return b.join(' ');
}

// ---- Liste des propositions ---------------------------------------------------------------------

export function vuePropositions() {
  if (!etat.propositions.length) return page(`${entete('Propositions', 'Les changements préparés par l\'assistant, à relire ligne par ligne')}<wf-empty title="Aucune proposition" icon="inbox">${sansAssistant() ? 'Un' : 'Écrivez une demande à l\'assistant ; un'} changement que vous faites vous-même sur une fiche du groupe « Modèle » va directement dans le brouillon.${sansAssistant() ? '' : '<wf-button slot="actions" icon="message" href="#/assistant">Écrire à l\'assistant</wf-button>'}</wf-empty>`);
  return page(`${entete('Propositions', pluriel(etat.propositions.length, 'proposition'))}
<wf-table columns="Proposition|Demande|Origine|Date|Statut|Lignes|Signalements" link="1">
${etat.propositions.map((x) => `  ${cellule(x.id)}@#/propositions/${x.id} | ${cellule(x.demande ?? '—')} | ${cellule(x.source ? libelleOrigine(x.source, x.acteur) : '—')} | ${cellule(date(x.date))} | ${badgeStatut(x.statut)}${x.revue && x.statut === 'en attente' ? ' <wf-badge variant="info">en revue</wf-badge>' : ''}${x.aRevoir ? ' <wf-badge variant="info">à revoir</wf-badge>' : ''} | ${x.lignes} | ${badgesAbreges(x) || '—'}`).join('\n')}
</wf-table>`);
}
