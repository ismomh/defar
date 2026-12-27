// Studio, client : page « Membres » du Studio Web (docs/design/maquettes/UX-E/), absente du studio local. Un responsable
// y donne et retire les droits de conception, l'usage de l'assistant et la règle de publication ; les autres la lisent.
import { appelerStudio } from './api.js';
import { echapper, entete, page } from './commun.js';
import { initiales, lireContexte } from './contexte.js';
import { dessiner } from './dessin.js';
import { etat, racine, route } from './etat.js';

const DROITS = { lecteur: 'Lecteur', concepteur: 'Concepteur', responsable: 'Responsable' };
const PERMET = [['Lecteur', 'Lit, essaie, joue les scénarios, exporte.'], ['Concepteur', 'En plus : modifie le brouillon et demande la publication.'], ['Responsable', 'En plus : publie, repart d\'une version, importe, gère les membres.']];
const adresse = () => `/studio/projets/${etat.projetWeb.id}`;
const deQui = (nom) => (/^[aeiouyhâàéèêëîïôûü]/i.test(nom) ? `d'${nom}` : `de ${nom}`);

let lus = null; // GET …/membres : { projet, membres, admissibles, auteurs, assistantActif, agentsAdmis }, ou { projet, erreur }
let message = '';
let retrait = null; // identifiant de la personne à retirer, en attente de confirmation
let ajout = { personne: '', droit: 'lecteur', manque: false };
let nomSaisi = null; // nom du projet en cours de saisie, gardé quand la page se redessine
let tour = 0;

/** Redessine en gardant le focus sur le même geste. */
function redessiner(cible = document.activeElement?.closest?.('[data-membres]')?.dataset.cle) {
  dessiner();
  if (cible) racine.querySelector(`[data-cle="${CSS.escape(cible)}"]`)?.focus();
}

export async function lireMembres() {
  const n = tour += 1;
  let r;
  try { r = await appelerStudio('GET', `${adresse()}/membres`); } catch (e) { r = { erreur: e.message }; }
  if (n !== tour) return;
  lus = { projet: etat.projetWeb.id, ...r };
  if (retrait && !lus.membres?.some((m) => m.id === retrait)) retrait = null;
  if (route().vue === 'membres') redessiner();
}
export function quitterMembres() { lus = null; nomSaisi = null; message = ''; retrait = null; ajout = { personne: '', droit: 'lecteur', manque: false }; }

const geste = (nom, cle, reste = '') => `data-membres="${nom}" data-cle="${cle}" ${reste}`;
const options = (liste, choisi) => liste.map(([v, t]) => `<option value="${echapper(v)}"${v === choisi ? ' selected' : ''}>${echapper(t)}</option>`).join('');
const nomComplet = (p) => (p.identifiant ? `${p.nom} (${p.identifiant})` : p.nom);

function ligne(m, { gere, seul }) {
  const dernier = m.droit === 'responsable' && seul;
  const nom = echapper(nomComplet(m));
  const lecteur = m.droit === 'lecteur';
  const droit = gere
    ? `<select ${geste('droit', `droit-${m.id}`, `data-personne="${m.id}"`)} aria-label="${echapper(`Droit ${deQui(m.nom)}`)}"${dernier ? ' disabled aria-describedby="membres-seul"' : ''}>${options(Object.entries(DROITS), m.droit)}</select>`
    : DROITS[m.droit];
  const aide = !gere ? (m.assistant && !lecteur ? 'Peut l\'utiliser' : 'Non autorisé')
    : `<label class="studio-coche"><input type="checkbox" ${geste('assistant', `aide-${m.id}`, `data-personne="${m.id}"`)} aria-label="${echapper(`${m.nom} peut utiliser l'assistant et connecter des agents`)}"${m.assistant && !lecteur ? ' checked' : ''}${lecteur ? ' disabled' : ''}><span>${lecteur ? 'Pas pour un lecteur' : 'Peut l\'utiliser'}</span></label>`;
  return `<tr><th scope="row"><span class="studio-membre"><span class="studio-avatar" aria-hidden="true">${echapper(initiales(m.nom))}</span><span><strong>${nom}</strong>${m.id === etat.projetWeb.moi.id ? '<span class="studio-petit">vous</span>' : ''}</span></span></th>
