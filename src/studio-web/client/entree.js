// Pages d'entrée du Studio Web : ce que seul le navigateur connaît. Sans ce script, elles marchent quand même.
// - L'ancre de la page demandée (#/modele/…) n'est jamais envoyée au serveur : elle est ajoutée à la suite du formulaire.
// - La page du studio laisse dans l'onglet où l'on était (src/studio/client/seance.js) : la page le redit.
// - Trop d'essais : l'heure du prochain essai, à l'heure de la personne, et les champs rendus à cette heure.
(() => {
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
