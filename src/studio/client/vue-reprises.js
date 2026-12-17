// Studio, client : vue « Reprises » du groupe « Modèle » (docs/conception-reprise.md, section 13, étape 5 ; maquette
// UX-R2 validée le 17 décembre 2026), en liste et fiche : les reprises groupées par module ; la fiche d'une reprise :
// en-tête en une ligne, fichier d'essai et son inventaire par colonne, correspondance en phrases, membres obligatoires
// non couverts, valeurs fixes, états, identité, circuits, exemptions et options, rôles, puis le compte rendu du
// contrôle à blanc par la référence, recalculé après chaque saisie. Sans reprise choisie, le résumé du module :
// déposer un fichier d'essai fictif, ajouter une reprise. Saisies : surfaces-reprises.js.
import { appeler } from './api.js';
import { echapper, elementFil, pluriel } from './commun.js';
import { etat, route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, cleFiche, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, libelleModule, lienElement, ligneObjet, listeEtFiche, listeLiens, moduleIndex,
  modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { lierDepuisLInventaire, surfaceModuleReprises, surfacesReprise } from './surfaces-reprises.js';
import { enLecture } from './saisie.js';
import { moduleCourant } from './vue-objets.js';
import { contenuPerime } from './dessin.js';

const aDesReprises = (m) => (m.reprises ?? []).length > 0;

export function fichesReprises(r) {
  const e = r.element;
  if (e?.sorte === 'reprise') return [{ sorte: 'reprise', module: e.module, nom: e.nom }];
  const m = r.element?.module ?? (modulesIndex().find(aDesReprises) ?? modulesIndex().find((x) => !x.catalogue))?.nom ?? moduleCourant(r, aDesReprises);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueReprises() {
  const r = route();
  const [ouvert] = fichesReprises(r);
  const groupes = modulesIndex().filter(aDesReprises).map((m) => ({
    cle: m.nom,
    titre: m.label,
    nombre: String(m.reprises.length),
    lignes: m.reprises.map((d) => ({ html: ligneObjet({ element: { sorte: 'reprise', module: m.nom, nom: d.nom }, titre: d.label, detail: d.label !== d.nom ? d.nom : '', actif: ouvert?.sorte === 'reprise' && ouvert.module === m.nom && ouvert.nom === d.nom }) })),
  }));
  const total = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  const colonne = colonneObjets({
    vue: 'reprises', titre: 'Reprises de données', compte: pluriel(total, 'reprise'), groupes, ouvert: moduleCourant(r, aDesReprises),
    vide: '<wf-empty title="Aucune reprise" icon="upload">Le modèle ne déclare aucune reprise de données : « Ajouter une reprise », sur la fiche du module.</wf-empty>',
  });
  return listeEtFiche('reprises', colonne, detailReprises(r, ouvert), 'Fiche de la reprise');
}

function detailReprises(r, f) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="upload">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'reprise') return selonFiche(f, ficheReprise);
  const liste = (moduleIndex(f.module)?.reprises ?? []).map((d) => ({ element: { sorte: 'reprise', module: f.module, nom: d.nom }, titre: d.label }));
  const autres = modulesIndex().filter((m) => m.nom !== f.module && !aDesReprises(m) && !m.catalogue);
  const ailleurs = autres.length ? `<p class="studio-petit" data-autres-modules-reprises>Autres modules : ${autres.map((m) => lienElement({ sorte: 'module', module: m.nom, vue: 'reprises' }, m.label)).join(', ')}.</p>` : '';
  const fiche = ficheDe(f);
  const fichiers = fiche?.fichiersDImport?.length ? `<h3>Fichiers d'essai déposés</h3><ul class="studio-liens" data-fichiers-import-module>${fiche.fichiersDImport.map((x) => `<li>${echapper(x.nom)}${x.cite ? '' : ' <span class="studio-petit">(aucun scénario ne le cite)</span>'}</li>`).join('')}</ul>` : '';
  const vide = '<wf-empty title="Aucune reprise" icon="upload" data-aucune-reprise>Ce module ne déclare aucune reprise. Une reprise remplit un objet depuis un fichier CSV de l\'ancien outil : « Ajouter une reprise… ».</wf-empty>';
  return resumeModule(f.module, fiche, `${liste.length ? `<h3>Reprises du module</h3>${listeLiens(liste, 'data-reprises-module')}` : vide}${fichiers}${surfaceModuleReprises(f.module, fiche, moduleIndex(f.module)?.entites ?? [])}${ailleurs}`);
}