<td data-titre="Droit">${droit}</td>${lus.assistantActif || lus.agentsAdmis ? `<td data-titre="Assistant et agents">${aide}</td>` : ''}${gere ? `<td><button type="button" class="studio-bouton" ${geste('retirer', `retirer-${m.id}`, `data-personne="${m.id}"`)} aria-label="${echapper(`Retirer ${m.nom}`)}"${dernier ? ' disabled aria-describedby="membres-seul"' : ''}>Retirer</button></td>` : ''}</tr>`;
}

function confirmation(m) {
  const { main } = etat.projetWeb;
  const reste = lus.auteurs.includes(m.id) ? 'Son travail reste dans le brouillon, à son nom' : 'Ses actes passés restent dans l\'historique';
  return `<section class="studio-carte-confirmation" role="alertdialog" aria-labelledby="retrait-titre" aria-describedby="retrait-texte"><h2 id="retrait-titre">Retirer ${echapper(nomComplet(m))} du projet ?</h2><p id="retrait-texte">Son accès s'arrête tout de suite. ${reste}${main?.id === m.id ? ', et la main se libère' : ''}.</p><div class="studio-actions"><button type="button" class="studio-bouton est-fort" ${geste('confirmer', 'confirmer')}>Retirer du projet</button><button type="button" class="studio-bouton est-nu" ${geste('annuler', 'annuler')}>Annuler</button></div></section>`;
}

function ajouter() {
  const { admissibles } = lus;
  const champs = admissibles.length
    ? `<div class="studio-ajout"><div><label for="ajout-personne">Personne</label><select id="ajout-personne" ${geste('choisir-personne', 'ajout-personne')}${ajout.manque ? ' aria-invalid="true" aria-describedby="ajout-manque"' : ''}>${options([['', 'Choisir…'], ...admissibles.map((p) => [p.id, nomComplet(p)])], ajout.personne)}</select></div><div><label for="ajout-droit">Droit</label><select id="ajout-droit" ${geste('choisir-droit', 'ajout-droit')}>${options(Object.entries(DROITS), ajout.droit)}</select></div><button type="button" class="studio-bouton" ${geste('ajouter', 'ajouter')}>Ajouter</button></div>${ajout.manque ? '<p class="est-faute" id="ajout-manque" role="alert">Choisissez une personne.</p>' : ''}`
    : '<p>Toutes les personnes admises dans le studio font déjà partie du projet.</p>';
  return `<section class="studio-pile" aria-labelledby="ajout-titre"><h2 id="ajout-titre">Ajouter une personne</h2>${champs}<p class="studio-petit">La liste montre les personnes admises dans le studio. Pour en admettre une autre, demandez à l'administrateur.</p></section>`;
}

function renommer() {
  return `<section class="studio-pile" aria-labelledby="nom-titre"><h2 id="nom-titre">Nom du projet</h2><div class="studio-ajout"><div class="est-large"><label for="projet-nom">Nom</label><input id="projet-nom" type="text" maxlength="80" autocomplete="off" value="${echapper(nomSaisi ?? etat.projetWeb.libelle)}" aria-describedby="projet-nom-aide"></div><button type="button" class="studio-bouton" ${geste('renommer', 'renommer')}>Renommer</button></div><p class="studio-petit" id="projet-nom-aide">Celui de la liste des projets. L'adresse du projet et le titre de l'application ne changent pas.</p></section>`;
}

