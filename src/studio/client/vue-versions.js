// Studio, client : préparation d'une version (docs/conception-mise-a-jour.md, M1 et M12 ; maquette UX-D, « Version ») :
// ce qui change, les décisions, la préparation, puis l'essai et la mise en service, qui se font hors du studio.
import { appeler } from './api.js';
import { date, echapper, entete, page, pluriel } from './commun.js';
import { dessiner } from './dessin.js';
import { effetSurLesDonnees, decisionsAPrendre, resumeDeLEffet } from './effet-donnees.js';
import { etat } from './etat.js';
import { vueFabrication } from './vue-fabrication.js';

/** Numéro proposé : celui du projet s'il dépasse la version en service, sinon le suivant. */
function numeroPropose(m) {
  const nombres = (v) => v.split('.').map(Number);
  const [a, b] = [nombres(m.version), nombres(m.enService?.version ?? '0.0.0')];
  const ecart = a.map((x, i) => x - b[i]).find((x) => x) ?? 0;
  return ecart > 0 ? m.version : `${b[0]}.${b[1] + 1}.0`;
}

const etape = (n, titre, corps, faite) => `<li class="${faite ? 'est-faite' : ''}"><span class="studio-version-rang" aria-hidden="true">${n}</span><div><h2>${echapper(titre)}</h2>${corps}</div></li>`;

const TITRES_D_ESSAI = { conforme: 'Tout est conforme', perimee: 'À refaire' };
const CLASSES_D_ESSAI = { conforme: 'est-decide', ecart: 'est-perte', perimee: 'est-a-decider' };

/** Essai sur une copie des données : fait chez l'exploitant, son compte rendu est déposé ici. */
function essai({ enService, repetition: r }, faite) {
  if (!enService) return '<p class="studio-petit">Sans objet pour une première version : elle part d\'une base vide.</p>';
  const depot = faite ? `<div class="studio-version-preparer" data-depot-repetition><div class="studio-maj-champ"><label for="maj-repetition">Compte rendu de l'exploitant</label><input type="file" id="maj-repetition" accept="application/json,.json"></div><wf-button data-action="maj-repetition">${r ? 'Déposer le nouveau compte rendu' : 'Déposer le compte rendu'}</wf-button></div>` : '';
  if (!r) return `<p class="studio-petit">L'exploitant essaie la mise à jour sur une copie des données, puis vous rend un compte rendu.${faite ? '' : ' Préparez d\'abord la version.'}</p>${depot}`;
  const suite = {
    conforme: '', ecart: `<p>${echapper(`${r.ecarts.join('. ')}. La version ne doit pas être mise en service en l'état.`)}</p>`,
    perimee: `<p>${echapper(`Le modèle ou une décision a changé depuis l'essai du ${date(r.le)}. Ses nombres restent affichés, avec leur date.`)}</p>`,
  }[r.etat];
  return `<p data-essai="${r.etat}"><strong class="studio-maj-effet ${CLASSES_D_ESSAI[r.etat]}">${echapper(TITRES_D_ESSAI[r.etat] ?? `${pluriel(r.ecarts.length, 'écart')} à comprendre`)}</strong> <span class="studio-petit">${echapper(`Essai du ${date(r.le)}`)}</span></p>
${suite}
<ul class="studio-maj-lignes">${r.lignes.map((l) => `<li><span>${echapper(l.libelle)}</span><span>${echapper(l.valeur)}</span></li>`).join('')}</ul>
${depot}`;
}

const listeDesDecisions = (m) => (m.questions.length
  ? `<ul class="studio-maj-lignes">${m.questions.map((q) => `<li><span>${echapper(q.texte)}<span class="studio-petit">${echapper(q.decision?.texte ?? 'Pas encore de réponse')}</span></span>${q.decision ? `<span class="studio-maj-effet ${q.decision.perte ? 'est-perte' : 'est-decide'}">${q.decision.perte ? 'Perte' : 'Décidé'}</span>` : '<a href="#/livrees/effet">Décider</a>'}</li>`).join('')}</ul>`
  : '<p class="studio-petit">Rien à décider.</p>');

