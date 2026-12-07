// Règles d'interface du studio, sans DOM ni réseau : menu latéral, revue d'une proposition (lignes dans le
// périmètre, lignes à trancher), confirmation d'un retour en arrière dans le brouillon. Script classique
// chargé par la page avant studio.js (globalThis.defarStudio) et lu tel quel par les tests (node:vm).
// Ces règles ne changent rien à l'API : l'acceptation reçoit toujours la liste des lignes retenues.
(function (racine) {
  'use strict';

  const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;

  /** Libellé d'une entrée de wf-sidebar : « | » sépare les entrées, « { » ouvre un compteur, « @ » un lien, « * » et « [ » en tête marquent. */
  const entreeMenu = (texte) => String(texte ?? '').replace(/[\r\n\t]+/g, ' ').trim()
    .replace(/[|@{]/g, (c) => `\\${c}`).replace(/^([*#[])/, '\\$1');

  // Icônes du menu (wf 0.11 et suivantes).
  const ICONES = {
    accueil: 'grid', besoin: 'list-check', anomalies: 'warning', objets: 'box', cycles: 'flow', ecrans: 'monitor', droits: 'shield',
    assistant: 'message', propositions: 'inbox', brouillon: 'git-branch', nouvelle: 'plus',
  };

  /**
   * Nombre d'éléments du modèle actuel par vue du groupe « Modèle » (résumé GET /api/projet) : entités,
   * cycles de vie, écrans, rôles.
   */
  function comptesModele(projet) {
    const modules = projet?.modules ?? [];
    const somme = (f) => modules.reduce((n, m) => n + f(m), 0);
    return {
      objets: somme((m) => (m.entites ?? []).length),
      cycles: somme((m) => (m.cycles ?? []).length),
      ecrans: somme((m) => (m.fonctionnalites ?? []).reduce((n, f) => n + (f.ecrans ?? 0), 0)),
      droits: somme((m) => (m.roles ?? []).length),
    };
  }

  /**
   * Entrées du menu latéral (attribut items de wf-sidebar), groupées : Projet, Modèle, puis Travail. Les
   * compteurs viennent du projet et des propositions (jamais inventés).
   * @param {{ projet, propositions, conversation, vue }} e
   * @returns {string[]}
   */
  function itemsMenu({ projet, propositions = [], conversation = null, vue }) {
    const enAttente = propositions.filter((x) => x.statut === 'en attente').length;
    const v = projet?.validation ?? { erreurs: 0, avertissements: 0 };
    const b = projet?.besoin;
    const f = projet?.brouillon;
    const actif = vue === 'revue' ? 'propositions' : vue;
    const k = comptesModele(projet);
    const entree = (cle, libelle, lien, compteur = '') => `${actif === cle ? '*' : ''}[${ICONES[cle]}]${entreeMenu(libelle)}@${lien}${compteur ? `{${String(compteur).replace(/[{}|]/g, '')}}` : ''}`;
    return [
      '# Projet',
      entree('accueil', 'Vue d\'ensemble', '#/'),
      entree('besoin', 'Besoin', '#/besoin', b?.aConfirmer ? `${b.aConfirmer} à confirmer` : ''),
      entree('anomalies', 'Anomalies', '#/anomalies', v.erreurs ? `!${v.erreurs}` : String(v.avertissements ?? 0)),
      '# Modèle',
      entree('objets', 'Objets gérés', '#/modele/objets', String(k.objets)),
      entree('cycles', 'Cycles de vie', '#/modele/cycles', String(k.cycles)),
      entree('ecrans', 'Écrans', '#/modele/ecrans', String(k.ecrans)),
      entree('droits', 'Droits', '#/modele/droits', String(k.droits)),
      '# Travail',
      entree('assistant', 'Assistant', '#/assistant', conversation?.statut === 'en cours' ? 'en cours' : ''),
      entree('propositions', 'Propositions', '#/propositions', enAttente ? `!${enAttente}` : ''),
      entree('brouillon', 'Brouillon', '#/brouillon', f ? pluriel(f.etapes ?? 0, 'étape') : ''),
      entree('nouvelle', 'Saisir une proposition', '#/nouvelle'),
    ];
  }

  /** Une ligne est à trancher quand elle porte un signalement (ajoutée par hypothèse, hors périmètre, suppression). */
  const aTrancher = (l) => (l.signalements ?? []).length > 0;

  /** Lignes cochées d'office : celles du périmètre de la demande, sans signalement. Les autres attendent une décision. */
  const selectionInitiale = (p) => new Set(p && p.statut === 'en attente' ? p.lignes.filter((l) => !aTrancher(l)).map((l) => l.indice) : []);

  /**
   * État de la revue : lignes retenues, points en attente, et si « Accepter » est permis.
   * Une ligne à trancher n'est ni cochée ni décochée d'office : il faut « Garder » ou « Écarter » chacune ;
   * tant qu'un point attend, ou si rien n'est retenu, on ne peut pas accepter.
   * @param {object} p proposition (lignes, statut)
   * @param {Set<number>} selection lignes du périmètre cochées
   * @param {Record<number, 'garder'|'ecarter'>} decisions décision sur chaque ligne à trancher
   */
  function etatRevue(p, selection, decisions = {}) {
    const lignes = p?.lignes ?? [];
    const perimetre = lignes.filter((l) => !aTrancher(l));
    const points = lignes.filter(aTrancher);
    const enAttente = points.filter((l) => decisions[l.indice] !== 'garder' && decisions[l.indice] !== 'ecarter');
    const retenues = [
      ...perimetre.filter((l) => selection.has(l.indice)),
      ...points.filter((l) => decisions[l.indice] === 'garder'),
    ].map((l) => l.indice).sort((a, b) => a - b);
    const modifiable = p?.statut === 'en attente';
    const raison = !modifiable ? 'décidée' : enAttente.length ? 'à trancher' : !retenues.length ? 'rien retenu' : null;
    return {
      total: lignes.length,
      perimetre: perimetre.map((l) => l.indice),
      points: points.map((l) => l.indice),
      enAttente: enAttente.map((l) => l.indice),
      retenues,
      pret: modifiable && raison === null,
      raison,
      libelle: raison === 'à trancher'
        ? `Tranchez ${enAttente.length > 1 ? `les ${enAttente.length} points en attente` : 'le point en attente'}`
        : `${pluriel(retenues.length, 'ligne retenue', 'lignes retenues')} sur ${lignes.length}`,
      attente: points.length ? (enAttente.length ? `${enAttente.length} sur ${points.length} en attente de votre décision` : 'tout est tranché') : '',
    };
  }

  /**
   * Confirmation d'un retour à l'étape `cible` du brouillon : combien d'étapes actives seront retirées.
   * @param {{ etapes: Array<{ numero, statut, proposition }>, courante: number, cible: number }} e
   */
  function confirmationRetour({ etapes = [], courante, cible }) {
    const retirees = etapes.filter((e) => e.statut !== 'annulée' && e.numero > cible && e.numero <= courante).sort((a, b) => a.numero - b.numero);
    const n = retirees.length;
    const liste = retirees.map((e) => `étape ${e.numero}${e.proposition ? ` (proposition ${e.proposition})` : ''}`).join(', ');
    const texte = n === 0
      ? `Revenir à l'étape ${cible} ne retire aucune étape.`
      : n === 1
        ? `Revenir à l'étape ${cible} retire la dernière étape : ${liste}. Elle reste consultable dans l'historique, et sa proposition repasse en attente.`
        : `Revenir à l'étape ${cible} retire les ${n} dernières étapes : ${liste}. Elles restent consultables dans l'historique ; la proposition de l'étape ${retirees[0].numero} repasse en attente, les suivantes deviennent périmées.`;
    return { retirees: n, numeros: retirees.map((e) => e.numero), texte };
  }

  // Indication du champ de l'assistant selon le mode (composant Saisie : inviter à un cas concret).
  const INDICATIONS = {
    discuter: 'Posez une question sur le modèle…',
    proposer: 'Décrivez l\'évolution souhaitée, avec un exemple concret si possible…',
  };

  /**
   * Zone de saisie de l'assistant : mode affiché et ce qu'il fait. `modes` vient de GET /api/moteur
   * ([{ mode, libelle, aide }]) ; `choisi` est le mode choisi par l'analyste depuis le dernier envoi (null :
   * celui de la conversation affichée, mémorisé dans sa fiche ; sans conversation, « proposer »).
   * Rend { mode, items (attribut items de wf-segmented), aide, indication }.
   */
  function saisieAssistant({ modes = [], choisi = null, conversation = null } = {}) {
    const liste = modes.length ? modes : [{ mode: 'discuter', libelle: 'Discuter' }, { mode: 'proposer', libelle: 'Proposer' }];
    const connu = (m) => liste.some((x) => x.mode === m);
    const mode = [choisi, conversation?.mode, 'proposer'].find((m) => m && connu(m)) ?? liste[0].mode;
    const courant = liste.find((x) => x.mode === mode);
    return {
      mode,
      items: liste.map((x) => `${x.mode === mode ? '*' : ''}${x.libelle}`).join('|'),
      aide: courant.aide ?? courant.libelle,
      indication: INDICATIONS[mode] ?? '',
    };
  }

  racine.defarStudio = { pluriel, entreeMenu, itemsMenu, comptesModele, aTrancher, selectionInitiale, etatRevue, confirmationRetour, saisieAssistant };
})(globalThis);
