// Pages du Studio Web hors d'un projet : ce que seul le navigateur connaît. Sans ce script, elles marchent quand même.
// - L'ancre de la page demandée (#/modele/…) n'est jamais envoyée au serveur : elle est ajoutée à la suite du formulaire.
// - La page du studio laisse dans l'onglet où l'on était (clients/studio/src/cadre/seance.ts) : la page le redit.
// - « Mes projets » : la recherche, les filtres et les heures ; se déconnecter oublie où l'on était.
// - Trop d'essais : l'heure du prochain essai, à l'heure de la personne, et les champs rendus à cette heure.
(() => {
  // Le projet s'ouvre : redemandé une fois cette page dessinée ; le navigateur la garde jusqu'à la réponse, et l'ancre avec.
  if (document.querySelector('[data-ouverture]')) { requestAnimationFrame(() => setTimeout(() => location.reload(), 0)); return; }
  for (const t of document.querySelectorAll('time[datetime]')) {
    const d = new Date(t.dateTime);
    const h = `${String(d.getHours()).padStart(2, '0')} h ${String(d.getMinutes()).padStart(2, '0')}`;
    const jours = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
    const date = d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    if (t.hasAttribute('data-quand')) t.textContent = `${jours === 0 ? 'aujourd\'hui' : jours === 1 ? 'hier' : date} à ${h}`;
    else if (t.hasAttribute('data-date')) t.textContent = `${date} à ${h}`;
    else t.textContent = `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const menu = document.querySelector('.compte');
  if (menu) {
    document.addEventListener('click', (ev) => { if (!menu.contains(ev.target)) menu.open = false; });
    menu.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
    const theme = menu.querySelector('[data-theme]');
    if (window.defarTheme) {
      const nommer = () => { theme.textContent = `Passer au thème ${window.defarTheme.sombre() ? 'clair' : 'sombre'}`; };
      nommer();
      theme.hidden = false;
      theme.addEventListener('click', () => { window.defarTheme.basculer(); nommer(); });
    }
    menu.querySelector('form').addEventListener('submit', () => { try { sessionStorage.removeItem('defar-ou'); } catch { /* stockage refusé */ } });
  }
  const liste = document.querySelector('[data-liste]');
  if (liste) {
    const cle = (texte) => texte.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const champ = document.getElementById('recherche-projet');
    const boutons = [...liste.querySelectorAll('[data-filtre]')];
    let filtre = 'tous';
    // Chaque projet est écrit deux fois, dans le tableau et dans les cartes du téléphone : une seule des deux se voit.
    const filtrer = () => {
      const cherche = cle(champ.value);
      for (const x of liste.querySelectorAll('[data-projet]')) x.hidden = !x.dataset.projet.includes(cherche) || (filtre !== 'tous' && !x.hasAttribute(`data-${filtre}`));
      const lignes = [...liste.querySelectorAll('tbody [data-projet]')];
      const n = lignes.filter((x) => !x.hidden).length;
      document.getElementById('titre-liste').textContent = n === lignes.length ? `${n} projets` : `${n} projet${n > 1 ? 's' : ''} sur ${lignes.length}`;
      liste.querySelector('[data-rien]').hidden = n > 0;
      for (const x of liste.querySelectorAll('.tab, .cartes')) x.hidden = n === 0;
      for (const b of boutons) b.setAttribute('aria-pressed', String(b.dataset.filtre === filtre));
    };
    champ.addEventListener('input', filtrer);
    for (const b of boutons) b.addEventListener('click', () => { filtre = b.dataset.filtre; filtrer(); });
    liste.querySelector('[data-tout]').addEventListener('click', () => { filtre = 'tous'; champ.value = ''; filtrer(); champ.focus(); });
    for (const x of liste.querySelectorAll('.seg, .cherche')) x.hidden = false;
    if (champ.value) filtrer();
  }

  const suite = document.querySelector('input[name="suite"]');
  if (suite && suite.value !== '/') {
    if (location.hash.startsWith('#/') && !suite.value.includes('#')) suite.value += location.hash;
    const organisation = document.querySelector('[data-organisation]');
    if (organisation) organisation.href = `/connexion/organisation?suite=${encodeURIComponent(suite.value)}`;
    let garde = null;
    try { garde = JSON.parse(sessionStorage.getItem('defar-ou')); } catch { /* rien de gardé */ }
    if (garde && garde.projet === suite.value.split('#')[0]) {
      const detail = document.querySelector('[data-detail]');
      if (detail && garde.ou) detail.textContent = `Après la connexion, vous reviendrez à ${garde.ou}.`;
      const identifiant = document.getElementById('identifiant');
      if (document.querySelector('input[name="expiree"]') && identifiant && !identifiant.value && garde.identifiant) {
        identifiant.value = garde.identifiant;
        document.getElementById('motDePasse').focus();
      }
    }
  }

  const bloque = document.querySelector('form[data-attente]');
  if (!bloque) return;
  const note = document.getElementById('erreur');
  const fin = Date.now() + Number(bloque.dataset.attente) * 1000;
  // Arrondie à la minute suivante : à l'heure dite, l'essai est bien permis.
  const heure = new Date(Math.ceil(fin / 60000) * 60000);
  const quand = `${heure.getHours()} h ${String(heure.getMinutes()).padStart(2, '0')}`;
  const minutes = () => Math.max(1, Math.ceil((fin - Date.now()) / 60000));
  const dire = () => { const n = minutes(); note.textContent = `Trop d'essais. Vous pourrez réessayer à ${quand}, dans ${n} minute${n > 1 ? 's' : ''}.`; };
  dire();
  let dites = minutes();
  const horloge = setInterval(() => {
    if (Date.now() < fin) { if (minutes() !== dites) { dites = minutes(); dire(); } return; }
    clearInterval(horloge);
    for (const x of bloque.querySelectorAll('[readonly]')) x.readOnly = false;
    bloque.querySelector('button').disabled = false;
    note.textContent = 'Vous pouvez réessayer.';
    note.classList.add('est-neutre');
  }, 500);
})();
