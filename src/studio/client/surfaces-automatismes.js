// Studio, client : surfaces de saisie de la vue « Automatismes » (maquette UX-L5 ; docs/studio.md, « Automatismes ») :
// horaire et condition d'un traitement planifié, attente et tentatives d'un service externe, modèle et moment
// d'attribution d'un numéro automatique, message ou transition d'une réaction, retraits, et la page « Ajouter un
// automatisme ». Jamais de JSON : chaque geste est une suite d'opérations typées, écrite d'un seul tenant.
// L'adresse et le mot de passe d'un service ne se saisissent pas ici : l'exploitant les règle à l'installation.
import { appeler } from './api.js';
import { echapper } from './commun.js';
import { etat, sansAssistant } from './etat.js';
import { cleFiche } from './modele.js';
import { bandeauGarde, boutonGeste, champ, confirmation, constructeurs, derivations, enLecture, formulaire, statutSaisie, valeurDuPanneau } from './saisie.js';

const boutonPanneau = (id, libelle, icone = 'plus') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`;
const options = (paires) => paires.map(([valeur, libelle]) => ({ valeur, libelle }));
/** Une valeur écrite hors des choix proposés reste montrée, telle quelle. */
const avecActuelle = (liste, valeur, libelle) => (valeur === null || valeur === undefined || liste.some((o) => o.valeur === valeur) ? liste : [{ valeur, libelle }, ...liste]);
const sansAccent = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Noms techniques tirés d'un libellé, libres parmi `pris` : rappel-des-retards, RappelDesRetards, rappelDesRetards. */
export function nomLibre(libelle, forme, pris = []) {
  const mots = sansAccent(libelle).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!mots.length || !/^[a-z]/.test(mots[0])) mots.unshift('automatisme');
  const base = forme === 'tirets' ? mots.join('-') : forme === 'evenement' ? mots.map(majuscule).join('') : mots[0] + mots.slice(1).map(majuscule).join('');
  let nom = base;
  for (let i = 2; pris.includes(nom); i += 1) nom = forme === 'tirets' ? `${base}-${i}` : `${base}${i}`;
  return nom;
}

// ---- Horaire d'un traitement ---------------------------------------------------------------------------------------

const FREQUENCES = options([['jour', 'Chaque jour'], ['semaine', 'Chaque semaine'], ['mois', 'Chaque mois'], ['intervalle', 'À intervalle régulier']]);
const JOURS = options([['monday', 'Lundi'], ['tuesday', 'Mardi'], ['wednesday', 'Mercredi'], ['thursday', 'Jeudi'], ['friday', 'Vendredi'], ['saturday', 'Samedi'], ['sunday', 'Dimanche']]);
const JOURS_DU_MOIS = options([...Array.from({ length: 28 }, (_, i) => [i + 1, i ? String(i + 1) : '1er']), ['last', 'Dernier jour du mois']]);
const INTERVALLES = options([['PT5M', '5 minutes'], ['PT10M', '10 minutes'], ['PT15M', '15 minutes'], ['PT20M', '20 minutes'], ['PT30M', '30 minutes'], ['PT1H', '1 heure'], ['PT2H', '2 heures'], ['PT3H', '3 heures'], ['PT4H', '4 heures'], ['PT6H', '6 heures'], ['PT8H', '8 heures'], ['PT12H', '12 heures']]);

/** Champs qui disent un horaire (forme de `schedule` : daily, weekly, monthly, every). */
function lireHoraire(s = {}) {
  if (s.weekly) return { frequence: 'semaine', jour: s.weekly.day, heure: s.weekly.at };
  if (s.monthly) return { frequence: 'mois', jourDuMois: s.monthly.day, heure: s.monthly.at };
  if (s.every) return { frequence: 'intervalle', intervalle: s.every };
  return { frequence: 'jour', heure: s.daily ?? '08:00' };
}

/** « 8 h 30 », « 8:30 » ou « 08:30 » : l'heure comme le modèle l'écrit, ou null. */
export function heureLue(texte) {
  const [, h, m = '00'] = /^\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?\s*$/i.exec(String(texte ?? '')) ?? [];
  return h !== undefined && Number(h) < 24 && Number(m) < 60 ? `${h.padStart(2, '0')}:${m}` : null;
}

/** Horaire du modèle, d'après les champs du formulaire, ou { erreurDerivee }. */
export function horaireDesValeurs(v) {
  if (v.frequence === 'intervalle') return { periodicite: { every: v.intervalle } };
  const heure = heureLue(v.heure);
  if (!heure) return { erreurDerivee: 'Écrivez l\'heure comme 8 h 30 ou 08:30.' };
  if (v.frequence === 'semaine') return { periodicite: { weekly: { day: v.jour, at: heure } } };
  if (v.frequence === 'mois') return { periodicite: { monthly: { day: v.jourDuMois, at: heure } } };
  return { periodicite: { daily: heure } };
}
derivations.push((v, _element, contexte) => (contexte?.horaire ? { ...horaireDesValeurs(v), ...(contexte.objet ? { pourChaque: { entite: contexte.objet, filtre: v.condition } } : {}) } : null));

function champsHoraire(id, horaire) {
  const h = lireHoraire(horaire);
  const v = (nom, defaut) => valeurDuPanneau(id, nom, defaut) ?? defaut;
  const frequence = v('frequence', h.frequence);
  return [
    champ({ cle: `${id}:frequence`, nom: 'frequence', type: 'choix', label: 'Fréquence', valeur: frequence, options: FREQUENCES, recharger: true }),
    ...(frequence === 'semaine' ? [champ({ cle: `${id}:jour`, nom: 'jour', type: 'choix', label: 'Jour', valeur: v('jour', h.jour ?? 'monday'), options: JOURS })] : []),
    ...(frequence === 'mois' ? [champ({ cle: `${id}:jourDuMois`, nom: 'jourDuMois', type: 'choix', label: 'Jour du mois', valeur: v('jourDuMois', h.jourDuMois ?? 1), options: JOURS_DU_MOIS })] : []),
    ...(frequence === 'intervalle'
      ? [champ({ cle: `${id}:intervalle`, nom: 'intervalle', type: 'choix', label: 'Toutes les', valeur: v('intervalle', h.intervalle ?? 'PT1H'), options: INTERVALLES })]
      : [champ({ cle: `${id}:heure`, nom: 'heure', label: 'Heure', requis: true, valeur: v('heure', h.heure ?? '08:00'), aide: 'Ex. 8 h 30' })]),
  ];
}

// ---- Réactions : ce qu'un traitement déclenche -----------------------------------------------------------------------

/** Champs qui choisissent ce qui se passe : un message à un rôle, ou une transition que le système franchit. */
function champsReaction(id, { roles, transitions }) {
  const v = (nom, defaut = null) => valeurDuPanneau(id, nom, defaut);
  const sortes = [...(roles.length ? [['message', 'Envoyer un message']] : []), ...(transitions.length ? [['transition', 'Faire avancer l\'enregistrement']] : [])];
  if (!sortes.length) return null;
  const demandee = v('sorteReaction', sortes[0][0]);
  const sorte = sortes.some(([s]) => s === demandee) ? demandee : sortes[0][0];
  return [
    champ({ cle: `${id}:sorteReaction`, nom: 'sorteReaction', type: 'choix', label: 'Ce qui se passe', valeur: sorte, options: options(sortes), recharger: true }),
    ...(sorte === 'message'
      ? [
        champ({ cle: `${id}:role`, nom: 'role', type: 'choix', label: 'Prévenir', requis: true, valeur: v('role'), placeholder: 'Choisir un rôle', options: roles.map((r) => ({ valeur: r.nom, libelle: r.label })) }),
        champ({ cle: `${id}:objetMessage`, nom: 'objetMessage', label: 'Objet du message', requis: true, valeur: v('objetMessage', '') }),
        champ({ cle: `${id}:texteMessage`, nom: 'texteMessage', type: 'zone', label: 'Texte du message', valeur: v('texteMessage', '') }),
      ]
      : [champ({ cle: `${id}:transition`, nom: 'transition', type: 'choix', label: 'Transition', requis: true, valeur: v('transition'), placeholder: 'Choisir', options: transitions.map((t) => ({ valeur: t.id, libelle: t.label })), aide: 'Seules les transitions faites par le système sont proposées.' })]),
  ];
}

/** Opérations qui ajoutent une réaction à un événement, d'après les champs de champsReaction. */
function operationsReaction({ module, fonctionnalite, evenement, objet, titre, pris }, v) {
  const abonnement = nomLibre(titre, 'tirets', pris.reactions);
  if (v.sorteReaction === 'transition') {
    return [{ op: 'ajouterAbonnement', module, fonctionnalite, abonnement, label: titre, evenement, reaction: { transition: v.transition } }];
  }
  const message = nomLibre(titre, 'tirets', pris.messages);
  return [
    { op: 'ajouterNotification', module, notification: message, definition: { label: titre, ...(objet ? { entity: objet } : { event: evenement }), subject: v.objetMessage, ...(v.texteMessage ? { body: v.texteMessage } : {}) } },
    { op: 'ajouterAbonnement', module, fonctionnalite, abonnement, label: titre, evenement, reaction: { notify: { to: { role: v.role }, template: message } } },
  ];
}
derivations.push((v, element, contexte) => (contexte?.reaction ? { operations: operationsReaction({ ...contexte.reaction, titre: v.titre }, v) } : null));
/** Opérations toutes faites par une dérivation (création, réaction). */
constructeurs.operationsDerivees = (_f, { operations }) => (operations?.length ? { operations } : { erreur: 'rien à enregistrer' });

// ---- Fiche d'un automatisme --------------------------------------------------------------------------------------------

const elementDe = (a) => ({ sorte: 'automatisme', module: a.module, fonctionnalite: a.fonctionnalite, nom: a.nom });
const tete = (element, cles) => `${bandeauGarde()}${statutSaisie(cleFiche(element))}${cles.map((c) => confirmation(c)).join('')}`;
const vueDe = (module) => ({ sorte: 'module', module, vue: 'automatismes' });

function proprietes(a, op, attribut) {
  const k = `${attribut}:${a.module}:${a.nom}`;
  const element = elementDe(a);
  const saisie = (changements) => ({ element, op: { op, module: a.module, element: a.nom, changements } });
  return `<div class="studio-formulaire-champs" data-proprietes-automatisme>
