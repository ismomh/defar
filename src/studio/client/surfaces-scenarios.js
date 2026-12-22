// Studio, client : écrire un scénario (docs/conception-ecrans-scenarios.md, sections 6, 7.2 et 8) : son titre, ses
// étapes en formulaires, ce qui a été constaté et qu'on veut attendre désormais, sa copie, sa suppression, sa mise à
// l'écart de l'assistant, et un scénario nouveau avec sa première étape. Le calcul d'une étape vit dans etape-scenario.js,
// l'envoi dans saisie.js : toute saisie est une opération typée du brouillon.
import { appeler } from './api.js';
import { echapper } from './commun.js';
import { etat, route } from './etat.js';
import { avecConstats, decrireEtape, nomTechnique } from './etape-scenario.js';
import { cleFiche, erreurDeFiche, ficheDe } from './modele.js';
import { bandeauGarde, champ, confirmation, constructeurs, derivations, enLecture, formulaire, menuActions, statutSaisie, valeurDuPanneau } from './saisie.js';
import { avecActuelle, FORMES, OUI_NON } from './vue-essai.js';

const element = (d) => ({ sorte: 'scenario', module: d.module, fonctionnalite: d.fonctionnalite, nom: d.nom });
const ouvert = (id) => etat.panneau === id;
const PREFIXE_CASE = '::';
export const adresseNouveau = (module, fonctionnalite) => `#/modele/scenarios?nouveau=${encodeURIComponent(module)}/${encodeURIComponent(fonctionnalite)}`;

/** Le vocabulaire des étapes n'est lu que lorsqu'un formulaire en a besoin, et relu quand le modèle a changé. */
export async function chargerVocabulaire(r = route()) {
  const module = r.creation?.module ?? (/^etape/.test(etat.panneau ?? '') ? r.element?.module : null);
  if (!module) return;
  const cle = `${module}@${etat.index?.empreinte}`;
  if (etat.vocabulaire?.cle === cle) return;
  etat.vocabulaire = { cle, module, ...(await appeler('GET', `/api/scenarios/vocabulaire?module=${encodeURIComponent(module)}`)) };
}
const vocabulaireDe = (module) => (etat.vocabulaire?.module === module ? etat.vocabulaire : null);

// ---- Champs d'une étape ----------------------------------------------------------------------------------------------

/** Un champ décrit par etape-scenario.js, avec les composants du studio. */
function dessinerChamp(id, c) {
  const cle = `${id}:${c.nom}`;
  if (c.type === 'relations') {
    const choisies = Array.isArray(c.valeur) ? c.valeur : [];
    if (!c.options.length) return '';
    return `<fieldset class="studio-groupe-cases est-colonnes"><legend>${echapper(c.label)}</legend>
${c.options.map((o) => champ({ cle: `${cle}:${JSON.stringify(o.valeur)}`, nom: `${c.nom}${PREFIXE_CASE}${JSON.stringify(o.valeur)}`, type: 'case', label: o.libelle, valeur: choisies.some((x) => JSON.stringify(x) === JSON.stringify(o.valeur)) })).join('\n')}
</fieldset>`;
  }
  const aide = c.aide ?? (c.obligatoire ? 'Obligatoire dans l\'application' : undefined);
  const base = { cle, nom: c.nom, label: c.label, requis: Boolean(c.requis), recharger: Boolean(c.recharger), aide };
  if (['choix', 'enum', 'relation', 'boolean'].includes(c.type)) {
    const x = avecActuelle(c.type === 'boolean' ? OUI_NON : c.options ?? [], c.valeur);
    return champ({ ...base, type: 'choix', valeur: x.valeur, options: x.options, placeholder: c.placeholder ?? (c.type === 'choix' ? undefined : 'Non renseigné') });
  }
  if (['nombre', 'integer', 'decimal', 'amount'].includes(c.type)) return champ({ ...base, type: 'nombre', valeur: c.valeur });
  const [motif, messageMotif, exemple] = FORMES[c.type] ?? [];
  return champ({ ...base, type: c.long ? 'zone' : 'texte', valeur: c.valeur, motif, messageMotif, aide: [aide, exemple].filter(Boolean).join('. ') || undefined });
}