export function vueLivrees() {
  const m = etat.miseAJour;
  if (!m) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
  if (m.erreur) return page(`${entete('Version', 'Préparer la prochaine mise à jour de l\'application')}<wf-alert variant="warning" title="Aucune version ne peut être préparée">${echapper(m.erreur)}</wf-alert>`);
  if (etat.projetWeb?.fabrique) return vueFabrication(m, { numeroPropose, etape, decisions: listeDesDecisions, essai, resumeDeLEffet });
  const { enService, preparee } = m;
  const numero = preparee?.version ?? etat.majVersion ?? numeroPropose(m);
  const rien = enService && !preparee && !m.questions.length && !m.automatiques.length && !m.sansEffet.length;
  const faite = Boolean(preparee?.aJour);
  const situation = `${faite ? 'Préparée, pas encore en service.' : preparee ? 'Préparée, mais le projet ou une décision a changé depuis : préparez-la de nouveau.' : 'En préparation.'} ${enService ? `En service : version ${enService.version}, depuis le ${date(enService.depuis)}.` : 'Aucune version n\'est encore en service.'}`;
  const raison = m.enAttente ? `Il reste ${decisionsAPrendre(m.enAttente)}` : rien ? 'Le projet n\'a pas changé depuis la version en service' : '';
  const preparer = `${faite ? '' : `<div class="studio-version-preparer"><wf-input data-maj-version label="Numéro de la version" value="${echapper(numero)}"></wf-input><wf-button primary data-action="maj-preparer"${raison ? ' disabled' : ''}>${preparee ? 'Préparer de nouveau' : 'Préparer la version'}</wf-button>${raison ? `<span class="studio-maj-effet est-a-decider">${echapper(raison)}</span>` : ''}</div>`}
${preparee ? `<div class="studio-actions"><span>${echapper(`Préparée le ${date(preparee.le)}`)}</span><wf-button ghost data-action="maj-rouvrir">Rouvrir la préparation</wf-button></div>` : ''}`;
  return page(`${entete(`Version ${numero}`, situation)}
${m.brouillon ? '<wf-alert variant="info" title="Un brouillon est ouvert">Ses changements n\'entreront dans la version qu\'une fois publiés. <a href="#/brouillon">Voir le brouillon</a></wf-alert>' : ''}
<ol class="studio-version" data-version>
${etape(1, enService ? `Ce qui change depuis la version ${enService.version}` : 'Première version', enService ? `<p>${echapper(resumeDeLEffet(m))}.</p><p><a href="#/livrees/effet">Voir l'effet sur les données</a></p>` : '<p class="studio-petit">Elle part d\'une base vide : il n\'y a pas de données à reprendre.</p>', true)}
${etape(2, 'Décisions', listeDesDecisions(m), !m.enAttente)}
${etape(3, 'Préparer la version', `<p class="studio-petit">Préparer fige le contenu de la version. Rien n'est mis en service${enService ? ` : les utilisateurs continuent en ${echapper(enService.version)}` : ''}.</p>${preparer}`, faite)}
${etape(4, 'Essai sur une copie des données', essai(m, faite), m.repetition?.etat === 'conforme')}
${etape(5, 'Mise en service', '<p class="studio-petit">Faite par l\'exploitant, hors du studio. La date sera notée ici, et la version ne pourra plus changer.</p>', false)}
</ol>`);
}

/** Page « Effet sur les données » du projet publié, d'où l'analyste décide sans brouillon ouvert. */
export const vueEffet = () => page(`${entete('Effet sur les données', 'Ce que devient l\'application en service avec le projet publié')}<p><a href="#/livrees">Revenir à la version</a></p>${effetSurLesDonnees()}`);

// Compte rendu choisi, gardé ici : la page peut se redessiner avant le clic, et son champ de fichier repartir vide.
let compteRendu = null;
document.addEventListener('change', (ev) => { if (ev.target.id === 'maj-repetition') compteRendu = ev.target.files[0] ?? null; });

/** Préparer, rouvrir ou déposer un compte rendu ; rend true si l'action en est une. */
export async function agirSurLaVersion(action) {
  if (action === 'maj-repetition') {
    const fichier = compteRendu;
    if (!fichier) throw new Error('choisissez d\'abord le compte rendu rendu par l\'exploitant');
    let rapport = null;
    try { rapport = JSON.parse(await fichier.text()); } catch { /* le serveur refuse ce qui n'est pas un compte rendu */ }
    etat.miseAJour = await appeler('POST', '/api/mise-a-jour/repetition', { rapport });
    compteRendu = null;
    etat.message = etat.miseAJour.repetition.etat === 'ecart'
      ? { variant: 'warning', titre: 'Compte rendu déposé, avec un écart', texte: 'La version ne doit pas être mise en service en l\'état.' }
      : { variant: 'success', titre: 'Compte rendu déposé', texte: 'La mise à jour a été répétée sans écart sur une copie des données.' };
    dessiner();
    return true;
  }
  if (action !== 'maj-preparer' && action !== 'maj-rouvrir') return false;
  const preparer = action === 'maj-preparer';
  const version = (etat.majVersion ?? document.querySelector('wf-input[data-maj-version] input')?.value ?? '').trim();
  etat.miseAJour = await appeler('POST', `/api/mise-a-jour/${preparer ? 'preparer' : 'rouvrir'}`, preparer ? { version } : {});
  etat.majVersion = null;
  etat.message = preparer
    ? { variant: 'success', titre: `Version ${version} préparée`, texte: 'Elle est prête à être essayée sur une copie des données, puis mise en service par l\'exploitant.' }
    : { variant: 'info', titre: 'Préparation rouverte', texte: 'Vos décisions sont gardées.' };
  dessiner();
  return true;
}
