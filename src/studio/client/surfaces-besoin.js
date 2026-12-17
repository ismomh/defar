// Studio, client : surfaces de saisie de la page Besoin (docs/conception-edition-directe.md, section 8 ; chantier 13,
// étape 8). Ajouter une exigence, changer son texte et sa note ; la lier à un élément du modèle, trouvé par la
// recherche, ou à un scénario (tenus à l'écart compris), et la délier ; ajouter une hypothèse (toujours « à
// confirmer »). Ces saisies vont dans le brouillon, gardées par l'empreinte du besoin ; confirmer et rejeter une
// hypothèse restent des décisions à part (leurs routes, section 8).
import { appeler } from './api.js';
import { echapper } from './commun.js';
import { etat, racine } from './etat.js';
import { cleFiche } from './modele.js';
import { bandeauGarde, boutonSaisie, champ, enLecture, formulaire, menuActions, statutSaisie } from './saisie.js';

export const ELEMENT_BESOIN = { sorte: 'besoin' };
const ouvert = (id) => etat.panneau === id;
const boutonPanneau = (id, libelle, icone = 'plus') => `<wf-button ghost icon="${icone}" data-action="panneau-ouvrir" data-panneau="${echapper(id)}"${enLecture() ? ' disabled' : ''}>${echapper(libelle)}</wf-button>`;
const fermer = '<wf-button ghost icon="x" data-action="panneau-fermer">Fermer</wf-button>';

/** Catégorie d'une référence « module:catégorie.nom » (requirements.json, realizedBy) selon la sorte d'un résultat de recherche. */
const CATEGORIES = { entite: 'entities', enumeration: 'enums', regle: 'rules', role: 'roles', ecran: 'screens', fonctionnalite: 'features', parametre: 'settings' };
const SORTES = { entite: 'Objet', enumeration: 'Liste', regle: 'Règle', role: 'Rôle', ecran: 'Écran', fonctionnalite: 'Fonctionnalité', parametre: 'Paramètre' };
/** Référence d'un élément trouvé par la recherche, ou null s'il ne se cite pas dans le besoin. */
export const referenceDe = (r) => (CATEGORIES[r.sorte] && r.module && r.nom ? `${r.module}:${CATEGORIES[r.sorte]}.${r.nom}` : null);

/** Numéro libre suivant d'une exigence (E…) ou d'une hypothèse (H…) : les numéros sont partagés (verifierNumeroLibre). */
export function numeroSuivant(b, prefixe) {
  const pris = new Set([...(b?.exigences ?? []).map((e) => e.id), ...(b?.hypotheses ?? []).map((h) => h.id)]);
  const motif = new RegExp(`^${prefixe}(\\d+)$`);
  let n = Math.max(0, ...[...pris].map((id) => Number(motif.exec(id)?.[1] ?? 0))) + 1;
  while (pris.has(`${prefixe}${n}`)) n += 1;
  return `${prefixe}${n}`;
}

/** Tête de la page Besoin : garde d'une conversation et ligne d'état des saisies. */
export const teteBesoin = () => `${bandeauGarde()}${statutSaisie(cleFiche(ELEMENT_BESOIN))}`;

/** « Ajouter une exigence » : le bouton, ou le formulaire (texte, note). */
export function ajoutExigence(b) {
  const id = 'exigence-nouvelle';
  if (!ouvert(id)) return `<div class="studio-actions" data-ajout-exigence>${boutonPanneau(id, 'Ajouter une exigence')}</div>`;
  const numero = numeroSuivant(b, 'E');
  return formulaire({
    id, titre: `Ajouter l'exigence ${numero}`, element: ELEMENT_BESOIN, bouton: 'Ajouter l\'exigence', rester: true,
    aide: 'Une phrase du besoin, dans les mots du métier. Les éléments qui la réalisent et les scénarios qui la vérifient se lient ensuite.',
    champs: [
      champ({ cle: `${id}:texte`, nom: 'texte', type: 'zone', label: 'Exigence', requis: true }),
      champ({ cle: `${id}:note`, nom: 'note', label: 'Note (facultative)' }),
    ],
    op: { op: 'ajouterExigence', identifiant: numero, texte: '$texte', note: '$note' },
  });
}

