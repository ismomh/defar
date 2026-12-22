// Studio, client : scénarios rejoués sur les choix faits dans la revue d'une proposition, et effet des changements
// sensibles sur le jeu d'essai (maquette UX-C ; serveur : src/studio/rejeu.js).
import { titreLigne, listeBornee } from '../interface.js';
import { adresseDe } from '../adresses.js';
import { appeler } from './api.js';
import { echapper, pluriel } from './commun.js';
import { etat } from './etat.js';

const titreDe = (i) => { const l = etat.proposition?.lignes.find((x) => x.indice === i); return l ? l.sensibles?.length === 1 ? l.sensibles[0].titre : titreLigne(l).replace(/\.$/, '') : `ligne ${i + 1}`; };

/** Bouton vers le choix en cause : ce qu'il fait, tel que l'analyste l'a laissé. */
function boutonCause(cause, avant = 'À cause de : ') {
  if (!cause) return '';
  const choix = etat.decisions[cause.indice] === 'garder' ? 'que vous gardez' : cause.gardee ? 'encore à trancher' : 'que vous écartez';
  return `<button type="button" class="studio-lien-bouton" data-action="revue-cause" data-indice="${cause.indice}">${echapper(`${avant}${titreDe(cause.indice)}, ${choix}`)}</button>`;
}

const tenu = (s) => (s.tenu ? '<span class="studio-etiquette">Tenu à l\'écart</span> <span class="studio-petit">Montré à vous seul : ni à l\'assistant, ni dans la page exportée.</span>' : '');

function rouge(s) {
  const ou = s.etape ? `Étape ${s.etape}${s.geste ? ` : ${s.geste}` : ''}` : '';
  return `<li class="studio-rejeu-rouge" data-rejeu-rouge="${echapper(s.id)}">
  <strong><wf-icon name="x"></wf-icon><span>${echapper(s.label)}</span></strong>
  ${tenu(s)}
  ${ou ? `<span>${echapper(ou)}</span>` : ''}
  ${s.attendu ? `<span><span class="studio-petit">Attendu :</span> ${echapper(s.attendu)}</span>` : ''}
  ${s.obtenu ? `<span><span class="studio-petit">Obtenu :</span> ${echapper(s.obtenu)}</span>` : ''}
  ${boutonCause(s.cause)}
</li>`;
}

function nouveau(s) {
  return `<details class="studio-rejeu-nouveau" data-rejeu-nouveau="${echapper(s.id)}"><summary><span>${echapper(s.label)}</span> <wf-badge variant="${s.ok ? 'success' : 'error'}">${s.ok ? 'Réussi' : s.etape ? `Échoue à l'étape ${s.etape}` : 'Échoue'}</wf-badge></summary>
  <ol>${s.etapes.map((e) => `<li>${echapper(e.texte)}${e.joue ? e.attentes.map((a) => `<span class="studio-petit">${echapper(a.ok === false ? `Attendu : ${a.phrase}. Obtenu : ${a.obtenu ?? 'autre chose'}.` : `Vérifié : ${a.phrase}.`)}</span>`).join('') : '<span class="studio-petit">Non joué.</span>'}</li>`).join('')}</ol>
</details>`;
}

/** Contenu de l'onglet « Scénarios » de la revue. */
export function zoneRejeu() {
  if (etat.proposition?.statut !== 'en attente') return '<p class="studio-petit">Les scénarios se rejouent tant que la proposition attend une décision. Ensuite, ils se jouent depuis la page « Scénarios ».</p>';
  const intro = '<p class="studio-petit">Joués sur la proposition telle que vous la composez. Un changement sans choix compte comme gardé.</p>';
  const r = etat.rejeu;
  if (!r) return `${intro}<p class="studio-petit" role="status" data-rejeu-chargement>Scénarios en cours…</p><div class="studio-rejeu-attente" aria-hidden="true"><i></i><i></i><i></i></div>`;
  if (r.erreur) return `${intro}<wf-alert variant="error" title="Les scénarios n'ont pas pu être joués">${echapper(r.erreur)}</wf-alert>`;
  if (!r.jouables) {
    return `${intro}<div class="studio-rejeu-bilan est-erreur" role="status" data-rejeu-bilan><strong>${r.deja ? 'Le projet a déjà des erreurs' : 'Vos choix laissent le modèle incomplet'}</strong>
  <span>${r.deja ? 'Les scénarios se joueront quand elles seront corrigées.' : 'Les scénarios ne peuvent pas être joués.'}</span>
  <ul>${r.erreurs.map((m) => `<li>${echapper(m)}</li>`).join('')}</ul>${boutonCause(r.cause, 'Aller à : ')}</div>`;
  }
  if (!r.total) return `${intro}<wf-empty title="Aucun scénario à jouer" icon="play">${echapper(r.raison ?? 'Écrivez un scénario pour vérifier ce que cette proposition ne doit pas casser.')}</wf-empty>`;
  const n = r.rouges.length;
  const suite = n ? `${pluriel(n, 'scénario ne passe plus', 'scénarios ne passent plus')}. Corrigez le choix qui en est la cause, ou l'attente du scénario si elle n'est plus la bonne.`
    : r.deja.length ? 'Vos choix n\'ajoutent aucun échec.' : 'Vos choix ne contredisent aucun scénario.';
  return `${intro}<div class="studio-rejeu-bilan ${n ? 'est-attention' : 'est-valide'}" role="status" data-rejeu-bilan><strong>${pluriel(r.reussis, 'réussi', 'réussis')} sur ${r.total}</strong><span>${suite}</span></div>
${n ? `<section><h2>Ne passent plus</h2><ul class="studio-rejeu-liste">${r.rouges.map(rouge).join('')}</ul></section>` : ''}
${r.nouveaux.length ? `<section><h2>Nouveaux</h2>${r.nouveaux.map(nouveau).join('')}</section>` : ''}
${r.deja.length ? `<section><h2>Échouaient déjà</h2><ul class="studio-rejeu-liste">${r.deja.map((s) => `<li><a href="${echapper(adresseDe({ sorte: 'scenario', module: s.module, fonctionnalite: s.fonctionnalite, nom: s.nom }))}">${echapper(s.label)}</a>${tenu(s)}</li>`).join('')}</ul></section>` : ''}`;
}

/** Effet d'une ligne sur le jeu d'essai, en une phrase par objet ; null tant qu'il n'est pas connu ou ne se calcule pas. */
export function phraseEffet(l) {
  const objets = etat.effets?.effets?.[l.indice];
  if (!objets) return null;
  if (!objets.length) return 'Aucun enregistrement du jeu d\'essai ne devient visible ni invisible.';
  return objets.map((o) => `${o.objet} visibles : ${listeBornee(o.personnes.map((x) => `${x.nom} de ${x.avant} à ${x.apres}`), 4)}.`).join(' ');
}

/** Effets sur le jeu d'essai, une fois par version de la proposition. `apres` : appelé quand ils arrivent. */
export async function chargerEffets(apres) {
  const p = etat.proposition;
  if (p?.statut !== 'en attente' || !p.lignes.some((l) => l.sensibles?.some((x) => ['portee', 'droit'].includes(x.nature)))) return;
  const cle = JSON.stringify([p.id, p.version ?? null, etat.signatureProjet]);
  if (etat.effets?.cle === cle) return;
  etat.effets = { cle };
  const r = await appeler('GET', `/api/propositions/${p.id}/effets`).catch(() => null);
  if (etat.effets?.cle !== cle || !r) return;
  etat.effets = { cle, effets: r.effets };
  apres();
}