/** Champs d'une étape, par groupes : le geste, les valeurs, puis ce qu'on attend, replié tant que rien n'y est écrit. */
function champsDeLEtape(id, ctx, { attente = false } = {}) {
  const { groupes, gardes } = decrireEtape(ctx, (nom, defaut) => valeurDuPanneau(id, nom, defaut));
  const html = [];
  let titreAttentes = false;
  for (const g of groupes) {
    const champs = `${g.aide ? `<p class="studio-petit">${echapper(g.aide)}</p>` : ''}<div class="studio-formulaire-champs">${g.champs.map((c) => dessinerChamp(id, c)).join('\n')}</div>`;
    if (g.cle.startsWith('attendu') && !titreAttentes) { titreAttentes = true; html.push('<h5>Ce qu\'on attend</h5>'); }
    html.push(g.replie
      ? `<details class="studio-etape-groupe" data-groupe-etape="${echapper(`${id}:${g.cle}`)}"${g.plein || (attente && g.cle.startsWith('attendu')) ? ' open' : ''}><summary>${echapper(g.titre)}</summary>${champs}</details>`
      : `${g.titre ? `<h5>${echapper(g.titre)}</h5>` : ''}${champs}`);
  }
  if (gardes.length) html.push(`<p class="studio-petit" data-gardes>${echapper(`Gardé tel quel, sans se modifier ici : ${gardes.join(', ')}.`)}</p>`);
  return [`<div class="studio-etape-formulaire">${html.join('\n')}</div>`];
}

/** Valeur lue d'un champ de l'étape ; les cases d'un même champ se relisent en liste. */
function lecteur(lues) {
  return (nom, defaut) => {
    if (Object.hasOwn(lues, nom)) return lues[nom] ?? null;
    const cases = Object.keys(lues).filter((k) => k.startsWith(nom + PREFIXE_CASE));
    return cases.length ? cases.filter((k) => lues[k] === true).map((k) => JSON.parse(k.slice(nom.length + PREFIXE_CASE.length))) : defaut;
  };
}

// L'étape, le scénario nouveau, la copie et les constats cochés sont calculés à l'envoi, sur la fiche que la page tient.
derivations.push((lues, el, contexte) => {
  const c = contexte?.scenario;
  if (!c) return {};
  if (c.copie) {
    const { definition } = ficheDe(el);
    return { scenario: { ...definition, id: identifiant(lues.titre, el.module), label: lues.titre } };
  }
  if (c.constats) {
    const choisis = etat.passage?.etapes?.[c.constats.position]?.constats ?? [];
    const coches = choisis.filter((_x, i) => lues[`constat_${i}`] === true).map((x) => x.attente);
    if (!coches.length) return { erreurDerivee: 'Cochez au moins un constat.' };
    return { etape: avecConstats(ficheDe(el).definition.steps[c.constats.position], coches) };
  }
  const r = decrireEtape({ voc: vocabulaireDe(el.module), module: el.module, scenario: c.nouveau ? { steps: [] } : ficheDe(el).definition, position: c.position, nouvelle: c.nouvelle }, lecteur(lues));
  if (r.erreur) return { erreurDerivee: r.erreur };
  if (!c.nouveau) return { etape: r.etape };
  return { scenario: { id: identifiant(lues.titre, el.module), label: lues.titre, ...(lues.tenu ? { holdout: true } : {}), steps: [r.etape] } };
});

/** Identifiant tiré du titre, libre dans le module (correction R6 de la conception). */
function identifiant(titre, module) {
  const pris = new Set((etat.scenarios?.scenarios ?? []).filter((s) => s.module === module).map((s) => s.nom));
  const base = nomTechnique(titre) ?? 'scenario';
  let id = base;
  for (let i = 2; pris.has(id); i += 1) id = `${base}-${i}`;
  return id;
}

const attente = '<p class="studio-petit" data-vocabulaire-attendu>Lecture de ce qu\'une étape peut dire…</p>';

