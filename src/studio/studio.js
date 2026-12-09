// Studio defar : vues dessinées avec les composants wf à partir de l'API du studio (src/studio/serveur.js).
// JavaScript sans dépendance ni construction. Navigation par l'ancre (#/, #/anomalies, #/besoin,
// #/modele/objets, #/modele/cycles, #/modele/ecrans[/<module>/<fonctionnalité>/<écran>], #/modele/droits,
// #/assistant, #/brouillon, #/propositions, #/propositions/p3, #/nouvelle). Tout texte venu du projet passe par echapper() (contenu HTML) ou
// cellule() (cellule d'un wf-table, dont « | », « @ » et « * » structurent la syntaxe).
// Direction visuelle « Atelier » (docs/design/studio-atelier/) : barre du haut, menu latéral à icônes repliable
// (état mémorisé), pages sobres ; revue d'une proposition en trois colonnes. Les règles d'interface (menu, lignes
// à trancher, confirmation d'un retour en arrière) sont dans interface.js (globalThis.defarStudio).
// La page se met à jour sur les événements du flux poussé (GET /api/flux, voir « Flux poussé » plus bas),
// avec un repli par interrogation lente quand la liaison tombe.
(() => {
  'use strict';

  const JETON = new URLSearchParams(location.search).get('jeton') ?? '';
  const racine = document.getElementById('studio');
  const S = window.defarStudio;

  const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cellule = (v) => {
    let s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`);
    if (s.startsWith('*')) s = `\\${s}`;
    return echapper(s);
  };
  const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
  const date = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
  /** Entrée d'un fil d'Ariane ou d'une liste d'options wf : « | » et « @ » protégés, « * » de tête aussi. */
  const elementFil = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`).replace(/^\*/, '\\*');

  // Écran étroit : sous 900 px (système de design, « Mise en page »), le menu est replié par défaut, et son état
  // n'écrase pas celui mémorisé sur grand écran. Sous 720 px (téléphone), déplié, il passe par-dessus le contenu.
  const etroit = window.matchMedia ? window.matchMedia('(max-width: 900px)') : null;
  const estEtroit = () => Boolean(etroit?.matches);
  const telephone = window.matchMedia ? window.matchMedia('(max-width: 720px)') : null;

  // Textes de la revue (opérations, signalements, origines, sortes) : partagés avec la page de revue exportée (interface.js).
  const { OPERATIONS, SIGNALEMENTS, ORIGINES, titreLigne, sorteLigne, perimetreTexte } = S;
  const STATUTS = { 'en attente': 'warning', 'acceptée': 'success', 'refusée': 'neutral', 'périmée': 'neutral' };
  const badgeStatut = (s) => `<wf-badge variant="${STATUTS[s] ?? 'neutral'}">${echapper(s)}</wf-badge>`;

  const etat = {
    projet: null,
    propositions: [],
    proposition: null, // proposition affichée (complète)
    selection: new Set(), // lignes du périmètre cochées
    decisions: {}, // ligne à trancher → 'garder' | 'ecarter' (aucune décision d'office)
    message: null, // { variant, titre, texte, liens: [{ libelle, href }] }
    occupe: false,
    formulaire: { demande: '', perimetre: '', operations: '' },
    conversation: null, // conversation en cours ou dernière (GET /api/conversation)
    moteur: null, // moteur d'IA et sa disponibilité
    // element : élément du modèle visé (« Proposer un changement ») ; mode : « discuter » ou « proposer » choisi
    // depuis le dernier envoi (null : celui de la conversation affichée, mémorisé dans sa fiche).
    conv: { demande: '', suite: false, element: null, mode: null },
    modele: null, // vues du modèle actuel (GET /api/modele) : groupe « Modèle » du menu
    modeleApercu: null, // aperçu de l'écran choisi (GET /api/modele/apercu)
    modeleApercuCle: null,
    personaModele: null, // persona choisi pour l'aperçu d'un écran du modèle
    brouillon: null, // GET /api/brouillon
    besoin: null, // GET /api/besoin
    vues: null, // vues métier de la proposition affichée (lignes retenues)
    vuesCle: null,
    apercu: null, // « Ce que verra l'utilisateur » (GET /api/propositions/<id>/apercu)
    apercuCle: null,
    persona: null, // persona choisi pour l'aperçu
    onglets: {}, // onglet ouvert par groupe d'onglets (revue, besoin)
    motifs: {}, // motif saisi par hypothèse
    rejet: null, // hypothèse dont le motif de rejet est en cours de saisie
    retourDemande: null, // étape du brouillon visée, en attente de confirmation
    saisieRetour: false, // saisie du retour d'un relecteur ouverte (revue demandée)
    tracesDepliees: new Set(), // exigences dont le détail de traçabilité est ouvert (page Besoin)
    listesDepliees: new Set(), // listes tronquées montrées en entier (page Besoin : « exigences »)
    menuEtroitDeplie: false, // menu déplié sur un écran étroit (non mémorisé)
  };

  async function appeler(methode, chemin, corps) {
    const r = await fetch(chemin, {
      method: methode,
      headers: { 'x-defar-jeton': JETON, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: corps !== undefined ? JSON.stringify(corps) : undefined,
    });
    const donnees = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(donnees.erreur ?? `erreur ${r.status}`);
      e.indice = donnees.indice;
      e.status = r.status;
      throw e;
    }
    return donnees;
  }

  const route = () => {
    const h = location.hash.replace(/^#/, '') || '/';
    const m = /^\/propositions\/(p\d+)$/.exec(h);
    if (m) return { vue: 'revue', id: m[1] };
    const e = /^\/modele\/ecrans\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)$/.exec(h);
    if (e) return { vue: 'ecrans', ecran: { module: e[1], fonctionnalite: e[2], ecran: e[3] } };
    const v = /^\/modele\/(objets|cycles|ecrans|droits|automatismes)$/.exec(h);
    if (v) return { vue: v[1] };
    return { vue: { '/': 'accueil', '/anomalies': 'anomalies', '/propositions': 'propositions', '/nouvelle': 'nouvelle', '/assistant': 'assistant', '/brouillon': 'brouillon', '/besoin': 'besoin' }[h] ?? 'accueil' };
  };

  // ---- Cadre : barre du haut, menu latéral -------------------------------------------------------

  const PAGES = {
    accueil: 'Vue d\'ensemble', anomalies: 'Anomalies', propositions: 'Propositions', nouvelle: 'Saisir une proposition', assistant: 'Assistant', brouillon: 'Brouillon', besoin: 'Besoin',
    objets: 'Objets gérés', cycles: 'Cycles de vie', ecrans: 'Écrans', droits: 'Droits', automatismes: 'Automatismes',
  };
  const VUES_MODELE = ['objets', 'cycles', 'ecrans', 'droits', 'automatismes'];

  /** Fil d'Ariane (wf-breadcrumb) : l'application, puis la page. */
  function filAriane(r) {
    const app = elementFil(etat.projet?.app.label ?? 'Studio');
    if (r.vue === 'accueil') return app;
    if (r.vue === 'revue') return [`${app}@#/`, 'Propositions@#/propositions', elementFil(r.id)].join('|');
    if (r.vue === 'nouvelle') return [`${app}@#/`, 'Propositions@#/propositions', PAGES.nouvelle].join('|');
    if (r.vue === 'ecrans' && r.ecran) {
      const e = ecranDuModele(r.ecran);
      return [`${app}@#/`, `${PAGES.ecrans}@#/modele/ecrans`, elementFil(e?.titre ?? r.ecran.ecran)].join('|');
    }
    return `${app}@#/|${PAGES[r.vue]}`;
  }

  /** État du modèle courant (projet, ou brouillon ouvert) ; un lien vers les anomalies s'il a des erreurs. */
  function etatModele() {
    const p = etat.projet;
    const e = p?.validation.erreurs ?? 0;
    const ou = p?.brouillon ? `Brouillon ${p.brouillon.id}` : 'Modèle';
    if (e) return `<a class="studio-etat est-erreur" href="#/anomalies">${echapper(`${ou} : ${pluriel(e, 'erreur')}`)}</a>`;
    return `<span class="studio-etat">${echapper(`${ou} valide`)}</span>`;
  }

  /** Menu latéral : icônes, groupes, compteurs réels ; repliable, état mémorisé (wf-sidebar remember). */
  function menu(r) {
    const items = S.itemsMenu({ projet: etat.projet, propositions: etat.propositions, conversation: etat.conversation, vue: r.vue });
    const etat_ = estEtroit() ? (etat.menuEtroitDeplie ? '' : ' collapsed') : ' remember="studio"';
    return `<wf-sidebar slot="sidebar" collapsible${etat_} items="${echapper(items.join('|'))}"></wf-sidebar>`;
  }

  function gabarit(r, contenu) {
    return `<wf-layout full-header>
  <div slot="header" class="studio-barre">
    <div class="studio-barre-fil"><wf-icon name="grid"></wf-icon><wf-breadcrumb items="${echapper(filAriane(r))}"></wf-breadcrumb></div>
    ${liaison.etat === 'repli' ? `<wf-badge variant="neutral" data-flux-repli>Liaison interrompue : actualisation toutes les ${REPLI / 1000} s</wf-badge>` : ''}
    ${etat.conversation?.statut === 'en cours' ? '<a class="studio-etat est-neutre" href="#/assistant">Assistant au travail…</a>' : ''}
    ${etatModele()}
    <div class="studio-barre-actions">
      <wf-button ghost icon="image" data-action="maquettes">Maquettes</wf-button>
      <wf-button secondary icon="play" data-action="essayer">Essayer</wf-button>
      ${boutonDemanderRevue(r)}
    </div>
  </div>
  ${menu(r)}
  ${contenu}
</wf-layout>`;
  }

  /**
   * « Demander une revue » (barre du haut de la maquette Revue) : sur une proposition en attente. Produit une page
   * autonome en lecture seule pour un relecteur, et note la proposition « en revue » (elle reste à décider ici).
   */
  function boutonDemanderRevue(r) {
    const p = etat.proposition;
    if (r.vue !== 'revue' || !p || p.id !== r.id || p.statut !== 'en attente') return '';
    return '<wf-button class="studio-confirmer" data-action="revue-demander">Demander une revue</wf-button>';
  }

  /** Noms des repères de navigation que wf ne nomme pas (menu sans marque, fil d'Ariane). */
  function nommerReperes() {
    for (const n of racine.querySelectorAll('wf-sidebar > nav:not([aria-label])')) n.setAttribute('aria-label', 'Studio');
    for (const n of racine.querySelectorAll('wf-breadcrumb > nav:not([aria-label])')) n.setAttribute('aria-label', 'Fil d\'Ariane');
    rendreDefilablesFocalisables();
    hausserTitresDeCartes();
  }
  // Groupe « Modèle » : sous le h1 de la vue, chaque entité, cycle de vie ou module est une carte wf, dont wf
  // écrit le titre en h3 ; il devient un h2, et ses sous-parties (Relations, Ce qui la valide, Rôles et
  // fonctionnalités, Accès à …) restent des h3 : la hiérarchie des titres ne saute plus de niveau.
  function hausserTitresDeCartes() {
    for (const t of racine.querySelectorAll(':is([data-modele-entite], [data-modele-cycle], [data-modele-droits]) h3.wf-card-title')) {
      const h2 = document.createElement('h2');
      h2.className = t.className;
      h2.innerHTML = t.innerHTML;
      t.replaceWith(h2);
    }
  }
  // Zones qui défilent en largeur (tableaux, diagrammes de cycle de vie, sur téléphone surtout) : atteignables
  // au clavier (tabindex=0, flèches pour défiler) et nommées d'après leur titre ; rendues à leur état ordinaire
  // si elles ne débordent plus (fenêtre élargie). Les aperçus inertes ne sont pas concernés.
  function rendreDefilablesFocalisables() {
    for (const z of racine.querySelectorAll('.wf-table-scroll, .wf-flow, .studio-fenetre')) {
      if (z.closest('[inert]')) continue;
      const deborde = z.scrollWidth > z.clientWidth + 1;
      if (deborde && !z.hasAttribute('data-defilable')) {
        // Titre le plus proche qui précède la zone (sous-partie d'une carte, sinon la carte, sinon la page).
        const titres = [...racine.querySelectorAll('h1, h2, h3, h4')].filter((h) => h.compareDocumentPosition(z) & Node.DOCUMENT_POSITION_FOLLOWING);
        const proche = titres.at(-1)?.textContent.trim();
        const carte = z.closest('.wf-card')?.querySelector('.wf-card-title')?.textContent.trim();
        const titre = carte && proche && carte !== proche ? `${carte}, ${proche}` : proche ?? carte;
        const sorte = z.classList.contains('wf-flow') ? 'Diagramme' : z.classList.contains('studio-fenetre') ? 'Aperçu' : 'Tableau';
        z.setAttribute('data-defilable', '');
        z.setAttribute('tabindex', '0');
        z.setAttribute('role', 'region');
        z.setAttribute('aria-label', `${sorte}${titre ? ` : ${titre}` : ''} (défile en largeur)`);
      } else if (!deborde && z.hasAttribute('data-defilable')) {
        for (const a of ['data-defilable', 'tabindex', 'role', 'aria-label']) z.removeAttribute(a);
      }
    }
  }
  addEventListener('resize', () => requestAnimationFrame(rendreDefilablesFocalisables));

  function message() {
    const m = etat.message;
    if (!m) return '';
    const liens = (m.liens ?? []).map((l) => `<wf-button ghost icon="arrow-right" href="${echapper(l.href)}"${l.interne ? '' : ' target="_blank"'}>${echapper(l.libelle)}</wf-button>`).join(' ');
    return `<wf-alert variant="${m.variant}" title="${echapper(m.titre)}">${echapper(m.texte ?? '')}${liens ? `<div class="studio-actions">${liens}</div>` : ''}</wf-alert>`;
  }
  const messages = () => `<div class="studio-messages" role="status">${message()}</div>`;
  const page = (contenu) => `<div class="studio-page">${messages()}${contenu}</div>`;
  const entete = (titre, sousTitre, actions = '') => `<header class="studio-entete"><div><h1>${echapper(titre)}</h1>${sousTitre ? `<p>${echapper(sousTitre)}</p>` : ''}</div>${actions ? `<div class="studio-actions">${actions}</div>` : ''}</header>`;
  const lienLigne = (href, ic, titre, detail, accent = false) => `<a class="studio-lien-ligne${accent ? ' est-accent' : ''}" href="${echapper(href)}"><span class="studio-icone"><wf-icon name="${ic}"></wf-icon></span><span><strong>${echapper(titre)}</strong><span class="studio-petit">${echapper(detail)}</span></span><wf-icon class="studio-chevron" name="chevron-right"></wf-icon></a>`;

  // ---- Vue d'ensemble -----------------------------------------------------------------------------

  function vueAccueil() {
    const p = etat.projet;
    const tous = (f) => p.modules.flatMap(f);
    const enAttente = etat.propositions.filter((x) => x.statut === 'en attente');
    const v = p.validation;
    const aTraiter = [
      ...enAttente.map((x) => lienLigne(`#/propositions/${x.id}`, 'inbox', `Relire la proposition ${x.id}`, [x.demande, x.aTrancher ? `${pluriel(x.aTrancher, 'point')} à trancher` : 'aucun point à trancher', x.introduites ? pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites') : ''].filter(Boolean).join(' · '), true)),
      ...(v.erreurs ? [lienLigne('#/anomalies', 'warning', `Corriger ${pluriel(v.erreurs, 'erreur')}`, 'Le modèle ne peut pas être publié tant qu\'il en reste.')] : []),
      ...(p.brouillon ? [lienLigne('#/brouillon', 'git-branch', `Brouillon « ${p.brouillon.nom} »`, `${pluriel(p.brouillon.etapes ?? 0, 'étape')} · à essayer, puis publier ou abandonner`)] : []),
      ...(p.besoin?.aConfirmer ? [lienLigne('#/besoin', 'list-check', `${pluriel(p.besoin.aConfirmer, 'hypothèse')} à confirmer`, 'Ce que l\'assistant a supposé : à confirmer ou à rejeter.')] : []),
      ...(etat.conversation?.statut === 'en cours' ? [lienLigne('#/assistant', 'message', 'L\'assistant travaille', etat.conversation.demande ?? '')] : []),
    ];
    const entites = tous((m) => m.entites);
    const fcts = tous((m) => m.fonctionnalites);
    const cycles = tous((m) => m.cycles ?? []);
    const roles = tous((m) => m.roles);
    const tuile = (nombre, titre, detail) => `<div class="studio-tuile"><span class="studio-nombre">${nombre}</span><strong>${echapper(titre)}</strong><span class="studio-petit">${echapper(detail || '—')}</span></div>`;
    const quiFaitQuoi = p.modules.map((m) => `${p.modules.length > 1 ? `<h3 class="studio-titre-section">Module ${echapper(m.label)}</h3>` : ''}<wf-table columns="Fonctionnalité|Écrans|Rôles qui y ont accès" empty="Aucune fonctionnalité">
${m.fonctionnalites.map((f) => `  ${cellule(f.label)} | ${f.ecrans} | ${cellule(m.roles.filter((r) => r.fonctionnalites.includes(f.nom)).map((r) => r.label).join(', ') || '—')}`).join('\n')}
</wf-table>${m.enumerations.length ? `<p class="studio-petit">Listes de valeurs : ${echapper(m.enumerations.join(', '))}</p>` : ''}`).join('\n');
    const sousTitre = [p.modules.length > 1 ? `Modules ${p.modules.map((m) => m.label).join(', ')}` : `Module ${p.modules[0]?.label ?? '—'}`, p.app.version && `version ${p.app.version}`, p.app.catalogue.length && `catalogue ${p.app.catalogue.join(', ')}`].filter(Boolean).join(' · ');
    return page(`${entete(p.app.label ?? p.app.nom ?? 'Projet', sousTitre)}
<section class="studio-section" aria-labelledby="studio-a-traiter"><h2 id="studio-a-traiter">À traiter</h2>
${aTraiter.length ? `<div class="studio-liste">${aTraiter.join('')}</div>` : '<p class="studio-petit">Rien à traiter : aucune proposition en attente, aucune erreur. Écrivez une demande à l\'assistant pour faire évoluer l\'application.</p>'}
</section>
<section class="studio-section" aria-labelledby="studio-modele"><h2 id="studio-modele">Ce que décrit le modèle</h2>
<div class="studio-tuiles">
  ${tuile(entites.length, entites.length > 1 ? 'Objets gérés' : 'Objet géré', entites.map((e) => e.label).join(', '))}
  ${tuile(fcts.length, fcts.length > 1 ? 'Fonctionnalités' : 'Fonctionnalité', fcts.map((f) => f.label).join(', '))}
  ${tuile(cycles.length, cycles.length > 1 ? 'Cycles de vie' : 'Cycle de vie', cycles.map((c) => `${c.label} (${pluriel(c.etats, 'état')})`).join(', '))}
  ${tuile(roles.length, roles.length > 1 ? 'Rôles' : 'Rôle', roles.map((r) => r.label).join(', '))}
</div>
</section>
<section class="studio-section" aria-labelledby="studio-qui"><h2 id="studio-qui">Qui fait quoi</h2>
${quiFaitQuoi}
</section>
${carteCapacites(p)}`);
  }

  const NIVEAUX_CAPACITE = { default: 'par défaut', onDemand: 'au besoin', core: 'cœur' };
  /**
   * Carte « Capacités du projet » (docs/conception-capacites.md, section 9) : chaque capacité disponible, son
   * niveau, son origine, son état et ses usages ; une capacité s'active ou se désactive par une proposition
   * (activerCapacite, desactiverCapacite), jamais ici.
   */
  function carteCapacites(p) {
    const capacites = p.capacites ?? [];
    if (!capacites.length) return '';
    const etatCapacite = (c) => {
      if (!c.verifiee) return 'déclarée, non vérifiée (sans le catalogue)';
      if (c.origine === 'catalogue') return c.activee ? 'activée' : 'disponible, non activée';
      if (c.activee) return c.source === 'activations' ? 'activée (écrit dans le manifeste)' : 'activée (par défaut)';
      return c.source === 'activations' ? 'désactivée : interdite dans le modèle ; l\'application garde ses routes' : 'non activée (au besoin)';
    };
    const lignes = capacites.map((c) => `  ${cellule(c.label ?? c.capacite)} <span class="studio-petit">${cellule(c.capacite)}</span> | ${cellule(NIVEAUX_CAPACITE[c.level] ?? '—')} | ${c.origine === 'noyau' ? 'plateforme' : 'catalogue'} | ${c.activee ? '<wf-badge variant="success">' : '<wf-badge variant="neutral">'}${cellule(etatCapacite(c))}</wf-badge> | ${c.usages ? pluriel(c.usages, 'usage') : '—'}`);
    return `<section class="studio-section" aria-labelledby="studio-capacites" data-capacites><h2 id="studio-capacites">Capacités du projet</h2>
<wf-table columns="Capacité|Niveau|Origine|État|Usages">
${lignes.join('\n')}
</wf-table>
<p class="studio-petit">Une capacité s'active ou se désactive par une ligne de proposition (activerCapacite, desactiverCapacite), que vous acceptez ; une capacité « au besoin » demande quelque chose à l'exploitation (le bon de livraison le dit).${p.differees ? ` ${pluriel(p.differees, 'notion acceptée sans effet', 'notions acceptées sans effet')} dans l'application de référence : voir les informations du validateur.` : ''}</p>
${porteesSansEffet(p)}</section>`;
  }

  /**
   * Portées sans effet (relevé du validateur, cloisonnement par structure) : un rôle qui a une portée sans lire,
   * écrire ni être désigné sur aucune entité cloisonnée ; elle demande pourtant dataScope/1 à la cible.
   */
  function porteesSansEffet(p) {
    const liste = p.porteesSansEffet ?? [];
    if (!liste.length) return '';
    const texte = (x) => (typeof x.scope === 'object' && x.scope ? `niveau ${x.scope.level}` : String(x.scope));
    return `<wf-alert variant="info" title="${echapper(pluriel(liste.length, 'portée sans effet', 'portées sans effet'))}" data-portees-sans-effet>${echapper(liste.map((x) => `rôle ${x.role} (${texte(x)})`).join(', '))} : aucune entité cloisonnée n'est lue, écrite ni désignée par ${liste.length > 1 ? 'ces rôles' : 'ce rôle'}, mais une portée demande quand même la capacité d'exécution dataScope/1 à la cible. Retirez-la (definirPortee, portée null) si elle n'a pas lieu d'être.</wf-alert>
`;
  }

  function badgesAbreges(x) {
    const b = [];
    if (x.horsPerimetre) b.push(`<wf-badge variant="warning">${x.horsPerimetre} hors de la demande</wf-badge>`);
    if (x.hypotheses) b.push(`<wf-badge variant="info">${pluriel(x.hypotheses, 'hypothèse')}</wf-badge>`);
    if (x.suppressions) b.push(`<wf-badge variant="error">${pluriel(x.suppressions, 'suppression')}</wf-badge>`);
    if (x.introduites) b.push(`<wf-badge variant="error">${pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites')}</wf-badge>`);
    return b.join(' ');
  }

  // ---- Anomalies ----------------------------------------------------------------------------------

  /** Détail technique replié : fichiers, pointeurs JSON et codes, pour qui corrige à la main. */
  const technique = (lignes, titre = 'Détail technique') => (lignes.length
    ? `<details class="studio-technique"><summary>${titre}</summary><ul>${lignes.map((l) => `<li><code>${echapper(l)}</code></li>`).join('')}</ul></details>`
    : '');
  const lieuAnomalie = (a) => a.lieu ?? a.fichier;

  const tableAnomalies = (anomalies, vide) => `<wf-table columns="Gravité|Message|Élément concerné|Détail technique" empty="${echapper(vide)}">
${anomalies.map((a) => `  ${a.gravite === 'erreur' ? '<wf-badge variant="error">Erreur</wf-badge>' : '<wf-badge variant="warning">Point d\'attention</wf-badge>'} | ${cellule(a.message)} | ${cellule(lieuAnomalie(a))} | ${technique([`${a.fichier}${a.chemin ? ` ${a.chemin}` : ''}`, `code ${a.code}`], 'Voir').replace(/[|@]/g, (c) => `\\${c}`)}`).join('\n')}
</wf-table>`;

  function vueAnomalies() {
    const v = etat.projet.validation;
    const tri = [...v.anomalies].sort((a, b) => (a.gravite === b.gravite ? 0 : a.gravite === 'erreur' ? -1 : 1));
    return page(`${entete('Anomalies', `${pluriel(v.erreurs, 'erreur')}, ${pluriel(v.avertissements, 'point')} d'attention${etat.projet.brouillon ? ` · brouillon ${etat.projet.brouillon.id}` : ''}`)}
${tableAnomalies(tri, 'Aucune anomalie : le modèle est valide.')}`);
  }

  // ---- Liste des propositions ---------------------------------------------------------------------

  function vuePropositions() {
    const saisir = '<wf-button icon="plus" href="#/nouvelle">Saisir une proposition</wf-button>';
    if (!etat.propositions.length) return page(`${entete('Propositions', 'Les changements préparés par l\'assistant, à relire ligne par ligne')}<wf-empty title="Aucune proposition" icon="inbox">Écrivez une demande à l'assistant, ou saisissez une proposition.<wf-button slot="actions" icon="message" href="#/assistant">Écrire à l'assistant</wf-button></wf-empty>`);
    return page(`${entete('Propositions', pluriel(etat.propositions.length, 'proposition'), saisir)}
<wf-table columns="Proposition|Demande|Origine|Date|Statut|Lignes|Signalements" link="1">
${etat.propositions.map((x) => `  ${cellule(x.id)}@#/propositions/${x.id} | ${cellule(x.demande ?? '—')} | ${cellule(x.source ?? '—')} | ${cellule(date(x.date))} | ${badgeStatut(x.statut)}${x.revue && x.statut === 'en attente' ? ' <wf-badge variant="info">en revue</wf-badge>' : ''} | ${x.lignes} | ${badgesAbreges(x) || '—'}`).join('\n')}
</wf-table>`);
  }

  // ---- Revue d'une proposition : lignes (périmètre, à trancher), puis ce que verra l'utilisateur ---------

  /** Détail d'une ligne : autres résumés (calculés par la plateforme), pourquoi (de l'assistant), détail technique replié. */
  function detailLigne(l, { pourquoi = true } = {}) {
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
   * s'en servent se cochent ensemble (conception-capacites.md, section 9).
   */
  function mentionLien(l) {
    const liens = etat.proposition?.liens ?? [];
    const titre = (i) => titreLigne(etat.proposition.lignes[i] ?? { changements: [], operation: { op: '' } });
    const active = liens.filter((x) => x.activation === l.indice);
    const sert = liens.filter((x) => x.lignes.includes(l.indice));
    const textes = [
      ...active.map((x) => `Active la capacité « ${x.label ?? x.capacite} », dont se ${x.lignes.length > 1 ? `servent ${x.lignes.length} lignes` : 'sert une ligne'} : elles se cochent ensemble.`),
      ...sert.map((x) => `Se sert de la capacité « ${x.label ?? x.capacite} », activée par la ligne « ${titre(x.activation)} » : elles se cochent ensemble.`),
    ];
    return textes.length ? `<p class="studio-petit" data-lien="${l.indice}">${textes.map(echapper).join(' ')}</p>` : '';
  }

  /** Ligne du périmètre de la demande : une case, cochée d'office. */
  function ligneCase(l) {
    return `<div class="studio-ligne" data-ligne="${l.indice}">
  <div class="studio-ligne-tete"><wf-checkbox data-indice="${l.indice}" label="${echapper(titreLigne(l))}"${etat.selection.has(l.indice) ? ' checked' : ''}></wf-checkbox><span class="studio-sorte">${echapper(sorteLigne(l))}</span></div>
  ${mentionLien(l)}
  <div class="studio-ligne-detail">${detailLigne(l)}</div>
</div>`;
  }

  /** Commande « Garder / Écarter » d'une ligne à trancher : rien de choisi tant que l'analyste n'a pas décidé. */
  function decision(l) {
    const d = etat.decisions[l.indice];
    const titre = titreLigne(l);
    return `<wf-segmented data-decision="${l.indice}" label="${echapper(`Décision : ${titre}`)}" items="${d === 'garder' ? '*' : ''}Garder|${d === 'ecarter' ? '*' : ''}Écarter"></wf-segmented>`;
  }

  /** Ligne signalée (hypothèse, hors de la demande, suppression) : à garder ou à écarter explicitement. */
  function lignePoint(l) {
    const etiquettes = l.signalements.map((s) => `<span class="studio-etiquette ${SIGNALEMENTS[s]?.classe ?? ''}">${echapper(SIGNALEMENTS[s]?.texte ?? s)}</span>`).join(' ');
    const aides = l.signalements.map((s) => SIGNALEMENTS[s]?.aide).filter(Boolean);
    return `<div class="studio-point" data-ligne="${l.indice}" data-point="${l.indice}">
  <div class="studio-point-texte">${etiquettes}<strong>${echapper(titreLigne(l))}</strong><span>${echapper([l.pourquoi && `Pourquoi : ${l.pourquoi}`, ...aides].filter(Boolean).join(' · '))}</span></div>
  ${mentionLien(l)}
  ${detailLigne(l, { pourquoi: false })}
  ${decision(l)}
</div>`;
  }

  /** Ligne d'une proposition décidée : ce qui a été écrit ou non. */
  function ligneDecidee(l, retenues) {
    const etiquettes = l.signalements.map((s) => `<span class="studio-etiquette ${SIGNALEMENTS[s]?.classe ?? ''}">${echapper(SIGNALEMENTS[s]?.texte ?? s)}</span>`).join(' ');
    const badge = retenues ? `<wf-badge variant="${retenues.has(l.indice) ? 'success' : 'neutral'}">${retenues.has(l.indice) ? 'Écrite dans le projet' : 'Non retenue'}</wf-badge>` : '';
    return `<div class="studio-ligne est-decidee" data-ligne="${l.indice}">
  ${etiquettes ? `<div>${etiquettes}</div>` : ''}
  <div class="studio-ligne-tete"><span class="studio-ligne-titre">${echapper(titreLigne(l))}</span>${badge}</div>
  <div class="studio-ligne-detail">${detailLigne(l)}</div>
</div>`;
  }

  /** Pied de la colonne des lignes : compte, Refuser, Accepter (inactif tant qu'un point attend ou que rien n'est retenu). */
  function boutonsRevue() {
    const r = S.etatRevue(etat.proposition, etat.selection, etat.decisions);
    const dis = r.pret ? '' : ' disabled';
    // Brouillon ouvert : toute acceptation y va. Sinon, deux choix : un brouillon (pour essayer d'abord) ou le projet.
    const accepter = etat.projet.brouillon
      ? `<wf-button primary icon="check" data-action="accepter"${dis}>Accepter dans le brouillon ${echapper(etat.projet.brouillon.id)}</wf-button>`
      : `<wf-button primary icon="git-branch" data-action="accepter-brouillon"${dis}>Accepter dans un brouillon</wf-button>
  <wf-button secondary data-action="accepter"${dis}>Accepter dans le projet</wf-button>`;
    return `<span class="studio-compte" data-compte-revue>${echapper(r.libelle)}</span>
  <wf-button data-action="refuser">Refuser</wf-button>
  <span class="studio-pied-accepter">${accepter}</span>`;
  }

  /** Après une case ou une décision : compteurs et boutons, sans redessiner la page (ni perdre le défilement). */
  function majSelection() {
    const r = S.etatRevue(etat.proposition, etat.selection, etat.decisions);
    for (const d of document.querySelectorAll('[data-actions-revue]')) d.innerHTML = boutonsRevue();
    for (const d of document.querySelectorAll('[data-attente]')) {
      d.textContent = r.attente;
      d.classList.toggle('est-tranche', !r.enAttente.length);
    }
    planifierDetail();
  }

  function decisionsTexte(p) {
    let decision = '';
    if (p.statut === 'acceptée') {
      const d = p.decision ?? {};
      decision = `<wf-alert variant="success" title="Acceptée le ${echapper(date(d.date))}${d.cible === 'brouillon' ? ` dans le brouillon ${echapper(d.brouillon ?? '')}${d.etape ? ` (étape ${echapper(d.etape)})` : ''}` : ''}">${pluriel(d.acceptees ?? 0, 'ligne acceptée', 'lignes acceptées')}, ${pluriel(d.rejetees ?? 0, 'ligne rejetée', 'lignes rejetées')}${d.ecrits?.length ? ` · fichiers écrits : ${echapper(d.ecrits.join(', '))}` : ''}${d.supprimes?.length ? ` · fichiers supprimés : ${echapper(d.supprimes.join(', '))}` : ''}${d.valide === false ? ' · le projet a des erreurs après acceptation' : ''}.
  <div class="studio-actions"><wf-button icon="play" data-action="essayer">Essayer l'application</wf-button><wf-button ghost icon="image" data-action="maquettes">Voir les maquettes</wf-button></div></wf-alert>`;
    } else if (p.statut === 'refusée') decision = `<wf-alert variant="info" title="Refusée le ${echapper(date(p.decision?.date))}">Rien n'a été écrit dans le projet.</wf-alert>`;
    else if (p.statut === 'périmée') decision = '<wf-alert variant="warning" title="Proposition périmée">Le projet a changé depuis cette proposition : elle ne peut plus être acceptée. Demandez-en une nouvelle à l\'assistant.</wf-alert>';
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
    return `<div class="studio-revue-demandee" data-revue-demandee tabindex="-1" role="region" aria-label="${echapper(`Revue demandée le ${date(derniere.date)}`)}">
      <div class="studio-revue-demandee-tete"><wf-icon name="eye"></wf-icon><strong>${echapper(`Revue demandée le ${date(derniere.date)}`)}</strong>${rv.demandes.length > 1 ? `<span class="studio-petit">${echapper(`(${pluriel(rv.demandes.length, 'demande')})`)}</span>` : ''}<wf-button ghost icon="download" data-action="revue-telecharger" data-fichier="${echapper(derniere.fichier)}">Télécharger la page de revue</wf-button></div>
      <p class="studio-petit">${echapper(`Page autonome en lecture seule, à transmettre au relecteur : .defar/revues/${derniere.fichier}. La proposition reste à accepter ou à refuser ici.`)}</p>
      ${retours.length ? `<div class="studio-retours" data-retours>${retours.map((x) => `<blockquote class="studio-retour" data-retour tabindex="-1"><p>${echapper(x.texte)}</p><footer class="studio-petit">${echapper(`${x.auteur} · ${date(x.date)}`)}</footer></blockquote>`).join('')}</div>` : '<p class="studio-petit" data-sans-retour>Aucun retour du relecteur enregistré.</p>'}
      ${etat.saisieRetour ? `<div class="studio-retour-saisie" data-retour-saisie>
        <wf-input data-motif="retour-auteur" label="Relecteur" value="${echapper(etat.motifs['retour-auteur'] ?? '')}" placeholder="Nom du relecteur"></wf-input>
        <wf-input data-motif="retour-texte" label="Retour du relecteur" rows="3" value="${echapper(etat.motifs['retour-texte'] ?? '')}" placeholder="Ce qu'il dit de la proposition, tel qu'il l'a écrit"></wf-input>
        <div class="studio-actions"><wf-button data-action="revue-retour">Enregistrer le retour</wf-button><wf-button ghost data-action="revue-retour-annuler">Annuler</wf-button></div>
      </div>` : '<div class="studio-actions"><wf-button ghost icon="message" data-action="revue-retour-saisir">Noter le retour du relecteur</wf-button></div>'}
    </div>`;
  }

  /** Télécharge une page de revue (lue avec le jeton, jamais ouverte dans l'origine du studio). */
  async function telechargerRevue(fichier) {
    const r = await fetch(`/api/revues/${encodeURIComponent(fichier)}`, { headers: { 'x-defar-jeton': JETON } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur ?? `erreur ${r.status}`);
    const lien = document.createElement('a');
    lien.href = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'application/octet-stream' }));
    lien.download = fichier;
    document.body.append(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
  }

  function vueRevue() {
    const p = etat.proposition;
    if (!p) return page('<wf-empty title="Proposition introuvable" icon="warning"></wf-empty>');
    const modifiable = p.statut === 'en attente';
    const r = S.etatRevue(p, etat.selection, etat.decisions);
    const controle = p.introduites.length
      ? `<div class="studio-controle est-erreur"><wf-icon name="warning"></wf-icon>Accepter toutes les lignes introduirait ${pluriel(p.introduites.length, 'anomalie')}</div>
  <details class="studio-technique"><summary>Voir les anomalies</summary>${tableAnomalies(p.introduites, '')}<p class="studio-petit">La sélection que vous acceptez est revalidée, et le résultat vous est montré après l'écriture.</p></details>`
      : `<div class="studio-controle"><wf-icon name="check"></wf-icon>${p.valide ? 'Le modèle reste valide' : 'Aucune anomalie introduite (le modèle en avait déjà)'}</div>`;
    const corrigees = p.corrigees.length ? `<wf-alert variant="info" title="${pluriel(p.corrigees.length, 'anomalie corrigée', 'anomalies corrigées')}">${p.corrigees.map((a) => `${echapper(lieuAnomalie(a))} : ${echapper(a.message)}`).join('<br>')}</wf-alert>` : '';
    const perimetre = p.lignes.filter((l) => !S.aTrancher(l));
    const points = p.lignes.filter(S.aTrancher);
    const corps = modifiable
      ? `${perimetre.length ? `<div class="studio-sous-titre">Dans le périmètre de la demande</div>${perimetre.map(ligneCase).join('\n')}` : ''}
${points.length ? `<div class="studio-sous-titre">À trancher <span class="studio-attente${r.enAttente.length ? '' : ' est-tranche'}" data-attente aria-live="polite">${echapper(r.attente)}</span></div>
<p class="studio-petit studio-consigne">Ces lignes ne sont ni gardées ni écartées d'office : décidez pour chacune.</p>
${points.map(lignePoint).join('\n')}` : ''}`
      : `<div class="studio-sous-titre">Lignes de la proposition</div>${p.lignes.map((l) => ligneDecidee(l, p.statut === 'acceptée' && p.decision?.indices ? new Set(p.decision.indices) : null)).join('\n')}`;
    const colonneLignes = `<section class="studio-revue-lignes" aria-label="${echapper(`Proposition ${p.id}`)}">
  <div class="studio-revue-entete">
    <div class="studio-petit">Proposition ${echapper(p.id)} · ${echapper(ORIGINES[p.source] ?? p.source ?? 'origine inconnue')} · ${echapper(date(p.date))}${modifiable ? '' : ` · ${badgeStatut(p.statut)}`}${p.revue?.demandes?.length && modifiable ? ' · <wf-badge variant="info">en revue</wf-badge>' : ''}</div>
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

  function colonneDetail() {
    const p = etat.proposition;
    const modifiable = p.statut === 'en attente';
    // Onglet par défaut : l'aperçu quand un écran ou une entité est touché, sinon le modèle.
    const v = etat.vues;
    const parDefaut = modifiable && (!v || v.ecrans?.length || v.entites?.length) ? 0 : 1;
    const ouvert = etat.onglets.revue ?? parDefaut;
    return `<div class="studio-detail-tete"><span class="studio-petit">${modifiable ? 'Après acceptation des lignes retenues' : 'Tel que figé à la décision'}</span></div>
<wf-tabs segmented label="Vue" data-onglets="revue">
  <wf-tab label="Ce que verra l'utilisateur"${ouvert === 0 ? ' active' : ''}><div data-apercu aria-live="polite">${zoneApercu()}</div></wf-tab>
  <wf-tab label="Modèle"${ouvert === 1 ? ' active' : ''}><div data-vues-zone>${sectionVuesMetier()}</div></wf-tab>
</wf-tabs>`;
  }

  /** Persona du jeu d'essai, puis chaque écran touché tel qu'il le voit (HTML wf calculé et échappé par le serveur). */
  function zoneApercu() {
    const p = etat.proposition;
    if (p.statut !== 'en attente') return '<p class="studio-petit">L\'aperçu avec le jeu d\'essai porte sur une proposition en attente. Les vues figées à la décision sont dans l\'onglet « Modèle ».</p>';
    const a = etat.apercu;
    if (!a) return '<p class="studio-petit" data-apercu-chargement>Calcul de l\'aperçu : le modèle après les lignes retenues est exécuté avec le jeu d\'essai…</p>';
    if (a.erreur) return `<wf-alert variant="error" title="Aperçu impossible">${echapper(a.erreur)}</wf-alert>`;
    if (a.indisponible) return `<wf-alert variant="info" title="Aperçu indisponible">${echapper(a.indisponible)}. Les vues du modèle restent consultables dans l'onglet « Modèle ».</wf-alert>`;
    if (!a.touches) return `<wf-empty title="Aucun écran touché" icon="monitor">${S.etatRevue(p, etat.selection, etat.decisions).retenues.length ? 'Les lignes retenues ne changent aucun écran ni aucune entité affichée.' : 'Aucune ligne n\'est retenue pour l\'instant.'}</wf-empty>`;
    const persona = a.personas.find((x) => x.id === a.persona);
    const options = a.personas.map((x) => `${x.id === a.persona ? '*' : ''}${elementFil(`${x.label} (${x.visibles ? pluriel(x.visibles, 'écran touché', 'écrans touchés') : 'ne voit aucun écran touché'})`)}`).join('|');
    const ecransVues = new Map((etat.vues?.ecrans ?? []).map((e) => [`${e.module}:${e.ecran}`, e]));
    const NATURES = { ajout: ['success', 'Nouvel écran'], modification: ['warning', 'Écran modifié'], indirect: ['neutral', 'Montre une entité modifiée'] };
    const ecrans = a.ecrans.map((e) => {
      const vue = ecransVues.get(e.ref);
      const [variante, texte] = NATURES[e.nature] ?? NATURES.indirect;
      const changements = vue?.composants?.length ? `<ul class="studio-changements">${vue.composants.map((c) => `<li class="est-${c.nature === 'ajout' ? 'ajout' : c.nature === 'suppression' ? 'suppression' : 'modification'}">${echapper(c.resume)}</li>`).join('')}</ul>` : '';
      return `<section class="studio-apercu-ecran" data-apercu-ecran="${echapper(e.ref)}">
  <h2>${echapper(`Écran « ${e.titre} »`)} <wf-badge variant="${variante}">${texte}</wf-badge></h2>
  <p class="studio-petit">${echapper(`${e.page} · tel que le voit ${persona?.label ?? a.persona}`)}</p>
  ${fenetreInerte(e.html, e.titre)}
  ${e.sansEnregistrement ? `<p class="studio-petit" data-sans-enregistrement>${echapper(`Pour ${persona?.label ?? a.persona}, le jeu d'essai n'a aucune ligne dans cet écran : la fiche, et ce qui y change, n'apparaît pas ici. Essayez un autre persona, ou lisez les repères de l'onglet « Modèle ».`)}</p>` : ''}
  ${changements}
</section>`;
    }).join('\n');
    const caches = a.caches?.length ? `<p class="studio-petit">${echapper(`Écrans touchés que ce persona ne voit pas (droits) : ${a.caches.join(', ')}.`)}</p>` : '';
    return `<div class="studio-vu-par"><wf-select data-persona label="Vu par" options="${echapper(options)}"></wf-select>${a.horloge ? `<span class="studio-petit">${echapper(`Jeu d'essai au ${String(a.horloge).replace('T', ' ')}`)}</span>` : ''}</div>
${ecrans || `<wf-empty title="Ce persona ne voit aucun des écrans touchés" icon="shield">Choisissez un autre persona.</wf-empty>`}
${caches}
<p class="studio-petit">Aperçu rendu par le moteur de référence avec le jeu d'essai, figé : champs, boutons et liens désactivés. Les repères de chaque changement, écran par écran et sans données, sont dans l'onglet « Modèle ».</p>`;
  }

  // ---- Saisie d'une proposition -------------------------------------------------------------------

  function vueNouvelle() {
    const f = etat.formulaire;
    return page(`${entete('Saisir une proposition', 'Pour essayer le studio sans assistant : des opérations typées (docs/edition.md), chacune avec son « pourquoi ».', '<wf-button ghost data-action="exemple">Remplir avec un exemple</wf-button>')}
<wf-card>
  <wf-input data-champ="demande" label="Demande de l'analyste" value="${echapper(f.demande)}" placeholder="Quand on rejette une réservation, on doit choisir un motif…"></wf-input>
  <wf-input data-champ="perimetre" label="Périmètre (JSON)" rows="3" value="${echapper(f.perimetre)}" placeholder='[{ "module": "reservations", "entite": "Reservation" }]' hint="Liste de { module } ou { module, entite | fonctionnalite | role | regle | enumeration }"></wf-input>
  <wf-input data-champ="operations" label="Opérations (JSON)" rows="14" value="${echapper(f.operations)}" placeholder='[{ "op": "ajouterAttribut", … , "pourquoi": "…" }]' hint="Chaque opération : op, ses paramètres, pourquoi (obligatoire), hypothese (facultatif)"></wf-input>
  <div class="studio-actions"><wf-button primary icon="arrow-right" data-action="preparer">Préparer la proposition</wf-button></div>
</wf-card>
${operationsDesTypes()}`);
  }

  /**
   * Opérations apportées par les types des capacités activées (job.planifier…) : celles d'une capacité non
   * activée sont masquées (décision 6) ; la carte le dit, avec l'opération qui active.
   */
  function operationsDesTypes() {
    const ops = etat.projet.operationsTypes ?? [];
    const inactives = (etat.projet.capacites ?? []).filter((c) => c.origine === 'catalogue' && !c.activee && c.disponible);
    if (!ops.length && !inactives.length) return '';
    return `<wf-card title="Opérations des types d'éléments" data-operations-types>
  ${ops.length ? `<wf-table columns="Opération|Ce qu'elle fait|Capacité">
${ops.map((o) => `  ${cellule(o.nom)} | ${cellule(o.label)} | ${cellule(o.capacite ?? o.module)}`).join('\n')}
  </wf-table>` : '<p class="studio-petit">Aucune capacité activée n\'apporte d\'opération.</p>'}
  ${inactives.length ? `<p class="studio-petit">${echapper(`Capacités disponibles non activées, dont les opérations ne sont pas montrées : ${inactives.map((c) => `${c.label ?? c.capacite} (${c.capacite})`).join(', ')}. Pour en utiliser une, la proposition l'active d'abord par une ligne activerCapacite (capacite, module, version).`)}</p>` : ''}
</wf-card>`;
  }

  function exemple() {
    const m = etat.projet.modules[0];
    const e = m?.entites.find((x) => x.attributs) ?? m?.entites[0];
    const role = m?.roles[0];
    const fct = m?.fonctionnalites.find((x) => !role?.fonctionnalites.includes(x.nom));
    const operations = [
      { op: 'ajouterAttribut', module: m.nom, entite: e.nom, attribut: 'observations', definition: { type: 'text', label: 'Observations', maxLength: 500 }, pourquoi: 'pouvoir noter des observations' },
      { op: 'modifierAttribut', module: m.nom, entite: e.nom, attribut: 'observations', changements: { help: 'Visible de tous les utilisateurs' }, pourquoi: 'préciser l\'usage', hypothese: true },
    ];
    if (role && fct) operations.push({ op: 'accorderFonctionnalite', module: m.nom, role: role.nom, fonctionnalite: fct.nom, pourquoi: `le rôle ${role.label} doit pouvoir les consulter` });
    etat.formulaire = {
      demande: `On veut pouvoir noter des observations sur chaque ${e.label.toLowerCase()}.`,
      perimetre: JSON.stringify([{ module: m.nom, entite: e.nom }], null, 2),
      operations: JSON.stringify(operations, null, 2),
    };
  }

  // ---- Vues métier d'une proposition --------------------------------------------------------------

  const MARQUES = {
    ajout: { variant: 'success', texte: 'Ajouté' },
    modification: { variant: 'warning', texte: 'Modifié' },
    suppression: { variant: 'error', texte: 'Supprimé' },
  };
  const badgeMarque = (m) => (m ? `<wf-badge variant="${MARQUES[m].variant}">${MARQUES[m].texte}</wf-badge>` : '');
  /** Texte d'un wf-flow : les lignes calculées par le serveur, échappées pour le HTML. */
  const flux = (texte, hauteur) => `<wf-flow height="${hauteur}">\n${echapper(texte || '')}\n</wf-flow>`;

  function ficheEntite(e) {
    const membres = [...e.attributs.map((a) => ({ ...a, sorte: 'attribut' })), ...e.relations.map((a) => ({ ...a, sorte: 'relation' }))];
    const titre = `${e.label} (${e.module}:${e.entite})`;
    const nature = e.nature && e.nature !== 'modification' ? ` ${badgeMarque(e.nature)}` : '';
    const lignes = membres.map((a) => `    ${cellule(a.label ?? a.nom)} <span class="studio-petit">${cellule(a.nom)}</span> | ${cellule(a.type)} | ${a.obligatoire ? 'oui' : '—'} | ${badgeMarque(a.marque) || '—'}${a.details?.length ? ` <span class="studio-petit">${cellule(a.details.join(' ; '))}</span>` : ''}`);
    return `<wf-card title="${echapper(titre)}" subtitle="${echapper([e.referenceList && 'liste de référence', typeof e.affichage === 'string' && `affichage : ${e.affichage}`].filter(Boolean).join(' · '))}">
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
  /** Élément d'une liste d'attribut wf (columns="A|B") : « | » et « @ » protégés, sans HTML (l'attribut est échappé à part). */
  const elementListe = (v) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`);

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

  /**
   * Cloisonnement (docs/conception-cloisonnement.md, section 9) : badge « réservé à … » du rôle et case « Portée »,
   * présents seulement quand un rôle du module porte une portée ou une condition de rattachement (m.avecPortee).
   */
  const badgeReserve = (l) => {
    const r = l.reserve;
    if (!r || (!r.apres && !r.avant)) return '';
    if (!r.apres) return ` <wf-badge variant="error">${cellule(`plus ${r.avant}`)}</wf-badge>`;
    return ` <wf-badge variant="${r.marque ? 'warning' : 'info'}">${cellule(r.apres)}</wf-badge>`;
  };
  const casePortee = (l) => {
    const p = l.portee;
    if (!p.marque) return cellule(p.apres ?? p.avant ?? '—');
    return `<span class="studio-case-changee"><strong>${cellule(p.apres ?? 'aucune')}</strong> <wf-badge variant="warning">modifié</wf-badge> <span class="studio-petit">avant : ${cellule(p.avant ?? 'aucune')}</span></span>`;
  };

  function matriceFonctionnalites(m) {
    const colonnes = ['Rôle', ...(m.avecPortee ? ['Portée'] : []), ...m.colonnes.map((c) => `${c.label}${c.marque === 'ajout' ? ' (nouvelle)' : c.marque === 'suppression' ? ' (retirée)' : ''}`)];
    const lignes = m.lignes.map((l) => `    ${caseRole(l, { renomme: true })}${m.avecPortee ? `${badgeReserve(l)} | ${casePortee(l)}` : ''} | ${l.cases.map((c) => (c.marque
      ? `<span class="studio-case-changee"><strong>${c.apres ? 'Oui' : 'Non'}</strong> <wf-badge variant="${c.marque === 'accorde' ? 'success' : 'error'}">${c.marque === 'accorde' ? 'accordé' : 'retiré'}</wf-badge></span>`
      : (c.apres ? 'Oui' : '—'))).join(' | ')}`);
    return `<wf-heading level="3" title="Rôles et fonctionnalités" subtitle="Qui accède à quoi (roles.json)"></wf-heading>
  <wf-table columns="${echapper(colonnes.map(elementListe).join('|'))}" data-matrice-fonctionnalites>
${lignes.join('\n')}
  </wf-table>`;
  }

  function tableDroitsEntite(e) {
    const lignes = e.lignes.map((l) => `    ${caseRole(l)} | ${COLONNES_DROITS.map(([k]) => {
      if (!l.apres) return `<span class="studio-annulee">${cellule(l.avant?.[k])}</span>`;
      if (!l.changees.includes(k)) return cellule(l.apres[k]);
      return `<span class="studio-case-changee"><strong>${cellule(l.apres[k])}</strong> <wf-badge variant="warning">modifié</wf-badge> <span class="studio-petit">avant : ${cellule(l.avant?.[k] ?? 'aucun droit')}</span></span>`;
    }).join(' | ')}`);
    return `<wf-heading level="3" title="${echapper(`Droits sur ${e.label}`)}" subtitle="${echapper(`${e.module}:${e.entite} · par rôle, après le changement ; l'état d'avant est rappelé dans les cases changées`)}"></wf-heading>
  <wf-table columns="${echapper(['Rôle', ...COLONNES_DROITS.map(([, t]) => t)].join('|'))}" data-droits-entite="${echapper(e.entite)}">
${lignes.join('\n')}
  </wf-table>`;
  }

  function carteDroits(d) {
    return `<wf-card title="${echapper(`Droits : ${d.label}`)}" subtitle="${echapper(`module ${d.module}`)}" data-vue-droits="${echapper(d.module)}">
  ${d.fonctionnalites ? matriceFonctionnalites(d.fonctionnalites) : ''}
  ${d.entites.map(tableDroitsEntite).join('\n')}
</wf-card>`;
  }

  function sectionVuesMetier() {
    const v = etat.vues;
    if (!v) return '<p class="studio-petit">Calcul des vues du modèle…</p>';
    if (v.indisponible) return `<wf-alert variant="info" title="Vues métier indisponibles">${echapper(v.indisponible)}</wf-alert>`;
    const ecrans = v.ecrans ?? [];
    const droits = v.droits ?? [];
    if (!v.entites.length && !v.workflows.length && !ecrans.length && !droits.length) return '<wf-empty title="Rien à montrer" icon="info">Les lignes retenues ne touchent ni entité, ni cycle de vie, ni écran, ni droit.</wf-empty>';
    return `<div class="studio-vues" data-vues-metier>
<p class="studio-petit">Entités, cycles de vie, écrans et droits touchés, avant et après${v.sur ? ' (recalculés sur l\'état courant)' : ''}. Calculés par le studio à partir du modèle ; seul le « pourquoi » de chaque ligne vient de l'assistant.</p>
${v.entites.map(ficheEntite).join('\n')}
${v.workflows.map(diagrammeWorkflow).join('\n')}
${v.workflows.length ? `<p class="studio-petit" data-legende-diagrammes>${LEGENDE_DIAGRAMMES_CHANGEMENT}</p>` : ''}
${ecrans.map(carteEcran).join('\n')}
${ecrans.some((e) => e.composants.length) ? '<p class="studio-petit">Légende des écrans : rendus tels qu\'écrits, sans données (rangées fictives) ; pastilles numérotées <span class="studio-legende studio-marque-ajout">ajouté</span> <span class="studio-legende studio-marque-modification">modifié</span> <span class="studio-legende studio-marque-deplacement">déplacé</span> <span class="studio-legende studio-marque-suppression">retiré (version « Avant »)</span>.</p>' : ''}
${droits.map(carteDroits).join('\n')}
</div>`;
  }

  // ---- Groupe « Modèle » : le modèle actuel (projet, ou brouillon ouvert) -----------------------------
  // Les vues sont celles d'une proposition, calculées par le serveur sur l'état seul (GET /api/modele) :
  // objets gérés, cycles de vie, écrans (rendus pour un persona du jeu d'essai), droits. Chaque élément a
  // « Proposer un changement », qui ouvre l'assistant avec cet élément pour cible.

  /** Le modèle montré : le projet, ou le brouillon ouvert (comme l'état de la barre du haut). */
  const quelModele = () => {
    const b = etat.modele?.brouillon ?? etat.projet.brouillon;
    return b ? `Modèle actuel : brouillon ${b.id} (« ${b.nom} »)` : 'Modèle actuel : le projet publié';
  };
  const nomFichier = (f) => String(f ?? '').split('/').at(-1).replace(/\.json$/, '');
  // Légendes des diagrammes de cycle de vie : ce que l'analyste voit dans le rendu de wf-flow (wf.css), pas la
  // syntaxe qui le produit (« +État », « !État », « => », « ~> »).
  const LEGENDE_DIAGRAMMES_MODELE = 'Légende des diagrammes : double contour = état final.';
  const LEGENDE_DIAGRAMMES_CHANGEMENT = 'Légende des diagrammes : contour pointillé = état nouveau, contour épais sur fond teinté = état touché par le changement, double contour = état final ; flèche épaisse = transition modifiée, flèche pointillée = transition ajoutée.';
  // Rendu d'un écran pour le regarder : son contenu est inerte (aucun champ ni bouton atteignable ni annoncé comme
  // utilisable), avec une phrase pour les lecteurs d'écran à la place des contrôles ; le cadre, lui, défile encore.
  const fenetreInerte = (html, titre) => `<p class="wf-sr">${echapper(`Aperçu figé de l'écran « ${titre ?? ''} » : ses champs et ses boutons ne sont pas utilisables ici.`)}</p><div class="studio-fenetre"><div inert aria-hidden="true">${html}</div></div>`;
  const MODELES_ECRAN = { list: 'Liste', form: 'Fiche', masterDetail: 'Maître-détail', calendar: 'Calendrier', wizard: 'Assistant de saisie', dashboard: 'Tableau de bord' };
  const libelleEntite = (module, nom) => etat.modele?.entites.find((e) => e.module === module && e.entite === nom)?.label ?? nom;
  function ecranDuModele(x) {
    return etat.modele?.ecrans.find((e) => e.module === x.module && e.fonctionnalite === x.fonctionnalite && e.ecran === x.ecran) ?? null;
  }

  /**
   * Bouton « Proposer un changement » d'un élément : l'élément (sorte, module, nom…) et son libellé, tiré du
   * modèle, voyagent dans l'attribut ; le serveur le retrouve à son tour dans le modèle à l'envoi.
   */
  function boutonProposer(element) {
    return `<button type="button" class="studio-proposer" data-action="proposer" data-element="${echapper(JSON.stringify(element))}" aria-label="${echapper(`Proposer un changement : ${element.libelle}`)}"><wf-icon name="message"></wf-icon><span>Proposer un changement</span></button>`;
  }

  const enteteModele = (titre, compte) => entete(titre, `${compte} · ${quelModele()}`);
  const sectionModule = (m, multiples, contenu) => `<section class="studio-section" aria-label="${echapper(`Module ${m}`)}">${multiples ? `<h2>${echapper(`Module ${m}`)}</h2>` : ''}${contenu}</section>`;
  /** Éléments rangés par module, dans l'ordre où ils viennent. */
  const parModule = (liste) => {
    const m = new Map();
    for (const x of liste) m.set(x.module, [...(m.get(x.module) ?? []), x]);
    return m;
  };
  const libelleModule = (nom) => etat.projet.modules.find((m) => m.nom === nom)?.label ?? nom;

  function vueObjets() {
    const v = etat.modele;
    if (!v) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
    const groupes = parModule(v.entites);
    const fiche = (e) => {
      const element = { sorte: 'entite', module: e.module, nom: e.entite, libelle: e.label };
      // Le nom technique n'est rappelé que s'il diffère du libellé.
      const nomMembre = (a) => `${cellule(a.label ?? a.nom)}${a.label && a.label !== a.nom ? ` <span class="studio-petit">${cellule(a.nom)}</span>` : ''}`;
      const attributs = e.attributs.map((a) => `    ${nomMembre(a)} | ${cellule(a.type)} | ${a.obligatoire ? 'oui' : '—'} | ${a.liste ? cellule(a.liste.sorte === 'reference' ? `les éléments de la liste de référence « ${a.liste.libelle} »` : a.liste.valeurs.join(', ')) : '—'}`);
      const relations = e.relations.map((r) => `    ${nomMembre(r)} | ${cellule(r.type)} | ${r.obligatoire ? 'oui' : '—'}`);
      const regles = e.regles ?? [];
      return `<wf-card title="${echapper(e.label)}" subtitle="${echapper([`${e.module}:${e.entite}`, e.referenceList && 'liste de référence', typeof e.affichage === 'string' && `affichage : ${e.affichage}`].filter(Boolean).join(' · '))}" data-modele-entite="${echapper(`${e.module}:${e.entite}`)}">
  <div slot="actions">${boutonProposer(element)}</div>
  <wf-table columns="Attribut|Type|Obligatoire|Valeurs possibles" empty="Aucun attribut">
${attributs.join('\n')}
  </wf-table>
  ${relations.length ? `<wf-heading level="3" title="Relations"></wf-heading>
  <wf-table columns="Relation|Vers|Obligatoire">
${relations.join('\n')}
  </wf-table>` : ''}
  <wf-heading level="3" title="Ce qui la valide" subtitle="Contraintes du domaine et règles de validation, appliquées d'office à chaque création ou modification"></wf-heading>
  ${regles.length ? `<ul class="studio-regles" data-regles>${regles.map((r) => `<li>${r.sorte === 'contrainte' ? '<span class="studio-etiquette est-neutre">Contrainte</span>' : `<span class="studio-etiquette est-neutre">Règle</span>`} ${echapper(r.texte)}${r.sorte === 'regle' ? ` <span class="studio-petit">${echapper([r.niveau, r.message && `message : ${r.message}`].filter(Boolean).join(' · '))}</span>` : ''}</li>`).join('')}</ul>` : '<p class="studio-petit">Aucune contrainte ni règle de validation.</p>'}
</wf-card>`;
    };
    const sections = [...groupes].map(([m, es]) => sectionModule(libelleModule(m), groupes.size > 1, `<div class="studio-vues">${es.map(fiche).join('\n')}</div>`));
    return page(`${enteteModele('Objets gérés', pluriel(v.entites.length, 'objet géré', 'objets gérés'))}
${v.entites.length ? sections.join('\n') : '<wf-empty title="Aucun objet géré" icon="box">Le modèle ne décrit encore aucune entité.</wf-empty>'}`);
  }

  /** Circuit d'approbation d'une transition, en une phrase. */
  const texteGarde = (g) => (g === 'expression' ? 'condition (expression)' : g);
  const texteApprobation = (a) => `${a.label} (${a.mode}) : ${a.etapes.map((e, i) => `${i + 1}. ${e.label ? `${e.label}, ` : ''}${e.approbateur}${e.condition ? (e.condition === 'expression' ? ' (sous condition)' : ` (si ${e.condition})`) : ''}`).join(' ; ')}`;

  function vueCycles() {
    const v = etat.modele;
    if (!v) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
    const carte = (w) => {
      const cycle = nomFichier(w.fichier);
      const element = { sorte: 'cycle', module: w.module, fonctionnalite: w.fonctionnalite, nom: cycle, libelle: w.label };
      const hauteur = Math.min(320, 130 + 22 * Math.max(w.transitions.length, 2));
      const lignes = w.transitions.map((t) => `    ${cellule(t.label ?? t.id)} | ${cellule(`${(t.deLibelles ?? [].concat(t.de)).join(', ')} → ${t.versLibelle ?? t.vers}`)} | ${cellule(t.qui.length ? t.qui.join(', ') : (t.approbation ? 'les approbateurs du circuit' : 'tout rôle qui peut modifier l\'objet'))} | ${cellule(t.garde ? texteGarde(t.garde) : '—')} | ${cellule(t.exigences.length ? t.exigences.join(', ') : '—')} | ${cellule(t.approbation ? texteApprobation(t.approbation) : '—')} | ${boutonProposer({ sorte: 'transition', module: w.module, fonctionnalite: w.fonctionnalite, cycle, nom: t.id, libelle: `${t.label ?? t.id} (${w.label})` }).replace(/\|/g, '\\|')}`);
      const etats = (w.etats ?? []).map((e) => `${e.label}${e.initial ? ' (initial)' : ''}`).join(', ');
      return `<wf-card title="${echapper(w.label)}" subtitle="${echapper(`${w.fonctionnalite}${w.entite ? ` · objet ${libelleEntite(w.module, w.entite)}` : ''}`)}" data-modele-cycle="${echapper(`${w.module}:${w.fonctionnalite}:${cycle}`)}">
  <div slot="actions">${boutonProposer(element)}</div>
  ${flux(w.apres, hauteur)}
  <p class="studio-petit">${echapper(`États : ${etats || '—'}`)}</p>
  <wf-table columns="Transition|De → vers|Qui|Garde|Champs exigés|Approbation|" empty="Aucune transition" data-transitions>
${lignes.join('\n')}
  </wf-table>
</wf-card>`;
    };
    const groupes = parModule(v.workflows);
    const sections = [...groupes].map(([m, ws]) => sectionModule(libelleModule(m), groupes.size > 1, `<div class="studio-vues">${ws.map(carte).join('\n')}</div>`));
    return page(`${enteteModele('Cycles de vie', pluriel(v.workflows.length, 'cycle de vie', 'cycles de vie'))}
${v.workflows.length ? `${sections.join('\n')}<p class="studio-petit" data-legende-diagrammes>${LEGENDE_DIAGRAMMES_MODELE} « Qui » : les rôles de la transition ; sans rôle, tout rôle qui a le droit de modifier l'objet ; avec un circuit, ses approbateurs.</p>` : '<wf-empty title="Aucun cycle de vie" icon="flow">Aucune fonctionnalité ne décrit de cycle de vie.</wf-empty>'}`);
  }

  /**
   * Automatismes (docs/conception-primitives.md, 9.4) : chaque traitement planifié ou service externe lu par
   * sa phrase, recomposée par la plateforme (échéance, enregistrements, ce que font les abonnements) ; le JSON
   * de l'élément en dépliant. Puis les réactions aux événements des cycles de vie, une phrase chacune.
   */
  function vueAutomatismes() {
    const v = etat.modele;
    if (!v) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
    const { elements = [], reactions = [] } = v.automatismes ?? {};
    const carte = (a) => {
      const element = { sorte: 'automatisme', module: a.module, fonctionnalite: a.fonctionnalite, nom: a.nom, libelle: a.label };
      return `<wf-card title="${echapper(a.label)}" subtitle="${echapper(`${a.typeLabel} · ${a.fonctionnalite}`)}" data-modele-automatisme="${echapper(`${a.module}:${a.fonctionnalite}:${a.nom}`)}">
  <div slot="actions">${boutonProposer(element)}</div>
  <p class="studio-phrase" data-phrase>${echapper(a.phrase)}</p>
  ${a.description ? `<p class="studio-petit">${echapper(a.description)}</p>` : ''}
  <details class="studio-technique"><summary>${echapper(`Description technique (fichier ${a.nom}.json)`)}</summary><pre><code>${echapper(a.document)}</code></pre></details>
</wf-card>`;
    };
    const reaction = (r) => `<li data-reaction="${echapper(`${r.module}:${r.id}`)}">${echapper(r.phrase)}</li>`;
    const groupes = parModule(elements);
    const sections = [...groupes].map(([m, es]) => sectionModule(libelleModule(m), groupes.size > 1, `<div class="studio-vues">${es.map(carte).join('\n')}</div>`));
    const compte = pluriel(elements.length, 'automatisme', 'automatismes');
    return page(`${enteteModele('Automatismes', compte)}
${elements.length ? sections.join('\n') : '<wf-empty title="Aucun automatisme" icon="clock">Le modèle ne décrit ni traitement planifié ni service externe.</wf-empty>'}
${reactions.length ? `<section class="studio-section" aria-label="Réactions aux événements"><h2>Réactions aux événements</h2><ul class="studio-regles" data-reactions>${reactions.map(reaction).join('')}</ul></section>` : ''}
<p class="studio-petit">Phrases recomposées par la plateforme à partir du modèle (déclencheur, événement, abonnements, réactions) ; la description technique est celle que lisent le moteur et les cibles.</p>`);
  }

  /** Écran choisi : celui de l'adresse, sinon le premier du modèle. */
  const ecranChoisi = (r) => (r.ecran ? ecranDuModele(r.ecran) : etat.modele?.ecrans[0] ?? null);

  function vueEcrans() {
    const v = etat.modele;
    if (!v) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
    const r = route();
    const choisi = ecranChoisi(r);
    if (!v.ecrans.length) return page(`${enteteModele('Écrans', 'aucun écran')}<wf-empty title="Aucun écran" icon="monitor">Aucune fonctionnalité ne décrit d'écran.</wf-empty>`);
    const groupes = new Map();
    for (const e of v.ecrans) {
      const cle = `${e.module}:${e.fonctionnalite}`;
      groupes.set(cle, [...(groupes.get(cle) ?? []), e]);
    }
    const liste = [...groupes].map(([, es]) => `<div class="studio-sous-titre">${echapper(`${es[0].fonctionnaliteLabel ?? es[0].fonctionnalite}${v.ecrans.some((x) => x.module !== es[0].module) ? ` · ${libelleModule(es[0].module)}` : ''}`)}</div>
<div class="studio-liste">${es.map((e) => {
    const actif = choisi && e.fichier === choisi.fichier;
    return `<a class="studio-lien-ligne${actif ? ' est-actif' : ''}" href="#/modele/ecrans/${echapper(`${e.module}/${e.fonctionnalite}/${e.ecran}`)}"${actif ? ' aria-current="page"' : ''} data-modele-ecran="${echapper(`${e.module}:${e.ecran}`)}"><span class="studio-icone"><wf-icon name="monitor"></wf-icon></span><span><strong>${echapper(e.titre)}</strong><span class="studio-petit">${echapper([MODELES_ECRAN[e.modele] ?? e.modele, e.entite && libelleEntite(e.module, e.entite)].filter(Boolean).join(' · '))}</span></span><wf-icon class="studio-chevron" name="chevron-right"></wf-icon></a>`;
  }).join('')}</div>`).join('\n');
    return `<div class="studio-revue studio-modele-ecrans">
<section class="studio-revue-lignes" aria-label="Écrans du modèle">
  <div class="studio-revue-entete"><h1>Écrans</h1><p class="studio-petit">${echapper(`${pluriel(v.ecrans.length, 'écran')} · ${quelModele()}`)}</p></div>
  <div class="studio-revue-corps">${messages()}${liste}</div>
</section>
<section class="studio-revue-detail" aria-label="Écran choisi" data-modele-detail>${choisi ? detailEcranModele(choisi) : '<wf-empty title="Écran introuvable" icon="warning">Cet écran n\'existe pas dans le modèle actuel.</wf-empty>'}</section>
</div>`;
  }

  /** Détail d'un écran du modèle : en-tête, persona, rendu avec le jeu d'essai (ou, à défaut, rendu sans données). */
  function detailEcranModele(e) {
    const element = { sorte: 'ecran', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.ecran, libelle: `Écran ${e.titre}` };
    return `<div class="studio-detail-modele-tete"><div><h2 tabindex="-1" data-titre-ecran>${echapper(`Écran « ${e.titre} »`)}</h2><p class="studio-petit">${echapper([e.fonctionnaliteLabel ?? e.fonctionnalite, MODELES_ECRAN[e.modele] ?? e.modele, e.entite && `objet ${libelleEntite(e.module, e.entite)}`].filter(Boolean).join(' · '))}</p></div>${boutonProposer(element)}</div>
<div data-modele-apercu aria-live="polite">${zoneApercuModele(e)}</div>`;
  }

  function zoneApercuModele(e) {
    // Un aperçu calculé pour un autre écran (on vient d'en changer) ne vaut rien ici.
    const a = etat.modeleApercu?.pour === e.fichier ? etat.modeleApercu : null;
    const sansDonnees = `<p class="studio-petit">Rendu sans données, tel qu'écrit (rangées fictives) :</p>${fenetreInerte(e.apres ?? '', e.titre)}`;
    if (!a) return '<p class="studio-petit" data-apercu-chargement>Calcul de l\'aperçu : le modèle est exécuté avec le jeu d\'essai…</p>';
    if (a.erreur) return `<wf-alert variant="error" title="Aperçu impossible">${echapper(a.erreur)}</wf-alert>${sansDonnees}`;
    if (a.indisponible) return `<wf-alert variant="info" title="Aperçu avec le jeu d'essai indisponible">${echapper(a.indisponible)}.</wf-alert>${sansDonnees}`;
    const persona = a.personas.find((x) => x.id === a.persona);
    const options = a.personas.map((x) => `${x.id === a.persona ? '*' : ''}${elementFil(`${x.label} (${x.visibles ? 'voit cet écran' : 'ne voit pas cet écran'})`)}`).join('|');
    const rendu = a.ecrans[0];
    return `<div class="studio-vu-par"><wf-select data-persona-modele label="Vu par" options="${echapper(options)}"></wf-select>${a.horloge ? `<span class="studio-petit">${echapper(`Jeu d'essai au ${String(a.horloge).replace('T', ' ')}`)}</span>` : ''}</div>
${rendu ? `<section class="studio-apercu-ecran" data-apercu-ecran="${echapper(rendu.ref)}">
  <p class="studio-petit">${echapper(`${rendu.page} · tel que le voit ${persona?.label ?? a.persona}`)}</p>
  ${fenetreInerte(rendu.html, e.titre)}
  ${rendu.sansEnregistrement ? `<p class="studio-petit" data-sans-enregistrement>${echapper(`Pour ${persona?.label ?? a.persona}, le jeu d'essai n'a aucune ligne dans cet écran : la fiche n'apparaît pas ici. Essayez un autre persona.`)}</p>` : ''}
</section>` : `<wf-empty title="${echapper(`${persona?.label ?? a.persona} ne voit pas cet écran`)}" icon="shield">Ses rôles n'ouvrent pas la fonctionnalité de cet écran. Choisissez un autre persona.</wf-empty>`}
<p class="studio-petit">Aperçu rendu par le moteur de référence avec le jeu d'essai, figé : champs, boutons et liens désactivés.</p>`;
  }

  /** Aperçu de l'écran choisi pour le persona choisi : calculé à part, après le dessin. */
  async function chargerApercuModele() {
    const r = route();
    if (r.vue !== 'ecrans' || !etat.modele) return;
    const e = ecranChoisi(r);
    if (!e) return;
    const cle = JSON.stringify([e.fichier, etat.personaModele, etat.signatureProjet]);
    if (cle === etat.modeleApercuCle && etat.modeleApercu) return;
    etat.modeleApercuCle = cle;
    etat.modeleApercu = null;
    const attente = document.querySelector('[data-modele-apercu]');
    if (attente) attente.innerHTML = zoneApercuModele(e);
    let a;
    try {
      a = await appeler('GET', `/api/modele/apercu?module=${encodeURIComponent(e.module)}&fonctionnalite=${encodeURIComponent(e.fonctionnalite)}&ecran=${encodeURIComponent(e.ecran)}${etat.personaModele ? `&persona=${encodeURIComponent(etat.personaModele)}` : ''}`);
    } catch (x) { a = { erreur: x.message }; }
    if (etat.modeleApercuCle !== cle) return;
    etat.modeleApercu = { ...a, pour: e.fichier };
    if (a.persona) etat.personaModele = a.persona;
    const zone = document.querySelector('[data-modele-apercu]');
    if (zone) zone.innerHTML = zoneApercuModele(e);
    if (etat.amenerEcran) {
      etat.amenerEcran = false;
      document.querySelector('[data-titre-ecran]')?.scrollIntoView({ block: 'start' });
    }
  }

  function vueDroits() {
    const v = etat.modele;
    if (!v) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
    const roles = v.droits.reduce((n, d) => n + (d.fonctionnalites?.lignes.length ?? 0), 0);
    const carte = (d) => {
      const m = d.fonctionnalites;
      const colonnes = ['Rôle', ...m.colonnes.map((c) => c.label), ''];
      const matrice = m.lignes.map((l) => `    ${cellule(l.label)} | ${l.cases.map((c) => (c.apres ? 'Oui' : '—')).join(' | ')} | ${boutonProposer({ sorte: 'role', module: d.module, nom: l.role, libelle: `Rôle ${l.label}` }).replace(/\|/g, '\\|')}`);
      const entites = d.entites.map((e) => `<div class="studio-droits-entite" data-modele-droits-entite="${echapper(`${d.module}:${e.entite}`)}">
  <div class="studio-detail-modele-tete"><wf-heading level="3" title="${echapper(`Accès à ${e.label}`)}" subtitle="${echapper(`${d.module}:${e.entite} · par rôle`)}"></wf-heading>${boutonProposer({ sorte: 'droits', module: d.module, nom: e.entite, libelle: `Droits sur ${e.label}` })}</div>
  <wf-table columns="${echapper(['Rôle', ...COLONNES_DROITS.map(([, t]) => t)].join('|'))}">
${e.lignes.map((l) => `    ${cellule(l.label)} | ${COLONNES_DROITS.map(([k]) => cellule(l.apres?.[k] ?? '—')).join(' | ')}`).join('\n')}
  </wf-table>
</div>`).join('\n');
      return `<wf-card title="${echapper(`Droits : ${d.label}`)}" subtitle="${echapper(`module ${d.module} · roles.json`)}" data-modele-droits="${echapper(d.module)}">
  <wf-heading level="3" title="Rôles et fonctionnalités" subtitle="Qui accède à quoi"></wf-heading>
  <wf-table columns="${echapper(colonnes.map(elementListe).join('|'))}" data-matrice-modele>
${matrice.join('\n')}
  </wf-table>
  <wf-heading level="3" title="Niveaux d'accès aux objets" subtitle="Accès, opérations permises, données visibles et attributs masqués, pour chaque rôle"></wf-heading>
  ${entites || '<p class="studio-petit">Aucun objet dans ce module.</p>'}
</wf-card>`;
    };
    return page(`${enteteModele('Droits', pluriel(roles, 'rôle'))}
${v.droits.length ? `<div class="studio-vues">${v.droits.map(carte).join('\n')}</div>` : '<wf-empty title="Aucun rôle" icon="shield">Le modèle ne déclare encore aucun rôle.</wf-empty>'}`);
  }

  // ---- Conversation avec l'assistant --------------------------------------------------------------

  const OUTILS = {
    projet_resume: 'Lit le résumé du projet', projet_fichiers: 'Liste les fichiers', projet_lire: 'Lit un fichier',
    catalogue_resume: 'Consulte le catalogue', catalogue_lire: 'Lit un module du catalogue', reference_lire: 'Lit la référence du métamodèle',
    projet_valider: 'Valide le projet', scenarios_jouer: 'Joue des scénarios', proposer: 'Prépare une proposition',
    refuser: 'Retire une proposition', questions_poser: 'Pose des questions',
  };
  const STATUTS_CONVERSATION = { 'en cours': 'warning', terminée: 'success', arrêtée: 'neutral', échouée: 'error' };
  const texteLigne = (v) => echapper(String(v ?? '').replace(/\*\*/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\|/g, '¦').trim());
  /** Réponse de l'IA : texte échappé, seuls le gras (**…**) et le code (`…`) du Markdown sont rendus ; les retours à la ligne sont gardés (CSS). */
  const texteRiche = (v) => echapper(v).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`\n]+)`/g, '<code>$1</code>');
  const secondes = (ms) => `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`;
  const dollars = (c) => (typeof c === 'number' ? `${c.toFixed(c < 1 ? 3 : 2)} USD` : '—');

  /** Événements du moteur en lignes de wf-timeline : chaque outil appelé avec son résultat. */
  function chronologie(c) {
    const ev = c.evenements ?? [];
    const lignes = [];
    for (let i = 0; i < ev.length; i += 1) {
      const e = ev[i];
      if (e.type === 'outil') {
        const j = ev.findIndex((x, k) => k > i && x.type === 'resultat' && x.outil === e.outil);
        const r = j >= 0 ? ev[j] : null;
        const enCours = !r && c.statut === 'en cours';
        const detail = [e.entree, r ? `→ ${r.erreur ? 'refus : ' : ''}${r.resume ?? ''}` : (enCours ? '→ en cours…' : '')].filter(Boolean).join(' ');
        lignes.push(`${enCours ? '*' : ''}${secondes(e.t)} | ${texteLigne(OUTILS[e.outil] ?? e.outil)}${r?.erreur ? ' (refusé)' : ''} | ${texteLigne(detail)}`);
      } else if (e.type === 'texte' && c.reponse?.trim() === e.texte.trim()) continue; // la réponse finale est montrée à part
      else if (e.type === 'texte') lignes.push(`${secondes(e.t)} | L'assistant écrit | ${texteLigne(e.texte.length > 300 ? `${e.texte.slice(0, 298)}…` : e.texte)}`);
      else if (e.type === 'info') lignes.push(`${secondes(e.t)} | Démarrage | ${texteLigne(e.texte)}`);
    }
    return lignes;
  }

  /** Carte d'une proposition préparée par l'assistant : mène à sa revue. */
  function carteProposition(id) {
    const x = etat.propositions.find((p) => p.id === id);
    const detail = x
      ? [x.introduites ? `${pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites')}` : (x.valide ? 'Le modèle reste valide' : 'Aucune anomalie introduite'), x.aTrancher ? `${pluriel(x.aTrancher, 'point')} à trancher` : 'aucun point à trancher'].join(' · ')
      : '';
    const statut = x?.statut ?? 'en attente';
    return `<a class="studio-carte-proposition" href="#/propositions/${echapper(id)}" data-carte-proposition="${echapper(id)}"><span class="studio-icone"><wf-icon name="inbox"></wf-icon></span><span><strong>${echapper(`Proposition ${id}${x ? ` · ${pluriel(x.lignes, 'ligne')}` : ''}`)}</strong><span class="studio-petit">${echapper(detail)}</span></span>${statut === 'en attente' ? '<span class="studio-relire">Relire</span>' : badgeStatut(statut)}</a>`;
  }

  function zoneConversation() {
    const c = etat.conversation;
    if (!c) return `<wf-empty title="Aucune conversation" icon="message" data-vide-mode>${echapper(S.saisieAssistant({ modes: etat.moteur?.modes, choisi: etat.conv.mode }).vide)}</wf-empty>`;
    const lignes = chronologie(c);
    const enCours = c.statut === 'en cours';
    const discuter = c.mode === 'discuter';
    const meta = [`Conversation ${c.id}`, `mode ${discuter ? 'Discuter' : 'Proposer'}`, `moteur ${c.moteur}`, c.duree !== null && c.duree !== undefined ? `${c.duree} s` : null, `coût ${dollars(c.cout)}`, c.tours ? pluriel(c.tours, 'tour') : null, `sur le ${c.cible === 'brouillon' ? `brouillon ${c.brouillon}` : 'projet'}`, c.suite ? `suite de ${c.suite}` : null].filter(Boolean).join(' · ');
    const questions = c.questions?.length
      ? `<wf-alert variant="info" title="L'assistant vous pose ${pluriel(c.questions.length, 'question')}"><ol class="studio-resumes">${c.questions.map((q) => `<li>${echapper(q.question)}${q.exemple ? ` <span class="studio-petit">(par exemple : ${echapper(q.exemple)})</span>` : ''}</li>`).join('')}</ol>${!enCours ? '<p class="studio-petit">Répondez en choisissant « Suite de la conversation » ci-dessous.</p>' : ''}</wf-alert>`
      : '';
    // En mode Discuter, le moteur n'a aucun outil qui propose : le fil le dit au lieu de compter les propositions.
    const propositions = c.propositions?.length
      ? c.propositions.map(carteProposition).join('')
      : `<p class="studio-petit"${discuter ? ' data-sans-modification' : ''}>${discuter ? 'Mode Discuter : aucune proposition, rien n\'a été modifié.' : (enCours ? 'Pas encore de proposition.' : 'Aucune proposition préparée.')}</p>`;
    return `<div class="studio-bulle-analyste">${echapper(c.demande)}</div>
<div class="studio-bulle-meta"><span class="studio-mode-envoye${discuter ? ' est-discuter' : ''}" data-mode-envoye="${discuter ? 'discuter' : 'proposer'}">${discuter ? 'Mode Discuter' : 'Mode Proposer'}</span>${c.element ? `<span class="studio-puce-cible est-envoyee" data-cible-envoyee>${echapper(`Ciblé sur ${c.element.libelle}`)}</span>` : ''}</div>
<div class="studio-reponse-assistant">
  <div class="studio-actions"><wf-badge variant="${STATUTS_CONVERSATION[c.statut] ?? 'neutral'}">${echapper(c.statut)}</wf-badge><span class="studio-petit">${echapper(meta)}</span></div>
  ${enCours && c.limites ? `<wf-progress value="${Math.min(100, Math.round((((Date.now() - Date.parse(c.debut)) / 1000) / c.limites.dureeMax) * 100))}" max="100" label="Temps écoulé sur ${c.limites.dureeMax} s"></wf-progress>` : ''}
  ${c.erreur ? `<wf-alert variant="${c.statut === 'arrêtée' ? 'warning' : 'error'}" title="${c.statut === 'arrêtée' ? 'Conversation arrêtée' : 'Le moteur a échoué'}">${echapper(c.erreur)}</wf-alert>` : ''}
  <details class="studio-activite"${enCours ? ' open' : ''}><summary>${echapper(`Ce qu'a fait l'assistant (${pluriel(lignes.length, 'étape')})`)}</summary>${lignes.length ? `<wf-timeline>\n${lignes.join('\n')}\n</wf-timeline>` : '<p class="studio-petit">Le moteur démarre…</p>'}</details>
  ${c.reponse ? `<div><div class="studio-petit">Réponse de l'assistant</div><p class="studio-reponse">${texteRiche(c.reponse)}</p></div>` : ''}
  ${questions}
  ${propositions}
</div>`;
  }

  function vueAssistant() {
    const m = etat.moteur;
    const c = etat.conversation;
    const enCours = c?.statut === 'en cours';
    const indispo = m && !m.disponible;
    const brouillon = etat.projet.brouillon;
    const mode = c && !etat.conv.element ? `<wf-segmented data-conv-mode label="Type de message" items="${etat.conv.suite ? '' : '*'}Nouvelle demande|${etat.conv.suite ? '*' : ''}Suite de la conversation"></wf-segmented>` : '';
    // Mode de l'assistant (composant Saisie) : contrôle segmenté au-dessus du champ, dont le libellé dit ce que fait le mode.
    const saisie = S.saisieAssistant({ modes: m?.modes, choisi: etat.conv.mode, conversation: c, brouillon });
    return page(`${entete('Assistant', m ? `Moteur : ${m.libelle ?? m.nom}${m.detail ? ` · ${m.detail}` : ''}` : 'Moteur : …')}
${indispo ? `<wf-alert variant="warning" title="Moteur « ${echapper(m.nom)} » indisponible">${echapper(m.raison ?? '')}. Relancez le studio avec --moteur (claude-code, api ou simule).</wf-alert>` : ''}
<div class="studio-fil-conversation" data-zone-conversation>${zoneConversation()}</div>
<div class="studio-compositeur" data-mode="${saisie.mode}">
  <wf-segmented data-conv-mode-ia label="Mode de l'assistant" items="${echapper(saisie.items)}"></wf-segmented>
  <wf-input data-conv="demande" label="${echapper(saisie.aide)}" rows="3" value="${echapper(etat.conv.demande)}" placeholder="${echapper(saisie.indication)}"></wf-input>
  <div class="studio-compositeur-pied">
    ${mode}
    <span class="studio-cible">${echapper(brouillon ? `Sur le brouillon ${brouillon.id}` : 'Sur le projet')}</span>
    ${etat.conv.element ? `<span class="studio-puce-cible" data-cible>${echapper(`Ciblé sur ${etat.conv.element.libelle}`)}<button type="button" data-action="cible-retirer" aria-label="Retirer la cible"><wf-icon name="x"></wf-icon></button></span>` : ''}
    <div class="studio-envoyer">
      ${enCours ? '<wf-button danger icon="x" data-action="conv-arreter">Arrêter</wf-button>' : ''}
      <wf-button primary icon="arrow-right" data-action="conv-envoyer"${enCours || indispo ? ' disabled' : ''}>Envoyer</wf-button>
    </div>
  </div>
  <p class="studio-petit"><span data-aide-mode>${echapper(saisie.explication)}</span> ${m ? `Limites : ${m.limites.dureeMax} s et ${m.limites.coutMax} USD par conversation, une conversation à la fois. ` : ''}L'assistant ne peut ni accepter ses propositions, ni confirmer une hypothèse : c'est vous qui décidez.</p>
</div>`);
  }

  // ---- Brouillon ----------------------------------------------------------------------------------

  /** Texte d'une ligne de wf-timeline (« Date | Titre | Détail ») : HTML échappé, « | » protégé, sur une ligne. */
  const texteEtape = (v) => echapper(String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim()).replace(/\|/g, '\\|');

  /** Étapes du brouillon, avec les retours en arrière, de la plus récente à la plus ancienne. */
  function carteEtapes(b) {
    const f = b.ouvert;
    const courante = b.etape ?? 0;
    const occupe = etat.conversation?.statut === 'en cours';
    const bouton = (n) => ` <wf-button ghost icon="arrow-left" data-action="brouillon-revenir" data-etape="${n}"${occupe ? ' disabled' : ''}>Revenir à l'étape ${n}</wf-button>`;
    const evenements = [{ date: f.ouvert, ligne: `${courante === 0 ? '*' : ''}${texteEtape(date(f.ouvert))} | Étape 0 · ouverture${courante === 0 ? ' <wf-badge variant="info">état actuel</wf-badge>' : ''} | Le brouillon tel qu'à son ouverture : une copie du projet.${courante !== 0 ? bouton(0) : ''}` }];
    for (const e of b.etapes) {
      const annulee = e.statut === 'annulée';
      const actuelle = !annulee && e.numero === courante;
      const marque = annulee
        ? ` <wf-badge variant="neutral">annulée le ${texteEtape(date(e.annulee?.date))} (retour à l'étape ${texteEtape(e.annulee?.retour)})</wf-badge>`
        : actuelle ? ' <wf-badge variant="info">état actuel</wf-badge>' : '';
      const depuis = e.precedente !== undefined && e.precedente !== e.numero - 1 ? `, depuis l'étape ${texteEtape(e.precedente)}` : '';
      const titre = `<span class="${annulee ? 'studio-annulee' : ''}">Étape ${texteEtape(e.numero)} · proposition <a href="#/propositions/${texteEtape(e.proposition)}">${texteEtape(e.proposition)}</a>${e.source ? ` (${texteEtape(e.source)})` : ''}${depuis}</span>${marque}`;
      const resumes = e.changements?.length ? `<div class="studio-resumes-etape">${e.changements.map((c) => `<div>${texteEtape(c)}</div>`).join('')}</div>` : '<span class="studio-petit">Aucun changement des métadonnées.</span>';
      const detail = `<div class="${annulee ? 'studio-annulee' : ''}">${e.demande ? `« ${texteEtape(e.demande)} »` : ''}${resumes}</div>${!annulee && !actuelle ? bouton(e.numero) : ''}`;
      evenements.push({ date: e.date, ligne: `${actuelle ? '*' : ''}${texteEtape(date(e.date))} | ${titre} | ${detail}` });
    }
    for (const r of f.retours ?? []) {
      const ecartees = r.horsEtapes?.length ? `<div class="studio-resumes-etape"><strong>Modifications faites hors des étapes, écartées :</strong>${r.horsEtapes.map((c) => `<div>${texteEtape(c)}</div>`).join('')}</div>` : '';
      evenements.push({ date: r.date, ligne: `${texteEtape(date(r.date))} | Retour à l'étape ${texteEtape(r.etape)} | ${r.annulees.length ? `${r.annulees.length > 1 ? 'Étapes annulées' : 'Étape annulée'} : ${r.annulees.map(texteEtape).join(', ')}` : 'Aucune étape annulée'}${ecartees}` });
    }
    evenements.sort((x, y) => String(y.date).localeCompare(String(x.date)));
    const actives = b.etapes.filter((e) => e.statut !== 'annulée').length;
    const annulees = b.etapes.length - actives;
    return `<section class="studio-section studio-etapes" data-etapes aria-labelledby="studio-etapes">
<h2 id="studio-etapes">Étapes <span class="studio-petit" data-compte-etapes>${echapper(`${pluriel(actives, 'active')}${annulees ? `, ${annulees} annulée${annulees > 1 ? 's' : ''}` : ''}`)}</span></h2>
<p class="studio-petit">Chaque proposition acceptée dans le brouillon en est une étape. Revenir à une étape remet le brouillon exactement dans son état d'alors ; les étapes suivantes sont annulées et restent consultables.</p>
${confirmationRetour(b)}
<wf-timeline>
${evenements.map((x) => `  ${x.ligne}`).join('\n')}
</wf-timeline>
${occupe ? '<p class="studio-petit">Une conversation de l\'assistant est en cours : attendez sa fin pour revenir en arrière.</p>' : ''}
</section>`;
  }

  /** Confirmation explicite d'un retour en arrière : combien d'étapes seront retirées, lesquelles. */
  function confirmationRetour(b) {
    if (etat.retourDemande === null) return '';
    const c = S.confirmationRetour({ etapes: b.etapes, courante: b.etape ?? 0, cible: etat.retourDemande });
    return `<div class="studio-confirmation" role="alertdialog" aria-labelledby="studio-confirmation-texte" data-confirmation-retour>
  <span id="studio-confirmation-texte">${echapper(c.texte)}</span>
  <wf-button data-action="brouillon-revenir-annuler">Annuler</wf-button>
  <wf-button class="studio-confirmer" icon="arrow-left" data-action="brouillon-revenir-confirmer" data-etape="${etat.retourDemande}">${echapper(c.retirees ? `Revenir et retirer ${pluriel(c.retirees, 'étape')}` : `Revenir à l'étape ${etat.retourDemande}`)}</wf-button>
</div>`;
  }

  function vueBrouillon() {
    const b = etat.brouillon;
    if (!b) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
    const historique = b.historique.length
      ? `<section class="studio-section" aria-labelledby="studio-historique"><h2 id="studio-historique">Brouillons précédents</h2><wf-table columns="Brouillon|Nom|Statut|Fermé le|Changements" empty="—">
${b.historique.map((h) => `  ${cellule(h.id)} | ${cellule(h.nom)} | <wf-badge variant="${h.statut === 'publié' ? 'success' : 'neutral'}">${echapper(h.statut)}</wf-badge> | ${cellule(date(h.ferme))} | ${cellule(`${h.changements?.length ?? 0}${h.motif ? ` · motif : ${h.motif}` : ''}`)}`).join('\n')}
</wf-table></section>`
      : '';
    if (!b.ouvert) {
      return page(`${entete('Brouillon', 'Une copie de travail du projet, pour essayer des changements avant de les publier')}
<wf-empty title="Aucun brouillon ouvert" icon="git-branch">Acceptez une proposition « dans un brouillon » : elle s'écrit dans une copie du projet, que vous essayez (aperçu, maquettes, scénarios) avant de la publier ou de l'abandonner.<wf-button slot="actions" icon="plus" data-action="brouillon-ouvrir">Ouvrir un brouillon vide</wf-button></wf-empty>
${historique}`);
    }
    const f = b.ouvert;
    const v = b.validation;
    const NATURES = { ajout: 'est-ajout', suppression: 'est-suppression' };
    const changements = b.changements.length
      ? `<ul class="studio-changements">${b.changements.map((c) => `<li class="${NATURES[c.nature] ?? ''}">${echapper(c.resume)}</li>`).join('')}</ul>`
      : '<p class="studio-petit">Aucun changement par rapport au projet.</p>';
    const aside = `<aside class="studio-aside" aria-label="Depuis le projet">
  <h2>${echapper(`Changements par rapport au projet (${b.changements.length})`)}</h2>
  ${changements}
  <p class="studio-petit">${echapper(f.propositions.length ? `Propositions acceptées dans ce brouillon : ${f.propositions.join(', ')}` : 'Aucune proposition acceptée pour l\'instant')}</p>
  <hr>
  ${v.erreurs ? `<a class="studio-etat est-erreur" href="#/anomalies">${echapper(`Le brouillon a ${pluriel(v.erreurs, 'erreur')}`)}</a>` : `<span class="studio-etat">${echapper(`Le brouillon est valide${v.avertissements ? `, ${pluriel(v.avertissements, 'point')} d'attention` : ''}`)}</span>`}
  <div class="studio-actions">
    <wf-button secondary icon="play" data-action="essayer">Essayer l'application</wf-button>
    <wf-button ghost icon="image" data-action="maquettes">Voir les maquettes</wf-button>
    <wf-button ghost icon="list-check" href="#/besoin">Jouer les scénarios</wf-button>
  </div>
  <hr>
  <wf-button primary icon="upload" data-action="brouillon-publier"${v.erreurs ? ' disabled' : ''}>Publier dans le projet</wf-button>
  <wf-input data-motif="brouillon" label="Motif (en cas d'abandon, facultatif)" value="${echapper(etat.motifs.brouillon ?? '')}"></wf-input>
  <wf-button danger icon="trash" data-action="brouillon-abandonner">Abandonner le brouillon</wf-button>
  <p class="studio-petit">Publier vérifie de nouveau le brouillon puis reporte ses changements dans le projet. Abandonner ne touche pas au projet. Dans les deux cas, le brouillon reste dans l'historique.</p>
</aside>`;
    return page(`${entete(`Brouillon « ${f.nom} »`, `Brouillon ${f.id} · ouvert le ${date(f.ouvert)} · le projet n'est pas touché tant que vous ne publiez pas`)}
<div class="studio-deux-colonnes">
  <div class="studio-page-principale">${carteEtapes(b)}${historique}</div>
  ${aside}
</div>`);
  }

  // ---- Besoin et hypothèses -----------------------------------------------------------------------

  const VERDICTS = { couverte: 'success', 'en échec': 'error', 'non couverte': 'warning', 'non jouée': 'neutral' };
  const pastilleScenario = (s) => {
    const variante = !s.existe && s.existe !== undefined ? 'warning' : s.ok === true ? 'success' : s.ok === false ? 'error' : 'neutral';
    const etatTexte = s.existe === false ? 'introuvable' : s.ok === true ? 'vert' : s.ok === false ? 'rouge' : 'non joué';
    return `<wf-badge variant="${variante}">${echapper(s.label)}${s.holdout ? ' · tenu à l\'écart' : ''} : ${etatTexte}</wf-badge>`;
  };
  const STATUTS_HYPOTHESE = { 'à confirmer': '', confirmée: 'est-confirmee', rejetée: 'est-rejetee' };
  const VERDICTS_CLASSES = { couverte: 'est-couverte', 'en échec': 'est-en-echec', 'non couverte': '', 'non jouée': 'est-non-jouee' };

  function ligneHypothese(h) {
    const meta = [h.origine && `origine : ${h.origine}`, h.exigences.length && `exigences : ${h.exigences.join(', ')}`].filter(Boolean).join(' · ');
    const enSaisie = etat.rejet === h.id;
    let actions = '';
    if (h.rejetee) {
      actions = `<div class="studio-actions"><wf-button icon="check" data-action="hypothese-confirmer" data-hypothese="${echapper(h.id)}">Confirmer malgré tout</wf-button></div>`;
    } else if (!h.confirmee && enSaisie) {
      actions = `<div class="studio-motif" data-rejet="${echapper(h.id)}">
    <wf-input data-motif="${echapper(h.id)}" label="Pourquoi la rejeter ? Le motif est gardé avec l'hypothèse." value="${echapper(etat.motifs[h.id] ?? '')}" placeholder="Par exemple : ce cas n'existe pas dans le service"></wf-input>
    <div class="studio-actions"><wf-button class="studio-confirmer" icon="x" data-action="hypothese-rejeter" data-hypothese="${echapper(h.id)}">Rejeter</wf-button><wf-button ghost data-action="hypothese-rejet-annuler">Annuler</wf-button></div>
  </div>`;
    } else if (!h.confirmee) {
      actions = `<div class="studio-actions"><wf-button icon="check" data-action="hypothese-confirmer" data-hypothese="${echapper(h.id)}">Confirmer</wf-button><wf-button data-action="hypothese-rejet-saisir" data-hypothese="${echapper(h.id)}">Rejeter…</wf-button></div>`;
    }
    return `<div class="studio-hypothese${h.confirmee || h.rejetee ? ' est-decidee' : ''}" data-hypothese-ligne="${echapper(h.id)}">
  <div class="studio-hypothese-tete"><span class="studio-id">${echapper(h.id)}</span><span class="studio-hypothese-texte">${echapper(h.texte)}${meta ? `<br><span class="studio-petit">${echapper(meta)}</span>` : ''}</span><span class="studio-statut ${STATUTS_HYPOTHESE[h.statut] ?? ''}">${echapper(h.statut)}</span></div>
  ${h.rejetee && h.motif ? `<p class="studio-petit studio-retrait">Motif du rejet : ${echapper(h.motif)}</p>` : ''}
  ${h.scenarios.length ? `<div class="studio-badges studio-retrait">${h.scenarios.map(pastilleScenario).join(' ')}</div>` : ''}
  ${actions}
</div>`;
  }

  // Ligne de traçabilité d'une exigence (règle ligneTracabilite d'interface.js, nombres seuls comme
  // Besoin.dc.html) ; les noms des éléments et des scénarios sont dans le détail, un par entrée de liste,
  // derrière « Détail » (bouton nommé d'après l'exigence, relié au détail par aria-controls) ; ouvert sur place
  // (voir deplier). Guillemets français : une espace insécable les tient au nom qu'ils entourent.
  const insecables = (t) => t.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»');
  const ETATS_SCENARIO = { vert: 'est-vert', rouge: 'est-rouge', introuvable: 'est-introuvable', 'non joué': 'est-non-joue' };
  const idDom = (prefixe, id) => `${prefixe}-${String(id).replace(/[^A-Za-z0-9_-]/g, '_')}`;
  function ligneTrace(e, joue) {
    const l = S.ligneTracabilite(e, { joue });
    const ouvert = l.detail && etat.tracesDepliees.has(e.id);
    const cible = idDom('studio-trace-detail', e.id);
    const groupe = (g) => `<span class="studio-trace-groupe${g.alerte ? ' est-alerte' : ''}" data-trace-groupe="${g.cle}">${echapper(g.entete)}</span>`;
    const item = (x) => `<li>${insecables(echapper(x.texte))}${x.etat ? ` <span class="studio-trace-etat ${ETATS_SCENARIO[x.etat] ?? ''}">(${echapper([x.holdout && 'tenu à l\'écart', x.etat].filter(Boolean).join(', '))})</span>` : ''}</li>`;
    const detail = l.detail ? `<div class="studio-trace-detail" id="${cible}" data-trace-detail="${echapper(e.id)}"${ouvert ? '' : ' hidden'}>${l.groupes.filter((g) => g.items.length).map((g) => `<p class="studio-petit">${echapper(g.titre)}</p><ul class="studio-trace-liste studio-petit">${g.items.map(item).join('')}</ul>`).join('')}</div>` : '';
    const bouton = l.detail ? `<span aria-hidden="true"> · </span><button type="button" class="studio-voir-autres" data-deplier="trace" data-cle="${echapper(e.id)}" data-voir="${echapper(l.voir)}" data-masquer="${echapper(l.masquer)}" aria-expanded="${ouvert}" aria-controls="${cible}" aria-label="${echapper(l.nomBouton)}">${echapper(ouvert ? l.masquer : l.voir)}</button>` : '';
    return `<span class="studio-petit studio-trace" data-trace="${echapper(e.id)}">${l.groupes.map(groupe).join('<span aria-hidden="true"> · </span>')}${bouton}</span>${detail}`;
  }
  // Sur place, sans redessiner la page (la position de défilement et le focus restent) ; mémorisé pour les
  // redessins suivants (flux poussé, actions). Sert au détail d'une exigence et à la suite de la liste.
  function deplier(bouton) {
    const ensemble = bouton.dataset.deplier === 'trace' ? etat.tracesDepliees : etat.listesDepliees;
    const cle = bouton.dataset.cle;
    const ouvert = !ensemble.has(cle);
    if (ouvert) ensemble.add(cle); else ensemble.delete(cle);
    document.getElementById(bouton.getAttribute('aria-controls'))?.toggleAttribute('hidden', !ouvert);
    bouton.setAttribute('aria-expanded', String(ouvert));
    bouton.textContent = ouvert ? bouton.dataset.masquer : bouton.dataset.voir;
    if (bouton.dataset.nomVoir) bouton.setAttribute('aria-label', ouvert ? bouton.dataset.masquer : bouton.dataset.nomVoir);
  }

  function vueBesoin() {
    const b = etat.besoin;
    if (!b) return page('<wf-empty title="Chargement…" icon="clock"></wf-empty>');
    const j = b.joue;
    const actions = `<wf-button primary icon="play" data-action="scenarios-jouer">${j ? 'Rejouer' : 'Jouer'} tous les scénarios</wf-button>`;
    const jeu = j
      ? (j.valide && !j.erreurs.length
        ? `<wf-alert variant="${b.scenarios.some((s) => s.ok === false) ? 'warning' : 'success'}" title="Scénarios joués le ${echapper(date(j.date))}">${b.scenarios.filter((s) => s.ok === true).length} verts, ${b.scenarios.filter((s) => s.ok === false).length} rouges${b.scenarios.some((s) => s.ok === null) ? `, ${b.scenarios.filter((s) => s.ok === null).length} non joués` : ''}, sur le moteur de référence${etat.projet.brouillon ? ` (brouillon ${echapper(etat.projet.brouillon.id)})` : ''}.</wf-alert>`
        : `<wf-alert variant="error" title="Les scénarios n'ont pas pu être joués">${echapper(j.erreurs.join(' ; '))}</wf-alert>`)
      : '<wf-alert variant="info" title="Scénarios non joués">Jouez-les pour voir quelles exigences sont couvertes. Les résultats restent valables tant que le modèle ne change pas.</wf-alert>';
    const scenarios = `<wf-table columns="Scénario|Fonctionnalité|Résultat|Action" empty="Aucun scénario">
${b.scenarios.map((s) => `    ${cellule(s.label)} <span class="studio-petit">${cellule(s.id)}${s.holdout ? ' · tenu à l\'écart' : ''}</span> | ${cellule(s.fonctionnalite)} | ${s.ok === true ? '<wf-badge variant="success">vert</wf-badge>' : s.ok === false ? `<wf-badge variant="error">rouge</wf-badge> <span class="studio-petit">${cellule([s.etape !== undefined ? `étape ${s.etape + 1}` : '', s.erreur ?? '', ...(s.ecarts ?? [])].filter(Boolean).join(' ; '))}</span>` : '—'} | <wf-button ghost icon="play" data-action="scenario-jouer" data-scenario="${echapper(s.id)}">Jouer</wf-button>`).join('\n')}
</wf-table>
<p class="studio-petit">Y compris les scénarios tenus à l'écart de l'assistant.</p>`;
    if (!b.present) {
      return page(`${entete('Besoin', 'Ce projet ne décrit pas encore son besoin (exigences et hypothèses)', actions)}
<wf-alert variant="info" title="Pas de besoin décrit">L'assistant peut le rédiger lors du cadrage : exigences, éléments qui les réalisent, scénarios qui les vérifient, hypothèses à confirmer.</wf-alert>
${jeu}
<section class="studio-section" aria-labelledby="studio-scenarios"><h2 id="studio-scenarios">${echapper(`Scénarios · ${b.scenarios.length}`)}</h2>${scenarios}</section>`);
    }
    const k = b.compteurs;
    // Les sept premières exigences, puis « Voir les N autres » en pied de liste (Besoin.dc.html), sur place.
    const ligneExigence = (e) => `<div class="studio-exigence" data-exigence="${echapper(e.id)}">
  <div class="studio-exigence-tete"><span class="studio-id">${echapper(e.id)}</span><span class="studio-exigence-texte"><span>${echapper(e.texte)}</span>${ligneTrace(e, Boolean(j?.valide && !j.erreurs.length))}${e.note ? `<span class="studio-petit">${echapper(`Note : ${e.note}`)}</span>` : ''}</span><span class="studio-statut ${VERDICTS_CLASSES[e.verdict] ?? ''}">${echapper(e.verdict)}</span></div>
</div>`;
    const liste = S.listeExigences(b.exigences.length);
    const suiteOuverte = liste.autres > 0 && etat.listesDepliees.has('exigences');
    const suite = liste.autres ? `<div id="studio-exigences-suite" class="studio-liste-suite"${suiteOuverte ? '' : ' hidden'}>${b.exigences.slice(liste.visibles).map(ligneExigence).join('')}</div>
<div class="studio-liste-pied"><button type="button" class="studio-voir-autres" data-deplier="liste" data-cle="exigences" data-voir="${echapper(liste.voir)}" data-masquer="${echapper(liste.masquer)}" data-nom-voir="${echapper(liste.nomVoir)}" aria-expanded="${suiteOuverte}" aria-controls="studio-exigences-suite" aria-label="${echapper(suiteOuverte ? liste.masquer : liste.nomVoir)}">${echapper(suiteOuverte ? liste.masquer : liste.voir)}</button></div>` : '';
    const exigences = `<div class="studio-liste" data-liste-exigences>${b.exigences.slice(0, liste.visibles).map(ligneExigence).join('')}${suite}</div>`;
    const hypotheses = b.hypotheses.length ? `<div class="studio-liste">${b.hypotheses.map(ligneHypothese).join('')}</div>` : '<p class="studio-petit">Aucune hypothèse.</p>';
    const tuile = (nombre, titre) => `<div class="studio-tuile"><span class="studio-nombre">${nombre}</span><span class="studio-petit">${echapper(titre)}</span></div>`;
    const ouvert = etat.onglets.besoin ?? 0;
    return page(`${entete('Besoin', 'Ce que l\'application doit faire, ce qui le vérifie, et ce que l\'assistant a supposé pour y arriver', actions)}
<p>${echapper(b.enonce ?? '')}</p>
<div class="studio-tuiles">
  ${tuile(`${k.couvertes}/${k.exigences}`, 'Exigences couvertes')}
  ${tuile(k.enEchec, 'En échec')}
  ${tuile(k.nonCouvertes, 'Non couvertes')}
  ${tuile(`${k.aConfirmer}/${k.hypotheses}`, 'Hypothèses à confirmer')}
</div>
${jeu}
<wf-tabs label="Besoin" data-onglets="besoin">
  <wf-tab label="${echapper(`Exigences (${k.exigences})`)}"${ouvert === 0 ? ' active' : ''}>${exigences}</wf-tab>
  <wf-tab label="${echapper(`Hypothèses (${k.hypotheses})`)}"${ouvert === 1 ? ' active' : ''}><p class="studio-petit">${echapper(`${k.aConfirmer} à confirmer. Confirmer ou rejeter est une décision de l'analyste, tracée comme une proposition d'origine « analyste ». Une hypothèse rejetée reste visible, avec son motif.`)}</p>${hypotheses}</wf-tab>
  <wf-tab label="${echapper(`Scénarios (${b.scenarios.length})`)}"${ouvert === 2 ? ' active' : ''}>${scenarios}</wf-tab>
</wf-tabs>`);
  }

  // ---- Dessin et actions --------------------------------------------------------------------------

  function dessiner() {
    if (!etat.projet) return;
    const r = route();
    const vue = {
      accueil: vueAccueil, anomalies: vueAnomalies, propositions: vuePropositions, revue: vueRevue, nouvelle: vueNouvelle, assistant: vueAssistant, brouillon: vueBrouillon, besoin: vueBesoin,
      objets: vueObjets, cycles: vueCycles, ecrans: vueEcrans, droits: vueDroits, automatismes: vueAutomatismes,
    }[r.vue];
    etat.aRedessiner = false;
    racine.innerHTML = gabarit(r, vue());
    document.title = `${PAGES[r.vue] ?? `Proposition ${r.id}`} · Studio defar · ${etat.projet.app.label ?? ''}`;
    nommerReperes();
    requestAnimationFrame(nommerReperes);
    demarrerHorloge();
    // Écran choisi dans la liste : le focus va au titre de l'écran (sur téléphone, l'aperçu est sous la liste :
    // il vient dans la vue).
    if (etat.focusEcran && r.vue === 'ecrans') {
      etat.focusEcran = false;
      const titre = document.querySelector('[data-titre-ecran]');
      titre?.focus({ preventScroll: true });
      // L'aperçu arrive après : le défilement est refait quand il est là (la page n'est pas encore assez haute).
      if (titre && matchMedia('(max-width: 900px)').matches) { titre.scrollIntoView({ block: 'start' }); etat.amenerEcran = true; }
    }
    // Arrivée par « Proposer un changement » : le focus va dans la demande, la cible est déjà posée.
    if (etat.focusDemande && r.vue === 'assistant') {
      etat.focusDemande = false;
      document.querySelector('wf-input[data-conv="demande"] textarea')?.focus();
    }
  }

  // ---- Revue : vues et aperçu des lignes retenues -------------------------------------------------

  const retenues = () => S.etatRevue(etat.proposition, etat.selection, etat.decisions).retenues;

  /** Vues métier des lignes retenues (proposition en attente) ou figées (proposition décidée). */
  async function lireVues(p) {
    const cle = JSON.stringify([p.id, p.statut, p.statut === 'en attente' ? retenues() : null]);
    const vues = await appeler('GET', `/api/propositions/${p.id}/vues${p.statut === 'en attente' ? `?indices=${retenues().join(',')}` : ''}`).catch(() => null);
    return { cle, vues };
  }

  /** « Ce que verra l'utilisateur » : calculé à part, après le dessin (le moteur de référence tourne côté serveur). */
  async function chargerApercu() {
    const p = etat.proposition;
    if (route().vue !== 'revue' || !p || p.statut !== 'en attente') return;
    const cle = JSON.stringify([p.id, retenues(), etat.persona, etat.signatureProjet]);
    if (cle === etat.apercuCle && etat.apercu) return;
    etat.apercuCle = cle;
    let a;
    try {
      a = await appeler('GET', `/api/propositions/${p.id}/apercu?indices=${retenues().join(',')}${etat.persona ? `&persona=${encodeURIComponent(etat.persona)}` : ''}`);
    } catch (e) { a = { erreur: e.message }; }
    if (etat.apercuCle !== cle) return; // une décision plus récente a relancé le calcul
    etat.apercu = a;
    if (a.persona) etat.persona = a.persona;
    const zone = document.querySelector('[data-apercu]');
    if (zone) zone.innerHTML = zoneApercu();
  }

  /** Une case ou une décision a changé : vues et aperçu recalculés pour les lignes retenues (regroupé). */
  let minuteurDetail = null;
  function planifierDetail() {
    clearTimeout(minuteurDetail);
    minuteurDetail = setTimeout(async () => {
      const p = etat.proposition;
      if (!p || route().vue !== 'revue') return;
      const { cle, vues } = await lireVues(p);
      if (etat.proposition?.id !== p.id) return;
      etat.vues = vues;
      etat.vuesCle = cle;
      const zone = document.querySelector('[data-vues-zone]');
      if (zone) zone.innerHTML = sectionVuesMetier();
      etat.apercu = null;
      const za = document.querySelector('[data-apercu]');
      if (za) za.innerHTML = zoneApercu();
      chargerApercu();
    }, 300);
  }

  /**
   * Charge l'état de la vue courante et redessine. Avec `siChange` (événement du flux, interrogation de
   * repli), la page n'est redessinée que si ce qu'elle montre a changé, et pas pendant une saisie : elle le
   * sera quand le champ perd le focus (la saisie et la position dans la page sont ainsi gardées).
   */
  async function charger({ garderMessage = false, siChange = false } = {}) {
    const r = route();
    const [projet, propositions, conversation] = await Promise.all([appeler('GET', '/api/projet'), appeler('GET', '/api/propositions'), appeler('GET', '/api/conversation')]);
    let proposition = null;
    let vues = null;
    let vuesCle = null;
    const avant = etat.proposition?.id;
    const avantStatut = etat.proposition?.statut;
    if (r.vue === 'revue') {
      try { proposition = await appeler('GET', `/api/propositions/${r.id}`); } catch { proposition = null; }
      // Nouvelle proposition affichée, ou proposition qui repasse « en attente » sous les yeux de l'analyste
      // (retour en arrière dans le brouillon fait ailleurs) : lignes du périmètre cochées, lignes à trancher
      // sans décision. Une sélection prise sur la proposition décidée ne vaut rien (elle était vide).
      if (proposition && (avant !== proposition.id || (proposition.statut === 'en attente' && avantStatut !== 'en attente'))) {
        etat.selection = S.selectionInitiale(proposition);
        etat.decisions = {};
        etat.persona = null;
        etat.apercu = null;
        etat.apercuCle = null;
        delete etat.onglets.revue;
      }
      if (proposition) {
        // Les vues métier ne changent qu'avec la proposition, les lignes retenues ou l'état sur lequel elle s'applique.
        const cle = JSON.stringify([proposition.id, proposition.statut, proposition.statut === 'en attente' ? S.etatRevue(proposition, etat.selection, etat.decisions).retenues : null]);
        const memes = etat.vues && etat.vuesCle === cle && JSON.stringify(projet) === JSON.stringify(etat.projet);
        if (memes) { vues = etat.vues; vuesCle = cle; } else {
          etat.proposition = proposition;
          ({ vues, cle: vuesCle } = await lireVues(proposition));
        }
      }
    }
    if (r.vue === 'assistant' && !etat.moteur) etat.moteur = await appeler('GET', '/api/moteur').catch(() => null);
    const brouillon = r.vue === 'brouillon' ? await appeler('GET', '/api/brouillon') : etat.brouillon;
    const besoin = r.vue === 'besoin' ? await appeler('GET', '/api/besoin') : etat.besoin;
    const modele = VUES_MODELE.includes(r.vue) ? await appeler('GET', '/api/modele') : etat.modele;
    const c = conversation.conversation;
    const signature = JSON.stringify([r, projet, propositions, c && { ...c, evenements: undefined, cout: undefined }, proposition, vues, brouillon, besoin, VUES_MODELE.includes(r.vue) ? modele : null]);
    const signatureProjet = JSON.stringify(projet);
    if (signatureProjet !== etat.signatureProjet) { etat.apercu = null; etat.modeleApercu = null; }
    Object.assign(etat, { projet, propositions, conversation: c, proposition, vues, vuesCle, brouillon, besoin, modele, signatureProjet });
    if (siChange && signature === etat.signature) { majConversation(); return; }
    etat.signature = signature;
    if (!garderMessage) etat.message = null;
    if (siChange && saisieEnCours()) { etat.aRedessiner = true; return; }
    dessiner();
    chargerApercu();
    chargerApercuModele();
  }

  async function agir(action, element) {
    if (etat.occupe) return;
    etat.occupe = true;
    try {
      const p = etat.proposition;
      if (action === 'proposer') {
        // « Proposer un changement » depuis une vue du modèle : l'assistant s'ouvre sur une nouvelle demande
        // (il prépare des propositions), avec l'élément pour cible ; ce qui était déjà saisi est gardé.
        let vise;
        try { vise = JSON.parse(element.dataset.element); } catch { return; }
        etat.conv = { demande: etat.conv.demande, suite: false, element: vise, mode: 'proposer' };
        etat.focusDemande = true;
        if (location.hash === '#/assistant') dessiner(); else location.hash = '#/assistant';
        return;
      }
      if (action === 'cible-retirer') {
        etat.conv.element = null;
        dessiner();
        document.querySelector('wf-input[data-conv="demande"] textarea')?.focus();
        return;
      }
      if (action === 'conv-envoyer') {
        const demande = etat.conv.demande.trim();
        if (!demande) throw new Error('écrivez d\'abord votre demande');
        const el = etat.conv.element;
        const element = el ? Object.fromEntries(['sorte', 'module', 'fonctionnalite', 'cycle', 'nom'].filter((k) => el[k] !== undefined).map((k) => [k, el[k]])) : undefined;
        const mode = S.saisieAssistant({ modes: etat.moteur?.modes, choisi: etat.conv.mode, conversation: etat.conversation }).mode;
        const r = await appeler('POST', '/api/conversation', { demande, suite: el ? false : etat.conv.suite, mode, ...(element ? { element } : {}) });
        etat.conversation = r.conversation;
        etat.conv = { demande: '', suite: false, element: null, mode: null };
        etat.message = null;
        dessiner();
        return;
      }
      if (action === 'conv-arreter') {
        const r = await appeler('POST', '/api/conversation/arreter', {});
        etat.conversation = r.conversation;
        dessiner();
        return;
      }
      if (action === 'brouillon-ouvrir') {
        const f = await appeler('POST', '/api/brouillon/ouvrir', { nom: 'Brouillon ouvert depuis le studio' });
        etat.message = { variant: 'info', titre: `Brouillon ${f.id} ouvert`, texte: 'Les propositions acceptées et celles de l\'assistant porteront sur lui jusqu\'à sa publication ou son abandon.' };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'brouillon-revenir') {
        // Première étape : la confirmation dit combien d'étapes seront retirées.
        etat.retourDemande = Number(element.dataset.etape);
        dessiner();
        document.querySelector('[data-confirmation-retour] wf-button[data-action="brouillon-revenir-confirmer"] button')?.focus();
        return;
      }
      if (action === 'brouillon-revenir-annuler') {
        const n = etat.retourDemande;
        etat.retourDemande = null;
        dessiner();
        document.querySelector(`[data-etapes] wf-button[data-etape="${n}"] button`)?.focus();
        return;
      }
      if (action === 'brouillon-revenir-confirmer') {
        etat.retourDemande = null;
        const r = await appeler('POST', '/api/brouillon/revenir', { etape: Number(element.dataset.etape) });
        const propositions = r.annulees.map((a) => `${a.proposition} (${a.statut})`).join(', ');
        etat.message = {
          variant: r.validation.erreurs ? 'warning' : 'success',
          titre: `Brouillon ${r.fiche.id} revenu à l'étape ${r.etape}`,
          texte: `${pluriel(r.annulees.length, 'étape annulée', 'étapes annulées')}${propositions ? ` ; propositions : ${propositions}` : ''}. ${r.validation.valide ? 'Le brouillon est valide.' : `Le brouillon a ${pluriel(r.validation.erreurs, 'erreur')} : voyez les anomalies.`}`,
        };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'brouillon-publier') {
        const r = await appeler('POST', '/api/brouillon/publier', {});
        etat.message = { variant: 'success', titre: `Brouillon ${r.fiche.id} publié dans le projet`, texte: `${pluriel(r.fiche.changements.length, 'changement')} ; fichiers écrits : ${r.ecrits.join(', ') || 'aucun'}${r.supprimes.length ? ` ; supprimés : ${r.supprimes.join(', ')}` : ''}.` };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'brouillon-abandonner') {
        const r = await appeler('POST', '/api/brouillon/abandonner', { motif: etat.motifs.brouillon ?? '' });
        etat.motifs.brouillon = '';
        etat.message = { variant: 'info', titre: `Brouillon ${r.id} abandonné`, texte: 'Rien n\'a été écrit dans le projet.' };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'scenarios-jouer' || action === 'scenario-jouer') {
        etat.message = { variant: 'info', titre: 'Scénarios en cours…', texte: 'Sur le moteur de référence, données du jeu d\'essai.' };
        dessiner();
        etat.besoin = await appeler('POST', '/api/scenarios/jouer', action === 'scenario-jouer' ? { scenario: element.dataset.scenario } : {});
        etat.message = null;
        dessiner();
        return;
      }
      if (action === 'hypothese-rejet-saisir') {
        etat.rejet = element.dataset.hypothese;
        etat.onglets.besoin = 1;
        dessiner();
        document.querySelector(`[data-rejet="${CSS.escape(etat.rejet)}"] input`)?.focus();
        return;
      }
      if (action === 'hypothese-rejet-annuler') {
        etat.rejet = null;
        dessiner();
        return;
      }
      if (action === 'hypothese-confirmer' || action === 'hypothese-rejeter') {
        const id = element.dataset.hypothese;
        const verbe = action === 'hypothese-confirmer' ? 'confirmer' : 'rejeter';
        const r = await appeler('POST', `/api/hypotheses/${encodeURIComponent(id)}/${verbe}`, { motif: verbe === 'rejeter' ? (etat.motifs[id] ?? '') : '' });
        delete etat.motifs[id];
        etat.rejet = null;
        etat.onglets.besoin = 1; // la page se redessine sur l'onglet où l'analyste décidait
        etat.message = { variant: 'success', titre: `Hypothèse ${id} ${verbe === 'confirmer' ? 'confirmée' : 'rejetée'}`, texte: `Décision tracée (proposition ${r.proposition}, origine analyste).${verbe === 'rejeter' ? ' Elle reste visible, grisée, avec son motif.' : ''}`, liens: [{ libelle: `Voir la proposition ${r.proposition}`, href: `#/propositions/${r.proposition}`, interne: true }] };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'exemple') { exemple(); dessiner(); return; }
      if (action === 'accepter' || action === 'accepter-brouillon') {
        const etatR = S.etatRevue(p, etat.selection, etat.decisions);
        if (!etatR.pret) throw new Error(etatR.raison === 'à trancher' ? 'tranchez d\'abord les points en attente (Garder ou Écarter)' : 'aucune ligne retenue');
        const r = await appeler('POST', `/api/propositions/${p.id}/accepter`, { indices: etatR.retenues, brouillon: action === 'accepter-brouillon' });
        etat.proposition = r.proposition;
        const ou = r.cible === 'brouillon' ? `le brouillon ${r.brouillon}` : 'le projet';
        etat.message = {
          variant: r.valide ? 'success' : 'warning',
          titre: `${pluriel(r.acceptees, 'ligne écrite', 'lignes écrites')} dans ${ou}`,
          texte: `${pluriel(r.rejetees, 'ligne rejetée', 'lignes rejetées')}. ${r.valide ? `${r.cible === 'brouillon' ? 'Le brouillon' : 'Le projet'} est valide.` : `${r.cible === 'brouillon' ? 'Le brouillon' : 'Le projet'} a ${pluriel(r.erreurs.length, 'erreur')} : voyez les anomalies.`}${r.cible === 'brouillon' ? ' Essayez-le, puis publiez-le ou abandonnez-le.' : ''}`,
          ...(r.cible === 'brouillon' ? { liens: [{ libelle: 'Voir le brouillon', href: '#/brouillon', interne: true }] } : {}),
        };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'revue-demander') {
        etat.message = { variant: 'info', titre: 'Préparation de la page de revue…', texte: 'Le modèle après la proposition est exécuté avec le jeu d\'essai, pour chaque persona.' };
        dessiner();
        const r = await appeler('POST', `/api/propositions/${p.id}/revue`, {});
        etat.proposition = r.proposition;
        etat.message = { variant: 'success', titre: `Revue demandée : proposition ${p.id} en revue`, texte: `Page enregistrée sous ${r.chemin}. Transmettez-la au relecteur ; vous pourrez enregistrer son retour ici. La proposition reste à accepter ou à refuser.` };
        await charger({ garderMessage: true });
        // Le focus va à l'encart « Revue demandée » (le bouton cliqué n'existe plus après le redessin).
        document.querySelector('[data-revue-demandee]')?.focus();
        await telechargerRevue(r.fichier);
        return;
      }
      if (action === 'revue-telecharger') {
        await telechargerRevue(element.dataset.fichier);
        return;
      }
      if (action === 'revue-retour-saisir' || action === 'revue-retour-annuler') {
        etat.saisieRetour = action === 'revue-retour-saisir';
        dessiner();
        document.querySelector(etat.saisieRetour ? 'wf-input[data-motif="retour-auteur"] input' : 'wf-button[data-action="revue-retour-saisir"] button')?.focus();
        return;
      }
      if (action === 'revue-retour') {
        const auteur = (etat.motifs['retour-auteur'] ?? '').trim();
        const texte = (etat.motifs['retour-texte'] ?? '').trim();
        if (!auteur || !texte) throw new Error('indiquez le relecteur et son retour');
        const r = await appeler('POST', `/api/propositions/${p.id}/retours`, { auteur, texte });
        etat.proposition = r.proposition;
        etat.saisieRetour = false;
        delete etat.motifs['retour-auteur'];
        delete etat.motifs['retour-texte'];
        etat.message = { variant: 'success', titre: 'Retour du relecteur enregistré', texte: `Retour de ${auteur}, gardé avec la proposition ${p.id}.` };
        await charger({ garderMessage: true });
        // Le focus va au retour qui vient d'être enregistré (le formulaire a disparu).
        [...document.querySelectorAll('[data-retour]')].at(-1)?.focus();
        return;
      }
      if (action === 'refuser') {
        await appeler('POST', `/api/propositions/${p.id}/refuser`, {});
        etat.message = { variant: 'info', titre: `Proposition ${p.id} refusée`, texte: 'Rien n\'a été écrit dans le projet.' };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'preparer') {
        const f = etat.formulaire;
        let perimetre;
        let operations;
        try { perimetre = f.perimetre.trim() ? JSON.parse(f.perimetre) : []; } catch (e) { throw new Error(`périmètre illisible : ${e.message}`); }
        try { operations = JSON.parse(f.operations); } catch (e) { throw new Error(`opérations illisibles : ${e.message}`); }
        if (!Array.isArray(operations)) operations = [operations];
        const cree = await appeler('POST', '/api/propositions', { demande: f.demande, perimetre, operations });
        etat.message = { variant: 'info', titre: `Proposition ${cree.id} préparée`, texte: 'Rien n\'est écrit tant que vous n\'avez pas accepté.' };
        etat.formulaire = { demande: '', perimetre: '', operations: '' };
        etat.garderMessage = true;
        location.hash = `#/propositions/${cree.id}`;
        return;
      }
      if (action === 'maquettes') {
        etat.message = { variant: 'info', titre: 'Génération des maquettes…' };
        dessiner();
        const r = await appeler('POST', '/api/maquettes', {});
        etat.message = { variant: 'success', titre: `Maquettes générées (${pluriel(r.pages, 'page')})`, texte: r.avertissements?.length ? `${pluriel(r.avertissements.length, 'avertissement')}.` : 'Depuis le modèle tel qu\'il est.', liens: [{ libelle: 'Ouvrir les maquettes', href: r.url }] };
        dessiner();
        return;
      }
      if (action === 'essayer') {
        etat.message = { variant: 'info', titre: 'Démarrage de l\'aperçu…' };
        dessiner();
        const r = await appeler('POST', '/api/essayer', {});
        etat.message = { variant: 'success', titre: `Aperçu de « ${r.application} » démarré${r.brouillon ? ` sur le brouillon ${r.brouillon}` : ''}`, texte: `${r.interface ? '' : 'API seule (aucune interface construite dans clients/web/dist). '}En dehors du studio : ${r.commande}`, liens: [{ libelle: 'Ouvrir l\'aperçu', href: r.url }] };
        dessiner();
      }
    } catch (e) {
      etat.message = { variant: 'error', titre: 'Action impossible', texte: `${e.message}${e.indice !== undefined && e.indice !== null ? ` (opération ${e.indice + 1})` : ''}` };
      // Une décision refusée (proposition périmée, déjà décidée ailleurs) : on montre l'état réel.
      if (['revue-demander', 'revue-retour', 'accepter', 'accepter-brouillon', 'refuser', 'brouillon-revenir-confirmer', 'brouillon-publier', 'brouillon-abandonner', 'hypothese-confirmer', 'hypothese-rejeter'].includes(action)) await charger({ garderMessage: true }).catch(() => dessiner());
      else dessiner();
    } finally {
      etat.occupe = false;
    }
  }

  /** Décision sur une ligne à trancher (wf-segmented « Garder | Écarter »). */
  function decider(indice, choix) {
    etat.decisions[indice] = choix;
    if (!suivreLiens(indice, choix === 'garder')) majSelection();
  }

  /**
   * Coche ensemble les lignes liées à la ligne `indice` (S.lignesLiees) : case du périmètre ou décision d'une
   * ligne à trancher. Si une autre ligne change, la page est redessinée (rend true) ; sinon rien (false).
   */
  function suivreLiens(indice, retenir) {
    const p = etat.proposition;
    let change = false;
    for (const k of S.lignesLiees(p, indice, retenir)) {
      const l = p.lignes.find((x) => x.indice === k);
      if (!l) continue;
      if (S.aTrancher(l)) {
        const voulu = retenir ? 'garder' : 'ecarter';
        if (etat.decisions[k] !== voulu) { etat.decisions[k] = voulu; change = true; }
      } else if (retenir !== etat.selection.has(k)) {
        if (retenir) etat.selection.add(k); else etat.selection.delete(k);
        change = true;
      }
    }
    if (change) {
      // Redessiner sans perdre le défilement (page et colonne des lignes).
      const corps = document.querySelector('.studio-revue-corps')?.scrollTop ?? 0;
      const fenetre = window.scrollY;
      dessiner();
      const nouveau = document.querySelector('.studio-revue-corps');
      if (nouveau) nouveau.scrollTop = corps;
      window.scrollTo(0, fenetre);
    }
    return change;
  }

  /**
   * Mode de l'assistant choisi (wf-segmented « Discuter | Proposer ») : le libellé du champ (ce que fait le
   * mode) et son indication changent sur place, sans redessiner la page (la saisie et le focus restent).
   * Permis à tout moment, y compris pour la suite d'une conversation commencée dans l'autre mode.
   */
  function changerMode(index) {
    const modes = etat.moteur?.modes?.length ? etat.moteur.modes : [{ mode: 'discuter' }, { mode: 'proposer' }];
    etat.conv.mode = modes[index]?.mode ?? null;
    const saisie = S.saisieAssistant({ modes: etat.moteur?.modes, choisi: etat.conv.mode, conversation: etat.conversation, brouillon: etat.projet?.brouillon ?? null });
    const compositeur = document.querySelector('.studio-compositeur');
    if (!compositeur) return;
    // Aide sous le compositeur et état vide : ce que fait le mode, sur place.
    const aide = compositeur.querySelector('[data-aide-mode]');
    if (aide) aide.textContent = saisie.explication;
    const vide = document.querySelector('wf-empty[data-vide-mode]');
    const texteVide = vide?.querySelector('.wf-empty-text, .wf-empty-body, p');
    if (texteVide) texteVide.textContent = saisie.vide;
    compositeur.dataset.mode = saisie.mode;
    const champ = compositeur.querySelector('wf-input[data-conv="demande"]');
    const libelle = champ?.querySelector('label');
    if (libelle) libelle.textContent = saisie.aide;
    const zone = champ?.querySelector('textarea');
    if (zone) zone.placeholder = saisie.indication;
  }

  document.addEventListener('click', (ev) => {
    // L'aperçu se regarde : aucun lien n'y mène nulle part (le serveur les retire déjà).
    if (ev.target.closest('[data-apercu] .studio-fenetre a, [data-apercu] .studio-fenetre [href]')) { ev.preventDefault(); return; }
    const voir = ev.target.closest('button[data-deplier]');
    if (voir) { deplier(voir); return; }
    if (ev.target.closest('a[data-modele-ecran]')) etat.focusEcran = true;
    const cible = ev.target.closest('[data-action]');
    if (!cible || cible.hasAttribute('disabled')) return;
    ev.preventDefault();
    agir(cible.dataset.action, cible);
  });
  document.addEventListener('wf-change', (ev) => {
    const seg = ev.target.closest('wf-segmented[data-decision]');
    if (seg) { decider(Number(seg.dataset.decision), ev.detail.index === 0 ? 'garder' : 'ecarter'); return; }
    if (ev.target.closest('wf-segmented[data-conv-mode]')) { etat.conv.suite = ev.detail.index === 1; return; }
    if (ev.target.closest('wf-segmented[data-conv-mode-ia]')) { changerMode(ev.detail.index); return; }
    const onglets = ev.target.closest('wf-tabs[data-onglets]');
    if (onglets) etat.onglets[onglets.dataset.onglets] = ev.detail.index;
  });
  // Menu latéral : sur un écran étroit, l'état déplié est gardé pour la session (pas dans la mémoire du grand écran).
  document.addEventListener('wf-toggle', (ev) => {
    if (estEtroit()) etat.menuEtroitDeplie = !ev.detail.collapsed;
    requestAnimationFrame(nommerReperes);
  });
  // Téléphone : le menu déplié passe par-dessus le contenu ; il se referme par Échap (focus rendu au bouton de
  // repli) ou par un toucher à côté (avalé : il ne déclenche rien sous le menu).
  const menuEtroitOuvert = () => (telephone?.matches ? racine.querySelector('wf-sidebar[collapsible]:has(> .wf-sidebar:not(.is-collapsed))') : null);
  const fermerMenuEtroit = (menuOuvert) => {
    if (window.WF?.toggleSidebar) window.WF.toggleSidebar(menuOuvert, true);
    menuOuvert.querySelector('.wf-sidebar-toggle')?.focus();
  };
  document.addEventListener('keydown', (ev) => {
    const m = ev.key === 'Escape' && !ev.defaultPrevented ? menuEtroitOuvert() : null;
    if (m) { ev.preventDefault(); fermerMenuEtroit(m); }
  });
  document.addEventListener('click', (ev) => {
    const m = menuEtroitOuvert();
    if (!m || m.contains(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
    fermerMenuEtroit(m);
  }, true);
  etroit?.addEventListener?.('change', () => { etat.menuEtroitDeplie = false; if (etat.projet && !saisieEnCours()) dessiner(); });
  document.addEventListener('change', (ev) => {
    const personaModele = ev.target.closest('wf-select[data-persona-modele]');
    if (personaModele) {
      const choisi = etat.modeleApercu?.personas?.[ev.target.selectedIndex];
      if (choisi && choisi.id !== etat.personaModele) {
        etat.personaModele = choisi.id;
        chargerApercuModele();
      }
      return;
    }
    const persona = ev.target.closest('wf-select[data-persona]');
    if (persona) {
      const choisi = etat.apercu?.personas?.[ev.target.selectedIndex];
      if (choisi && choisi.id !== etat.persona) {
        etat.persona = choisi.id;
        etat.apercu = null;
        const za = document.querySelector('[data-apercu]');
        if (za) za.innerHTML = zoneApercu();
        chargerApercu();
      }
      return;
    }
    const hote = ev.target.closest('wf-checkbox[data-indice]');
    if (!hote) return;
    const i = Number(hote.dataset.indice);
    if (ev.target.checked) etat.selection.add(i); else etat.selection.delete(i);
    if (!suivreLiens(i, ev.target.checked)) majSelection();
  });
  document.addEventListener('input', (ev) => {
    const hote = ev.target.closest('[data-champ]');
    if (hote) etat.formulaire[hote.dataset.champ] = ev.target.value;
    const conv = ev.target.closest('wf-input[data-conv]');
    if (conv) etat.conv[conv.dataset.conv] = ev.target.value;
    const motif = ev.target.closest('[data-motif]');
    if (motif) etat.motifs[motif.dataset.motif] = ev.target.value;
  });
  window.addEventListener('hashchange', () => {
    const garderMessage = etat.garderMessage;
    etat.garderMessage = false;
    etat.retourDemande = null;
    etat.rejet = null;
    etat.saisieRetour = false;
    etat.menuEtroitDeplie = false;
    charger({ garderMessage }).catch(afficherErreur);
  });

  // ---- Flux poussé (GET /api/flux, Server-Sent Events) -------------------------------------------
  // La page échange son jeton contre un ticket à usage unique (EventSource n'envoie pas d'en-tête), ouvre le
  // flux et se met à jour sur événement. Si le flux tombe, elle se reconnecte d'elle-même (attente croissante,
  // un nouveau ticket à chaque fois) et, en attendant, interroge lentement le serveur (repli).
  const REPLI = 5000; // ms entre deux interrogations de repli
  const liaison = { etat: 'fermé', source: null, essais: 0, reconnexion: null, repli: null, silence: null, battement: 15000, ouvertUneFois: false, planifie: null, horloge: null };
  const marquerFlux = (e) => {
    const badge = (x) => x === 'repli'; // seul l'état « repli » se voit (badge dans l'en-tête)
    const change = badge(liaison.etat) !== badge(e);
    liaison.etat = e;
    document.documentElement.dataset.flux = e;
    if (change && etat.projet) { if (saisieEnCours()) etat.aRedessiner = true; else dessiner(); }
  };

  /** Une saisie est en cours dans la page (champ de texte qui a le focus) : on ne redessine pas sous elle. */
  function saisieEnCours() {
    const a = document.activeElement;
    return Boolean(a && racine.contains(a) && a.matches('textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])'));
  }
  document.addEventListener('focusout', () => {
    // Un peu plus tard : un clic sur un bouton (qui retire le focus du champ) doit d'abord aboutir.
    setTimeout(() => { if (etat.aRedessiner && !saisieEnCours() && !etat.occupe) dessiner(); }, 400);
  });

  /** Recharge l'état (regroupe les événements rapprochés) ; redessine seulement ce qui a changé. */
  function actualiser(delai = 150) {
    if (liaison.planifie) return;
    liaison.planifie = setTimeout(async () => {
      liaison.planifie = null;
      if (etat.occupe) { actualiser(300); return; } // l'action en cours recharge déjà la page
      try { await charger({ garderMessage: true, siChange: true }); } catch { /* la prochaine actualisation réessaie */ }
    }, delai);
  }

  /** Met à jour la seule zone de la conversation (sans redessiner la page : la saisie est gardée). */
  function majConversation() {
    const zone = document.querySelector('[data-zone-conversation]');
    if (zone) zone.innerHTML = zoneConversation();
    demarrerHorloge();
  }

  /** Pendant une conversation, le temps écoulé avance chaque seconde, sans appel au serveur. */
  function demarrerHorloge() {
    if (etat.conversation?.statut === 'en cours' && !liaison.horloge) {
      liaison.horloge = setInterval(() => {
        if (etat.conversation?.statut !== 'en cours') { clearInterval(liaison.horloge); liaison.horloge = null; return; }
        const z = document.querySelector('[data-zone-conversation]');
        if (z) z.innerHTML = zoneConversation();
      }, 1000);
    }
  }

  function surConversation(d) {
    const c = etat.conversation;
    if (d.type === 'debut' || d.type === 'fin') {
      etat.conversation = d.conversation;
      actualiser(0); // badge « Assistant au travail », boutons désactivés pendant la conversation, propositions
      return;
    }
    if (!c || c.id !== d.id) { actualiser(0); return; }
    if (d.type === 'progression') {
      // Un événement manqué (rang inattendu) : on relit la conversation entière.
      if (liaison.rang !== undefined && liaison.rangDe === d.id && d.rang !== liaison.rang + 1) {
        liaison.rang = d.rang;
        appeler('GET', '/api/conversation').then((x) => { etat.conversation = x.conversation; majConversation(); }).catch(() => {});
        return;
      }
      liaison.rang = d.rang;
      liaison.rangDe = d.id;
      c.evenements = [...(c.evenements ?? []), d.evenement].slice(-400);
      if (d.cout !== null && d.cout !== undefined) c.cout = d.cout;
    } else if (d.type === 'questions') c.questions = [...(c.questions ?? []), ...d.questions];
    else if (d.type === 'propositions') { c.propositions = d.propositions; actualiser(); }
    majConversation();
  }

  function surveillerSilence() {
    clearTimeout(liaison.silence);
    // Plus rien (pas même le battement) pendant trois battements : la liaison est morte sans l'avoir dit.
    liaison.silence = setTimeout(() => { liaison.source?.close(); fluxTombe(); }, liaison.battement * 3);
  }

  function demarrerRepli() {
    if (liaison.repli) return;
    liaison.repli = setInterval(() => { charger({ garderMessage: true, siChange: true }).catch(() => {}); }, REPLI);
  }
  function arreterRepli() { clearInterval(liaison.repli); liaison.repli = null; }

  async function ouvrirFlux() {
    clearTimeout(liaison.reconnexion);
    liaison.reconnexion = null;
    if (typeof EventSource !== 'function') { marquerFlux('repli'); demarrerRepli(); return; }
    let ticket;
    try { ({ ticket } = await appeler('POST', '/api/flux/ticket', {})); } catch (e) { fluxTombe(e.status === 401); return; }
    const source = new EventSource(`/api/flux?ticket=${encodeURIComponent(ticket)}`);
    liaison.source = source;
    const ecouter = (type, f) => source.addEventListener(type, (m) => {
      surveillerSilence();
      let d = {};
      try { d = JSON.parse(m.data); } catch { return; }
      f(d);
    });
    ecouter('bonjour', async (d) => {
      liaison.ouvertUneFois = true;
      liaison.essais = 0;
      if (d.battement) liaison.battement = d.battement;
      arreterRepli();
      surveillerSilence();
      // Rattrape ce qui a changé avant l'abonnement : pendant une coupure, mais aussi entre le premier
      // chargement de la page et ce « bonjour » (un changement fait là n'est poussé à personne). Le flux n'est
      // dit ouvert qu'ensuite : tout changement postérieur arrive par lui.
      if (etat.occupe) actualiser(0);
      else { try { await charger({ garderMessage: true, siChange: true }); } catch { actualiser(); } }
      if (liaison.source === source) marquerFlux('ouvert');
    });
    ecouter('battement', () => {});
    ecouter('conversation', surConversation);
    ecouter('propositions', () => actualiser());
    ecouter('brouillon', () => actualiser());
    ecouter('projet', () => actualiser());
    ecouter('fin', () => { source.close(); fluxTombe(); });
    source.onerror = () => {
      // Le ticket ne vaut qu'une fois : la reconnexion automatique d'EventSource échouerait. On la fait nous-mêmes.
      if (liaison.source !== source) return;
      source.close();
      fluxTombe();
    };
  }

  /** Le flux est tombé : repli par interrogation lente, et reconnexion après une attente croissante. */
  function fluxTombe(definitif = false) {
    clearTimeout(liaison.silence);
    liaison.source = null;
    if (definitif) {
      // Le jeton n'est plus reconnu : le studio a été relancé (nouveau jeton). Inutile d'insister.
      arreterRepli();
      marquerFlux('fermé');
      etat.message = { variant: 'error', titre: 'Studio relancé ou adresse périmée', texte: 'Ouvrez la nouvelle adresse affichée au lancement du studio.' };
      if (etat.projet) dessiner();
      return;
    }
    marquerFlux('repli');
    demarrerRepli();
    if (liaison.reconnexion) return;
    const attente = Math.min(30000, 1000 * 2 ** liaison.essais);
    liaison.essais += 1;
    liaison.reconnexion = setTimeout(ouvrirFlux, attente);
  }

  function afficherErreur(e) {
    racine.innerHTML = `<wf-alert variant="error" title="Studio indisponible">${echapper(e.message)}</wf-alert>`;
  }
  charger().then(ouvrirFlux, afficherErreur);
})();
