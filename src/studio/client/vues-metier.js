// Studio, client : vues métier d'une proposition (entités, cycles de vie, écrans, droits), avant et après, calculées
// par le serveur (src/studio/vues.js, vues-ecrans.js, vues-droits.js).
import { cellule, echapper, elementListe, flux } from './commun.js';
import { etat, route } from './etat.js';
import { legendeConditions } from './modele.js';

// ---- Vues métier d'une proposition --------------------------------------------------------------

const MARQUES = {
  ajout: { variant: 'success', texte: 'Ajouté' },
  modification: { variant: 'warning', texte: 'Modifié' },
  suppression: { variant: 'error', texte: 'Supprimé' },
  renommage: { variant: 'info', texte: 'Renommé' },
};
const badgeMarque = (m) => (m ? `<wf-badge variant="${MARQUES[m].variant}">${MARQUES[m].texte}</wf-badge>` : '');

function ficheEntite(e) {
  const membres = [...e.attributs.map((a) => ({ ...a, sorte: 'attribut' })), ...e.relations.map((a) => ({ ...a, sorte: 'relation' }))];
  // Le nom technique reste dans le sous-titre ; une entité renommée dit son nom d'avant.
  const titre = e.label;
  const technique = e.ancien ? `${e.module}:${e.ancien} → ${e.module}:${e.entite}` : `${e.module}:${e.entite}`;
  const nature = e.nature && e.nature !== 'modification' ? ` ${badgeMarque(e.nature)}` : '';
  const lignes = membres.map((a) => `    ${cellule(a.label ?? a.nom)} <span class="studio-petit">${cellule(a.nom)}</span> | ${cellule(a.type)} | ${a.obligatoire ? 'oui' : '—'} | ${badgeMarque(a.marque) || '—'}${a.details?.length ? ` <span class="studio-petit">${cellule(a.details.join(' ; '))}</span>` : ''}`);
  return `<wf-card title="${echapper(titre)}" subtitle="${echapper([e.ancien ? `renommée : ${technique}` : technique, e.referenceList && 'liste de référence', e.affichageLabel && `affichage : ${e.affichageLabel}`].filter(Boolean).join(' · '))}">
  ${nature ? `<div slot="actions">${nature}</div>` : ''}
  <wf-table columns="Champ|Type|Obligatoire|Changement" empty="Aucun champ">
${lignes.join('\n')}
  </wf-table>
  ${e.proprietes?.length ? `<p class="studio-petit">Entité : ${echapper(e.proprietes.join(' ; '))}</p>` : ''}
</wf-card>`;
}

function diagrammeWorkflow(w) {
  const hauteur = Math.min(320, 130 + 22 * Math.max(w.transitions.length, 2));
  const changees = w.transitions.filter((t) => t.marque);
  return `<wf-card title="${echapper(`Cycle de vie : ${w.label}`)}" subtitle="${echapper(`${w.module} · ${w.fonctionnalite}`)}">
  <wf-heading level="3" title="Après le changement"></wf-heading>
  ${w.apres ? flux(w.apres, hauteur) : '<p class="studio-petit">Cycle de vie retiré.</p>'}
  <wf-heading level="3" title="Avant"></wf-heading>
  ${w.avant ? flux(w.avant, hauteur) : '<p class="studio-petit">Pas de cycle de vie avant ce changement.</p>'}
  ${changees.length ? `<ul class="studio-resumes">${changees.map((t) => `<li>${badgeMarque(t.marque)} ${echapper(t.label ?? t.id)} : ${echapper(`${(t.deLibelles ?? [].concat(t.de)).join(', ')} → ${t.versLibelle ?? t.vers}`)}${t.details?.length ? ` <span class="studio-petit">(${echapper(t.details.join(' ; '))})</span>` : ''}</li>`).join('')}</ul>` : ''}
  ${w.etatsAjoutes?.length ? `<p class="studio-petit">États ajoutés : ${echapper(w.etatsAjoutes.join(', '))}</p>` : ''}
  ${w.etatsRetires?.length ? `<p class="studio-petit">États retirés : ${echapper(w.etatsRetires.join(', '))}</p>` : ''}
  ${w.autres?.length ? `<p class="studio-petit">${echapper(w.autres.join(' ; '))}</p>` : ''}
</wf-card>`;
}