function ficheReprise(d) {
  const s = surfacesReprise(d);
  const element = { sorte: 'reprise', module: d.module, nom: d.nom };
  const autorises = d.roles.filter((x) => x.autorise);
  // En-tête en une ligne (maquette) : module, objet rempli, forme du fichier, ordre conseillé, rôles.
  const entete = [
    `module « ${libelleModule(d.module)} »`,
    d.entite ? `remplit ${d.entite.label}` : null,
    d.source.phrase,
    d.apres.length ? `après ${d.apres.map((x) => `« ${x.label} »`).join(', ')}` : null,
    autorises.length ? `autorisée au rôle ${autorises.map((x) => `« ${x.label} »`).join(', ')}` : 'aucun rôle ne la lance',
  ].filter(Boolean).join(' · ');
  const correspondance = d.colonnes.map((c) => `<li data-correspondance-reprise="${echapper(c.entete)}">${echapper(c.phrase)}</li>`).join('');
  const nonCouverts = d.nonCouverts.length
    ? `<wf-alert variant="warning" title="${echapper(`${pluriel(d.nonCouverts.length, 'champ obligatoire')} sans colonne ni valeur fixe`)}" data-non-couverts><ul class="studio-liens">${d.nonCouverts.map((m) => `<li>${echapper(m.label)} ${s && m.type !== 'relation' ? s.boutonFixer(m.nom) : ''}</li>`).join('')}</ul></wf-alert>`
    : '';
  const constantes = d.constantes.length ? `<ul class="studio-correspondance" data-valeurs-fixes>${d.constantes.map((c, i) => `<li>${echapper(c.phrase)} ${s?.retraitsFixes[i] ?? ''}</li>`).join('')}</ul>` : '<p class="studio-petit">Aucune valeur fixe.</p>';
  const etats = d.etats.map((x) => `<li>${echapper(x.phrase)}</li>`).join('');
  const exemptions = d.exemptions.phrases.map((x) => `<li>${echapper(x)}</li>`).join('');
  const optionsPhrases = [
    d.options.correctClosed ? `Les enregistrements clos peuvent être corrigés : ${d.options.correctClosed}` : null,
    d.options.unscoped ? 'Une structure vide est admise pour un objet cloisonné.' : null,
  ].filter(Boolean).map((x) => `<li>${echapper(x)}</li>`).join('');
  return `<div class="studio-fiche" data-modele-reprise="${echapper(`${d.module}:${d.nom}`)}">
${enteteFiche(d.label, echapper(entete), `<div class="studio-actions-fiche">${s?.menu ?? ''}${boutonProposer({ sorte: 'reprise', module: d.module, nom: d.nom, libelle: `Reprise ${d.label}` })}</div>`)}
${s?.tete ?? ''}
${d.description ? `<p class="studio-phrase">${echapper(d.description)}</p>` : ''}
${s?.proprietes ?? ''}
<section aria-labelledby="titre-essai-reprise" data-zone-essai-reprise>
  <h3 id="titre-essai-reprise">Fichier d'essai</h3>
  <div data-reprise-essai aria-live="polite">${zoneEssai(element, d)}</div>
</section>
<h3>Correspondance</h3>
${correspondance ? `<ul class="studio-correspondance" data-correspondance-reprise-liste>${correspondance}</ul>` : '<p class="studio-petit">Aucune colonne n\'est encore liée.</p>'}
${s?.colonnes ?? ''}
${s?.lier ?? ''}
${nonCouverts}
<h3>Valeurs fixes</h3>
${constantes}
${s?.fixer || (s && !d.nonCouverts.length ? `<div class="studio-actions">${s.boutonFixer(null)}</div>` : '')}
<h3>Identité, existant et circuits</h3>
<ul class="studio-correspondance" data-phrases-identite><li>${echapper(d.identite.phrase)}</li><li>${echapper(d.existant.phrase)}</li>${d.circuits ? `<li>${echapper(d.circuits.phrase)}</li>` : ''}${etats}</ul>
${s?.identite ?? ''}
${s?.etats ?? ''}
<h3>Exemptions et options</h3>
${exemptions || optionsPhrases ? `<ul class="studio-correspondance" data-phrases-exemptions>${exemptions}${optionsPhrases}</ul>` : '<p class="studio-petit">Aucune exemption : toutes les contraintes et règles s\'appliquent pendant la reprise.</p>'}
${s?.exemptions ?? ''}
${s ? `<details class="studio-technique"><summary>Options exceptionnelles</summary>${s.options}</details>` : ''}
<h3>Qui peut la lancer</h3>
${s ? s.roles : autorises.length ? listeLiens(autorises.map((x) => ({ element: { sorte: 'role', module: d.module, nom: x.nom }, titre: x.label }))) : '<p class="studio-petit">Aucun rôle : personne ne peut la lancer dans l\'application.</p>'}
${blocUtilisePar(d.utilisePar)}
</div>`;
}