${champ({ cle: `${k}:label`, label: 'Nom', valeur: a.label, vide: 'refus', saisie: saisie({ label: '$' }) })}
${champ({ cle: `${k}:description`, type: 'zone', label: 'Description', valeur: a.definition?.description ?? '', saisie: saisie({ description: '$' }) })}
</div>`;
}

/** Suppression d'un traitement : ses réactions, lui, son message et son événement s'ils ne servent qu'à lui. */
constructeurs.supprimerTraitement = (f, { module, fonctionnalite, element }) => {
  const t = f?.traitement;
  if (!t) return { erreur: 'ce traitement n\'est plus dans le modèle' };
  const seul = !t.evenementPartage;
  return {
    operations: [
      { op: 'supprimerAutomatisme', module, fonctionnalite, element },
      ...(seul ? t.reactions.map((r) => ({ op: 'supprimerAbonnement', module, fonctionnalite: r.fonctionnalite, abonnement: r.id })) : []),
      ...(seul ? t.messages.map((m) => ({ op: 'supprimerNotification', module, notification: m })) : []),
      ...(seul ? [{ op: 'supprimerEvenement', module, evenement: t.evenement }] : []),
    ],
  };
};

/** Surfaces de la fiche d'un traitement planifié. */
export function surfacesTraitement(a) {
  const t = a.traitement;
  const element = elementDe(a);
  const k = `automatisme:${a.module}:${a.fonctionnalite}:${a.nom}`;
  const args = { module: a.module, fonctionnalite: a.fonctionnalite, element: a.nom };
  const idH = `${k}:horaire`;
  const idR = `${k}:reaction`;
  const conditions = t.conditions.map((c) => ({ valeur: c.nom, libelle: c.label }));
  const horaire = formulaire({
    id: idH, titre: 'Quand', element, bouton: 'Enregistrer l\'horaire', niveau: 3, rester: true, contexte: { horaire: true, objet: t.objet?.nom ?? null },
    champs: [
      ...champsHoraire(idH, t.horaire),
      ...(t.objet ? [champ({ cle: `${idH}:condition`, nom: 'condition', type: 'choix', label: `Pour chaque « ${t.objet.label} » qui remplit`, requis: true, valeur: valeurDuPanneau(idH, 'condition', t.condition), options: avecActuelle(conditions, t.condition, t.condition) })] : []),
    ],
    op: { op: 'job.modifierPlanification', module: a.module, element: a.nom, changements: { periodicite: '$periodicite', ...(t.objet ? { pourChaque: '$pourChaque' } : {}) } },
  });
  const champs = etat.panneau === idR ? champsReaction(idR, t.choix) : null;
  const ajout = champs ? formulaire({
    id: idR, titre: 'Ajouter ce qui se passe', element, bouton: 'Ajouter', rester: true,
    contexte: { reaction: { module: a.module, fonctionnalite: a.fonctionnalite, evenement: t.evenement, objet: t.objet?.nom ?? null, pris: t.pris } },
    champs: [champ({ cle: `${idR}:titre`, nom: 'titre', label: 'En quelques mots, à l\'infinitif', requis: true, valeur: valeurDuPanneau(idR, 'titre', ''), aide: 'Ex. Prévenir l\'acheteur' }), ...champs],
    op: { construire: 'operationsDerivees', args: { operations: '$operations' } },
  }) : (t.choix.roles.length || t.choix.transitions.length ? `<div class="studio-actions">${boutonPanneau(idR, 'Ajouter ce qui se passe')}</div>` : '');
  return {
    tete: tete(element, [k]), proprietes: proprietes(a, 'job.modifierPlanification', 'traitement'), horaire, ajout,
    supprimer: boutonGeste({
      libelle: 'Supprimer', cle: k, element, construire: 'supprimerTraitement', args, titre: `Supprimer « ${a.label} » ?`, ouvrir: vueDe(a.module),
      note: t.evenementPartage ? 'Ses réactions restent : un autre élément les déclenche aussi.' : t.reactions.length ? `Ce qu'il déclenche part avec lui : ${t.reactions.map((r) => r.label).join(' ; ')}.` : undefined,
    }),
  };
}

