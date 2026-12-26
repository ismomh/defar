// Studio, client : saisie directe de l'analyste (docs/conception-edition-directe.md, décisions 3, 6, 9 et 16, sections
// 5, 6 et 9). Composants du système de design « Atelier » composés de wf 0.11.1 (docs/design/systeme-atelier/,
// Champ, Formulaire de fiche, Menu d'actions, Confirmation) et leur envoi : chaque champ simple s'enregistre à sa
// sortie (événement « change »), une saisie composée par le bouton de son formulaire ; l'opération typée est construite
// ici à partir des champs, jamais montrée. Une saisie part avec l'empreinte de la fiche qu'elle garde (If-Match) ; la
// page se redessine depuis la réponse et ne relit l'index que pour le module touché (décision 16), sans redessiner
// sous un champ qui a le focus (garde saisieEnCours). Les saisies d'une page partent l'une après l'autre.
import { adresseDe } from '../adresses.js';
import { ecrireSaisie } from './api.js';
import { echapper, elementFil, pluriel } from './commun.js';
import { charger, contenuPerime, dessiner } from './dessin.js';
import { garderSaisie, raisonLecture } from './contexte.js';
import { etat, lectureWeb, racine } from './etat.js';
import { saisieEnCours } from './flux.js';
import { cleFiche, ficheDe } from './modele.js';
import { contrainteDesValeurs } from './surfaces-objets.js';

// ---- Garde pendant une conversation (décision 9) ---------------------------------------------------------------

/**
 * Les surfaces passent en lecture tant qu'une conversation de l'assistant en mode Proposer est en cours ; dans le Studio
 * Web, aussi pour un lecteur et tant qu'une autre personne a la main.
 */
export const enLecture = () => Boolean(lectureWeb()) || etat.conversation?.statut === 'en cours' && etat.conversation?.mode !== 'discuter';
export const TEXTE_GARDE = 'L\'assistant prépare des changements : vos saisies reprendront à la fin';
/** Bandeau de la garde, avec « Arrêter » (la conversation en cours), ou rien. */
export function bandeauGarde() {
  if (lectureWeb()) return raisonLecture();
  if (!enLecture()) return '';
  return `<wf-alert variant="info" title="${echapper(TEXTE_GARDE)}" data-garde-saisie>Les champs de cette fiche sont en lecture.<div class="studio-actions"><wf-button icon="x" data-action="conv-arreter">Arrêter</wf-button></div></wf-alert>`;
}

// ---- Composant « Champ » -----------------------------------------------------------------------------------------

const attr = (v) => echapper(JSON.stringify(v));
/** Au-delà de vingt choix, une liste déroulante reçoit un champ de recherche qui la filtre (section 6). */
export const SEUIL_RECHERCHE = 20;

/**
 * Fragment HTML posé dans une case de wf-table, sur une ligne : le séparateur de cellule est échappé dans le texte
 * seulement (wf-table ne coupe pas dans une balise, et n'y retire pas l'échappement : une liste d'options en garderait).
 */
export const enCellule = (html) => html.replace(/\n/g, ' ').replace(/<[^>]*>|\|/g, (m) => (m === '|' ? '\\|' : m));

/**
 * Champs de date et d'heure du navigateur (calendrier, clavier numérique au téléphone). Une valeur déjà écrite que ce
 * champ ne sait pas montrer (secondes, fuseau) reste dans un champ de texte, pour ne pas la perdre.
 */
const NATIFS = {
  date: { type: 'date', forme: /^\d{4}-\d{2}-\d{2}$/ },
  heure: { type: 'time', forme: /^\d{2}:\d{2}$/ },
  dateHeure: { type: 'datetime-local', forme: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/ },
};

/**
 * Champ d'une fiche (composant « Champ ») : un wf-input, wf-select ou wf-checkbox avec son libellé métier.
 * - type : texte, zone (plusieurs lignes), nombre, case, choix ;
 * - cle : clé stable du champ dans la page (focus rendu après un redessin, message d'erreur) ;
 * - saisie : { element, op } : enregistré à sa sortie ; `op` porte "$" à la place de la valeur saisie ;
 *   nom : champ d'un formulaire (enregistré par le bouton du formulaire), sans saisie propre ;
 * - options : [{ valeur, libelle }] pour un choix ; placeholder : option vide (valeur null) ;
 * - requis, motif (expression régulière) et messageMotif : contrôles locaux, rien n'est envoyé s'ils échouent ;
 * - defaut : pour une case, la valeur par défaut (la case remise au défaut envoie null : retour au défaut) ;
 * - vide : « null » (un champ vidé retire la propriété) ou « refus » (un champ vidé est refusé) ;
 * - recharger : champ d'un formulaire dont la valeur change les autres champs (sorte d'une règle, objet…) : à son
 *   changement, les valeurs du formulaire sont gardées (etat.valeursPanneau) et le formulaire est redessiné.
 */