/** « Ajouter une hypothèse » : le bouton, ou le formulaire (texte). */
export function ajoutHypothese(b) {
  const id = 'hypothese-nouvelle';
  if (!ouvert(id)) return `<div class="studio-actions" data-ajout-hypothese>${boutonPanneau(id, 'Ajouter une hypothèse')}</div>`;
  const numero = numeroSuivant(b, 'H');
  return formulaire({
    id, titre: `Ajouter l'hypothèse ${numero}`, element: ELEMENT_BESOIN, bouton: 'Ajouter l\'hypothèse', rester: true,
    aide: 'Ce que vous supposez sans l\'avoir vérifié : elle est « à confirmer » jusqu\'à ce que vous la confirmiez ou la rejetiez.',
    champs: [champ({ cle: `${id}:texte`, nom: 'texte', type: 'zone', label: 'Hypothèse', requis: true })],
    op: { op: 'ajouterHypothese', identifiant: numero, texte: '$texte', origine: 'analyst' },
  });
}

/** Menu d'actions d'une exigence et son panneau ouvert (texte et note ; lier un élément, un scénario ; délier). */
export function surfacesExigence(b, e) {
  const p = `exigence:${e.id}:`;
  const liens = (e.elements ?? []).length + (e.scenarios ?? []).length;
  const menu = menuActions({
    cle: `exigence:${e.id}`, sujet: `Exigence ${e.id}`,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Modifier le texte et la note', icone: 'edit', donnees: { panneau: `${p}texte` } },
      { action: 'panneau-ouvrir', libelle: 'Lier un élément du modèle', icone: 'plus', donnees: { panneau: `${p}element` } },
      { action: 'panneau-ouvrir', libelle: 'Lier un scénario', icone: 'play', donnees: { panneau: `${p}scenario` } },
      ...(liens ? [{ action: 'panneau-ouvrir', libelle: 'Délier…', icone: 'x', donnees: { panneau: `${p}liens` } }] : []),
    ],
  });
  return { menu, panneau: panneauExigence(b, e) };
}