const ATTENTES = options([5, 10, 20, 30].map((s) => [s, `${s} secondes`]));
const TENTATIVES = options(Array.from({ length: 9 }, (_, n) => [n, n ? `${n} fois` : 'Ne pas réessayer']));
derivations.push((v, _element, contexte) => (contexte?.service ? { delai: `PT${v.attente}S` } : null));

/** Surfaces de la fiche d'un service externe. `tentatives` : le nombre choisi, que la frise montre avant l'enregistrement. */
export function surfacesService(a) {
  const s = a.service;
  const element = elementDe(a);
  const k = `automatisme:${a.module}:${a.fonctionnalite}:${a.nom}`;
  const args = { module: a.module, fonctionnalite: a.fonctionnalite, element: a.nom };
  const id = `${k}:essais`;
  const tentatives = valeurDuPanneau(id, 'tentatives', s.tentatives);
  return {
    tentatives,
    tete: tete(element, [k]), proprietes: proprietes(a, 'service.modifierService', 'service'),
    essais: formulaire({
      id, titre: 'Si le service ne répond pas', element, bouton: 'Enregistrer', niveau: 3, rester: true, contexte: { service: true },
      champs: [
        champ({ cle: `${id}:attente`, nom: 'attente', type: 'choix', label: 'Attendre une réponse pendant', valeur: valeurDuPanneau(id, 'attente', s.delai), options: avecActuelle(ATTENTES, s.delai, `${s.delai} secondes`) }),
        champ({ cle: `${id}:tentatives`, nom: 'tentatives', type: 'choix', label: 'Puis réessayer', valeur: tentatives, options: avecActuelle(TENTATIVES, s.tentatives, `${s.tentatives} fois`), recharger: true }),
      ],
      op: { op: 'service.modifierService', module: a.module, element: a.nom, changements: { delai: '$delai', tentatives: '$tentatives' } },
    }),
    supprimer: boutonGeste({ libelle: 'Supprimer', cle: k, element, op: { op: 'supprimerAutomatisme', ...args }, titre: `Supprimer « ${a.label} » ?`, note: s.appels.length ? 'Une réaction l\'appelle encore : retirez-la d\'abord, elle est nommée plus bas.' : 'Son contrat et ses réponses simulées partent avec lui.', ouvrir: vueDe(a.module) }),
  };
}