export function champ({ cle, type = 'texte', label, valeur, aide, requis = false, motif, messageMotif, options = [], placeholder, saisie, nom, defaut, vide = 'null', lecture = enLecture(), erreur, cache = false, recharger = false }) {
  const donnees = [
    `data-cle-champ="${echapper(cle)}"`,
    `data-type-champ="${type}"`,
    saisie ? `data-saisie="${attr(saisie)}"` : '',
    nom ? `data-nom="${echapper(nom)}"` : '',
    requis ? 'data-requis' : '',
    motif ? `data-motif="${echapper(motif)}"` : '',
    messageMotif ? `data-message-motif="${echapper(messageMotif)}"` : '',
    defaut !== undefined ? `data-defaut="${attr(defaut)}"` : '',
    `data-vide="${vide}"`,
    recharger ? 'data-recharger' : '',
  ].filter(Boolean).join(' ');
  const erreurAttr = erreur ? ` error="${echapper(erreur)}"` : '';
  const aideAttr = aide ? ` hint="${echapper(aide)}"` : '';
  if (type === 'case') {
    // `cache` : case d'une cellule de matrice, nommée pour le lecteur d'écran seulement (« Rôle : fonctionnalité »).
    if (cache) return `<wf-checkbox class="studio-champ studio-case-matrice" ${donnees}${valeur ? ' checked' : ''}${lecture ? ' disabled' : ''}><span class="wf-sr">${echapper(label)}</span></wf-checkbox>`;
    return `<wf-checkbox class="studio-champ" ${donnees} label="${echapper(label)}"${valeur ? ' checked' : ''}${lecture ? ' disabled' : ''}${aide ? ` hint="${echapper(aide)}"` : ''}></wf-checkbox>`;
  }
  if (type === 'choix') {
    const liste = options.map((o) => `${o.valeur === valeur ? '*' : ''}${elementFil(o.libelle)}`).join('|');
    const recherche = options.length > SEUIL_RECHERCHE && !lecture
      ? `<wf-input type="search" class="studio-chercher-choix" data-chercher-choix="${echapper(cle)}" label="${echapper(`Chercher dans « ${label} »`)}" placeholder="Filtrer les ${options.length} choix"></wf-input>`
      : '';
    // `cache` : liste d'une cellule de table, son libellé gardé pour le lecteur d'écran seulement.
    return `${recherche}<wf-select class="studio-champ${cache ? ' studio-champ-cache' : ''}" ${donnees} data-valeurs="${attr([...(placeholder ? [null] : []), ...options.map((o) => o.valeur)])}" label="${echapper(label)}" options="${echapper(liste)}"${placeholder ? ` placeholder="${echapper(placeholder)}"` : ''}${requis ? ' required' : ''}${lecture ? ' readonly' : ''}${aideAttr}${erreurAttr}></wf-select>`;
  }
  const valeurTexte = valeur === null || valeur === undefined ? '' : String(valeur);
  const natif = NATIFS[type];
  const typeInput = type === 'nombre' ? ' type="number"' : natif && (!valeurTexte || natif.forme.test(valeurTexte)) ? ` type="${natif.type}"` : '';
  const lignes = type === 'zone' ? ' rows="3"' : '';
  return `<wf-input class="studio-champ" ${donnees} label="${echapper(label)}" value="${echapper(valeurTexte)}"${typeInput}${lignes}${requis ? ' required' : ''}${lecture ? ' readonly' : ''}${aideAttr}${erreurAttr}></wf-input>`;
}

/** Valeur lue d'un champ (hôte wf-*) : { valeur } ou { erreur } (contrôle local). */
export function lireChamp(hote) {
  const type = hote.dataset.typeChamp;
  if (type === 'case') {
    const coche = Boolean(hote.querySelector('input')?.checked);
    const defaut = hote.dataset.defaut !== undefined ? JSON.parse(hote.dataset.defaut) : undefined;
    return { valeur: defaut !== undefined && coche === defaut ? null : coche };
  }
  if (type === 'choix') {
    const select = hote.querySelector('select');
    const valeurs = JSON.parse(hote.dataset.valeurs ?? '[]');
    const v = select ? valeurs[select.selectedIndex] ?? null : null;
    if (v === null && hote.hasAttribute('data-requis')) return { erreur: 'Choisissez une valeur.' };
    return { valeur: v };
  }
  const controle = hote.querySelector('input, textarea');
  const brut = (controle?.value ?? '').trim();
  if (!brut) {
    if (NATIFS[type] && controle?.validity?.badInput) return { erreur: 'La saisie est incomplète.' };
    if (hote.hasAttribute('data-requis') || hote.dataset.vide === 'refus') return { erreur: 'Ce champ est obligatoire.' };
    return { valeur: null };
  }
  if (type === 'nombre') {
    const n = Number(brut.replace(',', '.'));
    if (!Number.isFinite(n)) return { erreur: 'Saisissez un nombre.' };
    return { valeur: n };
  }
  if (hote.dataset.motif && !new RegExp(hote.dataset.motif).test(brut)) return { erreur: hote.dataset.messageMotif ?? 'Forme incorrecte.' };
  return { valeur: brut };
}

/**
 * Message sous un champ (contrôle local, refus du serveur) : wf redessine le champ avec son attribut `error` ; la
 * valeur saisie est gardée (attribut `value`), et le message est relié au champ (aria-invalid, aria-describedby).
 */
export function marquerChamp(hote, message) {
  if (!hote?.isConnected) return;
  const type = hote.dataset.typeChamp;
  if (type === 'texte' || type === 'zone' || type === 'nombre' || NATIFS[type]) {
    const valeur = hote.querySelector('input, textarea')?.value;
    if (valeur !== undefined) hote.setAttribute('value', valeur);
  }
  if (message) hote.setAttribute('error', message); else hote.removeAttribute('error');
  const controle = hote.querySelector('input, textarea, select');
  const msg = hote.querySelector('.wf-msg-error');
  if (controle && msg && message) {
    msg.id ||= `erreur-${Math.random().toString(36).slice(2, 10)}`;
    controle.setAttribute('aria-invalid', 'true');
    controle.setAttribute('aria-describedby', msg.id);
  } else controle?.removeAttribute('aria-invalid');
}

