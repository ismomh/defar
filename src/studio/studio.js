// Studio defar : vues dessinées avec les composants wf à partir de l'API du studio (src/studio/serveur.js).
// JavaScript sans dépendance ni construction. Navigation par l'ancre (#/, #/anomalies, #/besoin,
// #/assistant, #/brouillon, #/propositions, #/propositions/p3, #/nouvelle). Tout texte venu du projet passe par echapper() (contenu HTML) ou
// cellule() (cellule d'un wf-table, dont « | », « @ » et « * » structurent la syntaxe).
// La page se met à jour sur les événements du flux poussé (GET /api/flux, voir « Flux poussé » plus bas),
// avec un repli par interrogation lente quand la liaison tombe.
(() => {
  'use strict';

  const JETON = new URLSearchParams(location.search).get('jeton') ?? '';
  const racine = document.getElementById('studio');

  const echapper = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const cellule = (v) => {
    let s = String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().replace(/[|@]/g, (c) => `\\${c}`);
    if (s.startsWith('*')) s = `\\${s}`;
    return echapper(s);
  };
  const pluriel = (n, un, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`;
  const date = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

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
  const SIGNALEMENTS = {
    'hors périmètre': { variant: 'warning', texte: 'Hors périmètre', aide: 'touche autre chose que ce que la demande vise' },
    'ajouté par hypothèse': { variant: 'info', texte: 'Ajouté par hypothèse', aide: 'la demande ne le dit pas : à confirmer' },
    suppression: { variant: 'error', texte: 'Suppression', aide: 'retire un élément du projet' },
  };
  const STATUTS = { 'en attente': 'warning', 'acceptée': 'success', 'refusée': 'neutral', 'périmée': 'neutral' };
  const badgeStatut = (s) => `<wf-badge variant="${STATUTS[s] ?? 'neutral'}">${echapper(s)}</wf-badge>`;
  const badgeSignalement = (s) => `<wf-badge variant="${SIGNALEMENTS[s]?.variant ?? 'neutral'}">${echapper(SIGNALEMENTS[s]?.texte ?? s)}</wf-badge>`;

  const etat = {
    projet: null,
    propositions: [],
    proposition: null, // proposition affichée (complète)
    selection: new Set(),
    message: null, // { variant, titre, texte, liens: [{ libelle, href }] }
    occupe: false,
    formulaire: { demande: '', perimetre: '', operations: '' },
    conversation: null, // conversation en cours ou dernière (GET /api/conversation)
    moteur: null, // moteur d'IA et sa disponibilité
    conv: { demande: '', suite: false },
    brouillon: null, // GET /api/brouillon
    besoin: null, // GET /api/besoin
    vues: null, // vues métier de la proposition affichée
    motifs: {}, // motif saisi par hypothèse
    ongletBesoin: null, // onglet de la page « Besoin » à rouvrir après une décision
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
    return { vue: { '/': 'accueil', '/anomalies': 'anomalies', '/propositions': 'propositions', '/nouvelle': 'nouvelle', '/assistant': 'assistant', '/brouillon': 'brouillon', '/besoin': 'besoin' }[h] ?? 'accueil' };
  };

  // ---- Gabarit ------------------------------------------------------------------------------------

  function gabarit(r, contenu) {
    const p = etat.projet;
    const enAttente = etat.propositions.filter((x) => x.statut === 'en attente');
    const actif = r.vue === 'revue' ? `Proposition ${r.id}` : { accueil: 'Tableau de bord', anomalies: 'Anomalies', propositions: 'Toutes les propositions', nouvelle: 'Saisir une proposition', assistant: 'Conversation', brouillon: 'Brouillon', besoin: 'Besoin et hypothèses' }[r.vue];
    const items = [
      '# Projet', '[home]Tableau de bord@#/', `[warning]Anomalies@#/anomalies`, '[check]Besoin et hypothèses@#/besoin',
      '# Assistant', '[mail]Conversation@#/assistant',
      '# Propositions', '[inbox]Toutes les propositions@#/propositions', '[plus]Saisir une proposition@#/nouvelle', '[copy]Brouillon@#/brouillon',
      ...(enAttente.length ? ['# En attente', ...enAttente.map((x) => `[edit]Proposition ${x.id}@#/propositions/${x.id}`)] : []),
      ...(r.vue === 'revue' && !enAttente.some((x) => x.id === r.id) ? ['# Consultée', `[eye]Proposition ${r.id}@#/propositions/${r.id}`] : []),
    ].map((x) => x.replace(/\|/g, '\\|'));
    const erreurs = p?.validation.erreurs ?? 0;
    return `<wf-layout full-header height="760">
  <wf-nav slot="header" brand="defar · ${echapper(p?.app.label ?? 'studio')}" icon="folder">
    ${p?.brouillon ? `<wf-badge variant="info">Brouillon ${echapper(p.brouillon.id)} : ${echapper(p.brouillon.nom.length > 40 ? `${p.brouillon.nom.slice(0, 38)}…` : p.brouillon.nom)}</wf-badge>` : ''}
    ${etat.conversation?.statut === 'en cours' ? '<wf-badge variant="warning">Assistant au travail…</wf-badge>' : ''}
    ${liaison.etat === 'repli' ? `<wf-badge variant="neutral" data-flux-repli>Liaison interrompue : actualisation toutes les ${REPLI / 1000} s</wf-badge>` : ''}
    <wf-badge variant="${erreurs ? 'error' : 'success'}">${erreurs ? pluriel(erreurs, 'erreur') : (p?.brouillon ? 'Brouillon valide' : 'Projet valide')}</wf-badge>
    <wf-button ghost icon="image" data-action="maquettes">Maquettes</wf-button>
    <wf-button icon="play" data-action="essayer">Essayer</wf-button>
  </wf-nav>
  <wf-sidebar slot="sidebar" active="${echapper(actif)}" items="${echapper(items.join('|'))}"></wf-sidebar>
  <div class="studio-pile">${message()}${contenu}</div>
</wf-layout>`;
  }

  function message() {
    const m = etat.message;
    if (!m) return '';
    const liens = (m.liens ?? []).map((l) => `<wf-button ghost icon="arrow-right" href="${echapper(l.href)}"${l.interne ? '' : ' target="_blank"'}>${echapper(l.libelle)}</wf-button>`).join(' ');
    return `<wf-alert variant="${m.variant}" title="${echapper(m.titre)}">${echapper(m.texte ?? '')}${liens ? `<div class="studio-actions">${liens}</div>` : ''}</wf-alert>`;
  }

  // ---- Tableau de bord ----------------------------------------------------------------------------

  function vueAccueil() {
    const p = etat.projet;
    const n = (f) => p.modules.reduce((t, m) => t + f(m), 0);
    const enAttente = etat.propositions.filter((x) => x.statut === 'en attente');
    const v = p.validation;
    const validation = v.erreurs
      ? `<wf-alert variant="error" title="${pluriel(v.erreurs, 'erreur')}${v.avertissements ? `, ${pluriel(v.avertissements, 'point')} d'attention` : ''}">Le projet ne peut pas être publié tant qu'il reste des erreurs. <a href="#/anomalies">Voir les anomalies</a></wf-alert>`
      : `<wf-alert variant="success" title="Le projet est valide">${v.avertissements ? `${pluriel(v.avertissements, 'point')} d'attention à lire. <a href="#/anomalies">Voir</a>` : 'Aucune anomalie.'}</wf-alert>`;
    const modules = p.modules.map((m) => `<wf-card title="Module ${echapper(m.label)}" subtitle="${echapper(m.nom)}">
  <wf-heading level="3" title="Entités"></wf-heading>
  <wf-table columns="Entité|Attributs|Relations" empty="Aucune entité">
${m.entites.map((e) => `    ${cellule(e.label)} <span class="studio-petit">${cellule(e.nom)}</span> | ${e.attributs} | ${e.relations}`).join('\n')}
  </wf-table>
  <wf-heading level="3" title="Fonctionnalités"></wf-heading>
  <wf-table columns="Fonctionnalité|Écrans|Rôles qui y ont accès" empty="Aucune fonctionnalité">
${m.fonctionnalites.map((f) => `    ${cellule(f.label)} | ${f.ecrans} | ${cellule(m.roles.filter((r) => r.fonctionnalites.includes(f.nom)).map((r) => r.label).join(', ') || '—')}`).join('\n')}
  </wf-table>
  ${m.enumerations.length ? `<p class="studio-petit">Listes de valeurs : ${echapper(m.enumerations.join(', '))}</p>` : ''}
</wf-card>`).join('\n');
    const attente = enAttente.length
      ? `<wf-list icon="inbox" chevron>\n${enAttente.map((x) => `  ${cellule(`Proposition ${x.id}`)}@#/propositions/${x.id} | ${cellule(x.demande ?? '')} | ${badgesAbreges(x)}`).join('\n')}\n</wf-list>`
      : '<wf-empty title="Aucune proposition en attente" icon="check">Les propositions de l\'assistant (serveur MCP) apparaissent ici. Vous pouvez aussi en saisir une.<wf-button slot="actions" icon="plus" href="#/nouvelle">Saisir une proposition</wf-button></wf-empty>';
    return `<wf-heading title="${echapper(p.app.label)}" subtitle="${echapper([p.app.nom, p.app.version && `version ${p.app.version}`, p.app.catalogue.length && `catalogue : ${p.app.catalogue.join(', ')}`].filter(Boolean).join(' · '))}"></wf-heading>
<div class="studio-grille">
  <wf-kpi icon="folder" label="Modules locaux" value="${p.modules.length}"></wf-kpi>
  <wf-kpi icon="menu" label="Fonctionnalités" value="${n((m) => m.fonctionnalites.length)}"></wf-kpi>
  <wf-kpi icon="file" label="Entités" value="${n((m) => m.entites.length)}"></wf-kpi>
  <wf-kpi icon="inbox" label="Propositions en attente" value="${enAttente.length}"></wf-kpi>
</div>
${validation}
<wf-card title="Propositions en attente">${attente}</wf-card>
${modules}`;
  }

  function badgesAbreges(x) {
    const b = [];
    if (x.horsPerimetre) b.push(`<wf-badge variant="warning">${x.horsPerimetre} hors périmètre</wf-badge>`);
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
    return `<wf-heading title="Anomalies" subtitle="${pluriel(v.erreurs, 'erreur')}, ${pluriel(v.avertissements, 'point')} d'attention"></wf-heading>
${tableAnomalies(tri, 'Aucune anomalie : le projet est valide.')}`;
  }

  // ---- Liste des propositions ---------------------------------------------------------------------

  function vuePropositions() {
    if (!etat.propositions.length) return `<wf-heading title="Propositions"></wf-heading><wf-empty title="Aucune proposition" icon="inbox">Lancez l'assistant (npm run assistant) dans un client MCP, ou saisissez une proposition.<wf-button slot="actions" icon="plus" href="#/nouvelle">Saisir une proposition</wf-button></wf-empty>`;
    return `<wf-heading title="Propositions" subtitle="${pluriel(etat.propositions.length, 'proposition')}"><wf-button icon="plus" href="#/nouvelle">Saisir une proposition</wf-button></wf-heading>
<wf-table columns="Proposition|Demande|Origine|Date|Statut|Lignes|Signalements" link="1">
${etat.propositions.map((x) => `  ${cellule(x.id)}@#/propositions/${x.id} | ${cellule(x.demande ?? '—')} | ${cellule(x.source ?? '—')} | ${cellule(date(x.date))} | ${badgeStatut(x.statut)} | ${x.lignes} | ${badgesAbreges(x) || '—'}`).join('\n')}
</wf-table>`;
  }

  // ---- Revue d'une proposition --------------------------------------------------------------------

  function ligneHtml(l, modifiable, retenues = null) {
    const choisie = etat.selection.has(l.indice);
    const classes = ['studio-ligne', l.signalements.length ? 'est-signalee' : '', l.signalements.includes('suppression') ? 'est-suppression' : '', choisie && modifiable ? 'est-choisie' : ''].filter(Boolean).join(' ');
    const resumes = l.changements.length
      ? `<ul class="studio-resumes">${l.changements.map((c) => `<li>${echapper(c.resume)}${c.details?.length ? `<ul class="studio-details">${c.details.map((d) => `<li>${echapper(d)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>`
      : '<p class="studio-petit">Aucun changement visible (l\'opération ne modifie rien).</p>';
    // Les pointeurs ne sont jamais le texte principal : ils restent consultables, repliés.
    const brut = l.changements.flatMap((c) => (c.technique?.length ? c.technique : [c.chemin || '/']).map((t) => (c.fichier ? `${c.fichier} ${t}` : t)));
    const signalements = l.signalements.length
      ? `<div class="studio-badges">${l.signalements.map((s) => `${badgeSignalement(s)} <span class="studio-petit">${echapper(SIGNALEMENTS[s]?.aide ?? '')}</span>`).join('')}</div>`
      : '';
    const caseACocher = modifiable
      ? `<wf-checkbox slot="actions" data-indice="${l.indice}" label="Accepter"${choisie ? ' checked' : ''}></wf-checkbox>`
      : retenues ? `<wf-badge slot="actions" variant="${retenues.has(l.indice) ? 'success' : 'neutral'}">${retenues.has(l.indice) ? 'Écrite dans le projet' : 'Non retenue'}</wf-badge>` : '';
    return `<div class="${classes}" data-ligne="${l.indice}">
<wf-card title="${echapper(`${l.indice + 1}. ${OPERATIONS[l.operation.op] ?? l.operation.op}`)}">
  ${caseACocher}
  ${resumes}
  ${l.pourquoi ? `<p class="studio-pourquoi"><strong>Pourquoi :</strong> ${echapper(l.pourquoi)}</p>` : ''}
  ${l.operation.hypothese ? '<p class="studio-pourquoi"><strong>Hypothèse :</strong> la demande ne le dit pas explicitement ; l\'assistant le suppose.</p>' : ''}
  ${signalements}
  ${technique([...new Set(brut)])}
</wf-card>
</div>`;
  }

  function perimetreTexte(perimetre) {
    if (!perimetre?.length) return 'aucun (tout changement est hors périmètre)';
    return perimetre.map((p) => {
      const precision = ['entite', 'fonctionnalite', 'role', 'regle', 'enumeration'].map((k) => p[k] && `${{ entite: 'entité', fonctionnalite: 'fonctionnalité', role: 'rôle', regle: 'règle', enumeration: 'liste' }[k]} ${p[k]}`).filter(Boolean).join(', ');
      return `module ${p.module}${precision ? ` (${precision})` : ' (tout le module)'}`;
    }).join(' ; ');
  }

  function boutonsRevue() {
    const n = etat.selection.size;
    const dis = n ? '' : ' disabled';
    const compte = `(${n}/${etat.proposition.lignes.length})`;
    // Brouillon ouvert : toute acceptation y va. Sinon, deux choix : un brouillon (pour essayer d'abord) ou le projet.
    const accepter = etat.projet.brouillon
      ? `<wf-button primary icon="check" data-action="accepter"${dis}>Accepter dans le brouillon ${echapper(etat.projet.brouillon.id)} ${compte}</wf-button>`
      : `<wf-button primary icon="copy" data-action="accepter-brouillon"${dis}>Accepter dans un brouillon ${compte}</wf-button>
  <wf-button secondary icon="check" data-action="accepter"${dis}>Accepter dans le projet</wf-button>`;
    return `${accepter}
  <wf-button danger icon="x" data-action="refuser">Refuser</wf-button>
  <wf-button ghost data-action="tout">Tout cocher</wf-button>
  <wf-button ghost data-action="rien">Tout décocher</wf-button>`;
  }

  /** Après un clic sur une case : classes des lignes et boutons, sans redessiner la page (ni perdre le défilement). */
  function majSelection() {
    for (const d of document.querySelectorAll('[data-ligne]')) d.classList.toggle('est-choisie', etat.selection.has(Number(d.dataset.ligne)));
    for (const d of document.querySelectorAll('[data-actions-revue]')) d.innerHTML = boutonsRevue();
  }

  function vueRevue() {
    const p = etat.proposition;
    if (!p) return '<wf-empty title="Proposition introuvable" icon="warning"></wf-empty>';
    const modifiable = p.statut === 'en attente';
    const compte = (s) => p.lignes.filter((l) => l.signalements.includes(s)).length;
    const alertes = [];
    if (p.introduites.length) alertes.push(`<wf-alert variant="error" title="Accepter toutes les lignes introduirait ${pluriel(p.introduites.length, 'anomalie')}">Le contrôle porte sur la proposition entière ; la sélection que vous acceptez est revalidée, et le résultat vous est montré après l'écriture.</wf-alert>${tableAnomalies(p.introduites, '')}`);
    else alertes.push(`<wf-alert variant="success" title="Contrôle de la proposition">${p.valide ? 'Le projet reste valide : aucune anomalie introduite.' : 'Aucune anomalie introduite (le projet en avait déjà).'}</wf-alert>`);
    if (p.corrigees.length) alertes.push(`<wf-alert variant="info" title="${pluriel(p.corrigees.length, 'anomalie corrigée', 'anomalies corrigées')}">${p.corrigees.map((a) => `${echapper(lieuAnomalie(a))} : ${echapper(a.message)}`).join('<br>')}</wf-alert>`);
    const signalees = [
      ['hors périmètre', (n) => `${pluriel(n, 'ligne')} hors du périmètre de la demande`],
      ['ajouté par hypothèse', (n) => `${pluriel(n, 'ligne ajoutée', 'lignes ajoutées')} par hypothèse`],
      ['suppression', (n) => pluriel(n, 'suppression')],
    ].filter(([s]) => compte(s));
    if (signalees.length) alertes.push(`<wf-alert variant="warning" title="À examiner avant d'accepter">${signalees.map(([s, t]) => t(compte(s))).join(' · ')}. Ces lignes ne sont pas cochées d'office.</wf-alert>`);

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
    const actions = modifiable ? `<div class="studio-actions" data-actions-revue>${boutonsRevue()}</div>` : '';
    return `<wf-heading title="Proposition ${echapper(p.id)}" subtitle="${echapper(p.demande ? `Demande : ${p.demande}` : 'Demande non précisée')}">${badgeStatut(p.statut)}</wf-heading>
<p class="studio-petit">Origine : ${echapper(p.source ?? '—')} · ${echapper(date(p.date))} · Périmètre déclaré : ${echapper(perimetreTexte(p.perimetre))}</p>
${decision}
${modifiable ? alertes.join('\n') : ''}
${actions}
${sectionVuesMetier()}
${p.lignes.length ? '<wf-heading level="2" title="Lignes de la proposition"></wf-heading>' : ''}
${p.lignes.map((l) => ligneHtml(l, modifiable, p.statut === 'acceptée' && p.decision?.indices ? new Set(p.decision.indices) : null)).join('\n')}
${actions}
<wf-note author="Studio">Les résumés sont calculés par la plateforme à partir des métadonnées, jamais rédigés par l'IA ; seul le « pourquoi » vient de l'assistant.</wf-note>`;
  }

  // ---- Saisie d'une proposition -------------------------------------------------------------------

  function vueNouvelle() {
    const f = etat.formulaire;
    return `<wf-heading title="Saisir une proposition" subtitle="Pour essayer le studio sans assistant : des opérations typées (docs/edition.md), chacune avec son « pourquoi »."><wf-button ghost data-action="exemple">Remplir avec un exemple</wf-button></wf-heading>
<wf-card>
  <wf-input data-champ="demande" label="Demande de l'analyste" value="${echapper(f.demande)}" placeholder="Quand on rejette une réservation, on doit choisir un motif…"></wf-input>
  <wf-input data-champ="perimetre" label="Périmètre (JSON)" rows="3" value="${echapper(f.perimetre)}" placeholder='[{ "module": "reservations", "entite": "Reservation" }]' hint="Liste de { module } ou { module, entite | fonctionnalite | role | regle | enumeration }"></wf-input>
  <wf-input data-champ="operations" label="Opérations (JSON)" rows="14" value="${echapper(f.operations)}" placeholder='[{ "op": "ajouterAttribut", … , "pourquoi": "…" }]' hint="Chaque opération : op, ses paramètres, pourquoi (obligatoire), hypothese (facultatif)"></wf-input>
  <div class="studio-actions"><wf-button primary icon="arrow-right" data-action="preparer">Préparer la proposition</wf-button></div>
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
    <wf-state label="Après le changement" active>${e.apres}</wf-state>
    <wf-state label="Avant">${e.avant}</wf-state>
  </wf-states>`
      : `<p class="studio-petit">${e.nature === 'ajout' ? 'Nouvel écran :' : 'Écran retiré ; tel qu\'il était :'}</p>${e.apres ?? e.avant ?? ''}`;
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

  function matriceFonctionnalites(m) {
    const colonnes = ['Rôle', ...m.colonnes.map((c) => `${c.label}${c.marque === 'ajout' ? ' (nouvelle)' : c.marque === 'suppression' ? ' (retirée)' : ''}`)];
    const lignes = m.lignes.map((l) => `    ${caseRole(l, { renomme: true })} | ${l.cases.map((c) => (c.marque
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
    if (!v) return '';
    if (v.indisponible) return `<wf-alert variant="info" title="Vues métier indisponibles">${echapper(v.indisponible)}</wf-alert>`;
    const ecrans = v.ecrans ?? [];
    const droits = v.droits ?? [];
    if (!v.entites.length && !v.workflows.length && !ecrans.length && !droits.length) return '';
    return `<div class="studio-vues" data-vues-metier>
<wf-heading level="2" title="Ce que le changement donne" subtitle="Entités, cycles de vie, écrans et droits touchés, avant et après${v.sur ? ' (recalculés sur l\'état courant)' : ''}"></wf-heading>
${v.entites.map(ficheEntite).join('\n')}
${v.workflows.map(diagrammeWorkflow).join('\n')}
${v.workflows.length ? '<p class="studio-petit">Légende des diagrammes : <strong>+État</strong> nouveau, <strong>!État</strong> final, flèche épaisse = transition modifiée, flèche pointillée = transition ajoutée ; les états touchés sont mis en évidence.</p>' : ''}
${ecrans.map(carteEcran).join('\n')}
${ecrans.some((e) => e.composants.length) ? '<p class="studio-petit">Légende des écrans : rendus tels qu\'écrits, sans données (rangées fictives) ; pastilles numérotées <span class="studio-legende studio-marque-ajout">ajouté</span> <span class="studio-legende studio-marque-modification">modifié</span> <span class="studio-legende studio-marque-deplacement">déplacé</span> <span class="studio-legende studio-marque-suppression">retiré (version « Avant »)</span>.</p>' : ''}
${droits.map(carteDroits).join('\n')}
</div>`;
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

  function zoneConversation() {
    const c = etat.conversation;
    if (!c) return '<wf-empty title="Aucune conversation" icon="mail">Écrivez une demande : l\'assistant lit le projet, prépare une ou plusieurs propositions et vous les soumet. Rien n\'est écrit avant votre décision.</wf-empty>';
    const lignes = chronologie(c);
    const meta = [`moteur ${c.moteur}`, c.duree !== null && c.duree !== undefined ? `${c.duree} s` : null, `coût ${dollars(c.cout)}`, c.tours ? pluriel(c.tours, 'tour') : null, `sur le ${c.cible === 'brouillon' ? `brouillon ${c.brouillon}` : 'projet'}`].filter(Boolean).join(' · ');
    const propositions = c.propositions?.length
      ? `<wf-list icon="inbox" chevron>\n${c.propositions.map((id) => `  ${cellule(`Proposition ${id}`)}@#/propositions/${id} | ${cellule(etat.propositions.find((p) => p.id === id)?.demande ?? '')} | ${badgeStatut(etat.propositions.find((p) => p.id === id)?.statut ?? 'en attente')}`).join('\n')}\n</wf-list>`
      : `<p class="studio-petit">${c.statut === 'en cours' ? 'Pas encore de proposition.' : 'Aucune proposition préparée.'}</p>`;
    const questions = c.questions?.length
      ? `<wf-alert variant="info" title="L'assistant vous pose ${pluriel(c.questions.length, 'question')}"><ol class="studio-resumes">${c.questions.map((q) => `<li>${echapper(q.question)}${q.exemple ? ` <span class="studio-petit">(par exemple : ${echapper(q.exemple)})</span>` : ''}</li>`).join('')}</ol>${c.statut !== 'en cours' ? '<p class="studio-petit">Répondez dans une nouvelle demande en cochant « Suite de la conversation précédente ».</p>' : ''}</wf-alert>`
      : '';
    return `<wf-card title="${echapper(`Conversation ${c.id}`)}" subtitle="${echapper(c.demande)}">
  <div slot="actions"><wf-badge variant="${STATUTS_CONVERSATION[c.statut] ?? 'neutral'}">${echapper(c.statut)}</wf-badge></div>
  <p class="studio-petit">${echapper(meta)}${c.suite ? ` · suite de ${echapper(c.suite)}` : ''}</p>
  ${c.statut === 'en cours' && c.limites ? `<wf-progress value="${Math.min(100, Math.round((((Date.now() - Date.parse(c.debut)) / 1000) / c.limites.dureeMax) * 100))}" max="100" label="Temps écoulé sur ${c.limites.dureeMax} s"></wf-progress>` : ''}
  ${c.erreur ? `<wf-alert variant="${c.statut === 'arrêtée' ? 'warning' : 'error'}" title="${c.statut === 'arrêtée' ? 'Conversation arrêtée' : 'Le moteur a échoué'}">${echapper(c.erreur)}</wf-alert>` : ''}
  ${lignes.length ? `<wf-timeline>\n${lignes.join('\n')}\n</wf-timeline>` : '<p class="studio-petit">Le moteur démarre…</p>'}
  ${questions}
  ${c.reponse ? `<wf-alert variant="success" title="Réponse de l'assistant"><div class="studio-reponse">${texteRiche(c.reponse)}</div></wf-alert>` : ''}
  <wf-heading level="3" title="Propositions de cette conversation"></wf-heading>
  ${propositions}
</wf-card>`;
  }

  function vueAssistant() {
    const m = etat.moteur;
    const c = etat.conversation;
    const enCours = c?.statut === 'en cours';
    const indispo = m && !m.disponible;
    const cible = etat.projet.brouillon
      ? `Les propositions se préparent sur le brouillon ${etat.projet.brouillon.id} (« ${etat.projet.brouillon.nom} »).`
      : 'Les propositions se préparent sur le projet ; vous choisirez de les accepter dans un brouillon ou dans le projet.';
    return `<wf-heading title="Conversation avec l'assistant" subtitle="${echapper(m ? `Moteur : ${m.libelle ?? m.nom}${m.detail ? ` · ${m.detail}` : ''}` : 'Moteur : …')}"></wf-heading>
${indispo ? `<wf-alert variant="warning" title="Moteur « ${echapper(m.nom)} » indisponible">${echapper(m.raison ?? '')}. Relancez le studio avec --moteur (claude-code, api ou simule).</wf-alert>` : ''}
<wf-card title="Votre demande" subtitle="${echapper(cible)}">
  <wf-input data-conv="demande" label="Ce que vous voulez changer, en langage métier" rows="4" value="${echapper(etat.conv.demande)}" placeholder="Quand on rejette une réservation, on doit choisir un motif dans une liste…"></wf-input>
  ${c ? `<wf-checkbox data-conv="suite" label="Suite de la conversation précédente (réponse à ses questions, précision)"${etat.conv.suite ? ' checked' : ''}></wf-checkbox>` : ''}
  <div class="studio-actions">
    <wf-button primary icon="arrow-right" data-action="conv-envoyer"${enCours || indispo ? ' disabled' : ''}>Envoyer à l'assistant</wf-button>
    ${enCours ? '<wf-button danger icon="x" data-action="conv-arreter">Arrêter</wf-button>' : ''}
  </div>
  <p class="studio-petit">${m ? `Limites : ${m.limites.dureeMax} s et ${m.limites.coutMax} USD par conversation, une conversation à la fois. ` : ''}L'assistant ne peut ni accepter ses propositions, ni confirmer une hypothèse : c'est vous qui décidez.</p>
</wf-card>
<div data-zone-conversation>${zoneConversation()}</div>`;
  }

  // ---- Brouillon ----------------------------------------------------------------------------------

  /** Texte d'une ligne de wf-timeline (« Date | Titre | Détail ») : HTML échappé, « | » protégé, sur une ligne. */
  const texteEtape = (v) => echapper(String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim()).replace(/\|/g, '\\|');

  /** Étapes du brouillon, avec les retours en arrière, dans l'ordre chronologique. */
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
    evenements.sort((x, y) => String(x.date).localeCompare(String(y.date)));
    const actives = b.etapes.filter((e) => e.statut !== 'annulée').length;
    return `<wf-card title="${echapper(`Étapes du brouillon (${pluriel(actives, 'active')}${b.etapes.length > actives ? `, ${b.etapes.length - actives} annulée${b.etapes.length - actives > 1 ? 's' : ''}` : ''})`)}" subtitle="Chaque proposition acceptée dans le brouillon en est une étape. Revenir à une étape remet le brouillon exactement dans son état d'alors ; les étapes suivantes sont annulées et leurs propositions repassent en attente." data-etapes>
<wf-timeline>
${evenements.map((x) => `  ${x.ligne}`).join('\n')}
</wf-timeline>
${occupe ? '<p class="studio-petit">Une conversation de l\'assistant est en cours : attendez sa fin pour revenir en arrière.</p>' : ''}
</wf-card>`;
  }

  function vueBrouillon() {
    const b = etat.brouillon;
    if (!b) return '<wf-empty title="Chargement…" icon="clock"></wf-empty>';
    const historique = b.historique.length
      ? `<wf-card title="Brouillons précédents"><wf-table columns="Brouillon|Nom|Statut|Fermé le|Changements" empty="—">
${b.historique.map((h) => `  ${cellule(h.id)} | ${cellule(h.nom)} | <wf-badge variant="${h.statut === 'publié' ? 'success' : 'neutral'}">${echapper(h.statut)}</wf-badge> | ${cellule(date(h.ferme))} | ${cellule(`${h.changements?.length ?? 0}${h.motif ? ` · motif : ${h.motif}` : ''}`)}`).join('\n')}
</wf-table></wf-card>`
      : '';
    if (!b.ouvert) {
      return `<wf-heading title="Brouillon" subtitle="Une copie de travail du projet, pour essayer des changements avant de les publier"></wf-heading>
<wf-empty title="Aucun brouillon ouvert" icon="copy">Acceptez une proposition « dans un brouillon » : elle s'écrit dans une copie du projet, que vous essayez (aperçu, maquettes, scénarios) avant de la publier ou de l'abandonner.<wf-button slot="actions" icon="plus" data-action="brouillon-ouvrir">Ouvrir un brouillon vide</wf-button></wf-empty>
${historique}`;
    }
    const f = b.ouvert;
    const v = b.validation;
    const validation = v.erreurs
      ? `<wf-alert variant="error" title="Le brouillon a ${pluriel(v.erreurs, 'erreur')}">Il ne peut pas être publié tant qu'elles restent. <a href="#/anomalies">Voir les anomalies</a></wf-alert>`
      : `<wf-alert variant="success" title="Le brouillon est valide">${v.avertissements ? `${pluriel(v.avertissements, 'point')} d'attention. ` : ''}Il peut être publié.</wf-alert>`;
    const changements = b.changements.length
      ? `<ul class="studio-resumes">${b.changements.map((c) => `<li>${echapper(c.resume)}</li>`).join('')}</ul>`
      : '<p class="studio-petit">Aucun changement par rapport au projet.</p>';
    return `<wf-heading title="${echapper(`Brouillon ${f.id}`)}" subtitle="${echapper(f.nom)}"><wf-badge variant="info">ouvert le ${echapper(date(f.ouvert))}</wf-badge></wf-heading>
${validation}
<wf-card title="Essayer le brouillon" subtitle="L'aperçu, les maquettes et les scénarios portent sur le brouillon tant qu'il est ouvert.">
  <div class="studio-actions">
    <wf-button icon="play" data-action="essayer">Essayer l'application</wf-button>
    <wf-button ghost icon="image" data-action="maquettes">Voir les maquettes</wf-button>
    <wf-button ghost icon="check" href="#/besoin">Jouer les scénarios</wf-button>
  </div>
</wf-card>
<wf-card title="${echapper(`Changements par rapport au projet (${b.changements.length})`)}" subtitle="${echapper(f.propositions.length ? `Propositions acceptées dans ce brouillon : ${f.propositions.join(', ')}` : 'Aucune proposition acceptée pour l\'instant')}">
  ${changements}
</wf-card>
${carteEtapes(b)}
<wf-card title="Décider">
  <wf-input data-motif="brouillon" label="Motif (en cas d'abandon, facultatif)" value="${echapper(etat.motifs.brouillon ?? '')}"></wf-input>
  <div class="studio-actions">
    <wf-button primary icon="upload" data-action="brouillon-publier"${v.erreurs ? ' disabled' : ''}>Publier dans le projet</wf-button>
    <wf-button danger icon="trash" data-action="brouillon-abandonner">Abandonner le brouillon</wf-button>
  </div>
  <p class="studio-petit">Publier vérifie de nouveau le brouillon puis reporte ses changements dans le projet. Abandonner ne touche pas au projet. Dans les deux cas, le brouillon reste dans l'historique ci-dessous.</p>
</wf-card>
${historique}`;
  }

  // ---- Besoin et hypothèses -----------------------------------------------------------------------

  const VERDICTS = { couverte: 'success', 'en échec': 'error', 'non couverte': 'warning', 'non jouée': 'neutral' };
  const pastilleScenario = (s) => {
    const variante = !s.existe && s.existe !== undefined ? 'warning' : s.ok === true ? 'success' : s.ok === false ? 'error' : 'neutral';
    const etatTexte = s.existe === false ? 'introuvable' : s.ok === true ? 'vert' : s.ok === false ? 'rouge' : 'non joué';
    return `<wf-badge variant="${variante}">${echapper(s.label)}${s.holdout ? ' · tenu à l\'écart' : ''} : ${etatTexte}</wf-badge>`;
  };

  function vueBesoin() {
    const b = etat.besoin;
    if (!b) return '<wf-empty title="Chargement…" icon="clock"></wf-empty>';
    const j = b.joue;
    const actions = `<wf-button primary icon="play" data-action="scenarios-jouer">${j ? 'Rejouer' : 'Jouer'} tous les scénarios</wf-button>`;
    const jeu = j
      ? (j.valide && !j.erreurs.length
        ? `<wf-alert variant="${b.scenarios.some((s) => s.ok === false) ? 'warning' : 'success'}" title="Scénarios joués le ${echapper(date(j.date))}">${b.scenarios.filter((s) => s.ok === true).length} verts, ${b.scenarios.filter((s) => s.ok === false).length} rouges${b.scenarios.some((s) => s.ok === null) ? `, ${b.scenarios.filter((s) => s.ok === null).length} non joués` : ''}, sur le moteur de référence${etat.projet.brouillon ? ` (brouillon ${echapper(etat.projet.brouillon.id)})` : ''}.</wf-alert>`
        : `<wf-alert variant="error" title="Les scénarios n'ont pas pu être joués">${echapper(j.erreurs.join(' ; '))}</wf-alert>`)
      : '<wf-alert variant="info" title="Scénarios non joués">Jouez-les pour voir quelles exigences sont couvertes. Les résultats restent valables tant que le modèle ne change pas.</wf-alert>';
    const scenarios = `<wf-card title="${echapper(`Scénarios (${b.scenarios.length})`)}" subtitle="Y compris ceux tenus à l'écart de l'assistant">
  <wf-table columns="Scénario|Fonctionnalité|Résultat|Action" empty="Aucun scénario">
${b.scenarios.map((s) => `    ${cellule(s.label)} <span class="studio-petit">${cellule(s.id)}${s.holdout ? ' · tenu à l\'écart' : ''}</span> | ${cellule(s.fonctionnalite)} | ${s.ok === true ? '<wf-badge variant="success">vert</wf-badge>' : s.ok === false ? `<wf-badge variant="error">rouge</wf-badge> <span class="studio-petit">${cellule([s.etape !== undefined ? `étape ${s.etape + 1}` : '', s.erreur ?? '', ...(s.ecarts ?? [])].filter(Boolean).join(' ; '))}</span>` : '—'} | <wf-button ghost icon="play" data-action="scenario-jouer" data-scenario="${echapper(s.id)}">Jouer</wf-button>`).join('\n')}
  </wf-table>
</wf-card>`;
    if (!b.present) {
      return `<wf-heading title="Besoin et hypothèses" subtitle="Ce projet ne décrit pas encore son besoin (requirements.json)">${actions}</wf-heading>
<wf-alert variant="info" title="Pas de besoin décrit">L'assistant peut le rédiger lors du cadrage : exigences, éléments qui les réalisent, scénarios qui les vérifient, hypothèses à confirmer.</wf-alert>
${jeu}
${scenarios}`;
    }
    const k = b.compteurs;
    const exigences = b.exigences.map((e) => `<wf-card title="${echapper(`${e.id} · ${e.texte}`)}">
  <div slot="actions"><wf-badge variant="${VERDICTS[e.verdict] ?? 'neutral'}">${echapper(e.verdict)}</wf-badge></div>
  ${e.note ? `<p class="studio-petit">${echapper(e.note)}</p>` : ''}
  ${e.elements.length ? `<p class="studio-petit">Réalisée par : ${echapper(e.elements.map((x) => x.libelle).join(' · '))}</p>` : ''}
  <div class="studio-badges">${e.scenarios.length ? e.scenarios.map(pastilleScenario).join(' ') : '<wf-badge variant="warning">aucun scénario ne la vérifie</wf-badge>'}</div>
</wf-card>`).join('\n');
    const hypotheses = b.hypotheses.length ? b.hypotheses.map((h) => `<wf-card title="${echapper(`${h.id} · ${h.texte}`)}" subtitle="${echapper([h.origine && `origine : ${h.origine}`, h.exigences.length && `exigences : ${h.exigences.join(', ')}`].filter(Boolean).join(' · '))}">
  <div slot="actions"><wf-badge variant="${h.confirmee ? 'success' : h.rejetee ? 'neutral' : 'warning'}">${echapper(h.statut)}</wf-badge></div>
  ${h.rejetee && h.motif ? `<p class="studio-petit">Motif du rejet : ${echapper(h.motif)}</p>` : ''}
  ${h.scenarios.length ? `<div class="studio-badges">${h.scenarios.map(pastilleScenario).join(' ')}</div>` : ''}
  ${h.confirmee ? '' : h.rejetee ? `<div class="studio-actions">
    <wf-button icon="check" data-action="hypothese-confirmer" data-hypothese="${echapper(h.id)}">Confirmer malgré tout</wf-button>
  </div>` : `<wf-input data-motif="${echapper(h.id)}" label="Motif ou précision (facultatif)" value="${echapper(etat.motifs[h.id] ?? '')}"></wf-input>
  <div class="studio-actions">
    <wf-button primary icon="check" data-action="hypothese-confirmer" data-hypothese="${echapper(h.id)}">Confirmer</wf-button>
    <wf-button danger icon="x" data-action="hypothese-rejeter" data-hypothese="${echapper(h.id)}">Rejeter</wf-button>
  </div>`}
</wf-card>`).join('\n') : '<p class="studio-petit">Aucune hypothèse.</p>';
    return `<wf-heading title="Besoin et hypothèses" subtitle="Ce que l'application doit faire, ce qui le vérifie, ce qui reste supposé">${actions}</wf-heading>
<wf-card title="Énoncé du besoin"><p>${echapper(b.enonce ?? '')}</p></wf-card>
<div class="studio-grille">
  <wf-kpi icon="check" label="Exigences couvertes" value="${k.couvertes}/${k.exigences}"></wf-kpi>
  <wf-kpi icon="warning" label="En échec" value="${k.enEchec}"></wf-kpi>
  <wf-kpi icon="info" label="Non couvertes" value="${k.nonCouvertes}"></wf-kpi>
  <wf-kpi icon="star" label="Hypothèses à confirmer" value="${k.aConfirmer}/${k.hypotheses}"></wf-kpi>
</div>
${jeu}
<wf-tabs>
  <wf-tab label="${echapper(`Exigences (${k.exigences})`)}"${etat.ongletBesoin === 'hypotheses' ? '' : ' active'}>${exigences}</wf-tab>
  <wf-tab label="${echapper(`Hypothèses (${k.hypotheses})`)}"${etat.ongletBesoin === 'hypotheses' ? ' active' : ''}>${hypotheses}<wf-note author="Studio">Confirmer ou rejeter une hypothèse est une décision de l'analyste, tracée comme une proposition d'origine « analyste ». Une hypothèse rejetée est retirée du besoin ; modifiez ensuite le modèle si besoin (demande à l'assistant).</wf-note></wf-tab>
  <wf-tab label="${echapper(`Scénarios (${b.scenarios.length})`)}">${scenarios}</wf-tab>
</wf-tabs>`;
  }

  // ---- Dessin et actions --------------------------------------------------------------------------

  function dessiner() {
    if (!etat.projet) return;
    const r = route();
    const vue = { accueil: vueAccueil, anomalies: vueAnomalies, propositions: vuePropositions, revue: vueRevue, nouvelle: vueNouvelle, assistant: vueAssistant, brouillon: vueBrouillon, besoin: vueBesoin }[r.vue];
    etat.aRedessiner = false;
    racine.innerHTML = gabarit(r, vue());
    document.title = `Studio defar · ${etat.projet.app.label ?? ''}`;
    demarrerHorloge();
  }

  /** Lignes cochées d'office : celles qui ne portent aucun signalement. */
  const selectionParDefaut = (p) => new Set(p.statut === 'en attente' ? p.lignes.filter((l) => !l.signalements.length).map((l) => l.indice) : []);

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
    if (r.vue === 'revue') {
      try { proposition = await appeler('GET', `/api/propositions/${r.id}`); } catch { proposition = null; }
      // Les vues métier ne changent qu'avec la proposition ou l'état sur lequel elle s'applique.
      const memes = siChange && etat.vues && JSON.stringify(proposition) === JSON.stringify(etat.proposition) && JSON.stringify(projet) === JSON.stringify(etat.projet);
      vues = memes ? etat.vues : (proposition ? await appeler('GET', `/api/propositions/${r.id}/vues`).catch(() => null) : null);
    }
    if (r.vue === 'assistant' && !etat.moteur) etat.moteur = await appeler('GET', '/api/moteur').catch(() => null);
    const brouillon = r.vue === 'brouillon' ? await appeler('GET', '/api/brouillon') : etat.brouillon;
    const besoin = r.vue === 'besoin' ? await appeler('GET', '/api/besoin') : etat.besoin;
    const c = conversation.conversation;
    const signature = JSON.stringify([r, projet, propositions, c && { ...c, evenements: undefined, cout: undefined }, proposition, vues, brouillon, besoin]);
    const avant = etat.proposition?.id;
    Object.assign(etat, { projet, propositions, conversation: c, proposition, vues, brouillon, besoin });
    if (proposition && avant !== proposition.id) etat.selection = selectionParDefaut(proposition);
    if (siChange && signature === etat.signature) { majConversation(); return; }
    etat.signature = signature;
    if (!garderMessage) etat.message = null;
    if (siChange && saisieEnCours()) { etat.aRedessiner = true; return; }
    dessiner();
  }

  async function agir(action, element) {
    if (etat.occupe) return;
    etat.occupe = true;
    try {
      const p = etat.proposition;
      if (action === 'conv-envoyer') {
        const demande = etat.conv.demande.trim();
        if (!demande) throw new Error('écrivez d\'abord votre demande');
        const r = await appeler('POST', '/api/conversation', { demande, suite: etat.conv.suite });
        etat.conversation = r.conversation;
        etat.conv = { demande: '', suite: false };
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
      if (action === 'hypothese-confirmer' || action === 'hypothese-rejeter') {
        const id = element.dataset.hypothese;
        const verbe = action === 'hypothese-confirmer' ? 'confirmer' : 'rejeter';
        const r = await appeler('POST', `/api/hypotheses/${encodeURIComponent(id)}/${verbe}`, { motif: etat.motifs[id] ?? '' });
        delete etat.motifs[id];
        etat.ongletBesoin = 'hypotheses'; // la page se redessine sur l'onglet où l'analyste décidait
        etat.message = { variant: 'success', titre: `Hypothèse ${id} ${verbe === 'confirmer' ? 'confirmée' : 'rejetée'}`, texte: `Décision tracée (proposition ${r.proposition}, origine analyste).${verbe === 'rejeter' ? ' Elle est retirée du besoin.' : ''}`, liens: [{ libelle: `Voir la proposition ${r.proposition}`, href: `#/propositions/${r.proposition}`, interne: true }] };
        await charger({ garderMessage: true });
        return;
      }
      if (action === 'tout') { etat.selection = new Set(p.lignes.map((l) => l.indice)); dessiner(); return; }
      if (action === 'rien') { etat.selection = new Set(); dessiner(); return; }
      if (action === 'exemple') { exemple(); dessiner(); return; }
      if (action === 'accepter' || action === 'accepter-brouillon') {
        const indices = [...etat.selection].sort((a, b) => a - b);
        const r = await appeler('POST', `/api/propositions/${p.id}/accepter`, { indices, brouillon: action === 'accepter-brouillon' });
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
      if (['accepter', 'accepter-brouillon', 'refuser', 'brouillon-revenir', 'brouillon-publier', 'brouillon-abandonner', 'hypothese-confirmer', 'hypothese-rejeter'].includes(action)) await charger({ garderMessage: true }).catch(() => dessiner());
      else dessiner();
    } finally {
      etat.occupe = false;
    }
  }

  document.addEventListener('click', (ev) => {
    const cible = ev.target.closest('[data-action]');
    if (!cible || cible.hasAttribute('disabled')) return;
    ev.preventDefault();
    agir(cible.dataset.action, cible);
  });
  document.addEventListener('change', (ev) => {
    const conv = ev.target.closest('wf-checkbox[data-conv]');
    if (conv) { etat.conv.suite = Boolean(ev.target.checked); return; }
    const hote = ev.target.closest('wf-checkbox[data-indice]');
    if (!hote) return;
    const i = Number(hote.dataset.indice);
    if (ev.target.checked) etat.selection.add(i); else etat.selection.delete(i);
    majSelection();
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
    ecouter('bonjour', (d) => {
      const reprise = liaison.ouvertUneFois;
      liaison.ouvertUneFois = true;
      liaison.essais = 0;
      if (d.battement) liaison.battement = d.battement;
      arreterRepli();
      marquerFlux('ouvert');
      surveillerSilence();
      if (reprise) actualiser(0); // rattrape ce qui a changé pendant la coupure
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