// ---- Numéro automatique ------------------------------------------------------------------------------------------------

const MORCEAUX = [['L\'année', '{year}'], ['Le mois', '{month}'], ['Le compteur, 4 chiffres', '{n:4}']];
const champFormat = (id, valeur) => `<div class="studio-champ-format">
${champ({ cle: `${id}:format`, nom: 'format', label: 'Modèle de numéro', requis: true, valeur, aide: 'Le texte libre est gardé tel quel. Les accolades sont remplacées.' })}
<div class="studio-inserer" role="group" aria-label="Insérer dans le modèle de numéro"><span class="studio-petit">Insérer :</span>${MORCEAUX.map(([libelle, texte]) => `<wf-button ghost data-action="automatisme-inserer" data-texte="${echapper(texte)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`).join('')}</div>
</div>`;

const PERIODES = { mensuelle: 'Le compteur repart à 1 chaque mois.', annuelle: 'Le compteur repart à 1 chaque année.', unique: 'Le compteur ne repart jamais à 1.' };
/** Aperçu d'un modèle de numéro ({ exemples, periode } ou { probleme }). */
export const apercuDuNumero = (x) => (x.probleme
  ? `<wf-alert variant="warning" title="Modèle à corriger" data-format-refuse>${echapper(x.probleme)}</wf-alert>`
  : `<ol class="studio-numeros">${(x.exemples ?? []).map((e) => `<li><span class="studio-petit">${echapper(e.date)}</span><strong>${echapper(e.numero)}</strong></li>`).join('')}</ol><p class="studio-petit">${echapper(PERIODES[x.periode] ?? '')}</p>`);

/** Enregistre un numéro : le format s'il a changé, puis le moment où il est attribué. */
constructeurs.numeroAutomatique = (f, { module, entite, attribut, format, moment }) => {
  if (!f || f.erreur) return { erreur: 'ce numéro n\'est plus dans le modèle' };
  const voulue = f.transitions.find((t) => `${t.fonctionnalite}/${t.id}` === moment);
  const garde = (t) => moment === 'plusieurs' || t.id === voulue?.id && t.fonctionnalite === voulue.fonctionnalite;
  const operations = [
    ...(format !== f.format ? [{ op: 'definirReferenceSequentielle', module, entite, attribut, format }] : []),
    ...f.attributions.filter((t) => !garde(t)).map((t) => ({ op: 'retirerAttributionDeReference', module, fonctionnalite: t.fonctionnalite, transition: t.id, attribut })),
    ...(voulue && !f.attributions.some(garde) ? [{ op: 'attribuerReference', module, fonctionnalite: voulue.fonctionnalite, transition: voulue.id, attribut }] : []),
  ];
  return operations.length ? { operations } : { erreur: 'rien n\'a changé' };
};
constructeurs.retirerNumero = (f, { module, entite, attribut }) => (f?.attributions?.length
  ? { erreur: `${f.attributions.map((t) => `la transition « ${t.label} »`).join(' et ')} l'attribue. Choisissez d'abord « Dès la création »` }
  : { op: 'retirerReferenceSequentielle', module, entite, attribut });

export function surfacesNumero(n) {
  const element = { sorte: 'numero', module: n.module, entite: n.entite, nom: n.nom };
  const id = `numero:${n.module}:${n.entite}:${n.nom}`;
  const cle = (t) => `${t.fonctionnalite}/${t.id}`;
  const moment = n.attributions.length > 1 ? 'plusieurs' : n.attributions.length ? cle(n.attributions[0]) : 'creation';
  const args = { module: n.module, entite: n.entite, attribut: n.nom };
  return {
    tete: tete(element, [id]),
    nom: champ({ cle: `${id}:label`, label: 'Nom', valeur: n.label, vide: 'refus', saisie: { element, op: { op: 'modifierAttribut', module: n.module, entite: n.entite, attribut: n.nom, changements: { label: '$' } } } }),
    formulaire: formulaire({
      id, titre: 'Format et attribution', element, bouton: 'Enregistrer', niveau: 3, rester: true,
      champs: [
        champFormat(id, valeurDuPanneau(id, 'format', n.format)),
        champ({
          cle: `${id}:moment`, nom: 'moment', type: 'choix', label: 'Attribué', valeur: valeurDuPanneau(id, 'moment', moment),
          options: [
            ...(moment === 'plusieurs' ? [{ valeur: 'plusieurs', libelle: `À la fin de ${n.attributions.map((t) => `« ${t.label} »`).join(' ou de ')}` }] : []),
            { valeur: 'creation', libelle: 'Dès la création' },
            ...n.transitions.map((t) => ({ valeur: cle(t), libelle: `À la fin de « ${t.label} »` })),
          ],
          aide: 'Dès la création, un brouillon abandonné garde son numéro. À la fin d\'une transition, il n\'en a pas encore.',
        }),
      ],
      op: { construire: 'numeroAutomatique', args: { ...args, format: '$format', moment: '$moment' } },
    }),
    retirer: boutonGeste({ libelle: 'Retirer', cle: id, element, construire: 'retirerNumero', args, titre: 'Retirer la numérotation ?', verbe: 'Retirer', note: `Le champ « ${n.label} » reste, avec les numéros déjà donnés. Les prochains enregistrements n'en recevront plus.`, sansUtilise: true, ouvrir: vueDe(n.module) }),
  };
}