/** Formulaire d'une étape : modifier celle de ce rang, ou en insérer une à ce rang. */
export function formulaireEtape(d, position, { nouvelle = false, id }) {
  const voc = vocabulaireDe(d.module);
  if (!voc) return attente;
  const e = { op: nouvelle ? 'ajouterEtape' : 'modifierEtape', module: d.module, scenario: d.nom, position };
  return formulaire({
    id, titre: nouvelle ? `Nouvelle étape ${position + 1}` : `Étape ${position + 1}`, element: element(d), bouton: nouvelle ? 'Ajouter l\'étape' : 'Enregistrer l\'étape', rester: true,
    champs: champsDeLEtape(id, { voc, module: d.module, scenario: d.definition, position, nouvelle }, { attente: id.endsWith(':attente') }),
    contexte: { scenario: { position, nouvelle } },
    op: nouvelle ? { ...e, etape: '$etape' } : { ...e, attendue: d.definition.steps[position], etape: '$etape' },
  });
}

/** Gestes d'une étape : la modifier si le studio sait l'écrire, la déplacer, en ajouter une après, la retirer. */
export function menuEtape(d, position) {
  const n = d.etapes.length;
  const base = { module: d.module, scenario: d.nom, position, attendue: d.definition.steps[position] };
  const deplacer = (vers) => ({ saisie: JSON.stringify({ element: element(d), op: { op: 'deplacerEtape', ...base, nouvellePosition: vers } }) });
  return menuActions({
    cle: `etape:${position}`, sujet: `Étape ${position + 1}`,
    actions: [
      ...(d.etapes[position].lecture ? [] : [{ action: 'panneau-ouvrir', libelle: 'Modifier l\'étape', icone: 'edit', donnees: { panneau: `etape:${position}` } }]),
      { action: 'panneau-ouvrir', libelle: 'Ajouter une étape après', icone: 'plus', donnees: { panneau: `etape-apres:${position}` } },
      ...(position ? [{ action: 'saisie-envoyer', libelle: 'Monter', icone: 'arrow-left', donnees: deplacer(position - 1) }] : []),
      ...(position < n - 1 ? [{ action: 'saisie-envoyer', libelle: 'Descendre', icone: 'arrow-right', donnees: deplacer(position + 1) }] : []),
      ...(n > 1 ? [{ action: 'saisie-geste', libelle: 'Retirer l\'étape…', icone: 'trash', danger: true, donnees: { geste: JSON.stringify({ cle: `etape:${position}`, element: element(d), op: { op: 'retirerEtape', ...base }, titre: `Retirer l'étape ${position + 1} ?`, verbe: 'Retirer', sansUtilise: true }) } }] : []),
    ],
  });
}
export const confirmationEtape = (position) => confirmation(`etape:${position}`);

/** Constats d'une étape verte : décochés, ils deviennent des attentes seulement si l'analyste les choisit. */
export function constatsDeLEtape(d, position, constats) {
  if (!constats?.length || d.etapes[position].lecture) return '';
  const id = `constats:${position}`;
  if (!ouvert(id)) return enLecture() ? '' : `<button type="button" class="studio-lien-bouton" data-action="panneau-ouvrir" data-panneau="${id}">${constats.length > 1 ? `Voir ${constats.length} autres constats` : 'Voir un autre constat'}<span class="wf-sr"> de l'étape ${position + 1}</span></button>`;
  return formulaire({
    id, titre: 'Constaté pendant le passage', element: element(d), bouton: 'En faire des attentes', rester: true,
    aide: 'Constater n\'est pas approuver : cochez seulement ce que vous vouliez. Le reste n\'est pas vérifié.',
    champs: [`<fieldset class="studio-groupe-cases"><legend class="wf-sr">Constats</legend>${constats.map((c, i) => champ({ cle: `${id}:${i}`, nom: `constat_${i}`, type: 'case', label: c.phrase, valeur: false })).join('\n')}</fieldset>`],
    contexte: { scenario: { constats: { position } } },
    op: { op: 'modifierEtape', module: d.module, scenario: d.nom, position, attendue: d.definition.steps[position], etape: '$etape' },
  });
}

