// Studio, client : panneau d'historique de l'aperçu « Ce que verra l'utilisateur » (docs/conception-documents.md,
// section 11 et étape 9 ; docs/studio.md, « Historique dans l'aperçu »). Sous l'aperçu d'un écran d'une entité à
// cycle de vie (formulaire, maître-détail), un panneau replié « Historique » : déplié, il demande au serveur
// de jouer un scénario ordinaire dans la référence (GET /api/apercu/historique) et montre le journal de
// l'enregistrement tel que le persona de l'aperçu le lit. Le jeu d'essai n'a pas d'historique : il ne s'écrit
// qu'aux actes, d'où le scénario.
import { appeler } from './api.js';
import { echapper, elementFil, pluriel } from './commun.js';
import { etat } from './etat.js';
import { contenuPerime } from './dessin.js';

/** Historiques lus : clé (source, entité, persona, scénario, état du projet) → réponse du serveur. */
const LUS = new Map();
/** Panneaux dépliés (source, écran, persona) : rouverts quand l'aperçu se redessine. */
const OUVERTS = new Set();
/** Scénario choisi par panneau (source, écran, persona), gardé tant que la page n'est pas rechargée. */
const CHOISIS = new Map();

const clePanneau = (d) => JSON.stringify([d.dataset.source ?? '', d.dataset.historiqueApercu, d.dataset.persona]);

/**
 * Panneau replié d'un écran rendu : `historique` ({ entite, label, creation }) vient du serveur (src/studio/apercu.js),
 * `creation` quand la page rendue est celle de la création (aucun enregistrement à montrer pour ce persona) ;
 * `source` : la partie de l'adresse qui dit l'état montré (proposition et lignes retenues), vide pour le modèle tel
 * qu'il est ou le brouillon ouvert ; `persona` et `qui` : le persona de l'aperçu.
 */
export function panneauHistorique(historique, { ref, persona, qui, source = '' }) {
  if (!historique || !persona) return '';
  return `<details class="studio-historique-apercu" data-historique-apercu="${echapper(ref)}" data-entite="${echapper(historique.entite)}" data-persona="${echapper(persona)}" data-qui="${echapper(qui ?? persona)}" data-source="${echapper(source)}"${historique.creation ? ' data-creation' : ''}>
  <summary>${echapper(`Historique d'un enregistrement « ${historique.label} » à la fin d'un scénario`)}</summary>
  <div data-historique-corps aria-live="polite"></div>
</details>`;
}

/** Contenu du panneau pour une réponse (ou son attente). */
function corps(d, r) {
  const qui = d.dataset.qui;
  if (!r) return '<p class="studio-petit" data-historique-chargement>Le scénario est joué par le moteur de référence…</p>';
  // Page de création montrée par l'aperçu : le client web n'y montre pas ce panneau.
  const creation = d.hasAttribute('data-creation')
    ? '<p class="studio-petit" data-historique-creation>Dans l\'application, ce panneau paraît sur la page d\'un enregistrement existant, pas sur la page de création montrée ici.</p>'
    : '';
  return creation + corpsLu(qui, r);
}

