// Studio, client : page « Créer un écran » (docs/conception-ecrans-scenarios.md, sections 4 et 10, étape 3 ; maquette
// UX-S, disposition A) : les choix à gauche, sur une seule page, et l'écran rendu à côté pour une personne du jeu
// d'essai. Chaque choix est préparé par le serveur (POST /api/ecrans/preparer) sans rien écrire ; « Créer » envoie les
// opérations préparées en une seule saisie, si bien qu'annuler retire l'écran, la fiche qu'il ouvre et son entrée de
// menu. Adresse : #/modele/ecrans?nouveau=<module>/<fonctionnalité>.
import { adresseDe } from '../adresses.js';
import { appeler } from './api.js';
import { echapper, fenetreInerte } from './commun.js';
import { contenuPerime, dessiner } from './dessin.js';
import { etat, racine, route } from './etat.js';
import { MODELES_ECRAN, cleFiche, erreurDeFiche, ficheDe, legendeConditions, libelleModule, modulesIndex } from './modele.js';
import { libellePersona } from './personne.js';
import { bandeauGarde, champ, enLecture, envoyer, lireChamp, porterStatut, statutSaisie } from './saisie.js';
import { MESSAGE_NOM, MOTIF_NOM, champIcone } from './surfaces-application.js';

/** Adresse de la page pour une fonctionnalité. */
export const adresseCreation = (module, fonctionnalite) => `#/modele/ecrans?nouveau=${encodeURIComponent(module)}/${encodeURIComponent(fonctionnalite)}`;
/** Lien « Créer un écran » d'une vue du groupe « Modèle ». */
export const lienCreation = (module, fonctionnalite, texte = 'Créer un écran', sujet = '') => `<a class="studio-bouton-lien" href="${echapper(adresseCreation(module, fonctionnalite))}" data-creer-ecran="${echapper(`${module}:${fonctionnalite}`)}"><wf-icon name="plus"></wf-icon>${echapper(texte)}${sujet ? `<span class="wf-sr"> ${echapper(sujet)}</span>` : ''}</a>`;

const FORMES = {
  list: ['Liste', 'Retrouver et ouvrir'], form: ['Formulaire', 'Saisir ou consulter'], masterDetail: ['Liste et fiche', 'Traiter à la chaîne'],
  dashboard: ['Tableau de bord', 'Compter et suivre'], wizard: ['Assistant de saisie', 'Saisir par étapes'], calendar: ['Calendrier', 'Placer sur des jours'],
};
/** Vignettes des formes : le schéma de l'écran, en traits. */
const TRAITS = {
  list: 'M4 6h32M4 11h32M4 16h32M4 21h32', form: 'M4 5h14v5H4zM22 5h14v5H22zM4 15h14v5H4zM22 15h14v5H22z', masterDetail: 'M4 6h12M4 11h12M4 16h12M4 21h12M21 4h15v18H21z',
  dashboard: 'M5 21v-7M10 21V9M15 21v-4M21 5h15v6H21zM21 15h15v6H21z', wizard: 'M4 5h9M16 5h9M28 5h8M4 11h32v10H4z', calendar: 'M4 4h32v18H4zM4 10h32M15 10v12M26 10v12',
};
const vignette = (forme) => `<svg width="40" height="26" viewBox="0 0 40 26" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${TRAITS[forme]}"></path></svg>`;

const DELAI_FRAPPE = 300;
const cleDe = (r) => `${r.creation.module}/${r.creation.fonctionnalite}`;
/** Création ouverte à cette adresse (gardée si l'analyste va voir ailleurs puis revient), ou une nouvelle. */
function courante(r = route()) {
  if (!r.creation || r.vue !== 'ecrans') return null;
  const cle = cleDe(r);
  if (etat.creation?.cle !== cle) etat.creation = { cle, demande: {}, reponse: null, erreur: null, numero: 0, enCours: false, minuterie: null };
  return etat.creation;
}

// ---- Dessin ----------------------------------------------------------------------------------------------------------

export function vueCreationEcran(r) {
  const c = courante(r);
  const element = { sorte: 'fonctionnalite', module: r.creation.module, nom: r.creation.fonctionnalite };
  const fiche = ficheDe(element);
  const corps = fiche?.erreur ? erreurDeFiche(fiche)
    : c.erreur ? `<wf-alert variant="error" title="Préparation impossible">${echapper(c.erreur)}</wf-alert>`
      : !c.reponse ? '<p class="studio-petit" data-creation-chargement>Lecture de ce que l\'écran peut montrer…</p>'
        : !c.reponse.objet ? sansObjet(c.reponse) : choix(c);
  const pret = c.reponse?.objet && !fiche?.erreur && !c.erreur;
  return `<div class="studio-creation" data-creation-ecran="${echapper(c.cle)}" data-modele-detail>
<section class="studio-creation-choix" aria-label="Choix de l'écran">
<div class="studio-creation-champs">
<h1 tabindex="-1" data-titre-fiche>Créer un écran</h1>
${bandeauGarde()}
${corps}
</div>
${pret ? `<div class="studio-creation-pied" data-creation-pied>${pied(c)}</div>` : ''}
</section>
<section class="studio-creation-rendu" aria-label="Écran rendu" data-creation-rendu>${pret ? rendu(c) : ''}</section>
</div>`;
}