// ---- Réaction ------------------------------------------------------------------------------------------------------------

constructeurs.messageDeLaReaction = (f, { module, fonctionnalite, abonnement, role, objet, texte }) => {
  const m = f?.message;
  if (!m) return { erreur: 'cette réaction n\'envoie plus de message' };
  const changements = { ...(objet !== m.objet ? { subject: objet } : {}), ...((texte ?? '') !== m.texte ? { body: texte ?? null } : {}) };
  const notify = f.definition.reaction.notify;
  const operations = [
    ...(role && role !== notify.to?.role ? [{ op: 'modifierAbonnement', module, fonctionnalite, abonnement, changements: { reaction: { notify: { ...notify, to: { role } } } } }] : []),
    ...(Object.keys(changements).length ? [{ op: 'modifierNotification', module, notification: m.nom, changements }] : []),
  ];
  return operations.length ? { operations } : { erreur: 'rien n\'a changé' };
};

export function surfacesReaction(x) {
  const element = { sorte: 'reaction', module: x.module, fonctionnalite: x.fonctionnalite, nom: x.nom };
  const id = `reaction:${x.module}:${x.fonctionnalite}:${x.nom}`;
  const args = { module: x.module, fonctionnalite: x.fonctionnalite, abonnement: x.nom };
  const v = (nom, defaut) => valeurDuPanneau(id, nom, defaut);
  const role = x.definition.reaction?.notify?.to?.role ?? null;
  return {
    tete: tete(element, [id]),
    nom: champ({ cle: `${id}:label`, label: 'En quelques mots, à l\'infinitif', valeur: x.label, vide: 'refus', saisie: { element, op: { op: 'modifierAbonnement', ...args, changements: { label: '$' } } } }),
    message: x.message ? formulaire({
      id, titre: 'Message', element, bouton: 'Enregistrer le message', niveau: 3, rester: true, aide: x.message.partage ? 'D\'autres réactions envoient ce même message : le changer vaut pour elles aussi.' : undefined,
      champs: [
        ...(role ? [champ({ cle: `${id}:role`, nom: 'role', type: 'choix', label: 'Prévenir', valeur: v('role', role), options: x.roles.map((r) => ({ valeur: r.nom, libelle: r.label })) })] : ['<p class="studio-petit">Les personnes prévenues sont calculées par une règle.</p>']),
        champ({ cle: `${id}:objet`, nom: 'objet', label: 'Objet du message', requis: true, valeur: v('objet', x.message.objet) }),
        champ({ cle: `${id}:texte`, nom: 'texte', type: 'zone', label: 'Texte du message', valeur: v('texte', x.message.texte), aide: 'Ce qui est entre doubles accolades est remplacé par la valeur de l\'enregistrement.' }),
      ],
      op: { construire: 'messageDeLaReaction', args: { ...args, role: role ? '$role' : null, objet: '$objet', texte: '$texte' } },
    }) : '',
    transition: x.sorteReaction === 'transition' ? champ({
      cle: `${id}:transition`, type: 'choix', label: 'Transition faite par le système', valeur: x.definition.reaction.transition, options: x.transitions.map((t) => ({ valeur: t.id, libelle: t.label })),
      saisie: { element, op: { op: 'modifierAbonnement', ...args, changements: { reaction: { transition: '$' } } } },
    }) : '',
    retirer: boutonGeste({ libelle: 'Retirer', cle: id, element, op: { op: 'supprimerAbonnement', ...args }, titre: `Ne plus « ${x.label} » ?`, verbe: 'Retirer', ouvrir: vueDe(x.module) }),
  };
}