function corpsLu(qui, r) {
  if (r.erreur) return `<wf-alert variant="error" title="Historique impossible">${echapper(r.erreur)}</wf-alert>`;
  const { choix, choisi, historique } = r;
  if (!choisi) return `<wf-alert variant="info" title="Aucun scénario à rejouer" data-historique-impossible>${echapper(historique.raison)}</wf-alert>`;
  const scenario = choix.scenarios.find((s) => s.id === choisi.scenario);
  const options = choix.scenarios.map((s) => `${s.id === choisi.scenario ? '*' : ''}${elementFil(s.label)}`).join('|');
  const tete = `<wf-select data-historique-scenario label="À la fin du scénario" options="${echapper(options)}"></wf-select>`;
  if (!historique.ok) return `${tete}<wf-alert variant="warning" title="Pas d'historique à montrer" data-historique-impossible>${echapper(historique.raison)}</wf-alert>`;
  const liste = historique.entrees.length
    ? `<ol class="studio-historique-liste" data-historique-entrees>${historique.entrees.map((e) => `<li data-sorte="${echapper(e.sorte)}"${e.issue ? ` data-issue="${echapper(e.issue)}"` : ''}><span>${echapper(e.phrase)}</span> <span class="studio-petit">${echapper(`— ${[e.par, e.qualite].filter(Boolean).join(', ')}, le ${e.le}`)}</span>${e.valeurs.length ? `<ul>${e.valeurs.map((v) => `<li>${echapper(v)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ol>`
    : '<p class="studio-petit" data-historique-vide>Aucun acte consigné pour cet enregistrement.</p>';
  const plus = historique.total > historique.entrees.length ? `<p class="studio-petit">${echapper(`Les ${historique.entrees.length} premiers actes sur ${historique.total}.`)}</p>` : '';
  return `${tete}
<p class="studio-petit">${echapper(`Enregistrement « ${choisi.enregistrement} » du scénario « ${scenario?.label ?? choisi.scenario} », ${pluriel(historique.total, 'acte', 'actes')}, tel que le lit ${qui}.`)}</p>
${liste}${plus}
<p class="studio-petit">Joué par le moteur de référence : le jeu d'essai n'a pas d'historique, il ne s'écrit qu'aux actes. Libellés et personnes figés au moment de chaque acte, comme dans l'application.</p>`;
}

async function charger(d) {
  const cle = clePanneau(d);
  const scenario = CHOISIS.get(cle) ?? null;
  const q = new URLSearchParams(d.dataset.source ?? '');
  q.set('entite', d.dataset.entite);
  q.set('persona', d.dataset.persona);
  if (scenario) q.set('scenario', scenario);
  const lu = JSON.stringify([cle, scenario, etat.signatureProjet]);
  const zone = d.querySelector(':scope > [data-historique-corps]');
  if (!zone) return;
  let r = LUS.get(lu);
  if (!r) {
    zone.innerHTML = corps(d, null);
    try {
      r = await appeler('GET', `/api/apercu/historique?${q}`);
      LUS.set(lu, r);
      while (LUS.size > 16) LUS.delete(LUS.keys().next().value);
    } catch (x) {
      // Le scénario choisi n'est plus proposé (retiré, renommé, tenu à l'écart, ne crée plus l'objet, par exemple
      // après une proposition acceptée) : le choix est oublié et le panneau revient au scénario d'office.
      if (x.code === 'scenario-non-propose' && scenario && CHOISIS.get(cle) === scenario) {
        CHOISIS.delete(cle);
        return charger(d);
      }
      // Une erreur n'est pas gardée : la prochaine ouverture redemande.
      r = { erreur: x.message };
    }
  }
  if (!d.isConnected || !d.open) return;
  d.dataset.lu = lu;
  zone.innerHTML = corps(d, r);
  contenuPerime();
}

/** Un panneau est déplié ou replié (événement « toggle ») : lu et rendu à l'ouverture. */
export function basculerHistorique(d) {
  const cle = clePanneau(d);
  if (d.open) { OUVERTS.add(cle); charger(d); } else OUVERTS.delete(cle);
}

/** Un autre scénario est choisi dans un panneau (wf-select data-historique-scenario). */
export function choisirScenarioHistorique(select, indice) {
  const d = select.closest('details[data-historique-apercu]');
  if (!d) return;
  const r = LUS.get(d.dataset.lu);
  const s = r?.choix?.scenarios?.[indice];
  if (!s || s.id === r.choisi?.scenario) return;
  CHOISIS.set(clePanneau(d), s.id);
  charger(d);
}

/** Après le redessin d'un aperçu : les panneaux que l'analyste avait dépliés le sont de nouveau. */
export function rouvrirHistoriques(zone) {
  for (const d of zone?.querySelectorAll?.('details[data-historique-apercu]') ?? []) {
    // L'événement « toggle » qui suit lit et rend le panneau (basculerHistorique).
    if (OUVERTS.has(clePanneau(d))) d.open = true;
  }
}