const sansObjet = (rep) => `<wf-empty title="Il faut d'abord un objet" icon="box" data-creation-sans-objet>Un écran montre les enregistrements d'un objet, et « ${echapper(libelleModule(rep.module))} » n'en décrit pas encore. <a href="${echapper(adresseDe({ sorte: 'module', module: rep.module, vue: 'objets' }))}">Ajouter un objet</a></wf-empty>`;

const cle = (nom) => `creation:${nom}`;
const refusDe = (rep, ...champs) => (rep.refus && champs.includes(rep.refus.champ) ? `${rep.refus.message.charAt(0).toUpperCase()}${rep.refus.message.slice(1)}.` : undefined);
const choixDe = (c) => c.demande.choix ?? c.reponse.choix;
/** Les six choix de la page, dans l'ordre de la maquette. */
function choix(c) {
  const rep = c.reponse;
  const { objet: o, forme } = rep;
  const enfant = rep.objets.find((x) => x.nom === rep.entite)?.dans ?? [];
  const fonctionnalites = modulesIndex().flatMap((m) => (m.fonctionnalites ?? []).map((f) => ({ valeur: `${m.nom}/${f.nom}`, libelle: modulesIndex().length > 1 ? `${f.label} (${m.label})` : f.label })));
  return `${champ({ cle: cle('entite'), type: 'choix', label: 'À partir de quel objet ?', valeur: rep.entite, options: rep.objets.map((x) => ({ valeur: x.nom, libelle: x.dans.length ? `${x.label} (se saisit dans ${x.dans.join(', ')})` : x.label })) })}
${enfant.length ? `<p class="studio-petit" data-creation-enfant>${echapper(`« ${o.label.singulier} » se saisit d'ordinaire dans « ${enfant[0]} », avec les droits de celui-ci : un écran à part est rarement utile.`)}</p>` : ''}
<fieldset class="studio-creation-formes"${enLecture() ? ' disabled' : ''}><legend>Quelle forme ?</legend>
${o.formes.map((f) => `<label class="studio-creation-forme${f.id === forme ? ' est-choisie' : ''}${f.impossible ? ' est-impossible' : ''}"><input type="radio" name='creation-forme' value="${f.id}" data-creation-forme${f.id === forme ? ' checked' : ''}${f.impossible ? ` disabled aria-describedby="impossible-${f.id}"` : ''}>${vignette(f.id)}<strong>${echapper(FORMES[f.id][0])}</strong><span class="studio-petit"${f.impossible ? ` id="impossible-${f.id}"` : ''}>${echapper(f.impossible ?? FORMES[f.id][1])}</span></label>`).join('\n')}
</fieldset>
${forme === 'masterDetail' ? '<p class="studio-petit">Une liste dont la ligne ouvre un formulaire montre déjà la fiche à côté : préférez-la, sauf pour traiter les enregistrements l\'un après l\'autre sur une fiche réduite.</p>' : ''}
<h2>Comment s'appelle-t-il ?</h2>
<div class="studio-creation-paire">
${champ({ cle: cle('titre'), label: 'Titre', valeur: c.demande.titre ?? rep.titre, requis: true, erreur: refusDe(rep, 'titre') })}
${champ({ cle: cle('fonctionnalite'), type: 'choix', label: 'Fonctionnalité', valeur: c.cle, options: fonctionnalites })}
</div>
<details class="studio-creation-technique"${refusDe(rep, 'nom') ? ' open' : ''}><summary>Nom technique</summary>
${champ({ cle: cle('nom'), label: 'Nom technique', valeur: c.demande.nom ?? rep.nom ?? '', motif: MOTIF_NOM, messageMotif: MESSAGE_NOM, erreur: c.nomRefuse ?? refusDe(rep, 'nom'), aide: 'Tiré du titre. Il ne se change plus après la création.' })}
</details>
<h2>Que montre-t-il ?</h2>
${contenu(c)}
<h2>Avec lui</h2>
${avec(c)}`;
}

// Lignes à cocher et à ordonner : les champs retenus d'abord, dans leur ordre, puis les autres.
const ordonner = (o, retenus) => [...retenus.map((x) => o.champs.find((k) => k.chemin === x)).filter(Boolean), ...o.champs.filter((k) => !retenus.includes(k.chemin))];
const boutonOrdre = (liste, chemin, sens, label, bout) => `<button type="button" class="studio-bouton-ordre" data-action="creation-ordre" data-element="${echapper(chemin)}" data-panneau="${liste}" data-position="${sens}" aria-label="${echapper(`${sens === 'monter' ? 'Monter' : 'Descendre'} « ${label} »`)}"${bout ? ' aria-disabled="true"' : ''}${enLecture() ? ' disabled' : ''}><wf-icon name="chevron-down"></wf-icon></button>`;
const coche = (k, label, valeur, plus = {}) => champ({ cle: cle(k), type: 'case', label, valeur, ...plus });
const noteDe = (k) => [k.requis ? 'obligatoire' : '', k.lecture ?? '', k.specimen ? 'spécimen de signature' : ''].filter(Boolean).join(', ');