export function vueMembres() {
  const titre = entete('Membres', 'Les personnes qui voient ce projet. Ces droits portent sur la conception, pas sur l\'application que vous décrivez.');
  if (!lus || lus.projet !== etat.projetWeb.id) return page(`${titre}<p role="status">Lecture des membres…</p>`);
  if (lus.erreur) return page(`${titre}<section class="studio-note est-attention" role="alert"><p>${echapper(lus.erreur)}</p></section>`);
  const gere = etat.projetWeb.droit === 'responsable' && Boolean(lus.admissibles); // droit tout juste reçu : relu aussitôt
  const responsables = lus.membres.filter((m) => m.droit === 'responsable');
  const seul = responsables.length === 1;
  const vise = gere && lus.membres.find((m) => m.id === retrait);
  const { autrePersonne } = etat.projetWeb;
  return page(`<div class="studio-membres">${titre}
<div role="status">${message ? `<p class="studio-note est-bon">${echapper(message)}</p>` : ''}</div>
${etat.projetWeb.archive ? '<p class="studio-petit">Ce projet est archivé : ses membres ne changent plus.</p>' : ''}
<table><thead><tr><th scope="col">Personne</th><th scope="col">Droit</th>${lus.assistantActif || lus.agentsAdmis ? '<th scope="col">Assistant et agents</th>' : ''}${gere ? '<th scope="col"><span class="studio-hors-vue">Retirer</span></th>' : ''}</tr></thead><tbody>${lus.membres.map((m) => ligne(m, { gere, seul })).join('')}</tbody></table>
${lus.agentsAdmis ? '<p class="studio-petit">« Assistant et agents » autorise l\'IA du studio et les agents que la personne connecte elle-même, comme Claude ou ChatGPT. Un responsable peut toujours connecter les siens.</p>' : ''}
${gere && seul ? `<p class="studio-petit" id="membres-seul">${echapper(responsables[0].nom)} est seul responsable : donnez ce droit à une autre personne avant de changer le sien ou de l'enlever du projet.</p>` : ''}
${vise ? confirmation(vise) : ''}
${gere ? `${ajouter()}
${renommer()}
<section class="studio-pile" aria-labelledby="regle-titre"><h2 id="regle-titre">Publication</h2><label class="studio-coche"><input type="checkbox" ${geste('regle', 'regle')}${autrePersonne ? ' checked' : ''}><span><strong>Faire publier par une autre personne</strong><span class="studio-petit">Qui a modifié le brouillon ne peut pas le publier : un autre responsable le relit et publie.${autrePersonne && seul ? ' Ce projet n\'a qu\'un responsable : s\'il modifie le brouillon, personne ne pourra le publier.' : ''}</span></span></label></section>` : ''}
<section class="studio-pile" aria-labelledby="droits-titre"><h2 id="droits-titre">Ce que permet chaque droit</h2><dl>${PERMET.map(([d, t]) => `<dt>${d}</dt><dd>${t}</dd>`).join('')}</dl></section></div>`);
}

// ---- Gestes -------------------------------------------------------------------------------------------------------

const nomDe = (id) => [...lus.membres, ...lus.admissibles].find((p) => p.id === id)?.nom ?? '';
/** Enregistre un changement d'un membre, puis dit ce qui a changé. */
async function definir(corps, dit) {
  lus = { projet: etat.projetWeb.id, ...await appelerStudio('POST', `${adresse()}/membres`, corps) };
  message = dit;
  retrait = null;
  await lireContexte(); // on peut changer son propre droit
}

const GESTES = {
  droit: (c) => definir({ personne: c.dataset.personne, droit: c.value }, `${nomDe(c.dataset.personne)} a maintenant le droit ${DROITS[c.value]}.`),
  assistant: (c) => definir({ personne: c.dataset.personne, assistant: c.checked }, `${nomDe(c.dataset.personne)} ${c.checked ? 'peut utiliser' : 'ne peut plus utiliser'} l'assistant dans ce projet.`),
  async regle(c) {
    await appelerStudio('POST', `${adresse()}/reglages`, { autrePersonne: c.checked });
    message = c.checked ? 'Une autre personne devra publier.' : 'La règle de publication est levée.';
    await lireContexte();
  },
  async renommer() {
    const { libelle } = await appelerStudio('POST', `${adresse()}/nom`, { libelle: nomSaisi ?? etat.projetWeb.libelle });
    nomSaisi = null;
    message = `Le projet s'appelle maintenant « ${libelle} ».`;
    await lireContexte();
  },
  'choisir-personne'(c) { ajout = { ...ajout, personne: c.value, manque: false }; },
  'choisir-droit'(c) { ajout.droit = c.value; },
  async ajouter() {
    if (!ajout.personne) { ajout.manque = true; return 'ajout-personne'; }
    await definir({ personne: ajout.personne, droit: ajout.droit }, `${nomDe(ajout.personne)} fait partie du projet, avec le droit ${DROITS[ajout.droit]}.`);
    ajout = { personne: '', droit: 'lecteur', manque: false };
    return lus.admissibles.length ? 'ajout-personne' : null;
  },
  retirer(c) { retrait = c.dataset.personne; message = ''; return 'confirmer'; },
  annuler() { const cle = `retirer-${retrait}`; retrait = null; return cle; },
  async confirmer() {
    const [id, nom] = [retrait, nomDe(retrait)];
    await appelerStudio('DELETE', `${adresse()}/membres/${id}`);
    if (id === etat.projetWeb.moi.id) { location.assign('/'); return null; }
    message = `${nom} ne fait plus partie du projet.`;
    retrait = null;
    await lireMembres();
    return 'ajout-personne';
  },
};

function agir(cible) {
  const { cle } = cible.dataset;
  Promise.resolve().then(() => GESTES[cible.dataset.membres](cible)).then((suivant) => {
    etat.message = null;
    redessiner(suivant === undefined ? cle : suivant);
  }, async (e) => {
    retrait = null;
    message = '';
    etat.message = { variant: 'error', titre: 'Action impossible', texte: e.message };
    await lireContexte().catch(() => {});
    await lireMembres();
    redessiner(cle);
  });
}
document.addEventListener('click', (ev) => {
  const cible = ev.target.closest?.('button[data-membres]');
  if (cible && !cible.disabled) agir(cible);
});
document.addEventListener('change', (ev) => { if (ev.target.matches?.('select[data-membres], input[data-membres]')) agir(ev.target); });
document.addEventListener('input', (ev) => { if (ev.target.id === 'projet-nom') nomSaisi = ev.target.value; });
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' && ev.target.id === 'projet-nom') { ev.preventDefault(); agir(racine.querySelector('[data-membres="renommer"]')); return; }
  if (ev.key !== 'Escape' || ev.defaultPrevented || !retrait || route().vue !== 'membres') return;
  ev.preventDefault();
  redessiner(GESTES.annuler());
});