// ---- Ajouter un automatisme ------------------------------------------------------------------------------------------------

const SORTES = [
  ['traitement', 'Un traitement planifié', 'À date ou à intervalle fixe, l\'application agit sur des enregistrements.', 'classer chaque nuit les brouillons périmés'],
  ['service', 'Un appel à un service externe', 'L\'application prévient un autre système et range sa réponse. Il faut le contrat de ce service.', 'passer la commande au fournisseur'],
  ['numero', 'Un numéro automatique', 'Chaque enregistrement reçoit un numéro qui se suit.', 'DF-2027-0001'],
];

const TYPES_FOURNIS = { planification: 'job', integrations: 'service' };
/** Opération qui rend une capacité du catalogue utilisable par le module, ou null si elle l'est déjà. */
function activation(c, module, nom) {
  const x = c.capacites[nom];
  if (x.active) return null;
  return x.auProjet ? { op: 'ajouterDependance', module, dependance: nom, utilise: [`elementTypes.${TYPES_FOURNIS[nom]}`], ...(x.version ? { version: x.version } : {}) } : { op: 'activerCapacite', capacite: nom, module, ...(x.version ? { version: x.version } : {}) };
}

/** Opérations d'une création, d'après son formulaire. Le traitement passe chaque jour à 8 h tant qu'on n'a rien réglé. */
derivations.push((v, _element, contexte) => {
  const c = etat.creationAutomatisme;
  if (!contexte?.creation || !c?.module) return null;
  const { module } = c;
  if (contexte.creation === 'numero') {
    const o = c.objets.find((x) => x.nom === v.objet);
    const attribut = nomLibre(v.nom, 'champ', o?.membres ?? []);
    return {
      operations: [{ op: 'ajouterAttribut', module, entite: v.objet, attribut, definition: { type: 'text', label: v.nom } }, { op: 'definirReferenceSequentielle', module, entite: v.objet, attribut, format: v.format }],
      ouvrir: { sorte: 'numero', module, entite: v.objet, nom: attribut },
    };
  }
  const element = nomLibre(v.nom, 'tirets', c.pris.elements);
  const evenement = nomLibre(v.nom, 'evenement', c.pris.evenements);
  const objet = v.objet ?? null;
  const fonctionnalite = v.fonctionnalite ?? c.fonctionnalites[0]?.nom;
  return {
    operations: [
      { op: 'ajouterEvenement', module, evenement, label: v.nom, ...(objet ? { entite: objet } : {}) },
      ...operationsReaction({ module, fonctionnalite, evenement, objet, titre: v.nom, pris: c.pris }, v),
      { op: 'job.planifier', module, fonctionnalite, element, label: v.nom, periodicite: { daily: '08:00' }, evenement, ...(objet ? { pourChaque: { entite: objet, filtre: v.condition } } : {}) },
    ],
    ouvrir: { sorte: 'automatisme', module, fonctionnalite, nom: element },
  };
});