// ---- Le scénario lui-même ----------------------------------------------------------------------------------------------

constructeurs.supprimerScenario = (f, { module, nom }) => ({
  operations: [{ op: 'supprimerScenario', module, scenario: nom }, ...(f?.exigences ?? []).map((x) => ({ op: 'delierExigence', identifiant: x.id, scenario: `${module}:${nom}` }))],
});

export function menuScenario(d) {
  const cle = `scenario:${d.nom}`;
  const op = (changements) => ({ op: 'modifierScenario', module: d.module, scenario: d.nom, changements });
  const geste = (g) => ({ geste: JSON.stringify({ cle, element: element(d), sansUtilise: true, ...g }) });
  const cites = d.exigences.length ? `Il vérifie ${d.exigences.map((x) => x.id).join(', ')} : ${d.exigences.length > 1 ? 'ces liens sont retirés' : 'ce lien est retiré'} avec lui.` : null;
  return menuActions({
    cle, sujet: d.label,
    actions: [
      { action: 'panneau-ouvrir', libelle: 'Titre et description', icone: 'edit', donnees: { panneau: 'scenario-titre' } },
      { action: 'panneau-ouvrir', libelle: 'Dupliquer', icone: 'copy', donnees: { panneau: 'scenario-copie' } },
      d.tenu
        ? { action: 'saisie-geste', libelle: 'Montrer à l\'assistant…', icone: 'eye', donnees: geste({ op: op({ holdout: false }), titre: 'Montrer ce scénario à l\'assistant ?', verbe: 'Montrer', icone: 'eye', note: 'Ce que l\'assistant aura lu ne se retire plus : ce scénario ne pourra plus servir de contrôle.' }) }
        : { action: 'saisie-geste', libelle: 'Tenir à l\'écart de l\'assistant…', icone: 'lock', donnees: geste({ op: op({ holdout: true }), titre: 'Tenir ce scénario à l\'écart de l\'assistant ?', verbe: 'Tenir à l\'écart', icone: 'lock', note: 'L\'assistant a pu lire ce scénario avant. Pour un vrai contrôle, écrivez un cas nouveau.' }) },
      { action: 'saisie-geste', libelle: 'Supprimer le scénario…', icone: 'trash', danger: true, donnees: geste({ construire: 'supprimerScenario', args: { module: d.module, nom: d.nom }, titre: `Supprimer « ${d.label} » ?`, adresse: '#/modele/scenarios', ...(cites ? { note: cites } : {}) }) },
    ],
  });
}

/** Sous le titre : l'état de la dernière saisie, la confirmation d'un geste, le titre ou la copie en formulaire. */
export function surfacesDuScenario(d) {
  const titre = ouvert('scenario-titre') ? formulaire({
    id: 'scenario-titre', titre: 'Titre et description', element: element(d), rester: true,
    champs: [
      champ({ cle: 'scenario-titre:titre', nom: 'titre', label: 'Ce que montre le scénario', valeur: d.label, requis: true }),
      champ({ cle: 'scenario-titre:description', nom: 'description', type: 'zone', label: 'Description', valeur: d.description }),
    ],
    contexte: { vides: ['description'] },
    op: { op: 'modifierScenario', module: d.module, scenario: d.nom, changements: { label: '$titre', description: '$description' } },
  }) : '';
  const copie = ouvert('scenario-copie') ? formulaire({
    id: 'scenario-copie', titre: 'Dupliquer le scénario', element: element(d), bouton: 'Créer la copie',
    aide: d.tenu ? 'La copie est tenue à l\'écart elle aussi.' : 'La copie garde la situation de départ et les étapes, sans les exigences.',
    champs: [champ({ cle: 'scenario-copie:titre', nom: 'titre', label: 'Titre de la copie', valeur: `${d.label} (copie)`, requis: true })],
    contexte: { scenario: { copie: true } },
    op: { op: 'ajouterScenario', module: d.module, fonctionnalite: d.fonctionnalite, scenario: '$scenario' },
  }) : '';
  return `${bandeauGarde()}${statutSaisie(cleFiche(element(d)))}${confirmation(`scenario:${d.nom}`)}${titre}${copie}`;
}
// Un champ vidé retire sa propriété : l'opération attend alors null, et non une propriété absente.
derivations.push((lues, _el, contexte) => Object.fromEntries((contexte?.vides ?? []).filter((n) => lues[n] === undefined).map((n) => [n, null])));