// ---- Fichier d'essai, inventaire et compte rendu ---------------------------------------------------------------

const ONGLETS = [['rejected', 'Refusées'], ['warnings', 'Avertissements'], ['all', 'Toutes']];
const COMPTES = [['created', 'À créer'], ['updated', 'À modifier'], ['unchanged', 'Inchangées'], ['rejected', 'Refusées'], ['warnings', 'Avertissements']];

function zoneEssai(element, d) {
  const a = etat.repriseEssai?.pour === cleFiche(element) ? etat.repriseEssai : null;
  if (!a) return '<p class="studio-petit" data-essai-chargement>Recalcul en cours… le fichier d\'essai est contrôlé à blanc par le moteur de référence.</p>';
  if (a.erreur) return `<wf-alert variant="error" title="Compte rendu impossible">${echapper(a.erreur)}</wf-alert>`;
  const depot = depotDansLaFiche(d.module);
  if (!a.fichiers?.length) return `${FICTIFS}<wf-empty title="Aucun fichier d'essai" icon="upload" data-aucun-fichier-essai>Déposez un fichier fictif qui a la forme du fichier exporté de l'ancien outil : mêmes colonnes, valeurs inventées.</wf-empty>${depot}<p class="studio-petit">Déposez un fichier fictif pour voir le compte rendu : il dira, ligne par ligne, ce que la reprise créerait, modifierait ou refuserait.</p>`;
  const choix = a.fichiers.map((f) => `${f.nom === a.fichier ? '*' : ''}${elementFil(`${f.nom}${f.tenu ? ' (tenu à l\'écart)' : f.cite ? '' : ' (aucun scénario de cette reprise ne le cite)'}`)}`).join('|');
  const choisi = a.fichiers.find((f) => f.nom === a.fichier);
  const tenu = choisi?.tenu ? '<p class="studio-petit" data-fichier-tenu><wf-badge variant="neutral">Tenu à l\'écart</wf-badge> Seul un scénario tenu à l\'écart le cite : vous le voyez ; l\'assistant ne le voit pas.</p>' : '';
  const inv = a.inventaire;
  const inventaire = inv?.illisible
    ? `<wf-alert variant="error" title="Fichier illisible ou mal encodé" data-fichier-illisible><wf-badge variant="error">Illisible</wf-badge> ${echapper(inv.illisible)}. Vérifiez l'encodage et le séparateur de la reprise, ou remplacez le fichier.</wf-alert>`
    : `<p class="studio-petit">${echapper(`${a.fichier} · ${pluriel(inv.lignes, 'ligne')} · ${pluriel(inv.colonnes.length, 'colonne')}`)}</p>
${inv.manquantes ? `<wf-alert variant="warning" title="Colonnes liées absentes du fichier">${echapper(inv.manquantes.join(', '))}</wf-alert>` : ''}
<div class="studio-inventaire-reprise" data-inventaire-reprise>${inv.colonnes.map((c) => colonneInventaire(d, c)).join('')}</div>`;
  return `${FICTIFS}<wf-select data-reprise-fichier label="Fichier choisi" options="${echapper(choix)}"></wf-select>
${tenu}
${inventaire}
${inv?.illisible ? '<p class="studio-petit" data-sans-compte-rendu>Pas d\'inventaire ni de compte rendu tant que le fichier ne se lit pas.</p>' : ''}
${a.compteRendu ? compteRendu(a) : ''}
<details class="studio-technique"><summary>Déposer un autre fichier fictif</summary>${depot}</details>`;
}

const FICTIFS = '<p class="studio-petit" data-fichiers-fictifs>Fichiers fictifs seulement : le vrai fichier n\'entre jamais dans le studio.</p>';

/** Dépôt d'un fichier d'essai depuis la fiche (réservé à l'analyste : l'assistant ne dépose pas de fichier). */
function depotDansLaFiche(module) {
  if (enLecture()) return '';
  return `<div class="studio-depot" data-depot-fichier-import="${echapper(module)}">
  <label class="studio-depot-libelle" for="depot-import-fiche-${echapper(module)}">Déposer un fichier fictif (CSV) ; réservé à l'analyste.</label>
  <input type="file" id="depot-import-fiche-${echapper(module)}" accept="text/csv,.csv" data-fichier-import>
  <wf-button icon="upload" data-action="deposer-fichier-import" data-module="${echapper(module)}">Déposer</wf-button>
</div>`;
}

