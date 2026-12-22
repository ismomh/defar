// Studio, client : revue d'une proposition (maquette UX-C) : « À regarder de près » (changements sensibles et ajouts
// signalés), « Autres changements », puis « Scénarios », « Ce que verra l'utilisateur » et « Modèle », recalculés pour la
// proposition telle qu'elle se compose. Aucun choix n'est fait d'avance ; revue demandée et retours du relecteur.
import { libelleOrigine, perimetreTexte, sorteLigne, titreLigne } from '../interface.js';
import * as S from '../interface.js';
import { appeler, demander } from './api.js';
import { badgeStatut, date, echapper, elementFil, fenetreInerte, messages, page, pluriel, technique } from './commun.js';
import { contenuPerime, dessiner } from './dessin.js';
import { effetSurLesDonnees } from './effet-donnees.js';
import { panneauHistorique, rouvrirHistoriques } from './historique-apercu.js';
import { etat, personaDeLAdresse, route } from './etat.js';
import { champRecherchePersona, libellePersona, panneauPersonne } from './personne.js';
import { lieuAnomalie, tableAnomalies } from './vue-anomalies.js';
import { sectionVuesMetier } from './vues-metier.js';
import { legendeConditions } from './modele.js';
import { chargerEffets, phraseEffet, zoneRejeu } from './rejeu-revue.js';

/** État de la revue affichée : choix de l'analyste, et lignes écartées avec celle dont elles dépendent. */
const etatCourant = () => S.etatRevue(etat.proposition, etat.decisions, etat.entraines.map((x) => x.indice));

/** Rang de l'onglet « Modèle » : la relecture d'un brouillon n'a pas d'onglet « Scénarios ». */
export const ongletModele = () => (route().vue === 'relecture' ? 1 : 2);

// ---- Revue d'une proposition : lignes (à regarder de près, autres), puis ce que verra l'utilisateur ---------