function tableDesColonnes(o, ch, { filtres = true } = {}) {
  const retenues = ch.colonnes ?? [];
  const lignes = ordonner(o, retenues).filter((k) => !k.specimen).map((k) => {
    const i = retenues.indexOf(k.chemin);
    return `<div class="studio-creation-ligne${filtres ? '' : ' sans-filtre'}" data-creation-ligne="${echapper(k.chemin)}">${coche(`colonne:${k.chemin}`, k.label, i >= 0)}
${filtres ? (i >= 0 ? coche(`filtre:${k.chemin}`, `Filtrer par ${k.label}`, (ch.filtres ?? []).includes(k.chemin), { cache: true }) : '<span></span>') : ''}
<span class="studio-creation-ordre">${i >= 0 ? `${boutonOrdre('colonnes', k.chemin, 'monter', k.label, i === 0)}${boutonOrdre('colonnes', k.chemin, 'descendre', k.label, i === retenues.length - 1)}` : ''}</span></div>`;
  }).join('\n');
  return `<div class="studio-creation-table" role="group" aria-label="Colonnes, dans l'ordre"><div class="studio-creation-ligne est-tete${filtres ? '' : ' sans-filtre'}" aria-hidden="true"><span>Colonnes, dans l'ordre</span>${filtres ? '<span>Filtre</span>' : ''}<span>Ordre</span></div>
${lignes}</div>`;
}

/** Champs d'un formulaire (par section), d'un assistant (par étape), ou d'une fiche (sans rangement). */
function tableDesChamps(o, groupes, mot, { specimens = false } = {}) {
  const ou = new Map((groupes ?? []).flatMap((g, i) => (g.champs ?? []).map((x) => [x, i])));
  const retenus = (groupes ?? []).flatMap((g) => g.champs ?? []);
  const lignes = ordonner(o, retenus).filter((k) => (specimens || !k.specimen) && k.chemin !== (mot ? o.etat : null)).map((k) => {
    const i = ou.get(k.chemin);
    const liste = i === undefined ? [] : groupes[i].champs;
    const rang = liste.indexOf(k.chemin);
    const note = noteDe(k);
    return `<div class="studio-creation-ligne est-champ${mot ? '' : ' sans-filtre'}" data-creation-ligne="${echapper(k.chemin)}">${coche(`champ:${k.chemin}`, note ? `${k.label} (${note})` : k.label, i !== undefined)}
${mot ? (i === undefined ? '<span></span>' : champ({ cle: cle(`rangement:${k.chemin}`), type: 'choix', label: `${mot} de « ${k.label} »`, cache: true, valeur: i, options: groupes.map((g, n) => ({ valeur: n, libelle: g.titre || `${mot} ${n + 1}` })) })) : ''}
<span class="studio-creation-ordre">${i === undefined ? '' : `${boutonOrdre('champs', k.chemin, 'monter', k.label, rang === 0)}${boutonOrdre('champs', k.chemin, 'descendre', k.label, rang === liste.length - 1)}`}</span></div>`;
  }).join('\n');
  return `<div class="studio-creation-table" role="group" aria-label="Champs, dans l'ordre"><div class="studio-creation-ligne est-tete est-champ${mot ? '' : ' sans-filtre'}" aria-hidden="true"><span>Champs, dans l'ordre</span>${mot ? `<span>${mot}</span>` : ''}<span>Ordre</span></div>
${lignes}</div>`;
}

/** Noms des sections ou des étapes, à renommer, à retirer, à ajouter. */
function rangements(groupes, mot, min, max) {
  return `<div class="studio-creation-rangements" role="group" aria-label="${mot === 'Étape' ? 'Étapes' : 'Sections'}">
${groupes.map((g, i) => `<div class="studio-creation-rangement">${champ({ cle: cle(`rangement-titre:${i}`), label: `${mot} ${i + 1}`, valeur: g.titre })}<wf-button ghost icon="x" data-action="creation-rangement-retirer" data-position="${i}"${groupes.length <= min || enLecture() ? ' disabled' : ''}><span class="wf-sr">${echapper(`Retirer « ${g.titre} »`)}</span></wf-button></div>`).join('\n')}
${groupes.length < max ? `<div><wf-button ghost icon="plus" data-action="creation-rangement-ajouter"${enLecture() ? ' disabled' : ''}>${mot === 'Étape' ? 'Ajouter une étape' : 'Ajouter une section'}</wf-button></div>` : ''}
</div>`;
}

const groupeDeCases = (legende, aide, cases) => (cases.length ? `<fieldset class="studio-groupe-cases est-colonnes"><legend>${echapper(legende)}</legend>${aide ? `<p class="studio-petit">${echapper(aide)}</p>` : ''}
${cases.join('\n')}</fieldset>` : '');
const boutonsDuCycle = (o, ch) => groupeDeCases('Boutons du cycle de vie', 'Chacun n\'apparaît qu\'à la personne qui peut agir, dans l\'état où c\'est permis.', o.transitions.map((t) => coche(`transition:${t.id}`, t.label, (ch.transitions ?? []).includes(t.id))));
const lignesDeLObjet = (o, ch) => groupeDeCases('Lignes saisies avec lui', '', o.lignes.map((l) => coche(`ligne:${l.relation}`, l.label, (ch.lignes ?? []).includes(l.relation))));
const optionsDeChamps = (o, garder) => o.champs.filter((k) => !k.specimen && garder(k)).map((k) => ({ valeur: k.chemin, libelle: k.label }));

