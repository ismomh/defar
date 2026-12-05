// Studio defar : vues dessinées avec les composants wf à partir de l'API du studio (src/studio/serveur.js).
// JavaScript sans dépendance ni construction. Navigation par l'ancre (#/, #/anomalies, #/propositions,
// #/propositions/p3, #/nouvelle). Tout texte venu du projet passe par echapper() (contenu HTML) ou
// cellule() (cellule d'un wf-table, dont « | », « @ » et « * » structurent la syntaxe).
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
      throw e;
    }
    return donnees;
  }

  const route = () => {
    const h = location.hash.replace(/^#/, '') || '/';
    const m = /^\/propositions\/(p\d+)$/.exec(h);
    if (m) return { vue: 'revue', id: m[1] };
    return { vue: { '/': 'accueil', '/anomalies': 'anomalies', '/propositions': 'propositions', '/nouvelle': 'nouvelle' }[h] ?? 'accueil' };
  };

  // ---- Gabarit ------------------------------------------------------------------------------------

  function gabarit(r, contenu) {
    const p = etat.projet;
    const enAttente = etat.propositions.filter((x) => x.statut === 'en attente');
    const actif = r.vue === 'revue' ? `Proposition ${r.id}` : { accueil: 'Tableau de bord', anomalies: 'Anomalies', propositions: 'Toutes les propositions', nouvelle: 'Saisir une proposition' }[r.vue];
    const items = [
      '# Projet', '[home]Tableau de bord@#/', `[warning]Anomalies@#/anomalies`,
      '# Propositions', '[inbox]Toutes les propositions@#/propositions', '[plus]Saisir une proposition@#/nouvelle',
      ...(enAttente.length ? ['# En attente', ...enAttente.map((x) => `[edit]Proposition ${x.id}@#/propositions/${x.id}`)] : []),
      ...(r.vue === 'revue' && !enAttente.some((x) => x.id === r.id) ? ['# Consultée', `[eye]Proposition ${r.id}@#/propositions/${r.id}`] : []),
    ].map((x) => x.replace(/\|/g, '\\|'));
    const erreurs = p?.validation.erreurs ?? 0;
    return `<wf-layout full-header height="760">
  <wf-nav slot="header" brand="defar · ${echapper(p?.app.label ?? 'studio')}" icon="folder">
    <wf-badge variant="${erreurs ? 'error' : 'success'}">${erreurs ? pluriel(erreurs, 'erreur') : 'Projet valide'}</wf-badge>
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
    const liens = (m.liens ?? []).map((l) => `<wf-button ghost icon="arrow-right" href="${echapper(l.href)}" target="_blank">${echapper(l.libelle)}</wf-button>`).join(' ');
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
    return `<wf-button primary icon="check" data-action="accepter"${n ? '' : ' disabled'}>Accepter la sélection (${n}/${etat.proposition.lignes.length})</wf-button>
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
      decision = `<wf-alert variant="success" title="Acceptée le ${echapper(date(d.date))}">${pluriel(d.acceptees ?? 0, 'ligne acceptée', 'lignes acceptées')}, ${pluriel(d.rejetees ?? 0, 'ligne rejetée', 'lignes rejetées')}${d.ecrits?.length ? ` · fichiers écrits : ${echapper(d.ecrits.join(', '))}` : ''}${d.supprimes?.length ? ` · fichiers supprimés : ${echapper(d.supprimes.join(', '))}` : ''}${d.valide === false ? ' · le projet a des erreurs après acceptation' : ''}.
  <div class="studio-actions"><wf-button icon="play" data-action="essayer">Essayer l'application</wf-button><wf-button ghost icon="image" data-action="maquettes">Voir les maquettes</wf-button></div></wf-alert>`;
    } else if (p.statut === 'refusée') decision = `<wf-alert variant="info" title="Refusée le ${echapper(date(p.decision?.date))}">Rien n'a été écrit dans le projet.</wf-alert>`;
    else if (p.statut === 'périmée') decision = '<wf-alert variant="warning" title="Proposition périmée">Le projet a changé depuis cette proposition : elle ne peut plus être acceptée. Demandez-en une nouvelle à l\'assistant.</wf-alert>';

    const actions = modifiable ? `<div class="studio-actions" data-actions-revue>${boutonsRevue()}</div>` : '';
    return `<wf-heading title="Proposition ${echapper(p.id)}" subtitle="${echapper(p.demande ? `Demande : ${p.demande}` : 'Demande non précisée')}">${badgeStatut(p.statut)}</wf-heading>
<p class="studio-petit">Origine : ${echapper(p.source ?? '—')} · ${echapper(date(p.date))} · Périmètre déclaré : ${echapper(perimetreTexte(p.perimetre))}</p>
${decision}
${modifiable ? alertes.join('\n') : ''}
${actions}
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

  // ---- Dessin et actions --------------------------------------------------------------------------

  function dessiner() {
    if (!etat.projet) return;
    const r = route();
    const vue = { accueil: vueAccueil, anomalies: vueAnomalies, propositions: vuePropositions, revue: vueRevue, nouvelle: vueNouvelle }[r.vue];
    racine.innerHTML = gabarit(r, vue());
    document.title = `Studio defar · ${etat.projet.app.label ?? ''}`;
  }

  /** Lignes cochées d'office : celles qui ne portent aucun signalement. */
  const selectionParDefaut = (p) => new Set(p.statut === 'en attente' ? p.lignes.filter((l) => !l.signalements.length).map((l) => l.indice) : []);

  async function charger({ garderMessage = false } = {}) {
    const r = route();
    const [projet, propositions] = await Promise.all([appeler('GET', '/api/projet'), appeler('GET', '/api/propositions')]);
    etat.projet = projet;
    etat.propositions = propositions;
    if (r.vue === 'revue') {
      const avant = etat.proposition?.id;
      try { etat.proposition = await appeler('GET', `/api/propositions/${r.id}`); } catch { etat.proposition = null; }
      if (etat.proposition && avant !== etat.proposition.id) etat.selection = selectionParDefaut(etat.proposition);
    } else etat.proposition = null;
    if (!garderMessage) etat.message = null;
    dessiner();
  }

  async function agir(action) {
    if (etat.occupe) return;
    etat.occupe = true;
    try {
      const p = etat.proposition;
      if (action === 'tout') { etat.selection = new Set(p.lignes.map((l) => l.indice)); dessiner(); return; }
      if (action === 'rien') { etat.selection = new Set(); dessiner(); return; }
      if (action === 'exemple') { exemple(); dessiner(); return; }
      if (action === 'accepter') {
        const indices = [...etat.selection].sort((a, b) => a - b);
        const r = await appeler('POST', `/api/propositions/${p.id}/accepter`, { indices });
        etat.proposition = r.proposition;
        etat.message = {
          variant: r.valide ? 'success' : 'warning',
          titre: `${pluriel(r.acceptees, 'ligne écrite', 'lignes écrites')} dans le projet`,
          texte: `${pluriel(r.rejetees, 'ligne rejetée', 'lignes rejetées')}. ${r.valide ? 'Le projet est valide.' : `Le projet a ${pluriel(r.erreurs.length, 'erreur')} : voyez les anomalies.`}`,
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
        etat.message = { variant: 'success', titre: `Aperçu de « ${r.application} » démarré`, texte: `${r.interface ? '' : 'API seule (aucune interface construite dans clients/web/dist). '}En dehors du studio : ${r.commande}`, liens: [{ libelle: 'Ouvrir l\'aperçu', href: r.url }] };
        dessiner();
      }
    } catch (e) {
      etat.message = { variant: 'error', titre: 'Action impossible', texte: `${e.message}${e.indice !== undefined && e.indice !== null ? ` (opération ${e.indice + 1})` : ''}` };
      // Une décision refusée (proposition périmée, déjà décidée ailleurs) : on montre l'état réel.
      if (action === 'accepter' || action === 'refuser') await charger({ garderMessage: true }).catch(() => dessiner());
      else dessiner();
    } finally {
      etat.occupe = false;
    }
  }

  document.addEventListener('click', (ev) => {
    const cible = ev.target.closest('[data-action]');
    if (!cible || cible.hasAttribute('disabled')) return;
    ev.preventDefault();
    agir(cible.dataset.action);
  });
  document.addEventListener('change', (ev) => {
    const hote = ev.target.closest('wf-checkbox[data-indice]');
    if (!hote) return;
    const i = Number(hote.dataset.indice);
    if (ev.target.checked) etat.selection.add(i); else etat.selection.delete(i);
    majSelection();
  });
  document.addEventListener('input', (ev) => {
    const hote = ev.target.closest('[data-champ]');
    if (hote) etat.formulaire[hote.dataset.champ] = ev.target.value;
  });
  window.addEventListener('hashchange', () => {
    const garderMessage = etat.garderMessage;
    etat.garderMessage = false;
    charger({ garderMessage }).catch(afficherErreur);
  });

  function afficherErreur(e) {
    racine.innerHTML = `<wf-alert variant="error" title="Studio indisponible">${echapper(e.message)}</wf-alert>`;
  }
  charger().catch(afficherErreur);
})();