function colonneInventaire(d, c) {
  const exemples = c.exemples.map((x) => `<code>${echapper(x.valeur)}</code>${x.n > 1 ? ` <span class="studio-petit">×${x.n}</span>` : ''}`).join(', ');
  const autres = c.distinctes - c.exemples.length;
  return `<div class="studio-colonne-inventaire" data-colonne-inventaire="${echapper(c.entete)}">
  <strong>${echapper(c.entete)}</strong> ${c.ignoree ? '<wf-badge variant="neutral">ignorée</wf-badge>' : `<span class="studio-petit">→ ${echapper(c.label)}</span>`}
  <p class="studio-petit">${echapper(`${pluriel(c.distinctes, 'valeur')}${c.vides ? `, ${pluriel(c.vides, 'vide')}` : ''}`)}${exemples ? ` : ${exemples}` : ''}${autres > 0 ? echapper(` et ${pluriel(autres, 'autre')}`) : ''}</p>
  ${c.ignoree ? lierDepuisLInventaire(d, c.entete) : ''}
</div>`;
}

function compteRendu(a) {
  const cr = a.compteRendu;
  if (cr.indisponible) return `<wf-alert variant="info" title="Pas de compte rendu" data-compte-rendu-indisponible>${echapper(cr.indisponible)}</wf-alert>`;
  const onglet = a.onglet ?? (cr.counts.rejected ? 'rejected' : cr.counts.warnings ? 'warnings' : 'all');
  const colonne = a.colonne ?? null;
  const surColonne = (l) => !colonne || [...(l.errors ?? []), ...(l.warnings ?? [])].some((x) => x.column === colonne);
  const retenue = (l) => (onglet === 'all' ? true : onglet === 'warnings' ? Boolean(l.warnings?.length) : l.outcome === 'rejected');
  const lignes = cr.lignes.filter((l) => retenue(l) && surColonne(l));
  const nombre = (cle) => (cle === 'all' ? cr.lignes.length : cle === 'warnings' ? cr.lignes.filter((l) => l.warnings?.length).length : cr.lignes.filter((l) => l.outcome === cle).length);
  const tuile = (nombre, titre, cle) => `<div class="studio-tuile" data-compte="${cle}"><span class="studio-nombre">${nombre}</span><span class="studio-petit">${echapper(titre)}</span></div>`;
  const tuiles = [...COMPTES.map(([cle, libelle]) => tuile(cr.counts[cle] ?? 0, libelle, cle)), tuile(cr.lignes.length, 'Lignes du fichier', 'lignes')].join('');
  const onglets = `<wf-segmented data-reprise-onglet label="Lignes du compte rendu" items="${echapper(ONGLETS.map(([cle, libelle]) => `${cle === onglet ? '*' : ''}${elementFil(`${libelle} (${nombre(cle)})`)}`).join('|'))}"></wf-segmented>`;
  const parColonne = Object.entries(cr.colonnes ?? {});
  const filtre = parColonne.length ? `<wf-select data-reprise-colonne label="Colonne" options="${echapper([`${colonne ? '' : '*'}Toutes les colonnes`, ...parColonne.map(([n, x]) => `${n === colonne ? '*' : ''}${elementFil(`${n} (${pluriel(x.errors, 'erreur')}, ${pluriel(x.warnings, 'avertissement')})`)}`)].join('|'))}"></wf-select>` : '';
  const ISSUES = { created: 'à créer', updated: 'à modifier', unchanged: 'inchangée', rejected: 'refusée' };
  const liste = lignes.slice(0, 200).map((l) => {
    const remarques = [...(l.errors ?? []).map((x) => ['erreur', x]), ...(l.warnings ?? []).map((x) => ['avertissement', x])];
    return `<li data-ligne-compte-rendu="${l.line}"><strong>${echapper(`Ligne ${l.line}`)}</strong> <span class="studio-petit">${echapper(ISSUES[l.outcome] ?? l.outcome)}</span>${remarques.length ? `<ul>${remarques.map(([nature, x]) => `<li>${echapper(`${x.column ? `${x.column} · ` : ''}${x.message}`)} <span class="studio-petit">${echapper(nature)}</span></li>`).join('')}</ul>` : ''}</li>`;
  }).join('');
  return `<section class="studio-compte-rendu-reprise" aria-labelledby="titre-compte-rendu" data-compte-rendu-reprise>
  <h4 id="titre-compte-rendu">Compte rendu</h4>
  <p class="studio-petit">${echapper(`Contrôle à blanc ${etat.projet?.brouillon ? 'sur le brouillon' : 'sur le projet'}, par ${cr.personne.label}, recalculé après chaque saisie. Rien n'est écrit.`)}</p>
  <div class="studio-tuiles" data-comptes-reprise>${tuiles}</div>
  ${cr.ignoredColumns.length ? `<p class="studio-petit" data-colonnes-ignorees>${echapper(`Colonnes ignorées : ${cr.ignoredColumns.join(', ')}.`)}</p>` : ''}
  ${onglets}
  ${filtre}
  ${!cr.counts.rejected ? `<wf-alert variant="success" title="Tout passe" data-tout-passe>Aucune ligne refusée sur ce fichier d'essai.${cr.counts.warnings ? ' Un avertissement n\'empêche pas la reprise de la ligne.' : ''}</wf-alert>` : ''}
  ${liste ? `<ul class="studio-lignes-compte-rendu" data-lignes-compte-rendu>${liste}</ul>` : '<p class="studio-petit" data-aucune-ligne>Aucune ligne ici.</p>'}
  ${lignes.length > 200 ? `<p class="studio-petit">${echapper(`et ${pluriel(lignes.length - 200, 'autre ligne', 'autres lignes')}`)}</p>` : ''}
</section>`;
}

function redessinerZone(element, d) {
  const zone = document.querySelector('[data-reprise-essai]');
  if (zone) { zone.innerHTML = zoneEssai(element, d); contenuPerime(); }
}

/** Fichiers d'essai, inventaire et compte rendu de la reprise ouverte : calculés à part, après le dessin. */
export async function chargerEssaiReprise({ forcer = false } = {}) {
  const r = route();
  if (r.vue !== 'reprises' || r.element?.sorte !== 'reprise') return;
  const element = { sorte: 'reprise', module: r.element.module, nom: r.element.nom };
  const d = ficheDe(element);
  if (!d || d.erreur) return;
  const fichier = etat.repriseFichier?.pour === cleFiche(element) ? etat.repriseFichier.nom : null;
  const cle = JSON.stringify([cleFiche(element), fichier, etat.signatureProjet, d.empreinte]);
  if (!forcer && cle === etat.repriseEssaiCle && etat.repriseEssai) return;
  const avant = etat.repriseEssai?.pour === cleFiche(element) ? etat.repriseEssai : null;
  etat.repriseEssaiCle = cle;
  etat.repriseEssai = null;
  redessinerZone(element, d);
  const q = new URLSearchParams({ module: element.module, nom: element.nom, ...(fichier ? { fichier } : {}) });
  let a;
  try { a = await appeler('GET', `/api/reprises/essai?${q}`); } catch (x) { a = { erreur: x.message }; }
  if (etat.repriseEssaiCle !== cle) return;
  // L'onglet et la colonne choisis restent après un recalcul.
  etat.repriseEssai = { ...a, pour: cleFiche(element), onglet: avant?.onglet, colonne: avant?.colonne };
  redessinerZone(element, ficheDe(element) ?? d);
}

/** Choix d'un fichier d'essai (wf-select data-reprise-fichier). */
export function choisirFichierDEssai(indice) {
  const a = etat.repriseEssai;
  const f = a?.fichiers?.[indice];
  if (!f || f.nom === a.fichier) return;
  etat.repriseFichier = { pour: a.pour, nom: f.nom };
  chargerEssaiReprise();
}

/** Onglet (refusées, avertissements, toutes) ou colonne du compte rendu : filtrés dans la page. */
export function filtrerCompteRendu({ indiceOnglet, indiceColonne }) {
  const a = etat.repriseEssai;
  if (!a?.compteRendu) return;
  if (indiceOnglet !== undefined) a.onglet = ONGLETS[indiceOnglet]?.[0] ?? a.onglet;
  if (indiceColonne !== undefined) a.colonne = indiceColonne === 0 ? null : Object.keys(a.compteRendu.colonnes ?? {})[indiceColonne - 1] ?? null;
  const r = route();
  const element = { sorte: 'reprise', module: r.element.module, nom: r.element.nom };
  redessinerZone(element, ficheDe(element));
}