// Écrans : le rendu wf (HTML) est calculé et échappé par la plateforme (src/studio/vues-ecrans.js).
const MARQUES_ECRAN = {
  ajout: { variant: 'success', texte: 'Ajouté' }, modification: { variant: 'warning', texte: 'Modifié' },
  suppression: { variant: 'error', texte: 'Retiré' }, deplacement: { variant: 'info', texte: 'Déplacé' },
};
/** Texte d'une ligne de wf-specs (« Titre | Détail ») : HTML échappé, « | » protégé, sur une ligne. */
const texteSpec = (v) => echapper(String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim()).replace(/\|/g, '\\|');

function carteEcran(e) {
  const versions = e.avant && e.apres
    ? `<wf-states label="Version" data-versions-ecran>
    <wf-state label="Après le changement" active><div inert aria-hidden="true">${e.apres}</div></wf-state>
    <wf-state label="Avant"><div inert aria-hidden="true">${e.avant}</div></wf-state>
  </wf-states>`
    : `<p class="studio-petit">${e.nature === 'ajout' ? 'Nouvel écran :' : 'Écran retiré ; tel qu\'il était :'}</p><div inert aria-hidden="true">${e.apres ?? e.avant ?? ''}</div>`;
  const specs = e.composants.length
    ? `<wf-specs title="Ce qui change dans l'écran">\n${e.composants.map((c) => `<wf-badge variant="${MARQUES_ECRAN[c.nature]?.variant ?? 'neutral'}">${texteSpec(MARQUES_ECRAN[c.nature]?.texte ?? c.nature)}</wf-badge> | ${texteSpec(c.resume)}`).join('\n')}\n</wf-specs>`
    : '';
  return `<wf-card title="${echapper(`Écran : ${e.titre}`)}" subtitle="${echapper(`${e.module} · ${e.fonctionnaliteLabel ?? e.fonctionnalite}`)}" data-vue-ecran="${echapper(e.ecran)}">
  ${e.nature !== 'modification' ? `<div slot="actions">${badgeMarque(e.nature)}</div>` : ''}
  ${versions}
  ${legendeConditions(e.conditions)}
  ${specs}
  ${e.proprietes?.length ? `<p class="studio-petit">${echapper(e.proprietes.join(' ; '))}</p>` : ''}
</wf-card>`;
}

// Droits : matrice rôles × fonctionnalités et rôles × entité, cases changées marquées (src/studio/vues-droits.js).
const BADGES_ROLE = { ajout: 'Rôle ajouté', suppression: 'Rôle retiré', modification: 'Rôle renommé' };
/** Rôle d'une ligne ; badge pour un rôle ajouté ou retiré (et renommé dans la matrice). */
const caseRole = (l, { renomme = false } = {}) => {
  const m = l.marque === 'modification' && !renomme ? null : l.marque;
  return `${cellule(l.label)}${m ? ` <wf-badge variant="${MARQUES[m].variant}">${BADGES_ROLE[m]}</wf-badge>` : ''}`;
};
const COLONNES_DROITS = [['acces', 'Accès'], ['operations', 'Opérations'], ['filtre', 'Données visibles'], ['masques', 'Attributs masqués'], ['exceptions', 'Autres exceptions']];
/** Colonnes d'une table d'accès : « Lit les modifications » en plus pour un objet suivi (docs/conception-journal-probant.md, J6). */
export const colonnesDroits = (suivie) => (suivie ? [COLONNES_DROITS[0], ['modifications', 'Lit les modifications'], ...COLONNES_DROITS.slice(1)] : COLONNES_DROITS);

/**
 * Cloisonnement (docs/conception-cloisonnement.md, section 9) : badge « réservé à … » du rôle et case « Portée »,
 * présents seulement quand un rôle du module porte une portée ou une condition de rattachement (m.avecPortee).
 */
