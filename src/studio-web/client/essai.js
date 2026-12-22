// Page d'essai du Studio Web : choix de la personne du jeu d'essai, données remises au départ, retour au projet.
// L'application du cadre lit la personne courante dans le stockage de l'onglet, qu'elle partage avec cette page
// (clients/web/src/session/essai.ts) ; quand elle en change elle-même, le choix la suit.
const CLE = 'defar.essai.persona';
const cadre = document.querySelector('.essai-cadre');
const choix = document.querySelector('#essai-personne');
const remettre = document.querySelector('[data-remettre]');
const zone = document.querySelector('[data-message]');
const dire = (texte, faute = false) => { zone.textContent = texte; zone.classList.toggle('faute', faute); zone.hidden = !texte; };
const lire = () => { try { return sessionStorage.getItem(CLE); } catch { return null; } };
const ouvrir = () => { if (cadre.src) cadre.contentWindow.location.replace('/'); else cadre.src = '/'; };
const suivre = () => { choix.value = lire() ?? ''; };

/** L'essai a pu s'arrêter pendant que l'onglet attendait : la page rechargée le dit. */
async function verifier() {
  try { if ((await fetch('/api/essai/horloge')).status >= 400) location.reload(); } catch { dire('Le studio ne répond pas. Vérifiez votre connexion.', true); }
}

async function commencer() {
  const r = await fetch('/api/essai/personas');
  if (!r.ok) throw new Error(String(r.status));
  const { personas } = await r.json();
  const ids = Object.keys(personas);
  // Déconnectée dans l'application, plus personne n'est choisi.
  choix.append(Object.assign(new Option('Choisir une personne', ''), { disabled: true, hidden: true }), ...ids.map((id) => new Option(personas[id].label, id)));
  try { if (!ids.includes(lire())) { if (ids.length) sessionStorage.setItem(CLE, ids[0]); else sessionStorage.removeItem(CLE); } } catch { /* l'application demandera la personne */ }
  suivre();
  choix.disabled = !ids.length;
  remettre.disabled = false;
  ouvrir();
}

if (cadre) {
  choix.addEventListener('change', () => { dire(''); try { sessionStorage.setItem(CLE, choix.value); } catch { /* idem */ } ouvrir(); });
  addEventListener('storage', (e) => { if (e.storageArea === sessionStorage) suivre(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) verifier(); });
  remettre.addEventListener('click', async () => {
    remettre.disabled = true;
    try {
      const r = await fetch('/api/essai/reinitialiser', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      if (r.status === 404) { location.reload(); return; }
      if (!r.ok) throw new Error(String(r.status));
      ouvrir();
      dire('Les données d\'essai sont revenues au départ.');
    } catch { dire('Les données n\'ont pas pu être remises au départ. Réessayez.', true); }
    remettre.disabled = false;
  });
  commencer().catch(() => dire('L\'essai n\'a pas pu s\'ouvrir. Rechargez la page.', true));
}

document.querySelector('[data-quitter]').addEventListener('click', async () => {
  try {
    const r = await fetch('/__essai/quitter', { method: 'POST' });
    if (!r.ok) { location.reload(); return; }
    // La page du projet d'où l'on venait, transmise par le studio dans l'ancre.
    const retour = new URLSearchParams(location.hash.slice(1)).get('retour') ?? '';
    location.assign(`${(await r.json()).projet}${retour.startsWith('#/') ? retour : ''}`);
  } catch { dire('Le studio ne répond pas. Vérifiez votre connexion.', true); }
});
