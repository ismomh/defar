// Pages « Nouveau projet » et « Importer dans … » du Studio Web : dépôt d'un projet exporté. Le fichier est d'abord
// contrôlé (…/controler), sans rien créer ; il n'est importé (…/importer) qu'avec l'accord de la personne, et il est
// alors contrôlé de nouveau. Tout texte venu du fichier est écrit comme du texte.
(() => {
  const form = document.querySelector('form[data-importer]');
  if (!form) return;
  const neuf = Boolean(form.querySelector('[name="nom"]'));
  const base = form.dataset.importer;
  const zone = form.querySelector('.import');
  const depot = zone.querySelector('[data-depot]');
  const entree = depot.querySelector('input');
  const resultat = zone.querySelector('[data-resultat]');
  const differences = form.querySelector('[data-differences]');
  const bouton = form.querySelector('[type="submit"]');
  const max = Number(zone.dataset.taille);
  let fichier = null; // le fichier accepté
  let nomPropose = null; // tiré du fichier : il s'en va avec lui, sauf si la personne l'a changé
  for (const x of form.querySelectorAll('[data-avec-script]')) x.hidden = false;

  const el = (nom, { classe, texte, ...attributs } = {}, ...enfants) => {
    const e = document.createElement(nom);
    if (classe) e.className = classe;
    if (texte !== undefined) e.textContent = texte;
    for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v);
    e.append(...enfants.filter(Boolean));
    return e;
  };
  const pluriel = (n, un, plusieurs) => (n === 0 ? null : n === 1 ? `un ${un}` : `${n} ${plusieurs}`);
  const jour = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const puces = (textes) => el('ul', { classe: 'puces' }, ...textes.map((t) => el('li', {}, el('span', { texte: t }))));

  const importe = () => !neuf || form.elements.depart.value === 'importe';
  const majBouton = () => {
    if (neuf) bouton.disabled = importe() && !fichier; else bouton.hidden = !fichier;
  };
  function montrer(...contenu) {
    depot.hidden = contenu.length > 0;
    resultat.replaceChildren(...contenu);
    resultat.querySelector('h3')?.focus({ preventScroll: true });
    if (differences) differences.hidden = true;
    majBouton();
  }
  function oublierNom() { if (nomPropose !== null && form.elements.nom.value === nomPropose) form.elements.nom.value = ''; nomPropose = null; }
  function recommencer() { fichier = null; oublierNom(); entree.value = ''; montrer(); depot.querySelector('[data-choisir]').focus(); }
  const boutonAutre = (texte, classe = 'b') => { const b = el('button', { type: 'button', classe, texte }); b.addEventListener('click', recommencer); return b; };

  const REFUS = {
    'pas-un-projet': () => ['Ce n\'est pas un projet exporté', 'Le fichier ne contient pas de projet du studio.', null, 'Dans le projet d\'origine, ouvrez « Versions publiées », choisissez une version, puis « Exporter ».'],
    'contient-du-code': (d) => ['Le fichier contient du code', 'Des parties de ce projet ont été écrites par un développeur. Ce code s\'exécuterait dans le studio : il n\'entre pas par un import.', d, 'L\'administrateur du studio peut installer ce projet pour vous, après l\'avoir vérifié.'],
    'module-absent': (d) => [d.length > 1 ? 'Des modules manquent dans ce studio' : 'Un module manque dans ce studio', `Le projet s'appuie sur ${d.length > 1 ? 'des modules partagés' : 'un module partagé'} que ce studio n'a pas :`, d, `Demandez à l'administrateur de ${d.length > 1 ? 'les' : 'l\''}${d.length > 1 ? ' ' : ''}ajouter, puis importez de nouveau le même fichier.`],
    'archive-refusee': (d, erreur) => ['Ce fichier ne peut pas être importé', erreur, d, 'Exportez de nouveau le projet depuis « Versions publiées », sans modifier le fichier obtenu.'],
    taille: (d, erreur) => ['Le fichier est trop gros', erreur, null, 'Retirez des fichiers joints dans le projet d\'origine puis exportez-le de nouveau, ou demandez à l\'administrateur de relever la limite.'],
    'session-terminee': () => ['Votre session a expiré', 'Rechargez la page pour vous reconnecter, puis choisissez de nouveau le fichier.', null, null],
    autre: (d, erreur) => ['L\'import n\'a pas abouti', erreur, d, null],
  };
  function refuser(nom, code, erreur, details = []) {
    fichier = null;
    oublierNom();
    const phrase = erreur ? `${erreur[0].toUpperCase()}${erreur.slice(1)}.` : '';
    const [titre, texte, liste, suite] = (REFUS[code] ?? REFUS.autre)(details, phrase);
    montrer(el('div', { classe: 'boite resultat', role: 'alert' },
      el('div', {}, el('p', { classe: 'cap', texte: nom }), el('h3', { classe: 'faute', texte: titre, tabindex: '-1' })),
      el('p', { texte }), liste?.length ? puces(liste) : null,
      el('div', {}, suite ? el('p', { classe: 'det', texte: suite }) : null, el('p', { classe: 'det', texte: zone.dataset.intact })),
      boutonAutre('Choisir un autre fichier')));
  }

  function accepter(f, { contenu: c, anomalies, changements }) {
    const compte = [pluriel(c.entites, 'objet géré', 'objets gérés'), pluriel(c.cycles, 'cycle de vie', 'cycles de vie'), pluriel(c.ecrans, 'écran', 'écrans'), pluriel(c.roles, 'rôle', 'rôles')].filter(Boolean).join(', ');
    const faits = [
      ['Projet', c.libelle],
      ['Version', c.version ? `du ${jour(c.version.date)}, « ${c.version.phrase} »` : 'non indiquée dans le fichier'],
      ['Contenu', compte || 'aucun objet géré pour l\'instant'],
      c.partages.length ? ['Modules utilisés', `${c.partages.join(', ')} : présent${c.partages.length > 1 ? 's' : ''} dans ce studio`] : null,
      anomalies ? ['À corriger', `${anomalies} erreur${anomalies > 1 ? 's' : ''} du modèle, que le studio vous montrera`] : null,
      ['Absent', 'brouillon, conversations et membres : ils ne s\'exportent pas'],
    ].filter(Boolean);
    const identique = changements?.length === 0;
    fichier = identique ? null : f;
    montrer(el('div', { classe: 'boite resultat' },
      el('div', { classe: 'resultat-tete' }, el('div', {}, el('p', { classe: 'cap', texte: f.name }), el('h3', { texte: identique ? 'Le projet a déjà ce contenu' : 'Ce fichier peut être importé', tabindex: '-1' })), boutonAutre('Changer de fichier', 'b est-nu')),
      el('dl', {}, ...faits.flatMap(([nom, val]) => [el('dt', { texte: nom }), el('dd', { texte: val })]))));
    if (changements && !identique) { differences.querySelector('ul').replaceWith(puces(changements.map((x) => x.resume))); differences.hidden = false; }
    if (neuf && !form.elements.nom.value.trim()) form.elements.nom.value = nomPropose = c.libelle.slice(0, 80);
  }

  const attente = (nom, texte) => el('div', { classe: 'boite resultat', role: 'status', 'aria-busy': 'true' }, el('div', {}, el('p', { classe: 'fort', texte: nom }), el('p', { classe: 'det', texte })), el('span', { classe: 'os est-accent', 'aria-hidden': 'true' }));
  /** Envoie le fichier ; rend le corps de la réponse, ou null après avoir dit le refus. */
  async function envoyer(f, adresse) {
    let r = null;
    let corps = {};
    try {
      r = await fetch(adresse, { method: 'POST', body: f, headers: { 'content-type': 'application/zip', 'x-defar-jeton': '' } });
      corps = await r.json();
    } catch { /* dit plus bas */ }
    if (r?.ok) return corps;
    refuser(f.name, r?.status === 413 ? 'taille' : corps.code, corps.erreur ?? 'le studio n\'a pas répondu : réessayez dans quelques instants', corps.details);
    return null;
  }
  async function choisir(f) {
    if (!f || resultat.querySelector('[aria-busy]')) return;
    if (f.size > max * 1024 * 1024) { refuser(f.name, 'taille', `il fait ${Math.ceil(f.size / 1024 / 1024)} Mo ; le studio accepte ${max} Mo au plus`); return; }
    montrer(attente(f.name, 'Contrôle du fichier en cours. Rien n\'est encore créé.'));
    const corps = await envoyer(f, `${base}/controler`);
    if (corps) accepter(f, corps);
  }

  depot.querySelector('[data-choisir]').addEventListener('click', () => entree.click());
  entree.addEventListener('change', () => choisir(entree.files[0]));
  // Lâché à côté de la zone, un fichier ne doit pas remplacer la page.
  for (const type of ['dragover', 'drop']) document.addEventListener(type, (ev) => ev.preventDefault());
  depot.addEventListener('dragover', () => depot.classList.add('est-survole'));
  for (const type of ['dragleave', 'drop']) depot.addEventListener(type, () => depot.classList.remove('est-survole'));
  depot.addEventListener('drop', (ev) => choisir(ev.dataTransfer.files[0]));
  form.addEventListener('change', majBouton);
  majBouton();

  form.addEventListener('submit', async (ev) => {
    if (!importe()) return;
    ev.preventDefault();
    if (!fichier || bouton.disabled) return;
    const nom = form.elements.nom;
    if (neuf && !nom.value.trim()) {
      const aide = document.getElementById('aide-nom');
      aide.className = 'faute';
      aide.textContent = 'Donnez un nom au projet pour continuer.';
      nom.setAttribute('aria-invalid', 'true');
      nom.focus();
      return;
    }
    const f = fichier;
    bouton.disabled = true;
    const corps = await envoyer(f, `${base}/importer${neuf ? `?libelle=${encodeURIComponent(nom.value.trim())}` : ''}`);
    if (corps) location.assign(neuf ? `/p/${corps.id}/` : `/p/${base.split('/').at(-1)}/#/brouillon`);
    else if (!neuf) bouton.disabled = false;
  });
})();