/** Filtre les choix d'une liste déroulante longue d'après le champ de recherche posé au-dessus (sur place). */
export function filtrerChoix(recherche, texte) {
  const cle = recherche.dataset.chercherChoix;
  const hote = racine.querySelector(`[data-cle-champ="${CSS.escape(cle)}"]`);
  const select = hote?.querySelector('select');
  if (!select) return;
  const f = String(texte ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  for (const o of select.options) {
    if (!o.value && o.index === 0 && hote.hasAttribute('placeholder')) continue;
    o.hidden = Boolean(f) && !o.textContent.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(f) && !o.selected;
  }
}

// ---- Composants « Formulaire de fiche », « Menu d'actions », « Confirmation » ------------------------------------

/**
 * Valeur gardée d'un champ d'un formulaire redessiné après le changement d'un champ « recharger » (etat.valeursPanneau),
 * ou `defaut`. Les valeurs ne valent que pour le formulaire `id`.
 */
export function valeurDuPanneau(id, nom, defaut = undefined) {
  const v = etat.valeursPanneau;
  return v?.id === id && Object.hasOwn(v.valeurs, nom) ? v.valeurs[nom] : defaut;
}

/**
 * Choix de règles nommées : « Règle : libellé » ; deux règles de même libellé sont distinguées par leur nom
 * (relecture de l'étape 9 du chantier 13, remarque 3).
 */
export function optionsDeRegles(regles, valeur = (r) => ({ rule: r.nom })) {
  const compte = new Map();
  for (const r of regles) compte.set(r.label, (compte.get(r.label) ?? 0) + 1);
  return regles.map((r) => ({ valeur: valeur(r), libelle: `Règle : ${r.label}${compte.get(r.label) > 1 ? ` (${r.nom})` : ''}` }));
}

/** Garde les valeurs d'un formulaire (sans contrôle) et le redessine : un champ « recharger » a changé. */
export function rechargerFormulaire(hote) {
  const conteneur = hote.closest('[data-formulaire]');
  if (!conteneur) return;
  const valeurs = {};
  for (const h of conteneur.querySelectorAll('[data-nom]')) {
    const lu = lireChamp(h);
    if (!lu.erreur) valeurs[h.dataset.nom] = lu.valeur;
    else if (h.dataset.typeChamp !== 'choix') valeurs[h.dataset.nom] = h.querySelector('input, textarea')?.value ?? null;
  }
  etat.valeursPanneau = { id: conteneur.dataset.formulaire, valeurs };
  const cle = hote.dataset.cleChamp;
  dessiner();
  racine.querySelector(`[data-cle-champ="${CSS.escape(cle)}"] :is(select, input, textarea)`)?.focus();
}

/**
 * Valeurs dérivées d'un formulaire par une surface (étape 8) : chaque fonction reçoit les valeurs lues, l'élément de
 * la fiche et le `contexte` du formulaire (ce que la surface sait sans champ : usage et objet d'une règle), et rend les
 * valeurs à ajouter (ex. la définition d'une règle construite par sa sorte et ses paramètres), ou { erreurDerivee }.
 */
export const derivations = [];

/**
 * Formulaire de fiche : une saisie composée (ajouter un attribut, créer un objet…), enregistrée par son bouton. Ses
 * champs portent `nom` ; le bouton porte l'opération, où « $nom » est remplacé par la valeur du champ de ce nom.
 * `id` : clé du formulaire (panneau ouvert par le menu d'actions, etat.panneau).
 */
export function formulaire({ id, titre, champs, element, op, bouton = 'Enregistrer', aide, suite, suiteSi, imbrique = false, rester = false, contexte, niveau = 4 }) {
  return `<div class="studio-formulaire" role="group" aria-labelledby="titre-${echapper(id)}" data-formulaire="${echapper(id)}">
  <h${niveau} id="titre-${echapper(id)}">${echapper(titre)}</h${niveau}>
  ${aide ? `<p class="studio-petit">${echapper(aide)}</p>` : ''}
  <div class="studio-formulaire-champs">${champs.join('\n')}</div>
  <p class="studio-petit studio-formulaire-statut" role="status" data-statut-formulaire></p>
  <div class="studio-actions">
    <wf-button primary icon="check" data-action="formulaire-enregistrer" data-formulaire-cible="${echapper(id)}" data-saisie="${attr({ element, op, ...(suite ? { suite } : {}), ...(suiteSi ? { suiteSi } : {}), ...(imbrique ? { imbrique } : {}), ...(rester ? { rester } : {}), ...(contexte ? { contexte } : {}) })}"${enLecture() ? ' disabled' : ''}>${echapper(bouton)}</wf-button>
    <wf-button ghost icon="x" data-action="${imbrique ? 'regle-fermer' : 'panneau-fermer'}">Annuler</wf-button>
  </div>
</div>`;
}

/**
 * Menu d'actions d'une fiche ou d'une ligne : un bouton qui déplie la liste des gestes (<details> : clavier et lecteur
 * d'écran sans script). Le bouton porte le nom accessible « Actions sur « … » » ; chaque geste est un bouton du studio
 * (data-action). wf-dropdown n'est pas employé : ses entrées sont des liens sans adresse, hors de l'ordre du clavier.
 * actions : [{ action, libelle, icone, danger?, donnees? (attributs data-*) }].
 */
export function menuActions({ cle, sujet, actions }) {
  if (!actions.length) return '';
  const items = actions.map((a) => `<li><button type="button" class="studio-menu-geste${a.danger ? ' est-danger' : ''}" data-action="${echapper(a.action)}" data-menu="${echapper(cle)}"${Object.entries(a.donnees ?? {}).map(([k, v]) => ` data-${k}="${echapper(v)}"`).join('')}${enLecture() ? ' disabled' : ''}><wf-icon name="${a.icone}"></wf-icon><span>${echapper(a.libelle)}</span></button></li>`).join('');
  return `<details class="studio-menu-actions" data-menu-actions="${echapper(cle)}"><summary class="studio-menu-bouton" aria-label="${echapper(`Actions sur « ${sujet} »`)}"><wf-icon name="more"></wf-icon><span>Actions</span></summary><ul class="studio-menu-liste" aria-label="${echapper(`Actions sur « ${sujet} »`)}">${items}</ul></details>`;
}

/**
 * Confirmation d'une suppression ou d'un renommage (décision 6), dessinée dans la fiche à la place du geste : ce qui
 * cite l'élément, chiffré (« Utilisé par 4 écrans et 2 règles »), les anomalies que la saisie laisserait et celles
 * qu'aucune surface ne saura corriger. Rien n'est écrit avant « Supprimer » (ou « Renommer »).
 */
export function confirmation(cle) {
  const c = etat.confirmation;
  if (!c || c.cle !== cle) return '';
  const b = c.bilan ?? {};
  const erreurs = (b.introduites ?? []).filter((a) => a.gravite === 'erreur').length;
  const lignes = [
    c.note ? `<li data-confirmation-note>${echapper(c.note)}</li>` : '',
    b.utilisePar && !c.sansUtilise ? `<li data-confirmation-utilise>${echapper(b.utilisePar.texte)}</li>` : '',
    erreurs ? `<li>${echapper(`${pluriel(erreurs, 'référence restera', 'références resteront')} à corriger : ${erreurs > 1 ? 'elles deviendront des anomalies' : 'elle deviendra une anomalie'} du brouillon`)}</li>` : '',
    b.horsSurfaces ? `<li data-confirmation-hors>${echapper(`${b.horsSurfaces.texte}.`)}</li>` : '',
    ...(b.resumes ?? []).slice(0, 4).map((r) => `<li class="studio-petit">${echapper(r)}</li>`),
  ].filter(Boolean).join('');
  const refus = c.refus ? `<wf-alert variant="warning" title="Impossible">${echapper(c.refus)}</wf-alert>` : '';
  return `<div class="studio-confirmation" role="alertdialog" aria-modal="false" aria-labelledby="confirmation-titre" aria-describedby="confirmation-texte" data-confirmation="${echapper(cle)}">
  <h4 id="confirmation-titre">${echapper(c.titre)}</h4>
  ${refus}
  ${lignes ? `<ul id="confirmation-texte" class="studio-confirmation-texte">${lignes}</ul>` : `<p id="confirmation-texte" class="studio-petit">${c.refus ? '' : 'Rien d\'autre ne change.'}</p>`}
  <div class="studio-actions">
    ${c.refus ? '' : `<wf-button danger icon="${c.icone ?? 'trash'}" data-action="confirmation-valider">${echapper(c.verbe ?? 'Supprimer')}</wf-button>`}
    <wf-button ghost icon="x" data-action="confirmation-annuler">Annuler</wf-button>
  </div>
</div>`;
}

/** Ligne d'état d'une fiche (aria-live) : ce que la dernière saisie a écrit, ses anomalies, ou son refus. */
export function statutSaisie(cle) {
  // Ligne d'état portée par une navigation (après une suppression ou une création) : la première ligne d'état que la
  // nouvelle page dessine la prend (relecture de l'étape 9, remarques 4 et 10).
  if (etat.statutSaisie?.porte && etat.statutSaisie.cle == null) etat.statutSaisie.cle = cle;
  const s = etat.statutSaisie?.cle === cle ? etat.statutSaisie : null;
  const liens = (s?.liens ?? []).map((l) => `<a href="${echapper(l.href)}">${echapper(l.texte)}</a>`).join(' · ');
  const reappliquer = s?.reappliquer && !enLecture() ? ` <wf-button ghost icon="edit" data-action="saisie-reappliquer">Réappliquer sur la fiche à jour</wf-button>` : '';
  return `<div class="studio-statut-saisie${s ? ` est-${s.variant}` : ''}" role="status" aria-live="polite" data-statut-saisie>${s ? `${echapper(s.texte)}${liens ? ` <span class="studio-petit">${liens}</span>` : ''}${reappliquer}` : ''}</div>`;
}

// ---- Envoi ------------------------------------------------------------------------------------------------------

/**
 * Constructeurs d'opérations (chantier 13, étape 7) : une saisie dont l'opération dépend de l'état de la fiche au
 * moment où elle part (liste complète des rôles d'une transition, libellé attendu d'une étape d'approbation) porte
 * `construire` (nom d'un constructeur) et `args` ; l'opération est construite dans la file, sur la fiche que la page
 * tient alors (celle que la saisie précédente a rendue), et non sur la fiche du dernier dessin, qui peut avoir pris du
 * retard sous un champ qui garde le focus. Un constructeur rend l'opération, ou { erreur } (contrôle local).
 * Signature : (fiche, args, valeur) → opération | { erreur }.
 */
export const constructeurs = {};

/** Remplace "$" (valeur d'un champ) ou "$nom" (champ d'un formulaire) dans l'opération, en profondeur. */
export function remplir(modele, valeurs) {
  if (typeof modele === 'string' && modele.startsWith('$')) {
    const cle = modele.slice(1) || '';
    return Object.hasOwn(valeurs, cle) ? valeurs[cle] : modele;
  }
  if (Array.isArray(modele)) return modele.map((x) => remplir(x, valeurs));
  if (modele && typeof modele === 'object') {
    const sortie = {};
    for (const [k, v] of Object.entries(modele)) {
      // « ...$nom » : la valeur (un objet) est étalée à cette place (type d'un attribut : { type, enum }).
      if (k.startsWith('...$')) { Object.assign(sortie, valeurs[k.slice(4)] ?? {}); continue; }
      // « $nom » en clé : la clé est la valeur du champ (premier attribut d'une entité créée).
      const cle = k.startsWith('$') && typeof valeurs[k.slice(1)] === 'string' ? valeurs[k.slice(1)] : k;
      const r = remplir(v, valeurs);
      if (r !== undefined) sortie[cle] = r;
    }
    return sortie;
  }
  return modele;
}


/** Élément dont la fiche garde la saisie (celle de son entité pour un membre). */
const elementDeLaFiche = (e) => {
  if (e.sorte === 'membre') return { sorte: 'entite', module: e.module, nom: e.entite };
  // La fiche d'un module se garde sans nom (fichesObjets) : la même clé pour la saisie.
  if (e.sorte === 'module') return { sorte: 'module', module: e.module };
  return e;
};

let file = Promise.resolve();
/** Les saisies d'une page partent l'une après l'autre : chacune avec l'empreinte rendue par la précédente. */
function enFile(f) {
  const suite = file.then(f, f);
  file = suite.catch(() => {});
  return suite;
}

/** La ligne d'état de la saisie suit la page vers `adresse` (lue par le changement d'adresse, studio.js). */
export function porterStatut(adresse) {
  etat.statutSuivant = etat.statutSaisie ? { adresse, statut: etat.statutSaisie } : null;
}

/** Statut de la fiche après une saisie écrite : résumé, anomalies introduites ou corrigées, liens vers elles. */
function statutDe(r, cle, element) {
  const ici = (a) => a.element && a.element.module === element.module && (a.element.nom === element.nom || a.element.entite === element.nom);
  const erreurs = (r.introduites ?? []).filter((a) => a.gravite === 'erreur');
  const ailleurs = (r.introduites ?? []).filter((a) => !ici(a));
  const locales = (r.introduites ?? []).filter(ici);
  const resume = ((r.resumes ?? []).join(' ; ') || r.libelle).replace(/\.$/, '');
  const textes = [`Enregistré dans le brouillon : ${resume}.`];
  if (r.brouillon?.nouveau) textes.push(`Brouillon « ${r.brouillon.nom} » ouvert.`);
  if (locales.length) textes.push(`${pluriel(locales.length, 'point d\'attention', 'points d\'attention')} ici : ${locales.map((a) => a.message).join(' ; ')}.`);
  if (ailleurs.length) textes.push(`${pluriel(ailleurs.length, 'point d\'attention', 'points d\'attention')} ailleurs.`);
  if ((r.corrigees ?? []).length) textes.push(`${r.corrigees.length > 1 ? `${r.corrigees.length} anomalies sont corrigées` : `L'anomalie « ${r.corrigees[0].message} » est corrigée`}.`);
  const liens = ailleurs.slice(0, 3).map((a) => ({ href: (a.element && adresseDe(a.element)) || '#/anomalies', texte: a.lieu ?? a.message }));
  if (ailleurs.length > 3) liens.push({ href: '#/anomalies', texte: `et ${ailleurs.length - 3} autres` });
  // Annuler et refaire vivent sur la page Brouillon (section 10) : la ligne d'état y mène.
  liens.push({ href: '#/brouillon', texte: 'Annuler depuis le brouillon' });
  return { cle, variant: erreurs.length ? 'avertissement' : 'succes', texte: textes.join(' '), liens };
}

// Studio Web : une saisie peut rester longtemps en route (coupure, session expirée, projet qui s'ouvre). Tant qu'elle n'a
// pas sa réponse, un redessin de la page (un événement du flux) ne montre pas la valeur d'avant dans son champ.
const enRoute = new Map(); // data-saisie du champ (élément et opération) → { valeur, remise }
/** Remet, après un redessin, les textes en route dans leurs champs (dessiner). */
export function remettreLesSaisies() {
  if (!enRoute.size) return;
  for (const hote of racine.querySelectorAll('[data-saisie][data-cle-champ]')) {
    const en = enRoute.get(hote.dataset.saisie);
    const texte = en && hote.querySelector('input, textarea');
    if (texte && texte.value !== en.valeur) { texte.value = en.valeur; en.remise = true; }
  }
}
function arrivee(hote, en, refusee) {
  if (!en || enRoute.get(hote.dataset.saisie) !== en) return;
  enRoute.delete(hote.dataset.saisie);
  if (refusee && en.remise) contenuPerime(); // le prochain dessin montre la valeur du brouillon
}

/** Tenue quand les saisies déjà parties ont leur réponse. */
export const apresLesSaisies = () => enFile(async () => {});

/**
 * Envoie une saisie (POST /api/saisies) pour l'élément d'une fiche, puis redessine depuis la réponse. `hote` : le
 * champ ou le formulaire d'où elle part (le refus s'y affiche). `aBlanc` : confirmation d'une suppression. Rend la
 * réponse, ou null si la saisie est refusée.
 */
export function envoyer({ element, operation: operationDonnee, suite = null, hote = null, aBlanc = false, cible, apres, en = null }) {
  return enFile(async () => {
    const elementFiche = elementDeLaFiche(element);
    const cle = cleFiche(elementFiche);
    // Une opération construite dans la file (constructeurs) : sur la fiche que la page tient maintenant.
    // Un constructeur rend une opération, ou { operations, choisir? } : plusieurs dans la même saisie (tout ou rien, une
    // annulation), et le composant à montrer choisi dans le plan de l'écran une fois la saisie écrite.
    const construit = typeof operationDonnee === 'function' ? operationDonnee(ficheDe(elementFiche)) : operationDonnee;
    const operation = construit?.operations ? construit.operations[0] : construit;
    if (construit?.operations?.length > 1) suite = construit.operations.slice(1);
    if (operation?.erreur) {
      arrivee(hote, en, true);
      if (aBlanc) throw new Error(operation.erreur);
      // Une case refusée sur place (contrôle local) reprend l'état qu'elle avait.
      if (hote?.dataset?.typeChamp === 'case') { const c = hote.querySelector('input'); if (c) c.checked = !c.checked; }
      if (hote?.dataset?.cleChamp) marquerChamp(hote, operation.erreur);
      etat.statutSaisie = { cle, variant: 'erreur', texte: `Non enregistré : ${operation.erreur}` };
      majStatut(cle);
      return null;
    }
    // L'empreinte de la fiche telle que la page la garde : rendue par la saisie précédente, ou relue par le flux.
    // Le besoin n'a pas de fiche : son empreinte vient de la page Besoin (GET /api/besoin), puis de chaque réponse.
    const empreinteElement = elementFiche.sorte === 'besoin' ? etat.besoin?.empreinteElement ?? null : ficheDe(elementFiche)?.empreinteElement ?? null;
    let r;
    try {
      r = await ecrireSaisie('/api/saisies', { element: elementFiche, empreinteElement, operation, ...(suite ? { suite } : {}), ...(aBlanc ? { aBlanc: true, ...(cible ? { cible } : {}) } : {}) }, etat.ecritures);
      arrivee(hote, en, false);
    } catch (e) {
      arrivee(hote, en, true);
      if (e.status === 409 && e.code === 'element-change' && e.donnees?.fiche) {
        // La fiche a changé ailleurs : elle est rafraîchie, la saisie n'est pas faite (section 5).
        etat.fiches.set(cle, { empreinte: etat.index?.empreinte, fiche: e.donnees.fiche });
      }
      // Studio Web : la main vient d'être prise par une autre personne ; ce qui était écrit est gardé (contexte.js).
      if (e.code === 'main-prise' && !aBlanc) garderSaisie(hote?.dataset?.cleChamp ? hote : undefined);
      const texte = e.message.charAt(0).toUpperCase() + e.message.slice(1);
      if (aBlanc) throw e;
      if (hote?.dataset?.cleChamp) marquerChamp(hote, texte);
      else if (hote) {
        const nom = e.donnees?.champ ? String(e.donnees.champ).split('.').at(-1) : null;
        const vise = nom ? hote.querySelector(`[data-nom="${CSS.escape(nom)}"]`) : null;
        if (vise) marquerChamp(vise, texte);
        const statut = hote.querySelector('[data-statut-formulaire]');
        if (statut) statut.textContent = texte;
      }
      etat.statutSaisie = { cle, variant: 'erreur', texte: `Non enregistré : ${texte}` };
      // Fiche changée ailleurs sous un champ de texte : la valeur tapée est rappelée, et peut être réappliquée sur la
      // fiche à jour (relecture de l'étape 9, remarque 11).
      const tape = e.status === 409 && e.code === 'element-change' && hote?.dataset?.cleChamp && !['case', 'choix'].includes(hote.dataset.typeChamp) ? hote.querySelector('input, textarea')?.value : null;
      if (tape) etat.statutSaisie = { ...etat.statutSaisie, texte: `${etat.statutSaisie.texte.replace(/\.?$/, '.')} Votre texte : « ${tape} ».`, reappliquer: { cleChamp: hote.dataset.cleChamp, valeur: tape } };
      majStatut(cle);
      // Fiche changée ailleurs, conversation commencée : la page montre l'état réel (sans redessiner sous un champ).
      if (e.status === 409) await charger({ garderMessage: true, differer: true });
      return null;
    }
    if (aBlanc) return r;
    if (r.sansEffet) {
      etat.statutSaisie = { cle, variant: 'info', texte: 'Rien ne change : la saisie n\'a pas été enregistrée.' };
      majStatut(cle);
      return r;
    }
    // Redessin depuis la réponse (décision 16) : la fiche à jour et son empreinte, puis l'état du projet et l'index
    // du seul module touché ; les événements du flux qui portent cette écriture sont ignorés (etat.ecritures).
    if (construit?.choisir !== undefined) etat.composantChoisi = construit.choisir && { ecran: cle, pointeur: construit.choisir };
    if (r.fiche) etat.fiches.set(cle, { empreinte: r.empreinte, fiche: r.fiche });
    if (elementFiche.sorte === 'besoin' && etat.besoin) etat.besoin.empreinteElement = r.empreinteElement ?? null;
    // Revenue dans le champ avant la réponse : sa nouvelle saisie n'est pas redessinée sous elle.
    if (hote?.dataset?.cleChamp && !hote.contains(document.activeElement)) marquerChamp(hote, null);
    etat.statutSaisie = statutDe(r, cle, elementFiche);
    majStatut(cle);
    await apres?.(r);
    await charger({ garderMessage: true, differer: true, touches: r.touches, empreinte: r.empreinte, projet: r.projet });
    return r;
  });
}

/** Met à jour la ligne d'état de la fiche sur place (la page peut ne pas être redessinée tout de suite). */
function majStatut(cle) {
  const zone = racine.querySelector('[data-statut-saisie]');
  if (!zone) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = statutSaisie(cle);
  zone.replaceWith(tmp.firstElementChild);
}

/** Saisie d'un champ simple, à sa sortie (événement « change » d'un hôte [data-saisie]). */
export function saisirChamp(hote, { forcer = false } = {}) {
  if (enLecture()) return;
  // Un champ de texte quitté sans changement depuis son dernier envoi (ou son dessin) ne repart pas, sauf réappliqué.
  const texte = hote.querySelector('input, textarea');
  if (!forcer && hote.dataset.typeChamp !== 'case' && hote.dataset.typeChamp !== 'choix' && texte && texte.value === (hote.getAttribute('value') ?? '')) return;
  const lu = lireChamp(hote);
  if (lu.erreur) { marquerChamp(hote, lu.erreur); return; }
  const { element, op, siCoche, siDecoche, construire, args } = JSON.parse(hote.dataset.saisie);
  marquerChamp(hote, null);
  // Une case qui accorde ou retire (deux opérations) ; une opération construite dans la file ; sinon le modèle « $ ».
  let operation;
  if (siCoche || siDecoche) operation = lu.valeur ? siCoche : siDecoche;
  else if (construire) {
    const f = constructeurs[construire];
    operation = (fiche) => (f ? f(fiche, args, lu.valeur) : { erreur: `saisie inconnue : ${construire}` });
  } else operation = remplir(op, { '': lu.valeur });
  const en = etat.projetWeb && texte && !['case', 'choix'].includes(hote.dataset.typeChamp) ? { valeur: texte.value, remise: false } : null;
  if (en) enRoute.set(hote.dataset.saisie, en);
  envoyer({ element, operation, hote, en }).catch(() => arrivee(hote, en, true));
}

/** « Réappliquer sur la fiche à jour » : la valeur refusée (409) est remise dans son champ, redessiné, puis envoyée. */
export function reappliquerSaisie() {
  const r = etat.statutSaisie?.reappliquer;
  if (!r) return;
  const hote = racine.querySelector(`[data-cle-champ="${CSS.escape(r.cleChamp)}"]`);
  const texte = hote?.querySelector('input, textarea');
  if (!texte) { etat.statutSaisie = { ...etat.statutSaisie, reappliquer: null, texte: `${etat.statutSaisie.texte} Le champ n'est plus sur la fiche.` }; majStatut(etat.statutSaisie.cle); return; }
  texte.value = r.valeur;
  saisirChamp(hote, { forcer: true });
}

/** Valeurs des champs d'un formulaire (par leur `nom`), ou null si un contrôle local échoue (message sous le champ). */
export function lireFormulaire(conteneur) {
  const valeurs = {};
  let ok = true;
  for (const hote of conteneur.querySelectorAll('[data-nom]')) {
    const lu = lireChamp(hote);
    if (lu.erreur) { marquerChamp(hote, lu.erreur); ok = false; continue; }
    marquerChamp(hote, null);
    valeurs[hote.dataset.nom] = lu.valeur;
  }
  return ok ? valeurs : null;
}

/**
 * Enregistre un formulaire (bouton data-action="formulaire-enregistrer") : son opération, remplie par ses champs ; une
 * `suite` (une seconde opération, ex. l'attribut qui prend la liste qu'on vient de créer) part dans la même saisie.
 */
export async function enregistrerFormulaire(bouton) {
  const conteneur = bouton.closest('[data-formulaire]');
  if (!conteneur || enLecture()) return;
  const valeurs = lireFormulaire(conteneur);
  if (!valeurs) {
    const statut = conteneur.querySelector('[data-statut-formulaire]');
    if (statut) statut.textContent = 'Corrigez les champs signalés : rien n\'est enregistré.';
    conteneur.querySelector('[aria-invalid="true"]')?.focus();
    return;
  }
  const { element, op, suite, suiteSi, imbrique, rester, contexte } = JSON.parse(bouton.dataset.saisie);
  // Un champ laissé vide n'écrit rien (la propriété est omise) ; les valeurs dérivées s'ajoutent.
  const lues = Object.fromEntries(Object.entries(valeurs).map(([k, v]) => [k, v === null ? undefined : v]));
  const avec = { ...lues, ...deriver(lues, element) };
  for (const d of derivations) Object.assign(avec, d(lues, element, contexte) ?? {});
  if (avec.erreurDerivee) {
    const statut = conteneur.querySelector('[data-statut-formulaire]');
    if (statut) statut.textContent = avec.erreurDerivee;
    return;
  }
  // « Ajouter une contrainte » : la contrainte est construite par sa sorte et sa phrase guidée (surfaces-objets.js).
  if (lues.regle && element.sorte === 'entite') avec.contrainte = contrainteDesValeurs(lues, ficheDe(element)?.definition ?? {});
  if (suite?.geste) {
    // Un renommage se confirme d'abord (décision 6) : la saisie est jouée à blanc, la fiche montre ce qu'elle touche.
    const operation = remplir(op, avec);
    etat.panneau = null;
    await demanderConfirmation({ ...suite.geste, element, operation, ouvrir: elementCree(op, avec, element) });
    return;
  }
  // `suiteSi` : la seconde opération ne part que si ce champ a été rempli (ex. la transition qui demande le circuit créé).
  // Une suite toute faite part dans la même saisie (une ligne du journal : annuler défait le geste entier) ; une suite
  // construite sur la fiche (constructeurs) part après la première, sur la fiche que celle-ci a rendue.
  const avecSuite = suite && (!suiteSi || avec[suiteSi] !== undefined);
  const groupee = avecSuite && !suite.construire;
  const r = await envoyer({ element, operation: operationDuFormulaire(op, avec), ...(groupee ? { suite: operationDuFormulaire(suite, avec) } : {}), hote: conteneur });
  if (r && !r.sansEffet && avecSuite && !groupee) await envoyer({ element, operation: operationDuFormulaire(suite, avec), hote: conteneur });
  if (r && !r.sansEffet) {
    etat.valeursPanneau = null;
    // Un formulaire imbriqué (créer une règle depuis un champ de condition) referme le seul formulaire de la règle.
    if (imbrique) { etat.panneauRegle = null; if (!saisieEnCours()) dessiner(); return; }
    etat.panneau = null;
    if (rester) { if (!saisieEnCours()) dessiner(); return; }
    if (r.fiche === null && element.sorte !== 'module') return;
    // Une création ouvre ce qu'elle crée quand il a une adresse (membre, liste) ; sinon la fiche se redessine.
    const cree = elementCree(op, avec, element);
    if (cree && adresseDe(cree) && adresseDe(cree) !== location.hash) { etat.focusFiche = true; porterStatut(adresseDe(cree)); location.hash = adresseDe(cree); return; }
    if (!saisieEnCours()) dessiner();
  }
}

/**
 * Opération d'un formulaire : son modèle rempli par les valeurs, ou construite dans la file (`construire`, `args` et
 * `valeur` remplis par les valeurs) sur la fiche que la page tient quand elle part (composant d'un écran, étape).
 */
function operationDuFormulaire(modele, avec) {
  if (!modele?.construire) return remplir(modele, avec);
  const f = constructeurs[modele.construire];
  const args = remplir(modele.args ?? {}, avec);
  const valeur = remplir(modele.valeur, avec);
  return (fiche) => (f ? f(fiche, args, valeur) : { erreur: `saisie inconnue : ${modele.construire}` });
}

/**
 * Valeurs dérivées d'un formulaire : codes d'une liste tirés des libellés saisis (une valeur par ligne), le premier à
 * part (`premierCode`) ; sur la fiche d'une liste, les codes déjà pris sont évités.
 */
function deriver(valeurs, element) {
  // Valeur par défaut d'un paramètre créé : convertie selon son type (nombre, oui ou non, date, code d'une liste).
  if (valeurs.typeParametre && valeurs.defautTexte !== undefined) {
    const t = valeurs.typeParametre.type;
    const brut = String(valeurs.defautTexte).trim();
    const n = Number(brut.replace(',', '.'));
    const numerique = ['integer', 'decimal', 'amount'].includes(t);
    const bornes = numerique ? Object.fromEntries(['min', 'max'].filter((b) => typeof valeurs[b] === 'number').map((b) => [b, valeurs[b]])) : {};
    return { defautValeur: numerique ? (Number.isFinite(n) ? n : brut) : t === 'boolean' ? /^(oui|vrai|true)$/i.test(brut) : brut, bornes };
  }
  if (typeof valeurs.valeursTexte !== 'string') return {};
  // Codes déjà pris : les valeurs d'une liste ; les états d'un cycle de vie (ajouter un état).
  const vus = new Set(element?.sorte === 'enumeration' ? (ficheDe(element)?.valeurs ?? []).map((v) => v.code) : element?.sorte === 'cycle' ? (ficheDe(element)?.etats ?? []).map((v) => v.code) : []);
  const liste = valeurs.valeursTexte.split(/\n+/).map((l) => l.trim()).filter(Boolean).map((label) => {
    let code = label.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'VALEUR';
    if (!/^[A-Z]/.test(code)) code = `V_${code}`;
    let c = code;
    for (let i = 2; vus.has(c); i += 1) c = `${code}_${i}`;
    vus.add(c);
    return { code: c, label };
  });
  return { valeurs: liste, premierCode: liste[0]?.code };
}

/**
 * Élément créé par une opération de formulaire, à ouvrir après la saisie (attribut, relation, liste, entité ; cycle
 * de vie, transition, rôle, rôle applicatif, paramètre). `element` : celui de la fiche d'où part le formulaire.
 */
function elementCree(op, v, element = null) {
  // Une création de plusieurs opérations (operationsDerivees) dit elle-même ce qu'elle ouvre.
  if (op?.ouvrir) return remplir(op.ouvrir, v);
  const o = remplir(op, v);
  if (o.op === 'ajouterWorkflow') return { sorte: 'cycle', module: o.module, fonctionnalite: o.fonctionnalite, nom: (o.fichier ?? 'workflow.json').slice(0, -5) };
  if (o.op === 'ajouterTransition' && element?.sorte === 'cycle') return { sorte: 'transition', module: o.module, fonctionnalite: o.fonctionnalite, cycle: element.nom, nom: o.transition?.id };
  if (o.op === 'ajouterModule') return { sorte: 'module', module: o.module, nom: o.module };
  if (o.op === 'ajouterRole') return { sorte: 'role', module: o.module, nom: o.role };
  if (o.op === 'renommer' && o.genre === 'role') return { sorte: 'role', module: o.module, nom: o.nouveau };
  if (o.op === 'ajouterRoleApplication') return { sorte: 'roleApplicatif', nom: o.role };
  if (o.op === 'ajouterParametre') return { sorte: 'parametre', module: o.module, nom: o.parametre };
  if (o.op === 'ajouterDocument') return { sorte: 'document', module: o.module, nom: o.document };
  if (o.op === 'ajouterReprise') return { sorte: 'reprise', module: o.module, nom: o.reprise };
  if (o.op === 'renommer' && o.genre === 'reprise') return { sorte: 'reprise', module: o.module, nom: o.nouveau };
  if (o.op === 'ajouterScenario') return { sorte: 'scenario', module: o.module, fonctionnalite: o.fonctionnalite, nom: o.scenario?.id };
  if (o.op === 'ajouterRegle') return { sorte: 'regle', module: o.module, fonctionnalite: o.fonctionnalite, nom: o.regle };
  if (o.op === 'ajouterFonctionnalite') return { sorte: 'fonctionnalite', module: o.module, nom: o.fonctionnalite };
  if (o.op === 'ajouterAttribut' || o.op === 'ajouterRelation') return { sorte: 'membre', module: o.module, entite: o.entite, nom: o.attribut ?? o.relation };
  if (o.op === 'ajouterEntite') return { sorte: 'entite', module: o.module, nom: o.entite };
  if (o.op === 'renommer' && o.genre === 'membre') return { sorte: 'membre', module: o.module, entite: o.entite, nom: o.nouveau };
  if (o.op === 'renommer' && o.genre === 'entite') return { sorte: 'entite', module: o.module, nom: o.nouveau };
  return null;
}

/**
 * Demande la confirmation d'un geste (suppression, renommage) : la saisie est jouée à blanc (rien n'est écrit), et la
 * fiche montre ce qu'elle toucherait. `geste` : { cle, element, operation, cible, titre, verbe, icone, ouvrir? }.
 */
export async function demanderConfirmation(geste) {
  // Construite une seule fois : on confirme l'opération jouée à blanc (avec son `attendu`, que le serveur contrôle), pas
  // celle que la même place donnerait si la fiche a changé entre-temps.
  if (typeof geste.operation === 'function') {
    const construire = geste.operation;
    let figee;
    geste = { ...geste, operation: (f) => (figee ??= construire(f)) };
  }
  let bilan = null;
  let refus = null;
  try {
    bilan = await envoyer({ element: geste.element, operation: geste.operation, aBlanc: true, cible: geste.cible });
  } catch (e) {
    refus = e.message.charAt(0).toUpperCase() + e.message.slice(1);
  }
  etat.confirmation = { ...geste, bilan, refus };
  dessiner();
  // Le focus initial va sur « Annuler », le geste sans effet (relecture de l'étape 9, remarque 10) ; Échap annule aussi.
  racine.querySelector('[data-confirmation] wf-button[data-action="confirmation-annuler"] button')?.focus();
}

/** « Supprimer » (ou « Renommer ») d'une confirmation : la saisie est faite pour de bon. */
export async function validerConfirmation() {
  const c = etat.confirmation;
  if (!c) return;
  etat.confirmation = null;
  // Après la suppression d'un membre ou d'une entité, la fiche de ce qui reste ; après un renommage, l'élément renommé.
  // L'adresse change dès la réponse, avant le rechargement : la page ne relit pas la fiche de ce qui n'existe plus.
  const vers = c.adresse ?? (c.ouvrir ? adresseDe(c.ouvrir) : null);
  const ailleurs = vers && vers !== location.hash;
  const r = await envoyer({ element: c.element, operation: c.operation, apres: (x) => { if (ailleurs && x?.fiche !== undefined) { etat.focusFiche = true; porterStatut(vers); location.hash = vers; } } });
  if (!r || r.sansEffet) { dessiner(); return; }
  if (ailleurs) return;
  if (!saisieEnCours()) dessiner();
}

/** Opération d'un bouton : `op` telle quelle, ou construite dans la file (`construire` et `args`). */
export function operationDuBouton({ op, construire, args }) {
  if (!construire) return op;
  return (fiche) => constructeurs[construire]?.(fiche, args) ?? { erreur: `saisie inconnue : ${construire}` };
}

/**
 * Bouton d'un geste (data-action="saisie-geste") : une suppression, un retrait, confirmés d'abord (décision 6).
 * geste : { cle, element, op | construire et args, cible?, titre, verbe?, icone?, ouvrir? (élément) ou
 * adresse?, note? (ce que l'analyste doit savoir avant), sansUtilise? }.
 */
const suffixeSr = (sujet) => (sujet ? `<span class="wf-sr"> ${echapper(sujet)}</span>` : '');
export function boutonGeste({ libelle, icone = 'trash', danger = true, sujet, ...geste }) {
  return `<wf-button ghost${danger ? ' danger' : ''} icon="${icone}" data-action="saisie-geste" data-geste="${attr(geste)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}${suffixeSr(sujet)}</wf-button>`;
}
/**
 * Bouton d'une saisie directe sans confirmation (data-action="saisie-envoyer"), ex. monter une étape ; `sujet` complète
 * son nom pour le lecteur d'écran (« Monter l'étape « Chef de service » »).
 */
export function boutonSaisie({ libelle, icone, element, op, construire, args, sujet, sens }) {
  return `<wf-button ghost${icone ? ` icon="${icone}"` : ''}${sens ? ` data-sens="${sens}"` : ''} data-action="saisie-envoyer" data-saisie="${attr({ element, op, construire, args })}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}${suffixeSr(sujet)}</wf-button>`;
}

export function annulerConfirmation() {
  const c = etat.confirmation;
  etat.confirmation = null;
  dessiner();
  if (c?.retour) racine.querySelector(c.retour)?.focus();
}