export const badgeReserve = (l) => {
  const r = l.reserve;
  if (!r || (!r.apres && !r.avant)) return '';
  if (!r.apres) return ` <wf-badge variant="error">${cellule(`plus ${r.avant}`)}</wf-badge>`;
  return ` <wf-badge variant="${r.marque ? 'warning' : 'info'}"${r.cle ? ` title="${echapper(`clé de la structure dans le modèle : ${r.cle}`)}"` : ''}>${cellule(r.apres)}</wf-badge>`;
};
export const casePortee = (l) => {
  const p = l.portee;
  if (!p.marque) return cellule(p.apres ?? p.avant ?? '—');
  return `<span class="studio-case-changee"><strong>${cellule(p.apres ?? 'aucune')}</strong> <wf-badge variant="warning">modifié</wf-badge> <span class="studio-petit">avant : ${cellule(p.avant ?? 'aucune')}</span></span>`;
};

/** Paramètres qu'un rôle peut modifier (docs/conception-studio-echelle.md, section 7), présents si m.avecParametres. */
export const caseParametres = (l) => {
  const p = l.parametres;
  if (!p?.marque) return cellule(p?.apres ?? p?.avant ?? '—');
  return `<span class="studio-case-changee"><strong>${cellule(p.apres ?? 'aucun')}</strong> <wf-badge variant="warning">modifié</wf-badge> <span class="studio-petit">avant : ${cellule(p.avant ?? 'aucun')}</span></span>`;
};

/** Reprises qu'un rôle peut lancer (docs/conception-reprise.md, étape 5), présentes si m.avecReprises. */
export const caseReprises = (l) => {
  const p = l.reprises;
  if (!p?.marque) return cellule(p?.apres ?? p?.avant ?? '—');
  return `<span class="studio-case-changee"><strong>${cellule(p.apres ?? 'aucune')}</strong> <wf-badge variant="warning">modifié</wf-badge> <span class="studio-petit">avant : ${cellule(p.avant ?? 'aucune')}</span></span>`;
};

/** Rôle qui nomme un remplaçant pour un approbateur absent (docs/conception-remplacements.md, D5), si m.avecRemplacements. */
export const caseRemplacements = (l) => {
  const p = l.remplacements;
  if (!p?.marque) return cellule(p?.apres ?? p?.avant ?? '—');
  return `<span class="studio-case-changee"><strong>${cellule(p.apres ?? 'Non')}</strong> <wf-badge variant="warning">modifié</wf-badge></span>`;
};

function matriceFonctionnalites(m) {
  const colonnes = ['Rôle', ...(m.avecPortee ? ['Portée'] : []), ...(m.avecParametres ? ['Paramètres'] : []), ...(m.avecReprises ? ['Reprises'] : []), ...(m.avecRemplacements ? ['Remplacements'] : []), ...m.colonnes.map((c) => `${c.label}${c.marque === 'ajout' ? ' (nouvelle)' : c.marque === 'suppression' ? ' (retirée)' : ''}`)];
  const lignes = m.lignes.map((l) => `    ${caseRole(l, { renomme: true })}${m.avecPortee ? `${badgeReserve(l)} | ${casePortee(l)}` : ''}${m.avecParametres ? ` | ${caseParametres(l)}` : ''}${m.avecReprises ? ` | ${caseReprises(l)}` : ''}${m.avecRemplacements ? ` | ${caseRemplacements(l)}` : ''} | ${l.cases.map((c) => (c.marque
      ? `<span class="studio-case-changee"><strong>${c.apres ? 'Oui' : 'Non'}</strong> <wf-badge variant="${c.marque === 'accorde' ? 'success' : 'error'}">${c.marque === 'accorde' ? 'accordé' : 'retiré'}</wf-badge></span>`
      : (c.apres ? 'Oui' : '—'))).join(' | ')}`);
  return `<wf-heading level="3" title="Rôles et fonctionnalités" subtitle="Qui accède à quoi"></wf-heading>
  <wf-table columns="${echapper(colonnes.map(elementListe).join('|'))}" data-matrice-fonctionnalites>
${lignes.join('\n')}
  </wf-table>`;
}