// ---- Scénario nouveau --------------------------------------------------------------------------------------------------

export const AMORCES = [['Parcours nominal', 'Tout se passe comme prévu'], ['Refus', 'L\'application dit non, et pourquoi'], ['Personne sans droit', 'Quelqu\'un essaie ce qui ne lui est pas permis']];

/** Page « Écrire un scénario » : le titre et la première étape partent ensemble (correction R9). */
export function pageNouveauScenario(r) {
  const el = { sorte: 'fonctionnalite', module: r.creation.module, nom: r.creation.fonctionnalite };
  const f = ficheDe(el);
  if (f?.erreur) return erreurDeFiche(f);
  const voc = vocabulaireDe(el.module);
  const id = 'scenario-nouveau';
  const premiers = !(etat.scenarios?.scenarios ?? []).some((s) => s.module === el.module && s.fonctionnalite === el.nom);
  const amorces = premiers ? `<div class="studio-amorces" role="group" aria-label="Pour commencer">${AMORCES.map(([t, s]) => `<button type="button" class="studio-amorce" data-action="scenario-amorce" data-titre="${echapper(t)}"${enLecture() ? ' disabled' : ''}><strong>${echapper(t)}</strong><span class="studio-petit">${echapper(s)}</span></button>`).join('')}</div>` : '';
  const corps = !f || !voc ? attente
    : !voc.personas.length ? '<wf-alert variant="info" title="Le jeu d\'essai n\'a encore personne" data-scenario-sans-personne>Un scénario a besoin de quelqu\'un qui agit. <a href="#/modele/essai">Ajouter une personne et son rôle</a></wf-alert>'
      : `${amorces}${formulaire({
        id, titre: 'Le scénario et sa première étape', element: el, bouton: 'Créer le scénario', niveau: 3,
        champs: [
          champ({ cle: `${id}:titre`, nom: 'titre', label: 'Ce que montre le scénario', valeur: valeurDuPanneau(id, 'titre', ''), requis: true, aide: 'Ex. Une demande soumise est validée par le chef de service' }),
          champ({ cle: `${id}:tenu`, nom: 'tenu', type: 'case', label: 'Tenu à l\'écart de l\'assistant', valeur: valeurDuPanneau(id, 'tenu', false), aide: 'L\'assistant ne le verra jamais : il sert à vérifier son travail.' }),
          ...champsDeLEtape(id, { voc, module: el.module, scenario: { steps: [] }, position: 0, nouvelle: true }),
        ],
        contexte: { scenario: { nouveau: true, position: 0, nouvelle: true } },
        op: { op: 'ajouterScenario', module: el.module, fonctionnalite: el.nom, scenario: '$scenario' },
      })}`;
  return `<div class="studio-fiche" data-nouveau-scenario="${echapper(`${el.module}/${el.nom}`)}">
<div class="studio-detail-modele-tete"><div><h2 tabindex="-1" data-titre-fiche>Écrire un scénario</h2><p class="studio-petit">${echapper(f?.label ?? el.nom)} · <a href="#/modele/scenarios">Tous les scénarios</a></p></div></div>
${bandeauGarde()}${statutSaisie(cleFiche(el))}
${corps}
</div>`;
}

/** Une amorce remplit le titre seulement : aucune étape ni attente n'est supposée (section 6.4). */
export function amorcer(titre) {
  const hote = document.querySelector('[data-cle-champ="scenario-nouveau:titre"] input');
  if (!hote) return;
  hote.value = titre;
  hote.focus();
  hote.select();
}
