// Studio, client : avis du Studio Web au-dessus de la page (session expirée, main reprise ou libre). Ils vivent à côté
// des zones dessinées (cadre.js) : un redessin de la page ne les touche pas. Rien ne s'en sert dans le studio local.
import { racine } from './etat.js';

const avis = new Map(); // nom → élément
let boite = null;

/** Montre l'avis `nom`, à la place du précédent du même nom ; le remet s'il a disparu avec le cadre. */
export function montrerAvis(nom, contenu, classe) {
  retirerAvis(nom);
  const e = document.createElement('section');
  e.className = `studio-avis ${classe}`;
  e.innerHTML = contenu;
  avis.set(nom, e);
  remettreAvis();
  return e;
}
export function retirerAvis(nom) {
  avis.get(nom)?.remove();
  avis.delete(nom);
  if (!avis.size) { boite?.remove(); boite = null; }
}
export function remettreAvis() {
  if (!avis.size) return;
  if (!boite) { boite = document.createElement('div'); boite.className = 'studio-zone-avis'; }
  for (const e of avis.values()) if (e.parentElement !== boite) boite.append(e);
  if (boite.isConnected) return;
  const cadre = racine.querySelector(':scope > wf-layout > .wf-layout');
  if (cadre) cadre.insertBefore(boite, cadre.querySelector(':scope > main')); else racine.prepend(boite);
}