const nonActivee = (titre, texte, element, op) => `<wf-alert variant="info" title="${echapper(titre)}" data-capacite-absente>${echapper(texte)}
<div class="studio-actions"><wf-button icon="check" data-action="saisie-envoyer" data-saisie="${echapper(JSON.stringify({ element, op }))}"${enLecture() ? ' disabled' : ''}>Activer dans le brouillon</wf-button></div></wf-alert>`;

function creerTraitement(c, element) {
  const absente = activation(c, c.module, 'planification');
  if (absente) return nonActivee('Les traitements planifiés ne sont pas activés', 'Les activer ajoute le module « Planification » au projet. Rien ne change tant qu\'aucun traitement n\'est créé.', element, absente);
  if (!c.fonctionnalites.length) return '<p class="studio-petit">Ce module n\'a pas encore de fonctionnalité : ajoutez-en une dans <a href="#/modele/regles">Fonctionnalités</a>.</p>';
  const id = `automatisme-nouveau:traitement:${c.module}`;
  const v = (nom, defaut = null) => valeurDuPanneau(id, nom, defaut);
  // Un objet sans condition nommée n'est pas proposé : un traitement dit toujours quels enregistrements il retient.
  const objets = c.objets.filter((o) => o.conditions.length);
  const objet = objets.find((o) => o.nom === v('objet')) ?? null;
  const reaction = champsReaction(id, { roles: c.roles, transitions: objet?.transitions ?? [] });
  if (!reaction) return '<p class="studio-petit">Ce module n\'a pas encore de rôle à prévenir : ajoutez-en un dans « Droits ».</p>';
  return formulaire({
    id, titre: 'Le traitement', element, bouton: 'Créer et régler', niveau: 2, contexte: { creation: 'traitement' },
    aide: 'Il passera chaque jour à 8 h ; l\'horaire se règle ensuite dans sa fiche.',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'nom', label: 'Nom', requis: true, valeur: v('nom', ''), aide: 'Ex. Rappeler les demandes en retard' }),
      ...(c.fonctionnalites.length > 1 ? [champ({ cle: `${id}:fonctionnalite`, nom: 'fonctionnalite', type: 'choix', label: 'Fonctionnalité', valeur: v('fonctionnalite', c.fonctionnalites[0].nom), options: c.fonctionnalites.map((f) => ({ valeur: f.nom, libelle: f.label })) })] : []),
      champ({ cle: `${id}:objet`, nom: 'objet', type: 'choix', label: 'Pour chaque', valeur: objet?.nom ?? null, placeholder: 'Aucun objet : une seule fois par passage', options: objets.map((o) => ({ valeur: o.nom, libelle: o.label })), recharger: true, aide: objets.length < c.objets.length ? 'Un objet sans condition n\'est pas proposé : créez d\'abord une règle de sorte « condition ».' : undefined }),
      ...(objet ? [champ({ cle: `${id}:condition`, nom: 'condition', type: 'choix', label: 'Qui remplit', requis: true, valeur: v('condition', objet.conditions[0].nom), options: objet.conditions.map((x) => ({ valeur: x.nom, libelle: x.label })) })] : []),
      ...reaction,
    ],
    op: { construire: 'operationsDerivees', args: { operations: '$operations' }, ouvrir: '$ouvrir' },
  });
}

function creerNumero(c, element) {
  if (!c.capacites.sequences) return nonActivee('Les numéros automatiques ne sont pas activés', 'Les activer ne change rien tant qu\'aucun numéro n\'est créé.', element, { op: 'activerCapacite', capacite: 'sequences' });
  if (!c.objets.length) return '<p class="studio-petit">Ce module n\'a pas encore d\'objet géré à numéroter.</p>';
  const id = `automatisme-nouveau:numero:${c.module}`;
  const v = (nom, defaut = null) => valeurDuPanneau(id, nom, defaut);
  return `<div class="studio-automatisme-colonnes"><div>${formulaire({
    id, titre: 'Le numéro', element, bouton: 'Créer et régler', niveau: 2, contexte: { creation: 'numero' },
    aide: 'Il sera donné dès la création ; vous pourrez choisir une transition dans sa fiche.',
    champs: [
      champ({ cle: `${id}:nom`, nom: 'nom', label: 'Nom', requis: true, valeur: v('nom', ''), aide: 'Ex. Numéro de demande' }),
      champ({ cle: `${id}:objet`, nom: 'objet', type: 'choix', label: 'Objet à numéroter', requis: true, valeur: v('objet'), placeholder: 'Choisir', options: c.objets.map((o) => ({ valeur: o.nom, libelle: o.label })) }),
      champFormat(id, v('format', 'N-{year}-{n:4}')),
    ],
    op: { construire: 'operationsDerivees', args: { operations: '$operations' }, ouvrir: '$ouvrir' },
  })}</div><aside class="studio-aside" aria-labelledby="titre-apercu-numero"><h2 id="titre-apercu-numero">Aperçu</h2><div data-apercu-numero aria-live="polite">${etat.apercuFormat ? apercuDuNumero(etat.apercuFormat) : ''}</div></aside></div>`;
}