/** Détail d'une ligne : autres résumés (calculés par la plateforme), pourquoi (de l'assistant), détail technique replié. */
export function detailLigne(l, { pourquoi = true } = {}) {
  const [premier, ...autres] = l.changements;
  const details = premier?.details?.length ? `<ul class="studio-details">${premier.details.map((d) => `<li>${echapper(d)}</li>`).join('')}</ul>` : '';
  const suite = autres.length ? `<ul class="studio-resumes">${autres.map((c) => `<li>${echapper(c.resume)}${c.details?.length ? `<ul class="studio-details">${c.details.map((d) => `<li>${echapper(d)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>` : '';
  const vide = l.changements.length ? '' : '<p>Aucun changement visible (l\'opération ne modifie rien).</p>';
  // Les pointeurs ne sont jamais le texte principal : ils restent consultables, repliés.
  const brut = l.changements.flatMap((c) => (c.technique?.length ? c.technique : [c.chemin || '/']).map((t) => (c.fichier ? `${c.fichier} ${t}` : t)));
  return `${details}${suite}${vide}${pourquoi && l.pourquoi ? `<p><strong>Pourquoi :</strong> ${echapper(l.pourquoi)}</p>` : ''}${technique([...new Set(brut)])}`;
}

/**
 * Liens d'activation d'une ligne (calculés par la plateforme) : la ligne qui active une capacité et celles qui
 * s'en servent vont ensemble (conception-capacites.md, section 9).
 */
function mentionLien(l) {
  const liens = etat.proposition?.liens ?? [];
  const titre = (i) => titreLigne(etat.proposition.lignes[i] ?? { changements: [], operation: { op: '' } });
  const active = liens.filter((x) => x.activation === l.indice);
  const sert = liens.filter((x) => x.lignes.includes(l.indice));
  const textes = [
    ...active.map((x) => `Active la capacité « ${x.label ?? x.capacite} », dont se ${x.lignes.length > 1 ? `servent ${x.lignes.length} lignes` : 'sert une ligne'} : elles vont ensemble.`),
    ...sert.map((x) => `Se sert de la capacité « ${x.label ?? x.capacite} », activée par la ligne « ${titre(x.activation)} » : elles vont ensemble.`),
  ];
  return textes.length ? `<p class="studio-petit" data-lien="${l.indice}">${textes.map(echapper).join(' ')}</p>` : '';
}

/**
 * Marques d'une ligne depuis la relecture de l'analyste (conception-edition-directe.md, section 12) : résumés changés
 * par un recalcul (avant → après), signalements changés par un rejeu aux mêmes résumés.
 */
function marquesLigne(l) {
  const p = etat.proposition;
  const parties = [];
  if (l.changee) {
    // Mêmes résumés, effet changé (relecture de l'étape 3) : l'endroit ou le contenu modifié n'est plus le même.
    const texteAvant = l.changee.effet ? 'Même résumé, mais l\'endroit ou le contenu qu\'elle modifie a changé : relisez-la dans l\'aperçu.' : `Avant : ${l.changee.avant.join(' ; ') || 'aucun changement'}`;
    parties.push(`<p class="studio-petit studio-marque" data-changee="${l.indice}"${l.changee.effet ? ' data-effet' : ''}><span class="studio-etiquette">Changée depuis votre relecture</span> ${echapper(texteAvant)}</p>`);
  }
  if (p?.statut === 'en attente' && p.rejeu?.marques?.signalements?.includes(l.indice)) {
    parties.push(`<p class="studio-petit studio-marque" data-signalement-change="${l.indice}"><span class="studio-etiquette">Signalement changé depuis votre relecture</span></p>`);
  }
  return parties.join('');
}

/** Choix « Garder / Écarter » d'une ligne, et ce qu'il veut dire ; rien de choisi tant que l'analyste n'a pas décidé. */
function decision(l) {
  const lie = etat.entraines.find((x) => x.indice === l.indice);
  if (lie) {
    const par = etat.proposition.lignes.find((x) => x.indice === lie.par);
    return `<p class="studio-petit" data-entraine="${l.indice}">${echapper(par ? `Écarté avec « ${titreLigne(par).replace(/\.$/, '')} », dont il dépend.` : `Ne s'applique pas à ces choix : ${lie.message}`)}</p>`;
  }
  const d = etat.decisions[l.indice];
  return `<wf-segmented data-decision="${l.indice}" label="${echapper(`Choix pour : ${titreLigne(l)}`)}" items="${d === 'garder' ? '*' : ''}Garder|${d === 'ecarter' ? '*' : ''}Écarter"></wf-segmented>`;
}

const PHRASES_CHOIX = { garder: 'Vous le gardez.', ecarter: 'Vous l\'écartez : rien ne change sur ce point.' };
const phraseChoix = (indice) => (etat.entraines.some((x) => x.indice === indice) ? '' : PHRASES_CHOIX[etat.decisions[indice]] ?? 'À trancher');

/** Changement ordinaire : une ligne, son détail, et son choix. */
function ligneAutre(l) {
  return `<div class="studio-ligne" data-ligne="${l.indice}" tabindex="-1">
  <div class="studio-ligne-tete"><span class="studio-ligne-titre">${echapper(titreLigne(l))}</span><span class="studio-sorte">${echapper(sorteLigne(l))}</span></div>
  ${marquesLigne(l)}
  ${mentionLien(l)}
  <div class="studio-ligne-detail">${detailLigne(l)}</div>
  <div class="studio-choix">${decision(l)}</div>
</div>`;
}

/** Avant et après d'un changement sensible, et pourquoi il est signalé (calculés par la plateforme : src/sensibles.js). */
export function blocSensible(x, { titre = true } = {}) {
  return `<div class="studio-sensible" data-sensible="${echapper(x.nature)}">
  ${titre ? `<strong>${echapper(x.titre)}</strong>` : ''}
  <dl class="studio-avant-apres"><div><dt>Avant</dt><dd>${echapper(x.avant)}</dd></div><div><dt>Après</dt><dd>${echapper(x.apres)}</dd></div></dl>
  <p><strong>Pourquoi c'est signalé.</strong> ${echapper(x.pourquoi)}</p>
</div>`;
}

/** Ligne à regarder de près : changement sensible, hypothèse, hors de la demande, suppression. */
function lignePoint(l) {
  const sensibles = l.sensibles ?? [];
  const etiquettes = S.etiquettesLigne(l).map((e) => `<span class="studio-etiquette ${e.classe}">${echapper(e.texte)}</span>`).join(' ');
  const aides = S.etiquettesLigne(l).map((e) => e.aide).filter(Boolean);
  const effet = phraseEffet(l);
  return `<article class="studio-point" data-ligne="${l.indice}" data-point="${l.indice}" tabindex="-1">
  <div class="studio-point-texte"><span class="studio-point-etiquettes">${etiquettes}</span><strong>${echapper(sensibles.length === 1 ? sensibles[0].titre : titreLigne(l))}</strong></div>
  ${marquesLigne(l)}
  ${mentionLien(l)}
  ${sensibles.map((x) => blocSensible(x, { titre: sensibles.length > 1 })).join('\n')}
  <p data-effet="${l.indice}"${effet ? '' : ' hidden'}><strong>Effet sur le jeu d'essai.</strong> <span>${echapper(effet ?? '')}</span></p>
  ${l.pourquoi || aides.length ? `<p>${l.pourquoi ? `<strong>Ce que dit l'assistant.</strong> ${echapper(l.pourquoi)}` : ''}${aides.length ? ` <span class="studio-petit">${echapper(`Signalé aussi : ${aides.join(' ; ')}.`)}</span>` : ''}</p>` : ''}
  ${sensibles.length ? `<details class="studio-technique"><summary>Détail du changement</summary>${titreLigne(l) === sensibles[0].titre ? '' : `<p>${echapper(titreLigne(l))}</p>`}${detailLigne(l, { pourquoi: false })}</details>` : detailLigne(l, { pourquoi: false })}
  <div class="studio-choix">${decision(l)}<span class="studio-petit" data-phrase-choix="${l.indice}">${phraseChoix(l.indice)}</span></div>
</article>`;
}

/** Ligne en cause d'une proposition périmée : elle ne s'applique plus, ou son rejeu donne d'autres résumés. */
function enCause(l) {
  const r = etat.proposition?.statut === 'périmée' ? etat.proposition.peremption : null;
  if (!r) return '';
  if (r.echec?.indice === l.indice) return `<p class="studio-petit studio-marque" data-en-cause="${l.indice}"><span class="studio-etiquette est-erreur">Ne s'applique plus</span> ${echapper(r.echec.message)}</p>`;
  const c = (r.lignes ?? []).find((x) => x.indice === l.indice);
  if (!c) return '';
  const apres = c.effet ? 'le même résumé, mais pas au même endroit ni sur le même contenu' : (c.apres.join(' ; ') || 'aucun changement');
  return `<p class="studio-petit studio-marque" data-en-cause="${l.indice}"><span class="studio-etiquette">Donnerait maintenant</span> ${echapper(apres)}</p>`;
}

/** Ligne d'une proposition décidée ou périmée, en lecture : ce qui a été écrit ou non, ou ce qui est en cause. */
function ligneDecidee(l, retenues) {
  const etiquettes = S.etiquettesLigne(l).map((e) => `<span class="studio-etiquette ${e.classe}">${echapper(e.texte)}</span>`).join(' ');
  const badge = retenues ? `<wf-badge variant="${retenues.has(l.indice) ? 'success' : 'neutral'}">${retenues.has(l.indice) ? 'Écrite dans le projet' : 'Non retenue'}</wf-badge>` : '';
  return `<div class="studio-ligne est-decidee" data-ligne="${l.indice}">
  ${etiquettes ? `<div>${etiquettes}</div>` : ''}
  <div class="studio-ligne-tete"><span class="studio-ligne-titre">${echapper(titreLigne(l))}</span>${badge}</div>
  ${enCause(l)}${marquesLigne(l)}
  <div class="studio-ligne-detail">${detailLigne(l)}</div>
</div>`;
}

/** Pied de la colonne des lignes : compte, Refuser, Accepter (inactif tant qu'un point attend ou que rien n'est retenu). */
function boutonsRevue() {
  const r = etatCourant();
  const dis = r.pret ? '' : ' disabled';
  // Ajouter au brouillon reste permis avec un scénario en échec : le bon de livraison, lui, restera non conforme.
  const rouges = r.pret ? etat.rejeu?.rouges?.length ?? 0 : 0;
  const libelle = rouges ? `${r.libelle}. Vous pouvez continuer dans le brouillon. Le bon de livraison restera non conforme tant que ${rouges > 1 ? 'ces scénarios échouent' : 'ce scénario échoue'}.` : r.libelle;
  // Brouillon ouvert : toute acceptation y va. Sinon, deux choix : un brouillon (pour essayer d'abord) ou le projet.
  const accepter = etat.projet.brouillon
    ? `<wf-button primary icon="check" data-action="accepter"${dis}>Ajouter au brouillon</wf-button>`
    : `<wf-button primary icon="git-branch" data-action="accepter-brouillon"${dis}>Ajouter au brouillon</wf-button>
  <wf-button secondary data-action="accepter"${dis}>Écrire dans le projet</wf-button>`;
  return `<span class="studio-compte" data-compte-revue>${echapper(libelle)}</span>
  <wf-button data-action="refuser">Écarter la proposition</wf-button>
  <span class="studio-pied-accepter">${accepter}</span>`;
}

/** Après un choix : compteurs, phrases et boutons, sans redessiner la page (ni perdre le défilement). */
export function majSelection() {
  const r = etatCourant();
  contenuPerime();
  for (const d of document.querySelectorAll('[data-actions-revue]')) d.innerHTML = boutonsRevue();
  for (const d of document.querySelectorAll('[data-attente]')) {
    d.textContent = r.attente;
    d.classList.toggle('est-tranche', r.attente === 'Tout est tranché');
  }
  for (const d of document.querySelectorAll('[data-phrase-choix]')) d.textContent = phraseChoix(Number(d.dataset.phraseChoix));
  planifierDetail();
}

function decisionsTexte(p) {
  let decision = '';
  if (p.statut === 'acceptée') {
    const d = p.decision ?? {};
    decision = `<wf-alert variant="success" title="Acceptée le ${echapper(date(d.date))}${d.cible === 'brouillon' ? ` dans le brouillon ${echapper(d.brouillon ?? '')}${d.etape ? ` (étape ${echapper(d.etape)})` : ''}` : ''}">${pluriel(d.acceptees ?? 0, 'ligne acceptée', 'lignes acceptées')}, ${pluriel(d.rejetees ?? 0, 'ligne rejetée', 'lignes rejetées')}${d.ecrits?.length ? ` · fichiers écrits : ${echapper(d.ecrits.join(', '))}` : ''}${d.supprimes?.length ? ` · fichiers supprimés : ${echapper(d.supprimes.join(', '))}` : ''}${d.valide === false ? ' · le projet a des erreurs après acceptation' : ''}.
  <div class="studio-actions"><wf-button icon="play" data-action="essayer">Essayer l'application</wf-button><wf-button ghost icon="image" data-action="maquettes">Voir les maquettes</wf-button></div></wf-alert>`;
  } else if (p.statut === 'refusée') decision = `<wf-alert variant="info" title="Refusée le ${echapper(date(p.decision?.date))}">Rien n'a été écrit dans le projet.</wf-alert>`;
  else if (p.statut === 'périmée') {
    // Péremption calculée (section 12) : la raison, puis le recalcul sans assistant sous le même numéro ; une ligne qui
    // ne s'applique plus se refait par l'assistant.
    const raison = p.peremption?.texte ? `${p.peremption.texte[0].toUpperCase()}${p.peremption.texte.slice(1)}.` : 'Le projet a changé depuis cette proposition.';
    decision = `<wf-alert variant="warning" title="Proposition périmée" data-peremption>${echapper(raison)} Elle ne peut pas être acceptée telle quelle : recalculez-la sur l'état actuel, sans assistant et sous le même numéro ; les lignes qui changent seront marquées.
  <div class="studio-actions"><wf-button icon="flow" data-action="recalculer">Recalculer sur l'état actuel</wf-button>${p.peremption?.echec ? '<wf-button ghost icon="message" data-action="refaire-assistant">Demander à l\'assistant de la refaire</wf-button>' : ''}</div></wf-alert>`;
  }
  // Rejeu aux mêmes résumés, recalcul (section 12) : mentions, et ce qui a changé depuis la relecture.
  if (p.statut === 'en attente' && p.recalculs?.length) {
    const r = p.recalculs.at(-1);
    decision += `\n<p class="studio-petit" data-recalcul>${echapper(`Recalculée sur l'état actuel le ${date(r.date)} : ${r.lignes.length ? `${pluriel(r.lignes.length, 'ligne changée', 'lignes changées')}, marquée${r.lignes.length > 1 ? 's' : ''} ci-dessous` : 'aucune ligne ne change'}.`)}</p>`;
  }
  if (p.statut === 'en attente' && p.rejeu) {
    const m = p.rejeu.marques;
    const nouvelles = (m?.introduites ?? []).map((i) => p.introduites[i]).filter(Boolean);
    decision += `\n<p class="studio-petit" data-rejeu>${echapper(`Mise à jour sur l'état actuel le ${date(p.rejeu.date)}, lignes inchangées.`)}</p>${nouvelles.length ? `<div class="studio-controle est-erreur" data-anomalies-nouvelles><wf-icon name="warning"></wf-icon>${echapper(`Depuis votre relecture, ${pluriel(nouvelles.length, 'anomalie nouvelle', 'anomalies nouvelles')} : ${nouvelles.map((a) => `${lieuAnomalie(a)} : ${a.message}`).join(' ; ')}`)}</div>` : ''}`;
  }
  // Acceptations annulées par un retour en arrière dans un brouillon : la trace reste visible.
  if (p.annulations?.length) {
    decision += `\n<wf-alert variant="info" title="${echapper(p.annulations.length > 1 ? `Acceptée puis annulée ${p.annulations.length} fois` : 'Acceptée puis annulée')}">${p.annulations.map((a) => `Acceptée le ${echapper(date(a.decision?.date))} (étape ${echapper(a.etape)} du brouillon ${echapper(a.brouillon)}), annulée le ${echapper(date(a.date))} par un retour à l'étape ${echapper(a.retour)}.`).join('<br>')}${p.statut === 'en attente' ? ' Elle s\'applique à l\'état rétabli : vous pouvez l\'accepter de nouveau ou la refuser.' : ''}</wf-alert>`;
  }
  return decision;
}

/**
 * Revue demandée (par « Demander une revue ») : date de la dernière demande, page à télécharger, retours du
 * relecteur (texte libre, auteur) et saisie d'un nouveau retour. Rien de tout cela ne décide de la proposition.
 */
function blocRevue(p) {
  const rv = p.revue;
  if (!rv?.demandes?.length) return '';
  const derniere = rv.demandes.at(-1);
  const retours = rv.retours ?? [];
  // Demande et retours restent après un recalcul, notés « sur une version antérieure » (section 12).
  const recalcul = p.recalculs?.at(-1)?.date ?? null;
  const anterieure = (d) => recalcul && d && d < recalcul;
  return `<div class="studio-revue-demandee" data-revue-demandee tabindex="-1" role="region" aria-label="${echapper(`Revue demandée le ${date(derniere.date)}`)}">
      <div class="studio-revue-demandee-tete"><wf-icon name="eye"></wf-icon><strong>${echapper(`Revue demandée le ${date(derniere.date)}${anterieure(derniere.date) ? ', sur une version antérieure' : ''}`)}</strong>${rv.demandes.length > 1 ? `<span class="studio-petit">${echapper(`(${pluriel(rv.demandes.length, 'demande')})`)}</span>` : ''}<wf-button ghost icon="download" data-action="revue-telecharger" data-fichier="${echapper(derniere.fichier)}">Télécharger la page de revue</wf-button></div>
      <p class="studio-petit">${echapper(`Page autonome en lecture seule, à transmettre au relecteur : .defar/revues/${derniere.fichier}. La proposition reste à accepter ou à refuser ici.`)}</p>
      ${retours.length ? `<div class="studio-retours" data-retours>${retours.map((x) => `<blockquote class="studio-retour" data-retour tabindex="-1"><p>${echapper(x.texte)}</p><footer class="studio-petit">${echapper(`${x.auteur} · ${date(x.date)}${anterieure(x.date) ? ' · sur une version antérieure' : ''}`)}</footer></blockquote>`).join('')}</div>` : '<p class="studio-petit" data-sans-retour>Aucun retour du relecteur enregistré.</p>'}
      ${etat.saisieRetour ? `<div class="studio-retour-saisie" data-retour-saisie>
        <wf-input data-motif="retour-auteur" label="Relecteur" value="${echapper(etat.motifs['retour-auteur'] ?? '')}" placeholder="Nom du relecteur"></wf-input>
        <wf-input data-motif="retour-texte" label="Retour du relecteur" rows="3" value="${echapper(etat.motifs['retour-texte'] ?? '')}" placeholder="Ce qu'il dit de la proposition, tel qu'il l'a écrit"></wf-input>
        <div class="studio-actions"><wf-button data-action="revue-retour">Enregistrer le retour</wf-button><wf-button ghost data-action="revue-retour-annuler">Annuler</wf-button></div>
      </div>` : '<div class="studio-actions"><wf-button ghost icon="message" data-action="revue-retour-saisir">Noter le retour du relecteur</wf-button></div>'}
    </div>`;
}

/** Télécharge une page de revue (lue avec le jeton, jamais ouverte dans l'origine du studio). */
export async function telechargerRevue(fichier) {
  const r = await demander(`/api/revues/${encodeURIComponent(fichier)}`);
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur ?? `erreur ${r.status}`);
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/octet-stream' }));
  lien.download = fichier;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}

export function vueRevue() {
  const p = etat.proposition;
  if (!p) return page('<wf-empty title="Proposition introuvable" icon="warning"></wf-empty>');
  // La revue dessinée est celle que l'acceptation désigne (version relue) : jamais une version reçue et pas encore vue.
  etat.versionMontree = { id: p.id, version: p.version ?? null, statut: p.statut };
  const modifiable = p.statut === 'en attente';
  const r = etatCourant();
  const controle = p.introduites.length
    ? `<div class="studio-controle est-erreur"><wf-icon name="warning"></wf-icon>Accepter toutes les lignes introduirait ${pluriel(p.introduites.length, 'anomalie')}</div>
  <details class="studio-technique"><summary>Voir les anomalies</summary>${tableAnomalies(p.introduites, '')}<p class="studio-petit">La sélection que vous acceptez est revalidée, et le résultat vous est montré après l'écriture.</p></details>`
    : `<div class="studio-controle"><wf-icon name="check"></wf-icon>${p.valide ? 'Le modèle reste valide' : 'Aucune anomalie introduite (le modèle en avait déjà)'}</div>`;
  const corrigees = p.corrigees.length ? `<wf-alert variant="info" title="${pluriel(p.corrigees.length, 'anomalie corrigée', 'anomalies corrigées')}">${p.corrigees.map((a) => `${echapper(lieuAnomalie(a))} : ${echapper(a.message)}`).join('<br>')}</wf-alert>` : '';
  const autres = p.lignes.filter((l) => !S.aTrancher(l));
  const points = p.lignes.filter(S.aTrancher);
  const corps = modifiable
    ? `${points.length ? `<div class="studio-sous-titre"><h2>À regarder de près</h2> <span class="studio-attente${r.attente === 'Tout est tranché' ? ' est-tranche' : ''}" data-attente aria-live="polite">${echapper(r.attente)}</span></div>
<p class="studio-petit studio-consigne">Ces changements touchent un droit, une règle, un circuit ou une attente, ou vont au-delà de votre demande. Aucun choix n'est fait d'avance${autres.length ? ', et « Tout garder » ne les concerne pas' : ''}.</p>
${points.map(lignePoint).join('\n')}` : ''}
${autres.length ? `<div class="studio-sous-titre"><h2>${points.length ? 'Autres changements' : 'Changements'}</h2><wf-button small data-action="revue-tout-garder">Tout garder</wf-button></div>${autres.map(ligneAutre).join('\n')}` : ''}`
    : `<div class="studio-sous-titre">Lignes de la proposition</div>${p.lignes.map((l) => ligneDecidee(l, p.statut === 'acceptée' && p.decision?.indices ? new Set(p.decision.indices) : null)).join('\n')}`;
  const colonneLignes = `<section class="studio-revue-lignes" aria-label="${echapper(`Proposition ${p.id}`)}">
  <div class="studio-revue-entete">
    <div class="studio-petit">Proposition ${echapper(p.id)} · ${echapper(libelleOrigine(p.source))} · ${echapper(date(p.date))}${modifiable ? '' : ` · ${badgeStatut(p.statut)}`}${p.revue?.demandes?.length && modifiable ? ' · <wf-badge variant="info">en revue</wf-badge>' : ''}</div>
    <h1>${echapper(p.demande ?? `Proposition ${p.id}`)}</h1>
    ${blocRevue(p)}
    ${modifiable ? controle : ''}
    <details class="studio-technique"><summary>Périmètre déclaré</summary><p>${echapper(perimetreTexte(p.perimetre))}</p></details>
  </div>
  <div class="studio-revue-corps">
    ${messages()}
    ${decisionsTexte(p)}
    ${modifiable ? corrigees : ''}
    ${corps}
    <p class="studio-petit studio-mention">Les résumés sont calculés par la plateforme à partir des métadonnées, jamais rédigés par l'IA ; seul le « pourquoi » vient de l'assistant.</p>
  </div>
  ${modifiable ? `<div class="studio-pied" data-actions-revue>${boutonsRevue()}</div>` : ''}
</section>`;
  return `<div class="studio-revue">
${colonneLignes}
<section class="studio-revue-detail" aria-label="Ce que donne le changement" data-colonne-detail>${colonneDetail()}</section>
</div>`;
}

// ---- Colonne de détail : « Ce que verra l'utilisateur » et « Modèle » -----------------------------

/**
 * Colonne de détail de la revue : « Ce que verra l'utilisateur » et « Modèle ». `relecture` : la revue d'un brouillon
 * entier (décision 10), sur la différence finale entre le projet et la copie de travail ; sinon la proposition affichée.
 */
export function colonneDetail({ relecture = false } = {}) {
  const modifiable = relecture || etat.proposition.statut === 'en attente';
  // Onglet par défaut : les scénarios d'une proposition en attente ; pour un brouillon, l'aperçu quand un écran ou une
  // entité est touché, sinon le modèle.
  const v = etat.vues;
  const modele = relecture ? 1 : 2;
  // Une adresse qui nomme un persona demande à voir ses écrans.
  const parDefaut = !modifiable ? modele : !relecture && personaDeLAdresse() ? 1 : relecture ? (!v || v.ecrans?.length || v.entites?.length ? 0 : 1) : 0;
  const ouvert = etat.onglets.revue ?? parDefaut;
  const tete = relecture ? 'Après publication du brouillon, par rapport au projet' : modifiable ? 'Sans ce que vous écartez' : 'Tel que figé à la décision';
  return `<div class="studio-detail-tete"><span class="studio-petit">${tete}</span></div>
<wf-tabs segmented label="Vue" data-onglets="revue">
  ${relecture ? '' : `<wf-tab label="Scénarios"${ouvert === 0 ? ' active' : ''}><div class="studio-rejeu" data-rejeu-zone>${zoneRejeu()}</div></wf-tab>`}
  <wf-tab label="Ce que verra l'utilisateur"${ouvert === modele - 1 ? ' active' : ''}><div data-apercu aria-live="polite">${zoneApercu()}</div></wf-tab>
  <wf-tab label="Modèle"${ouvert === modele ? ' active' : ''}><div data-vues-zone>${ouvert === modele ? sectionVuesMetier() : ''}</div></wf-tab>
${relecture && etat.miseAJour?.enService ? `  <wf-tab label="Effet sur les données${etat.miseAJour.enAttente ? ` (${etat.miseAJour.enAttente})` : ''}"${ouvert === 2 ? ' active' : ''}><div data-effet-zone>${ouvert === 2 ? effetSurLesDonnees() : ''}</div></wf-tab>\n` : ''}</wf-tabs>`;
}

/**
 * Onglet « Modèle » de la revue : dessiné quand il est ouvert, pas avant (docs/conception-studio-echelle.md, section 4 :
 * la revue tient sa cible de nœuds avant tout dépli). Appelé au changement d'onglet et quand les vues changent.
 */
export function remplirOngletModele() {
  const zone = document.querySelector('[data-vues-zone]');
  if (!zone) return;
  const onglet = zone.closest('wf-tab');
  const ouvert = etat.onglets.revue !== undefined ? etat.onglets.revue === ongletModele() : !onglet || onglet.hasAttribute('active');
  if (ouvert) { zone.innerHTML = sectionVuesMetier(); contenuPerime(); } else zone.innerHTML = '';
}

/**
 * Redessine « Ce que verra l'utilisateur » en gardant dépliés les groupes et les écrans touchés indirectement que
 * l'analyste avait dépliés (un écran redéplié est rendu de nouveau, avec l'aperçu recalculé).
 */
export function redessinerApercu() {
  const zone = document.querySelector('[data-apercu]');
  if (!zone) return;
  zone.innerHTML = zoneApercu();
  const { groupes, ecrans } = etat.indirectsOuverts;
  for (const d of zone.querySelectorAll('details[data-groupe-indirect]')) if (groupes.includes(d.dataset.groupeIndirect)) d.open = true;
  for (const d of zone.querySelectorAll('details[data-ecran-indirect]')) {
    if (!ecrans.includes(d.dataset.ecranIndirect)) continue;
    d.open = true;
    basculerEcranIndirect(d);
  }
  rouvrirHistoriques(zone);
  contenuPerime();
}

/** Un groupe ou un écran touché indirectement est déplié ou replié : noté (pour le redessin), et l'écran rendu ou retiré. */
export function noterDepli(details) {
  const o = etat.indirectsOuverts;
  const basculer = (liste, cle) => (details.open ? [...new Set([...liste, cle])] : liste.filter((x) => x !== cle));
  if (details.matches('[data-groupe-indirect]')) o.groupes = basculer(o.groupes, details.dataset.groupeIndirect);
  if (details.matches('[data-ecran-indirect]')) {
    o.ecrans = basculer(o.ecrans, details.dataset.ecranIndirect);
    basculerEcranIndirect(details);
  }
}

/** Rendu d'un écran touché indirectement, inséré quand l'analyste le déplie (et retiré quand il le replie). */
export function basculerEcranIndirect(details) {
  const cible = details.querySelector(':scope > [data-rendu-indirect]');
  if (!cible) return;
  if (!details.open) { cible.innerHTML = ''; return; }
  if (cible.childElementCount) return;
  const ref = details.dataset.ecranIndirect;
  const e = (etat.apercu?.indirects ?? []).flatMap((g) => g.ecrans).find((x) => x.ref === ref);
  if (!e) return;
  cible.innerHTML = rendreEcranApercu(e, { titre: false });
  rouvrirHistoriques(cible);
  contenuPerime();
}

const NATURES_APERCU = { ajout: ['success', 'Nouvel écran'], modification: ['warning', 'Écran modifié'], indirect: ['neutral', 'Touché indirectement'] };

/**
 * État que montre l'aperçu, pour le panneau d'historique : la proposition et ses lignes retenues (revue), rien pour
 * la relecture d'un brouillon (l'état courant du studio est sa copie de travail).
 */
const sourceDeLApercu = () => (route().vue === 'revue' && etat.proposition?.statut === 'en attente' ? `proposition=${encodeURIComponent(etat.proposition.id)}&indices=${retenues().join(',')}` : '');

/** Persona montré dans l'aperçu (libellé). */
const personaMontre = () => {
  const a = etat.apercu;
  return a?.personas?.find((x) => x.id === a.persona)?.label ?? a?.persona ?? '';
};

/**
 * Un écran tel que le voit le persona : page, rendu figé, légende des conditions (liée), composants qu'il ne voit pas,
 * et les changements de l'écran (repères de l'onglet « Modèle »).
 */
function rendreEcranApercu(e, { titre = true } = {}) {
  const qui = personaMontre();
  const vue = (etat.vues?.ecrans ?? []).find((x) => `${x.module}:${x.ecran}` === e.ref);
  const [variante, texte] = NATURES_APERCU[e.nature] ?? NATURES_APERCU.indirect;
  const masques = S.phraseMasques(e.masques);
  const changements = vue?.composants?.length ? `<ul class="studio-changements">${vue.composants.map((c) => `<li class="est-${c.nature === 'ajout' ? 'ajout' : c.nature === 'suppression' ? 'suppression' : 'modification'}">${echapper(c.resume)}</li>`).join('')}</ul>` : '';
  if (e.html === undefined) return `<p class="studio-petit" data-sans-page>${echapper(`${S.majuscule(e.raison ?? 'pas de page à montrer')}.`)}</p>`;
  return `<section class="studio-apercu-ecran" data-apercu-ecran="${echapper(e.ref)}">
  ${titre ? `<h2>${echapper(`Écran « ${e.titre} »`)} <wf-badge variant="${variante}">${texte}</wf-badge></h2>` : ''}
  <p class="studio-petit">${echapper(`${e.page} · tel que le voit ${qui}`)}</p>
  ${e.neMontrePas ? `<p class="studio-petit" data-ne-montre-pas>${echapper(`Pour ${qui}, cet écran ne montre pas l'élément touché : il est dans des composants réservés à d'autres rôles.`)}</p>` : ''}
  ${fenetreInerte(e.html, e.titre)}
  ${legendeConditions(e.conditions)}
  ${masques ? `<p class="studio-petit" data-masques>${echapper(`${masques}.`)}</p>` : ''}
  ${e.sansEnregistrement ? `<p class="studio-petit" data-sans-enregistrement>${echapper(`Pour ${qui}, le jeu d'essai n'a aucune ligne dans cet écran : la fiche, et ce qui y change, n'apparaît pas ici. Essayez un autre persona, ou lisez les repères de l'onglet « Modèle ».`)}</p>` : ''}
  ${panneauHistorique(e.historique, { ref: e.ref, persona: etat.apercu?.persona, qui, source: sourceDeLApercu() })}
  ${changements}
</section>`;
}

/**
 * Écrans touchés indirectement, repliés par cause (« 13 écrans affichent un champ modifié ») ; chaque écran, replié
 * aussi, dit ses causes et n'est rendu que déplié (basculerEcranIndirect).
 */
function blocIndirects(a) {
  if (!a.indirects?.length) return '';
  const n = a.indirects.reduce((t, g) => t + g.ecrans.length, 0);
  return `<div class="studio-indirects" data-indirects>
  <h2>${echapper(`Touchés indirectement (${n})`)}</h2>
  ${a.indirects.map((g) => `<details class="studio-groupe-indirect" data-groupe-indirect="${echapper(g.cause)}"><summary>${echapper(g.texte)}</summary>
  <div class="studio-ecrans-indirects">${g.ecrans.map((e) => `<details class="studio-ecran-indirect" data-ecran-indirect="${echapper(e.ref)}"><summary>${echapper(`Écran « ${e.titre} »`)} <span class="studio-petit">${echapper(`${e.causes.join(' ; ')}${e.neMontrePas ? ' · ne montre pas l\'élément touché à ce persona' : ''}${e.html === undefined ? ' · pas de page à montrer' : ''}`)}</span></summary><div data-rendu-indirect></div></details>`).join('')}</div>
</details>`).join('\n')}
</div>`;
}

/** Persona du jeu d'essai, puis les écrans touchés tels qu'il les voit (HTML wf calculé et échappé par le serveur). */
export function zoneApercu() {
  const relecture = route().vue === 'relecture';
  const p = etat.proposition;
  if (!relecture && p.statut !== 'en attente') return '<p class="studio-petit">L\'aperçu avec le jeu d\'essai porte sur une proposition en attente. Les vues figées à la décision sont dans l\'onglet « Modèle ».</p>';
  const a = etat.apercu;
  if (!a) return `<p class="studio-petit" data-apercu-chargement>Calcul de l'aperçu : le modèle ${relecture ? 'du brouillon' : 'après les lignes retenues'} est exécuté avec le jeu d'essai…</p>`;
  if (a.erreur) return `<wf-alert variant="error" title="Aperçu impossible">${echapper(a.erreur)}</wf-alert>`;
  if (a.indisponible) return `<wf-alert variant="info" title="Aperçu indisponible">${echapper(a.indisponible)}. Les vues du modèle restent consultables dans l'onglet « Modèle ».</wf-alert>`;
  if (!a.touches && relecture) return '<wf-empty title="Aucun écran touché" icon="monitor">Le brouillon ne change aucun écran ni aucun élément qu\'un écran affiche.</wf-empty>';
  if (!a.touches) return `<wf-empty title="Aucun écran touché" icon="monitor">${etatCourant().composees.length ? 'Les changements gardés ne changent aucun écran ni aucun élément qu\'un écran affiche.' : 'Vous écartez tous les changements.'}</wf-empty>`;
  const qui = personaMontre();
  const options = a.personas.map((x) => `${x.id === a.persona ? '*' : ''}${elementFil(`${libellePersona(x)} (${x.visibles ? pluriel(x.visibles, 'écran touché', 'écrans touchés') : 'ne voit aucun écran touché'})`)}`).join('|');
  const ecrans = a.ecrans.map((e) => rendreEcranApercu(e)).join('\n');
  // Écran modifié que ce persona voit sans page à lui montrer : nommé, avec les autres personas qui le voient.
  const nonMontres = a.nonMontres?.length ? `<ul class="studio-non-montres" data-non-montres>${a.nonMontres.map((e) => `<li data-non-montre="${echapper(e.ref)}"><strong>${echapper(`Écran « ${e.titre} »`)}</strong> <wf-badge variant="${(NATURES_APERCU[e.nature] ?? NATURES_APERCU.indirect)[0]}">${(NATURES_APERCU[e.nature] ?? NATURES_APERCU.indirect)[1]}</wf-badge> <span class="studio-petit">${echapper(`${qui} le voit, mais il n'y a pas de page à lui montrer : ${e.raison}.${e.autres.length ? ` ${S.phraseVoientAussi(e)}` : ''}`)}</span></li>`).join('')}</ul>` : '';
  const montres = a.ecrans.length + (a.indirects ?? []).reduce((t, g) => t + g.ecrans.filter((e) => e.html !== undefined).length, 0);
  const nommes = (a.nonMontres?.length ?? 0) + (a.indirects ?? []).reduce((t, g) => t + g.ecrans.filter((e) => e.html === undefined).length, 0);
  const bilan = a.vus ? `<p class="studio-petit" data-bilan-apercu>${echapper(`${qui} voit ${pluriel(a.vus, 'écran touché', 'écrans touchés')} sur ${a.touches} : ${pluriel(montres, 'rendu', 'rendus')}${nommes ? `, ${pluriel(nommes, 'nommé sans page à montrer', 'nommés sans page à montrer')}` : ''}${a.indirects?.length ? ' ; les écrans touchés indirectement se rendent quand on les déplie' : ''}.`)}</p>` : '';
  const caches = a.caches?.length ? `<p class="studio-petit">${echapper(`Écrans touchés que ce persona ne voit pas (droits) : ${S.listeBornee(a.caches, 8)}.`)}</p>` : '';
  const ajoute = etat.personasRevue.includes(a.persona);
  const enPlus = etat.personasRevue.length ? ` · ${etat.personasRevue.length > 1 ? `${etat.personasRevue.length} personas ajoutés` : '1 persona ajouté'} à la page de revue` : '';
  return `<div class="studio-vu-par">${champRecherchePersona(a.personas.length)}<wf-select data-persona label="Vu par" options="${echapper(options)}"></wf-select>${a.horloge ? `<span class="studio-petit">${echapper(`Jeu d'essai au ${S.horlogeEnClair(a.horloge)}`)}</span>` : ''}</div>
<div class="studio-vu-par-revue"><wf-checkbox data-persona-revue label="${echapper(`Montrer aussi ce que voit ${qui} dans la page de revue`)}"${ajoute ? ' checked' : ''}></wf-checkbox><span class="studio-petit" data-personas-revue>${echapper(`La page de revue montre chaque écran touché une fois${enPlus}.`)}</span></div>
${panneauPersonne(a.personne)}
${bilan}
${ecrans || nonMontres || a.indirects?.length ? '' : `<wf-empty title="Ce persona ne voit aucun des écrans touchés" icon="shield">Choisissez un autre persona.</wf-empty>`}
${ecrans}
${nonMontres}
${blocIndirects(a)}
${caches}
<p class="studio-petit">Aperçu rendu par le moteur de référence avec le jeu d'essai, figé : champs, boutons et liens désactivés. Les repères de chaque changement, écran par écran et sans données, sont dans l'onglet « Modèle ».</p>`;
}

// ---- Revue : vues et aperçu des lignes retenues -------------------------------------------------

/** La proposition telle qu'elle se compose : une ligne sans choix compte comme gardée. */
const retenues = () => etatCourant().composees;

/** Vues métier des lignes retenues (proposition en attente) ou figées (proposition décidée). */
export async function lireVues(p) {
  const cle = JSON.stringify([p.id, p.statut, p.statut === 'en attente' ? retenues() : null]);
  const vues = await appeler('GET', `/api/propositions/${p.id}/vues${p.statut === 'en attente' ? `?indices=${retenues().join(',')}` : ''}`).catch(() => null);
  return { cle, vues };
}

/** « Ce que verra l'utilisateur » : calculé à part, après le dessin (le moteur de référence tourne côté serveur). */
export async function chargerApercu() {
  const p = etat.proposition;
  const r = route();
  // Persona de l'adresse (lien partagé, rechargement), s'il n'en a pas été choisi un autre depuis.
  etat.persona ??= personaDeLAdresse();
  const persona = etat.persona ? `persona=${encodeURIComponent(etat.persona)}` : '';
  let cle;
  let adresse;
  if (r.vue === 'relecture') {
    // Relecture d'un brouillon entier : la différence finale entre le projet et la copie de travail.
    // La relecture gardée peut dater d'avant une publication (chargement d'une autre page achevé après le retour à
    // la relecture) : sans brouillon ouvert dans le résumé du projet, pas d'aperçu à demander (sinon un 409).
    if (!etat.relecture?.brouillon || !etat.projet?.brouillon) return;
    cle = JSON.stringify(['brouillon', etat.persona, etat.signatureProjet]);
    adresse = `/api/brouillon/apercu${persona ? `?${persona}` : ''}`;
  } else {
    if (r.vue !== 'revue' || !p || p.statut !== 'en attente') return;
    cle = JSON.stringify([p.id, retenues(), etat.persona, etat.signatureProjet]);
    adresse = `/api/propositions/${p.id}/apercu?indices=${retenues().join(',')}${persona ? `&${persona}` : ''}`;
  }
  if (cle === etat.apercuCle && etat.apercu) return;
  etat.apercuCle = cle;
  let a;
  try {
    a = await appeler('GET', adresse);
  } catch (e) { a = { erreur: e.message }; }
  if (etat.apercuCle !== cle) return; // une décision plus récente a relancé le calcul
  etat.apercu = a;
  if (a.persona) etat.persona = a.persona;
  const zone = document.querySelector('[data-apercu]');
  if (zone) redessinerApercu();
}

/**
 * Scénarios rejoués sur les choix faits, après le dessin. Le serveur dit aussi quelles lignes ne s'appliquent pas sans une
 * ligne écartée : elles s'écartent avec elle, et la page se redessine.
 */
export async function chargerRejeu() {
  const p = etat.proposition;
  if (route().vue !== 'revue' || p?.statut !== 'en attente') return;
  chargerEffets(() => {
    for (const e of document.querySelectorAll('[data-effet]')) {
      const t = phraseEffet({ indice: Number(e.dataset.effet) });
      e.hidden = !t;
      if (t) e.querySelector('span').textContent = t;
    }
    contenuPerime();
  });
  const { voulues } = etatCourant();
  const cle = JSON.stringify([p.id, p.version ?? null, voulues, etat.signatureProjet]);
  if (cle === etat.rejeuCle) return;
  etat.rejeuCle = cle;
  etat.rejeu = null;
  montrerRejeu();
  const r = await appeler('GET', `/api/propositions/${p.id}/scenarios?indices=${voulues.join(',')}`).catch((e) => ({ erreur: e.message }));
  if (etat.rejeuCle !== cle) return; // un choix plus récent a relancé le calcul
  etat.rejeu = r;
  const avant = JSON.stringify(etat.entraines);
  etat.entraines = r.entraines ?? [];
  if (JSON.stringify(etat.entraines) !== avant) { redessinerSurPlace(); planifierDetail(); } else montrerRejeu();
}

/** Redessine l'onglet « Scénarios » et le pied, sans toucher aux lignes. */
function montrerRejeu() {
  const zone = document.querySelector('[data-rejeu-zone]');
  if (zone) zone.innerHTML = zoneRejeu();
  for (const d of document.querySelectorAll('[data-actions-revue]')) d.innerHTML = boutonsRevue();
  contenuPerime();
}

/** Un choix a changé : scénarios, vues et aperçu recalculés pour les lignes retenues (regroupé). */
let minuteurDetail = null;
function planifierDetail() {
  clearTimeout(minuteurDetail);
  minuteurDetail = setTimeout(async () => {
    const p = etat.proposition;
    if (!p || route().vue !== 'revue') return;
    // Une décision part vers le serveur : attendre sa réponse, une proposition acceptée n'a plus de scénarios à rejouer.
    if (etat.occupe) { planifierDetail(); return; }
    chargerRejeu();
    const { cle, vues } = await lireVues(p);
    if (etat.proposition?.id !== p.id) return;
    etat.vues = vues;
    etat.vuesCle = cle;
    contenuPerime();
    remplirOngletModele();
    etat.apercu = null;
    const za = document.querySelector('[data-apercu]');
    if (za) redessinerApercu();
    chargerApercu();
  }, 300);
}

/** Choix sur une ligne (wf-segmented « Garder | Écarter »), et sur les lignes liées par une activation (S.lignesLiees). */
export function decider(indice, choix) {
  etat.decisions[indice] = choix;
  let change = false;
  for (const k of S.lignesLiees(etat.proposition, indice, choix === 'garder')) {
    if (etat.decisions[k] !== choix) { etat.decisions[k] = choix; change = true; }
  }
  if (change) redessinerSurPlace();
  majSelection();
}

/** « Tout garder » : les changements ordinaires encore sans choix, jamais ceux à regarder de près. */
export function garderTout() {
  etat.decisions = S.toutGarder(etat.proposition, etat.decisions);
  redessinerSurPlace();
  majSelection();
  document.querySelector('[data-action="revue-tout-garder"] button')?.focus();
}

/** Mène au choix en cause d'un scénario en échec. */
export function allerALaLigne(indice) {
  const ligne = document.querySelector(`[data-ligne="${indice}"]`);
  ligne?.scrollIntoView({ block: 'center' });
  ligne?.focus({ preventScroll: true });
}

/** Redessine la page sans perdre le défilement (page et colonne des lignes). */
function redessinerSurPlace() {
  const corps = document.querySelector('.studio-revue-corps')?.scrollTop ?? 0;
  const fenetre = window.scrollY;
  dessiner();
  const nouveau = document.querySelector('.studio-revue-corps');
  if (nouveau) nouveau.scrollTop = corps;
  window.scrollTo(0, fenetre);
}