/** « Données visibles » : toutes celles que la personne peut lire, les siennes, ou une règle nommée. */
const champFiltre = (o, valeur, k = 'filtre-donnees') => {
  const options = [...o.miens.map((m) => ({ valeur: { miens: m.chemin }, libelle: `Les siennes (${m.label} connecté)` })), ...o.filtres.map((f) => ({ valeur: f.nom, libelle: `Règle : ${f.label}` }))];
  const i = options.findIndex((x) => JSON.stringify(x.valeur) === JSON.stringify(valeur));
  return champ({ cle: cle(k), type: 'choix', label: 'Données visibles', placeholder: 'Toutes celles que la personne peut lire', valeur: i < 0 ? null : options[i].valeur, options });
};
const champOuvre = (o, ch, quoi) => {
  const existants = o.ecrans.filter((e) => ['form', 'wizard'].includes(e.forme)).map((e) => ({ valeur: { ecran: e.id }, libelle: `${e.titre} (existe déjà)` }));
  const options = [{ valeur: { nouveau: true }, libelle: 'Un formulaire, créé avec' }, ...existants];
  const i = options.findIndex((x) => (x.valeur.ecran ?? null) === (ch.ouvre?.ecran ?? null));
  return champ({ cle: cle('ouvre'), type: 'choix', label: quoi, placeholder: 'Rien', valeur: ch.ouvre ? options[i]?.valeur : null, options });
};

function contenu(c) {
  const { objet: o, forme } = c.reponse;
  const ch = choixDe(c);
  switch (forme) {
    case 'list': {
      const tri = String(ch.tri?.[0] ?? '');
      const textes = o.champs.filter((k) => k.type === 'text' && !k.specimen);
      return `${tableDesColonnes(o, ch)}
<div class="studio-creation-paire">
${champFiltre(o, ch.filtre)}
${champOuvre(o, ch, 'Une ligne ouvre')}
${champ({ cle: cle('tri'), type: 'choix', label: 'Trier par', placeholder: 'Sans ordre particulier', valeur: tri.replace(/^-/, '') || null, options: optionsDeChamps(o, (k) => !k.long && !['file', 'image', 'json'].includes(k.type)) })}
${champ({ cle: cle('sens'), type: 'choix', label: 'Sens', valeur: tri.startsWith('-') ? 'desc' : 'asc', options: [{ valeur: 'asc', libelle: 'Croissant' }, { valeur: 'desc', libelle: 'Décroissant' }] })}
</div>
${ch.ouvre ? coche('creer', 'Bouton « Ajouter » en tête', ch.creer !== false) : ''}
${groupeDeCases('Recherche d\'un texte dans', '', textes.map((k) => coche(`recherche:${k.chemin}`, k.label, (ch.recherche ?? []).includes(k.chemin))))}`;
    }
    case 'form': return `${tableDesChamps(o, ch.sections, 'Section', { specimens: true })}
${rangements(ch.sections ?? [], 'Section', 1, 12)}
${lignesDeLObjet(o, ch)}
${coche('enregistrer', 'Bouton « Enregistrer »', ch.enregistrer !== false)}
${coche('supprimer', 'Bouton « Supprimer »', ch.supprimer === true)}
${boutonsDuCycle(o, ch)}`;
    case 'masterDetail': return `${tableDesColonnes(o, ch, { filtres: false })}
${champFiltre(o, ch.filtre)}
<p class="studio-creation-sous-titre">La fiche de la ligne choisie</p>
${tableDesChamps(o, [{ champs: ch.champs }], null)}
${lignesDeLObjet(o, ch)}
${coche('enregistrer', 'Bouton « Enregistrer »', ch.enregistrer === true)}
${boutonsDuCycle(o, ch)}`;
    case 'wizard': return `${tableDesChamps(o, ch.etapes, 'Étape')}
${rangements(ch.etapes ?? [], 'Étape', 2, 10)}
${o.lignes.map((l) => champ({ cle: cle(`ligne-etape:${l.relation}`), type: 'choix', label: `Étape des lignes « ${l.label} »`, placeholder: 'Aucune', valeur: ((n) => (n < 0 ? null : n))((ch.etapes ?? []).findIndex((e) => (e.lignes ?? []).includes(l.relation))), options: (ch.etapes ?? []).map((e, n) => ({ valeur: n, libelle: e.titre || `Étape ${n + 1}` })) })).join('\n')}
<p class="studio-petit">« Abandonner » et « Enregistrer » sont mis d'office à la fin.</p>
${boutonsDuCycle(o, ch)}`;
    case 'calendar': {
      const date = (k) => o.dates.includes(k.chemin);
      const type = o.champs.find((k) => k.chemin === ch.debut)?.type;
      return `<div class="studio-creation-paire">
${champ({ cle: cle('debut'), type: 'choix', label: 'Date de début', valeur: ch.debut, options: optionsDeChamps(o, date) })}
${champ({ cle: cle('fin'), type: 'choix', label: 'Date de fin', placeholder: 'Le même jour', valeur: ch.fin, options: optionsDeChamps(o, (k) => date(k) && k.chemin !== ch.debut && k.type === type) })}
${champ({ cle: cle('libelle'), type: 'choix', label: 'Texte affiché', valeur: ch.libelle, options: optionsDeChamps(o, (k) => !k.long) })}
${champ({ cle: cle('planning'), type: 'choix', label: 'Une ligne du planning par', placeholder: 'Un seul planning', valeur: ch.ligne, options: optionsDeChamps(o, (k) => ['relation', 'reference', 'enum'].includes(k.type)) })}
${champ({ cle: cle('couleur'), type: 'choix', label: 'Couleur selon', placeholder: 'Une seule couleur', valeur: ch.couleur, options: optionsDeChamps(o, (k) => k.type === 'enum') })}
${champ({ cle: cle('vue'), type: 'choix', label: 'S\'ouvre sur', valeur: ch.vue ?? 'month', options: [{ valeur: 'day', libelle: 'Le jour' }, { valeur: 'week', libelle: 'La semaine' }, { valeur: 'month', libelle: 'Le mois' }] })}
${champFiltre(o, ch.filtre)}
${champOuvre(o, ch, 'Un élément ouvre')}
</div>`;
    }
    default: return indicateurs(c, ch);
  }
}