function panneauExigence(b, e) {
  const p = `exigence:${e.id}:`;
  if (!etat.panneau?.startsWith(p)) return '';
  const geste = etat.panneau.slice(p.length);
  const k = `besoin:${e.id}`;
  const op = (changements) => ({ element: ELEMENT_BESOIN, op: { op: 'modifierExigence', identifiant: e.id, changements } });
  let corps;
  if (geste === 'texte') {
    corps = `${champ({ cle: `${k}:texte`, type: 'zone', label: `Exigence ${e.id}`, valeur: e.texte ?? '', vide: 'refus', saisie: op({ text: '$' }) })}
${champ({ cle: `${k}:note`, label: 'Note', valeur: e.note ?? '', saisie: op({ note: '$' }) })}`;
  } else if (geste === 'element') {
    corps = `<wf-input type="search" data-lier-recherche="${echapper(e.id)}" label="${echapper(`Chercher l'élément qui réalise ${e.id}`)}" placeholder="Nom ou libellé d'un objet, d'un écran, d'une règle…"></wf-input>
<div class="studio-lier-resultats" data-lier-resultats="${echapper(e.id)}" aria-live="polite"><p class="studio-petit">Objets, listes, règles, rôles, écrans, fonctionnalités et paramètres se lient à une exigence.</p></div>`;
  } else if (geste === 'scenario') {
    const lies = new Set((e.scenarios ?? []).map((s) => s.id));
    const libres = (b.scenarios ?? []).filter((s) => !lies.has(s.id)).map((s) => ({ valeur: s.id, libelle: `${s.label}${s.holdout ? ' (tenu à l\'écart)' : ''}` }));
    return `<div class="studio-panneau-exigence" data-panneau-exigence="scenario">${formulaire({
      id: etat.panneau, titre: `Lier un scénario à ${e.id}`, element: ELEMENT_BESOIN, bouton: 'Lier le scénario', rester: true,
      aide: libres.length ? 'Le scénario vérifie l\'exigence : son résultat la dit couverte ou en échec. Les scénarios tenus à l\'écart de l\'assistant se lient aussi.' : 'Tous les scénarios du projet sont déjà liés à cette exigence.',
      champs: [champ({ cle: `${k}:scenario`, nom: 'scenario', type: 'choix', label: 'Scénario', requis: true, placeholder: 'Choisir un scénario', options: libres })],
      op: { op: 'lierExigence', identifiant: e.id, scenario: '$scenario' },
    })}</div>`;
  } else if (geste === 'liens') {
    const ligne = (texte, cle) => `<li>${echapper(texte)} ${boutonSaisie({ libelle: 'Délier', icone: 'x', sujet: `${texte} de ${e.id}`, element: ELEMENT_BESOIN, op: { op: 'delierExigence', identifiant: e.id, ...cle } })}</li>`;
    const items = [
      ...(e.elements ?? []).map((x) => ligne(x.libelle ?? x.reference, { element: x.reference })),
      ...(e.scenarios ?? []).map((s) => ligne(`Scénario « ${s.label} »${s.holdout ? ' (tenu à l\'écart)' : ''}`, { scenario: s.id })),
    ];
    corps = items.length ? `<ul class="studio-liens-exigence" data-liens-exigence>${items.join('')}</ul>` : '<p class="studio-petit">Cette exigence n\'est liée à rien.</p>';
  } else return '';
  return `<div class="studio-panneau-exigence" role="group" aria-label="${echapper(`Exigence ${e.id}`)}" data-panneau-exigence="${echapper(geste)}">${corps}<div class="studio-actions">${fermer}</div></div>`;
}

// ---- Recherche d'un élément à lier -------------------------------------------------------------------------------

let attente = null;
let derniere = 0;
/** Cherche (GET /api/modele/recherche) les éléments qui peuvent réaliser l'exigence ; les résultats s'affichent sur place. */
export function chercherALier(hote, texte) {
  clearTimeout(attente);
  const id = hote.dataset.lierRecherche;
  attente = setTimeout(async () => {
    const n = ++derniere;
    const zone = racine.querySelector(`[data-lier-resultats="${CSS.escape(id)}"]`);
    const q = String(texte ?? '').trim();
    if (!zone) return;
    if (!q) { zone.innerHTML = '<p class="studio-petit">Saisissez un nom ou un libellé.</p>'; return; }
    let r;
    try { r = await appeler('GET', `/api/modele/recherche?q=${encodeURIComponent(q)}`); } catch (x) { zone.innerHTML = `<p class="studio-petit">${echapper(x.message)}</p>`; return; }
    if (n !== derniere || !zone.isConnected) return;
    const e = etat.besoin?.exigences?.find((x) => x.id === id);
    const deja = new Set((e?.elements ?? []).map((x) => x.reference));
    const items = (r.resultats ?? []).map((x) => ({ x, ref: referenceDe(x) })).filter(({ ref }) => ref && !deja.has(ref)).slice(0, 12);
    zone.innerHTML = items.length
      ? `<ul class="studio-liens-exigence" data-resultats-lier>${items.map(({ x, ref }) => `<li><span>${echapper(`${SORTES[x.sorte]} « ${x.label ?? x.nom} »`)} <span class="studio-petit">${echapper(x.module)}</span></span> ${boutonSaisie({ libelle: 'Lier', icone: 'plus', sujet: `${SORTES[x.sorte]} « ${x.label ?? x.nom} » à ${id}`, element: ELEMENT_BESOIN, op: { op: 'lierExigence', identifiant: id, element: ref } })}</li>`).join('')}</ul>`
      : '<p class="studio-petit">Aucun élément à lier ne correspond.</p>';
  }, 200);
}