function tableDroitsEntite(e) {
  const lignes = e.lignes.map((l) => `    ${caseRole(l)} | ${colonnesDroits(e.suivie).map(([k]) => {
      if (!l.apres) return `<span class="studio-annulee">${cellule(l.avant?.[k])}</span>`;
      if (!l.changees.includes(k)) return cellule(l.apres[k]);
      return `<span class="studio-case-changee"><strong>${cellule(l.apres[k])}</strong> <wf-badge variant="warning">modifié</wf-badge> <span class="studio-petit">avant : ${cellule(l.avant?.[k] ?? 'aucun droit')}</span></span>`;
    }).join(' | ')}`);
  return `<wf-heading level="3" title="${echapper(`Droits sur ${e.label}`)}" subtitle="${echapper(`${e.module}:${e.entite} · par rôle, après le changement ; l'état d'avant est rappelé dans les cases changées`)}"></wf-heading>
  <wf-table columns="${echapper(['Rôle', ...colonnesDroits(e.suivie).map(([, t]) => t)].join('|'))}" data-droits-entite="${echapper(e.entite)}">
${lignes.join('\n')}
  </wf-table>`;
}

function carteDroits(d) {
  return `<wf-card title="${echapper(`Droits : ${d.label}`)}" subtitle="${echapper(`module ${d.module}`)}" data-vue-droits="${echapper(d.module)}">
  ${d.fonctionnalites ? matriceFonctionnalites(d.fonctionnalites) : ''}
  ${d.entites.map(tableDroitsEntite).join('\n')}
</wf-card>`;
}

export function sectionVuesMetier() {
  const v = etat.vues;
  if (!v) return '<p class="studio-petit">Calcul des vues du modèle…</p>';
  if (v.indisponible) return `<wf-alert variant="info" title="Vues métier indisponibles">${echapper(v.indisponible)}</wf-alert>`;
  const ecrans = v.ecrans ?? [];
  const droits = v.droits ?? [];
  if (!v.entites.length && !v.workflows.length && !ecrans.length && !droits.length) return `<wf-empty title="Rien à montrer" icon="info">${route().vue === 'relecture' ? 'Le brouillon ne touche' : 'Les lignes retenues ne touchent'} ni entité, ni cycle de vie, ni écran, ni droit.</wf-empty>`;
  return `<div class="studio-vues" data-vues-metier>
<p class="studio-petit">Entités, cycles de vie, écrans et droits touchés, avant et après${v.sur ? ' (recalculés sur l\'état courant)' : ''}. Calculés par le studio à partir du modèle${route().vue === 'relecture' ? ', sur la différence entre le projet et le brouillon' : ' ; seul le « pourquoi » de chaque ligne vient de l\'assistant'}.</p>
${v.entites.map(ficheEntite).join('\n')}
${v.workflows.map(diagrammeWorkflow).join('\n')}
${v.workflows.length ? `<p class="studio-petit" data-legende-diagrammes>${LEGENDE_DIAGRAMMES_CHANGEMENT}</p>` : ''}
${ecrans.map(carteEcran).join('\n')}
${ecrans.some((e) => e.composants.length) ? '<p class="studio-petit">Légende des écrans : rendus tels qu\'écrits, sans données (rangées fictives) ; pastilles numérotées <span class="studio-legende studio-marque-ajout">ajouté</span> <span class="studio-legende studio-marque-modification">modifié</span> <span class="studio-legende studio-marque-deplacement">déplacé</span> <span class="studio-legende studio-marque-suppression">retiré (version « Avant »)</span>.</p>' : ''}
${droits.map(carteDroits).join('\n')}
</div>`;
}
const LEGENDE_DIAGRAMMES_CHANGEMENT = 'Légende des diagrammes : contour pointillé = état nouveau, contour épais sur fond teinté = état touché par le changement, double contour = état final ; flèche épaisse = transition modifiée, flèche pointillée = transition ajoutée.';
