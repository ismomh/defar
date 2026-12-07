// Règles d'interface du studio, sans DOM ni réseau : menu latéral, revue d'une proposition (lignes dans le
// périmètre, lignes à trancher), confirmation d'un retour en arrière dans le brouillon, ligne de traçabilité
// d'une exigence. Script classique chargé par la page avant studio.js (globalThis.defarStudio) et lu tel quel
// par les tests (node:vm).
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

  // ---- Textes de la revue d'une proposition (studio et page de revue exportée, src/studio/revue.js) ----

  /** Libellé de chaque opération typée (docs/edition.md). */
  const OPERATIONS = {
    ajouterEntite: 'Ajouter une entité', supprimerEntite: 'Supprimer une entité', ajouterAttribut: 'Ajouter un attribut',
    modifierAttribut: 'Modifier un attribut', supprimerAttribut: 'Supprimer un attribut', ajouterRelation: 'Ajouter une relation',
    supprimerRelation: 'Supprimer une relation', ajouterEnumeration: 'Ajouter une liste de valeurs', ajouterValeurEnumeration: 'Ajouter une valeur à une liste',
    accorderFonctionnalite: 'Donner accès à une fonctionnalité', retirerFonctionnalite: 'Retirer l\'accès à une fonctionnalité', renommer: 'Renommer',
    ajouter: 'Ajout dans un fichier', remplacer: 'Remplacement dans un fichier', supprimer: 'Suppression dans un fichier',
    confirmerHypothese: 'Confirmer une hypothèse', rejeterHypothese: 'Rejeter une hypothèse', ajouterEcran: 'Ajouter un écran',
    ajouterComposant: 'Ajouter un composant d\'écran', modifierComposant: 'Modifier un composant d\'écran', ajouterTransition: 'Ajouter une transition',
    modifierTransition: 'Modifier une transition', ajouterEtat: 'Ajouter un état', ajouterRegle: 'Ajouter une règle', modifierRegle: 'Modifier une règle',
    ajouterScenario: 'Ajouter un scénario', ajouterEtape: 'Ajouter une étape de scénario', modifierDroits: 'Modifier des droits',
  };
  /** Signalements d'une ligne à trancher : étiquette, classe et raison. */
  const SIGNALEMENTS = {
    'hors périmètre': { classe: '', texte: 'Hors de la demande', aide: 'touche autre chose que ce que la demande vise' },
    'ajouté par hypothèse': { classe: 'est-hypothese', texte: 'Hypothèse de l\'assistant', aide: 'la demande ne le dit pas : à confirmer' },
    suppression: { classe: 'est-suppression', texte: 'Suppression', aide: 'retire un élément du projet' },
  };
  const ORIGINES = { assistant: 'Proposée par l\'assistant', studio: 'Saisie dans le studio', analyste: 'Décision de l\'analyste' };
  /** Sorte d'une ligne, d'après le bloc du modèle qu'elle touche. */
  const SORTES = {
    domaine: 'Objets', ecrans: 'Écran', roles: 'Droits', regles: 'Règle', besoin: 'Besoin', evenements: 'Événement', notifications: 'Notification',
    fonctionnalites: 'Fonctionnalité', donnees: 'Données', scenarios: 'Scénario', projet: 'Projet', elements: 'Élément',
  };


  /** Titre d'une ligne : le premier résumé calculé par la plateforme, sinon le libellé de l'opération. */
  const titreLigne = (l) => l.changements[0]?.resume ?? OPERATIONS[l.operation.op] ?? l.operation.op;
  /** Sorte d'une ligne (Objets, Cycle de vie, Écran, Droits…). */
  const sorteLigne = (l) => {
    const c = l.changements[0];
    if (!c) return OPERATIONS[l.operation.op] ? '' : l.operation.op;
    return /workflow\.json$/.test(c.fichier ?? '') ? 'Cycle de vie' : (SORTES[c.bloc] ?? '');
  };

  /** Périmètre déclaré d'une proposition, en une phrase. */
  function perimetreTexte(perimetre) {
    if (!perimetre?.length) return 'aucun (tout changement est hors de la demande)';
    return perimetre.map((p) => {
      if (p.application) return 'toute l\'application';
      const precision = ['entite', 'fonctionnalite', 'role', 'regle', 'enumeration'].map((k) => p[k] && `${{ entite: 'entité', fonctionnalite: 'fonctionnalité', role: 'rôle', regle: 'règle', enumeration: 'liste' }[k]} ${p[k]}`).filter(Boolean).join(', ');
      return `module ${p.module}${precision ? ` (${precision})` : ' (tout le module)'}`;
    }).join(' ; ');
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

  /**
   * Ligne de traçabilité d'une exigence (page « Besoin ») : ce qui la couvre, en une ligne. D'abord les
   * scénarios qui la vérifient (`verifiedBy`), nommés avec leur dernier résultat seulement s'ils ont été joués
   * sur le modèle actuel (sinon leur nombre seul), puis les éléments du modèle qui la réalisent (`realizedBy`).
   * Au plus `max` noms dans la ligne ; les autres attendent derrière « Voir les N autres ». Les nombres de
   * chaque groupe restent toujours écrits.
   * @param {{ scenarios: Array<{ label, ok, holdout, existe }>, elements: Array<{ libelle }> }} exigence  exigence de GET /api/besoin
   * @param {{ joue?: boolean, max?: number }} options  joue : des scénarios ont été joués sur le modèle actuel
   * @returns {{ groupes: Array<{ cle, entete, alerte, items: Array<{ texte, etat?, holdout?, cache }> }>, autres: number, voir: string, masquer: string, texte: (deplie?: boolean) => string }}
   */
  function ligneTracabilite(exigence, { joue = false, max = 3 } = {}) {
    const scenarios = exigence?.scenarios ?? [];
    const elements = exigence?.elements ?? [];
    const etatScenario = (s) => (s.existe === false ? 'introuvable' : s.ok === true ? 'vert' : s.ok === false ? 'rouge' : 'non joué');
    const nommes = [
      ...(joue ? scenarios.map((s) => ({ groupe: 'scenarios', texte: s.label ?? s.id, etat: etatScenario(s), holdout: Boolean(s.holdout) })) : []),
      ...elements.map((x) => ({ groupe: 'elements', texte: x.libelle ?? x.reference })),
    ].map((n, i) => ({ ...n, cache: i >= max }));
    const autres = nommes.filter((n) => n.cache).length;
    const n = scenarios.length;
    const groupes = [
      {
        cle: 'scenarios',
        entete: n ? `Vérifiée par ${pluriel(n, 'scénario')}${joue ? '' : `, non joué${n > 1 ? 's' : ''}`}` : 'Aucun scénario ne la vérifie',
        alerte: !n,
      },
      {
        cle: 'elements',
        entete: elements.length ? `réalisée par ${pluriel(elements.length, 'élément')} du modèle` : 'aucun élément du modèle ne la réalise',
        alerte: !elements.length,
      },
    ].map((g) => ({ ...g, items: nommes.filter((x) => x.groupe === g.cle).map(({ groupe, ...x }) => x) }));
    const libelleItem = (x) => `${x.texte}${x.etat ? ` (${[x.holdout && 'tenu à l\'écart', x.etat].filter(Boolean).join(', ')})` : ''}`;
    const texte = (deplie = false) => groupes.map((g) => {
      const visibles = g.items.filter((x) => deplie || !x.cache);
      return `${g.entete}${visibles.length ? ` : ${visibles.map(libelleItem).join(', ')}` : ''}`;
    }).join(' · ');
    return {
      groupes,
      autres,
      voir: autres === 0 ? '' : autres === 1 ? 'Voir l\'autre' : `Voir les ${autres} autres`,
      masquer: autres ? 'Masquer' : '',
      texte,
    };
  }

  racine.defarStudio = { OPERATIONS, SIGNALEMENTS, ORIGINES, SORTES, titreLigne, sorteLigne, perimetreTexte, pluriel, entreeMenu, itemsMenu, comptesModele, aTrancher, selectionInitiale, etatRevue, confirmationRetour, saisieAssistant, ligneTracabilite };
})(globalThis);
