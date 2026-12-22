// Page « Administration du studio » : ce que le HTML seul ne fait pas. Copier le lien, annuler par Échap, envoyer
// aussitôt une case cochée, et n'offrir « Enregistrer » qu'après un changement.
(() => {
  const bouton = document.querySelector('[data-copier]');
  if (bouton) {
    const champ = document.getElementById('lien');
    bouton.hidden = false;
    champ.addEventListener('focus', () => champ.select());
    bouton.addEventListener('click', async () => {
      champ.select();
      try { await navigator.clipboard.writeText(champ.value); bouton.textContent = 'Copié'; } catch { document.querySelector('[data-copie]').textContent = 'La copie est refusée par ce navigateur : le lien est sélectionné, copiez-le avec le clavier.'; }
    });
  }
  const annuler = document.querySelector('[data-annuler]');
  if (annuler) document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') annuler.click(); });
  // Revenu d'une annulation : le bouton d'où l'on était parti.
  if (location.hash) document.getElementById(location.hash.slice(1))?.focus();
  for (const b of document.querySelectorAll('[data-sans-script]')) b.hidden = true;
  for (const c of document.querySelectorAll('[data-envoi]')) c.addEventListener('change', () => c.form.requestSubmit());
  for (const f of document.querySelectorAll('[data-si-change]')) {
    const b = f.querySelector('button[type="submit"]');
    b.disabled = true;
    f.addEventListener('input', () => { b.disabled = [...f.querySelectorAll('input[type="number"]')].every((x) => x.value === x.defaultValue); });
  }
})();