function indicateurs(c, ch) {
  const { reponse: rep } = c;
  const liste = ch.indicateurs ?? [];
  const cartes = liste.map((x, i) => {
    const o = rep.objetsCites?.[x.entite] ?? rep.objet;
    const nombres = o.champs.filter((k) => ['integer', 'decimal', 'amount'].includes(k.type));
    const mesures = [{ valeur: 'count', libelle: 'Combien il y en a' }, ...nombres.flatMap((k) => [{ valeur: `sum:${k.chemin}`, libelle: `Total : ${k.label}` }, { valeur: `avg:${k.chemin}`, libelle: `Moyenne : ${k.label}` }])];
    const groupes = o.champs.filter((k) => ['enum', 'boolean', 'relation', 'reference'].includes(k.type)).map((k) => ({ valeur: k.chemin, libelle: k.label }));
    const mois = o.dates.map((d) => ({ valeur: `month:${d}`, libelle: `${o.champs.find((k) => k.chemin === d)?.label}, par mois` }));
    const k = (nom) => cle(`indicateur:${i}:${nom}`);
    return `<section class="studio-creation-indicateur" aria-label="Indicateur ${i + 1}"><div class="studio-surface-tete"><strong>Indicateur ${i + 1}</strong><wf-button ghost icon="x" data-action="creation-indicateur-retirer" data-position="${i}"${liste.length < 2 || enLecture() ? ' disabled' : ''}><span class="wf-sr">${`Retirer l'indicateur ${i + 1}`}</span></wf-button></div>
<div class="studio-creation-paire">
${champ({ cle: k('genre'), type: 'choix', label: 'Montré par', valeur: x.genre, options: [{ valeur: 'chiffre', libelle: 'Un chiffre' }, { valeur: 'graphique', libelle: 'Un graphique' }, { valeur: 'tableau', libelle: 'Un tableau' }] })}
${champ({ cle: k('entite'), type: 'choix', label: 'Objet', valeur: x.entite, options: rep.objets.map((y) => ({ valeur: y.nom, libelle: y.label })) })}
${champ({ cle: k('mesure'), type: 'choix', label: 'Ce qu\'on compte', valeur: x.mesure ?? 'count', options: mesures })}
${x.genre === 'chiffre' ? '' : champ({ cle: k('groupe'), type: 'choix', label: 'Réparti par', placeholder: 'Choisir un champ', valeur: x.groupe ?? null, options: [...groupes, ...mois] })}
${o.filtres.length ? champ({ cle: k('filtre'), type: 'choix', label: 'Données comptées', placeholder: 'Toutes', valeur: x.filtre ?? null, options: o.filtres.map((f) => ({ valeur: f.nom, libelle: `Règle : ${f.label}` })) }) : ''}
${champ({ cle: k('libelle'), label: 'Libellé', valeur: x.libelle ?? '', aide: 'Vide : tiré des choix.' })}
</div></section>`;
  }).join('\n');
  return `${cartes}<div><wf-button ghost icon="plus" data-action="creation-indicateur-ajouter"${enLecture() ? ' disabled' : ''}>Ajouter un indicateur</wf-button></div>`;
}

/** Ce qui accompagne l'écran : son entrée de menu, et les rôles qui ouvriront la fonctionnalité. */
function avec(c) {
  const rep = c.reponse;
  const m = rep.menu;
  const { groupes, repris, nouveau } = rep.menus;
  const noms = [...new Set([...groupes, nouveau])];
  const ouvrent = rep.roles.filter((r) => r.ouvre);
  const autres = rep.roles.filter((r) => !r.ouvre);
  return `${coche('menu', 'Au menu de l\'application', Boolean(m))}
${m ? `<div class="studio-creation-paire">
${champ({ cle: cle('menu-libelle'), label: 'Libellé au menu', valeur: m.libelle ?? '', aide: 'Vide : le titre de l\'écran.' })}
${champIcone({ cle: cle('menu-icone'), valeur: m.icone ?? null })}
${repris ? `<p class="studio-petit">${echapper(`Le groupe « ${repris} » reprend déjà toutes les entrées de ce module.`)}</p>` : champ({ cle: cle('menu-groupe'), type: 'choix', label: 'Groupe du menu', valeur: m.groupe, options: noms.map((g) => ({ valeur: g, libelle: groupes.includes(g) ? g : `${g} (nouveau groupe)` })) })}
</div>` : ''}
<p class="studio-petit" data-creation-acces>${echapper(ouvrent.length ? `Rôles qui y ont accès : ${ouvrent.map((r) => r.label).join(', ')}.` : rep.roles.length ? 'Aucun rôle n\'a encore accès à cette fonctionnalité.' : 'Ce module n\'a pas encore de rôle : personne ne verra l\'écran tant qu\'il n\'en a pas.')}</p>
${autres.length ? `<details class="studio-creation-technique"${ouvrent.length && !(c.demande.roles ?? []).length ? '' : ' open'}><summary>Donner l'accès à un autre rôle</summary>${groupeDeCases('Rôles', 'Toute la fonctionnalité leur sera ouverte, pas seulement cet écran.', autres.map((r) => coche(`role:${r.nom}`, r.label, (c.demande.roles ?? []).includes(r.nom))))}</details>` : ''}`;
}

const NOMS_CREATION = { list: 'la liste', form: 'le formulaire', masterDetail: 'l\'écran', dashboard: 'le tableau de bord', wizard: 'l\'assistant de saisie', calendar: 'le calendrier' };
function pied(c) {
  const rep = c.reponse;
  const element = { sorte: 'fonctionnalite', module: rep.module, nom: rep.fonctionnalite };
  const manque = c.nomRefuse ?? rep.refus?.message;
  const libelle = `Créer ${NOMS_CREATION[rep.forme]}${rep.ecrans?.length > 1 ? ' et son formulaire' : ''}`;
  return `${statutSaisie(cleFiche(element))}
<p class="studio-petit studio-creation-refus" role="status" data-creation-refus>${manque ? echapper(`${manque.charAt(0).toUpperCase()}${manque.slice(1)}.`) : ''}</p>
<div class="studio-actions"><wf-button primary icon="check" data-action="creation-creer"${manque || !rep.operations || enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button><wf-button ghost data-action="creation-annuler">Annuler</wf-button></div>`;
}

function rendu(c) {
  const rep = c.reponse;
  if (rep.refus) return `<wf-empty title="L'écran s'affichera ici" icon="monitor">${echapper(`${rep.refus.message.charAt(0).toUpperCase()}${rep.refus.message.slice(1)}.`)}</wf-empty>`;
  const a = rep.apercu;
  const [e] = a?.ecrans ?? [];
  const montre = rep.ecrans.find((x) => x.id === rep.montre);
  const segments = rep.ecrans.length > 1 ? `<wf-segmented data-creation-montre label="Écran montré" items="${rep.ecrans.map((x) => `${x.id === rep.montre ? '*' : ''}${MODELES_ECRAN[x.forme] ?? x.forme}`).join('|')}"></wf-segmented>` : '';
  const personas = a?.personas?.length ? `${champ({ cle: cle('persona'), type: 'choix', label: 'Voir comme', valeur: a.persona, options: a.personas.map((p) => ({ valeur: p.id, libelle: `${libellePersona(p)}${p.visibles ? '' : ' (n\'y a pas accès)'}` })), lecture: false })}` : '';
  const oubli = (rep.remarques ?? []).find((x) => x.code === 'obligatoire-oublie' && x.membres);
  // Le même obligatoire peut manquer à l'écran et à la fiche qu'il ouvre : une remarque se lit une fois.
  const remarques = [...new Map((rep.remarques ?? []).map((x) => [x.message, x])).values()];
  const savoir = remarques.length ? `<wf-alert variant="warning" title="À savoir avant de créer" data-creation-remarques><ul>${remarques.map((x) => `<li data-remarque="${echapper(x.code)}">${echapper(x.message)}${x.code === 'role-sans-droit' ? ` <a href="${echapper(adresseDe({ sorte: 'droits', module: rep.module }))}">Voir les droits</a>` : ''}</li>`).join('')}</ul>${oubli && ['form', 'wizard'].includes(rep.forme) ? `<wf-button data-action="creation-remettre" data-element="${echapper(oubli.membres.join(' '))}"${enLecture() ? ' disabled' : ''}>Les ajouter</wf-button>` : ''}</wf-alert>` : '';
  const html = e?.html ?? rep.statique?.html ?? '';
  return `<div class="studio-vu-par">${segments}${personas}</div>
<div data-creation-ecran-rendu="${echapper(rep.montre)}"${c.enCours ? ' aria-busy="true"' : ''}>${fenetreInerte(html, montre?.titre ?? rep.titre)}</div>
${legendeConditions(e?.conditions ?? rep.statique?.conditions ?? [])}
<p class="studio-petit" data-creation-source>${echapper(e ? 'Schéma de l\'écran, rempli avec le jeu d\'essai. L\'application aura son propre habillage : « Essayer l\'application » la montre après la création.' : `Rendu sans données : ${rep.statique?.raison ?? 'le jeu d\'essai n\'a rien à montrer ici'}.`)}</p>
${savoir}`;
}

// ---- Préparation -----------------------------------------------------------------------------------------------------

/** Prépare l'écran d'après les choix ; seule la dernière demande partie est dessinée. */
export async function preparer(c = courante()) {
  if (!c) return;
  clearTimeout(c.minuterie);
  c.minuterie = null;
  c.numero += 1;
  const { numero } = c;
  c.enCours = true;
  const [module, fonctionnalite] = c.cle.split('/');
  let reponse = null;
  let erreur = null;
  try { reponse = await appeler('POST', '/api/ecrans/preparer', { module, fonctionnalite, ...c.demande }); } catch (e) { erreur = e.message; }
  if (etat.creation !== c || c.numero !== numero) return;
  Object.assign(c, { reponse: reponse ?? c.reponse, erreur, enCours: false, empreinteIndex: etat.index?.empreinte });
  if (courante()) redessiner(c);
}

/** Redessine la page ; sous un texte en cours de frappe, seulement le rendu et le pied (le champ garde le curseur). */
function redessiner(c) {
  const actif = document.activeElement;
  const frappe = actif?.closest?.('[data-creation-ecran]') && actif.matches('textarea, input:not([type="checkbox"]):not([type="radio"])');
  const zones = ['pied', 'rendu'].map((z) => racine.querySelector(`[data-creation-${z}]`));
  if (!frappe || zones.some((z) => !z) || c.erreur || !c.reponse?.objet) { dessiner(); return; }
  zones[0].innerHTML = pied(c);
  zones[1].innerHTML = rendu(c);
  contenuPerime();
  etat.aRedessiner = true;
}

/** Après le dessin de la page : première préparation, ou nouvelle si le modèle a changé depuis. */
export function chargerCreation() {
  const c = courante();
  if (!c || c.enCours || c.erreur) return;
  if (!c.reponse || c.empreinteIndex !== etat.index?.empreinte) preparer(c);
}

// ---- Gestes ----------------------------------------------------------------------------------------------------------

/** Choix en cours, copiés de ce que le serveur a proposé au premier changement. Null tant qu'il ne l'a pas dit. */
function aModifier(c) {
  if (!c.reponse?.objet || (c.enCours && !c.demande.choix)) return null;
  const { entite, forme, menu, choix: ch } = c.reponse;
  c.demande = { ...c.demande, entite, forme, menu: c.demande.menu === undefined ? menu : c.demande.menu, choix: c.demande.choix ?? structuredClone(ch) };
  return c.demande.choix;
}
const basculer = (liste, x, oui) => (oui ? [...(liste ?? []).filter((y) => y !== x), x] : (liste ?? []).filter((y) => y !== x));
const groupesDe = (c, ch) => (c.reponse.forme === 'wizard' ? ch.etapes : c.reponse.forme === 'form' ? ch.sections : null);

/** Un champ de la page a changé (événement « change », ou « input » pour un texte). */
export function changerCreation(hote, { frappe = false } = {}) {
  const c = courante();
  if (!c || enLecture()) return;
  const [, nom, ...reste] = hote.dataset.cleChamp.split(':');
  const x = reste.join(':');
  const texte = ['texte', 'zone'].includes(hote.dataset.typeChamp);
  // Un texte est suivi à la frappe : sa sortie n'apporte rien de plus.
  if (texte && !frappe) return;
  const lu = lireChamp(hote);
  const v = texte ? hote.querySelector('input, textarea').value : lu.valeur;
  if (nom === 'persona') { c.demande.persona = v; preparer(c); return; }
  if (nom === 'fonctionnalite') { if (v && v !== c.cle) { const [m, f] = v.split('/'); location.hash = adresseCreation(m, f); } return; }
  if (nom === 'entite') {
    // Un autre objet : la forme reste, les choix repartent de ce qu'il propose.
    c.demande = { ...c.demande, entite: v, forme: c.reponse.forme, choix: null, menu: undefined };
    preparer(c);
    return;
  }
  const ch = aModifier(c);
  if (!ch) return;
  const d = c.demande;
  const rang = Number(reste[0]);
  const typeDe = (chemin) => c.reponse.objet.champs.find((k) => k.chemin === chemin)?.type;
  switch (nom) {
    case 'titre': d.titre = v; break;
    case 'nom': c.nomRefuse = v.trim() && lu.erreur ? lu.erreur.replace(/\.$/, '') : null; d.nom = v.trim() || null; break;
    case 'colonne': ch.colonnes = basculer(ch.colonnes, x, v); if (!v) ch.filtres = basculer(ch.filtres, x, false); break;
    case 'filtre': ch.filtres = basculer(ch.filtres, x, v); break;
    case 'recherche': ch.recherche = basculer(ch.recherche, x, v); break;
    case 'filtre-donnees': ch.filtre = v; break;
    case 'ouvre': ch.ouvre = v; if (!v || !v.nouveau) d.montre = null; break;
    case 'tri': ch.tri = v ? [`${String(ch.tri?.[0] ?? '').startsWith('-') ? '-' : ''}${v}`] : []; break;
    case 'sens': if (ch.tri?.[0]) ch.tri = [`${v === 'desc' ? '-' : ''}${ch.tri[0].replace(/^-/, '')}`]; break;
    case 'transition': {
      // Dans l'ordre du cycle, quel que soit celui des clics.
      const choisies = basculer(ch.transitions, x, v);
      ch.transitions = c.reponse.objet.transitions.map((t) => t.id).filter((t) => choisies.includes(t));
      break;
    }
    case 'ligne': ch.lignes = basculer(ch.lignes, x, v); break;
    case 'champ': {
      const g = groupesDe(c, ch);
      if (!g) ch.champs = basculer(ch.champs, x, v);
      else if (v) g.at(-1).champs = [...(g.at(-1).champs ?? []), x];
      else for (const s of g) s.champs = basculer(s.champs, x, false);
      break;
    }
    case 'rangement': for (const [i, s] of groupesDe(c, ch).entries()) s.champs = i === v ? [...s.champs, x] : basculer(s.champs, x, false); break;
    case 'rangement-titre': groupesDe(c, ch)[rang].titre = v; break;
    case 'ligne-etape': for (const [i, s] of ch.etapes.entries()) s.lignes = basculer(s.lignes, x, i === v); break;
    case 'indicateur': {
      const ind = ch.indicateurs[rang];
      const k = reste[1];
      if (k === 'entite') ch.indicateurs[rang] = { genre: ind.genre, entite: v, mesure: 'count', filtre: null };
      else if (k === 'libelle') ind.libelle = v.trim() || undefined;
      else ind[k] = v;
      break;
    }
    case 'planning': ch.ligne = v; break;
    case 'debut': ch.debut = v; if (ch.fin === v || typeDe(ch.fin) !== typeDe(v)) ch.fin = null; break;
    case 'menu': d.menu = v ? {} : null; break;
    case 'menu-libelle': d.menu = { ...d.menu, libelle: v.trim() || undefined }; break;
    case 'menu-icone': d.menu = { ...d.menu, icone: v ?? undefined }; break;
    case 'menu-groupe': d.menu = { ...d.menu, groupe: v }; break;
    case 'role': d.roles = basculer(d.roles, x, v); break;
    // Les cases « creer », « enregistrer », « supprimer » et les choix du calendrier portent le nom du choix.
    default: ch[nom] = v;
  }
  if (!frappe) { preparer(c); return; }
  // La demande suivante remplacera celle-ci : le bouton attend l'état que montre la page.
  clearTimeout(c.minuterie);
  c.minuterie = setTimeout(() => preparer(c), DELAI_FRAPPE);
}

/** Une autre forme : le titre saisi reste, les choix repartent de ceux de la forme. */
export function choisirForme(forme) {
  const c = courante();
  if (!c?.reponse?.objet || enLecture()) return;
  c.demande = { ...c.demande, entite: c.reponse.entite, forme, choix: null, menu: undefined, montre: null };
  preparer(c).then(() => racine.querySelector('[data-creation-forme]:checked')?.focus());
}

/** Écran montré à droite : celui qu'on crée, ou la fiche créée avec. */
export function montrerEcranCree(indice) {
  const c = courante();
  if (!c) return;
  c.demande.montre = indice === 1 ? 'compagnon' : null;
  preparer(c).then(() => racine.querySelector('[data-creation-montre] [aria-checked="true"]')?.focus());
}

/** Boutons de la page (data-action="creation-…"). */
export async function agirCreation(action, bouton) {
  const c = courante();
  if (!c) return;
  if (action === 'creation-annuler') { clearTimeout(c.minuterie); etat.creation = null; location.hash = '#/modele/ecrans'; return; }
  if (action === 'creation-creer') { await creer(c); return; }
  if (enLecture() || bouton.getAttribute('aria-disabled') === 'true') return;
  const ch = aModifier(c);
  if (!ch) return;
  const i = Number(bouton.dataset.position);
  const g = groupesDe(c, ch);
  if (action === 'creation-ordre') {
    const x = bouton.dataset.element;
    const liste = bouton.dataset.panneau === 'colonnes' ? ch.colonnes : (g ?? [ch]).find((s) => s.champs.includes(x))?.champs;
    const de = liste?.indexOf(x) ?? -1;
    const vers = de + (bouton.dataset.position === 'monter' ? -1 : 1);
    if (de < 0 || vers < 0 || vers >= liste.length) return;
    liste.splice(vers, 0, ...liste.splice(de, 1));
  }
  if (action === 'creation-rangement-ajouter') g.push({ titre: `${c.reponse.forme === 'wizard' ? 'Étape' : 'Section'} ${g.length + 1}`, champs: [], ...(c.reponse.forme === 'wizard' ? { lignes: [] } : {}) });
  if (action === 'creation-rangement-retirer') {
    // Ce que tenait la section retirée passe à sa voisine : rien ne disparaît de l'écran sans qu'on le décoche.
    const [r] = g.splice(i, 1);
    const voisin = g[Math.max(0, i - 1)];
    voisin.champs = [...voisin.champs, ...r.champs];
    if (r.lignes?.length) voisin.lignes = [...(voisin.lignes ?? []), ...r.lignes];
  }
  if (action === 'creation-indicateur-ajouter') ch.indicateurs.push({ genre: 'chiffre', entite: c.reponse.entite, mesure: 'count', filtre: null });
  if (action === 'creation-indicateur-retirer') ch.indicateurs.splice(i, 1);
  if (action === 'creation-remettre') {
    const membres = bouton.dataset.element.split(' ');
    const lignes = c.reponse.objet.lignes.map((l) => l.relation);
    for (const m of membres) {
      if (!lignes.includes(m)) g[0].champs.push(m);
      else if (c.reponse.forme === 'wizard') g[0].lignes = [...(g[0].lignes ?? []), m];
      else ch.lignes = [...(ch.lignes ?? []), m];
    }
  }
  await preparer(c);
}

/** « Créer » : les opérations préparées partent en une saisie, gardée par l'empreinte de la fonctionnalité. */
async function creer(c) {
  if (enLecture()) return;
  // Une frappe encore en attente : ce qui se crée est ce que la page vient de montrer.
  if (c.minuterie || c.enCours) await preparer(c);
  const rep = c.reponse;
  if (!rep?.operations || c.nomRefuse || etat.creation !== c) return;
  const element = { sorte: 'fonctionnalite', module: rep.module, nom: rep.fonctionnalite };
  const { empreinteElement } = ficheDe(element) ?? {};
  if (empreinteElement !== rep.empreinteElement) {
    await preparer(c);
    etat.statutSaisie = { cle: cleFiche(element), variant: 'avertissement', texte: 'La fonctionnalité vient de changer ailleurs. L\'écran a été préparé de nouveau : relisez-le, puis créez-le.' };
    dessiner();
    return;
  }
  const [operation, ...suite] = rep.operations;
  const vers = adresseDe({ sorte: 'ecran', module: rep.module, fonctionnalite: rep.fonctionnalite, nom: rep.nom });
  const r = await envoyer({ element, operation, suite, apres: () => { etat.creation = null; etat.focusFiche = true; porterStatut(vers); location.hash = vers; } });
  // Refusée (fonctionnalité changée ailleurs, conversation commencée) : la page garde les choix et prépare de nouveau.
  if (!r && etat.creation === c) await preparer(c);
}