function creerService(c, element, boutonProposer) {
  const absente = activation(c, c.module, 'integrations');
  if (absente) return nonActivee('Les services externes ne sont pas activés', 'Les activer ajoute le module « Intégrations » au projet. Rien ne change tant qu\'aucun service n\'est décrit.', element, absente);
  const m = c.modules.find((x) => x.nom === c.module);
  return `<section class="studio-automatisme-section" data-creation-service><h2>${sansAssistant() ? 'Par son contrat' : 'Avec l\'assistant'}</h2>
<p>Un service se décrit par son contrat, un fichier OpenAPI remis par celui qui le fournit. ${sansAssistant() ? 'Son import passe par l\'assistant, qui n\'est pas installé sur ce studio.' : 'L\'assistant l\'importe et prépare les appels ; vous relisez le tout avant de le garder.'}</p>
<p class="studio-petit">L'adresse et le mot de passe du service ne se donnent jamais ici : l'exploitant les règle à l'installation.</p>
<div class="studio-actions">${boutonProposer({ ...element, libelle: `Module ${m?.label ?? c.module}` })}</div></section>`;
}

/** Page « Ajouter un automatisme ». */
export function pageCreation(boutonProposer) {
  const c = etat.creationAutomatisme;
  if (!c) return '<p class="studio-petit" role="status">Lecture des automatismes…</p>';
  if (!c.module) return '<wf-empty title="Aucun module" icon="clock">Ajoutez d\'abord un module à l\'application.</wf-empty>';
  const element = { sorte: 'module', module: c.module };
  const sorte = etat.automatismeSorte ?? 'traitement';
  const corps = sorte === 'traitement' ? creerTraitement(c, element) : sorte === 'numero' ? creerNumero(c, element) : creerService(c, element, boutonProposer);
  return `<div class="studio-fiche" data-creation-automatisme>
<div><h2 tabindex="-1" data-titre-fiche>Que voulez-vous automatiser ?</h2><p class="studio-petit">Vous pourrez tout régler ensuite dans sa fiche.</p></div>
${bandeauGarde()}${statutSaisie(cleFiche(element))}
${c.modules.length > 1 ? `<wf-select data-module-automatisme label="Module" options="${echapper(c.modules.map((m) => `${m.nom === c.module ? '*' : ''}${m.label.replace(/[|@*]/g, ' ')}`).join('|'))}"></wf-select>` : ''}
<div class="studio-automatisme-sortes" role="group" aria-label="Sorte d'automatisme">${SORTES.map(([s, titre, texte, exemple]) => `<button type="button" data-action="automatisme-sorte" data-sorte="${s}" aria-pressed="${s === sorte}"><strong>${echapper(titre)}</strong><span class="studio-petit">${echapper(texte)}</span><span class="studio-petit">Exemple : ${echapper(exemple)}</span></button>`).join('')}</div>
${corps}
</div>`;
}

// ---- Aperçu d'un modèle de numéro, à la frappe ------------------------------------------------------------------------------

let attente = null;
/** Montre ce que donne le modèle de numéro en cours de frappe (champ [data-nom="format"] d'un numéro). */
export function apercevoirFormat(hote, delai = 200) {
  clearTimeout(attente);
  attente = setTimeout(async () => {
    const texte = hote.querySelector('input')?.value ?? '';
    let r;
    try { r = await appeler('GET', `/api/automatismes/format?format=${encodeURIComponent(texte)}`); } catch { return; }
    if (hote.isConnected && (hote.querySelector('input')?.value ?? '') !== texte) return;
    etat.apercuFormat = r;
    const zone = document.querySelector('[data-apercu-numero]');
    if (zone) zone.innerHTML = apercuDuNumero(r);
  }, delai);
}

/** Bouton « Insérer » : ajoute un morceau au modèle de numéro, là où est le curseur. */
export function insererDansLeFormat(bouton) {
  const hote = bouton.closest('[data-formulaire]')?.querySelector('[data-nom="format"]');
  const champTexte = hote?.querySelector('input');
  if (!champTexte) return;
  champTexte.setRangeText(bouton.dataset.texte, champTexte.selectionStart, champTexte.selectionEnd, 'end');
  champTexte.focus();
  apercevoirFormat(hote, 0);
}
