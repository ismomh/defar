// Studio, client : vue « Reprises » du groupe « Modèle » (docs/conception-reprise.md, section 13, « Studio », étape
// 5), en liste et fiche : les reprises groupées par module ; la fiche d'une reprise en trois colonnes : à gauche
// l'inventaire du fichier d'import d'essai choisi, au centre la correspondance en phrases (saisie par des listes et un
// tableau des valeurs) et les colonnes sans correspondance, à droite le compte rendu du contrôle de ce fichier par la
// référence, sur l'état du brouillon. Sans reprise choisie, le résumé du module : déposer un fichier, ajouter une
// reprise. Saisies : surfaces-reprises.js.
import { appeler } from './api.js';
import { echapper, elementFil, pluriel } from './commun.js';
import { etat, route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, cleFiche, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, libelleModule, lienElement, ligneObjet, listeEtFiche, listeLiens, moduleIndex,
  modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { champColonne, champFormat, surfaceModuleReprises, surfacesReprise, tableDesValeurs } from './surfaces-reprises.js';
import { moduleCourant } from './vue-objets.js';
import { contenuPerime } from './dessin.js';

const aDesReprises = (m) => (m.reprises ?? []).length > 0;

/** Fichier d'essai choisi pour une reprise (liste de la colonne de gauche), ou null (celui que la fiche propose). */
const fichierChoisiPour = (module, nom) => (etat.repriseFichier?.pour === `${module}:${nom}` ? etat.repriseFichier.fichier : null);

export function fichesReprises(r) {
  const e = r.element;
  if (e?.sorte === 'reprise') {
    const fichier = fichierChoisiPour(e.module, e.nom);
    return [{ sorte: 'reprise', module: e.module, nom: e.nom, ...(fichier ? { fichier } : {}) }];
  }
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
    vue: 'reprises', titre: 'Reprises', compte: pluriel(total, 'reprise'), groupes, ouvert: moduleCourant(r, aDesReprises),
    vide: '<wf-empty title="Aucune reprise" icon="upload">Le modèle ne déclare aucune reprise de données : déposez un fichier d\'import d\'essai puis « Ajouter une reprise », sur la fiche du module.</wf-empty>',
  });
  return listeEtFiche('reprises', colonne, detailReprises(r, ouvert), 'Fiche de la reprise');
}

function detailReprises(r, f) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="upload">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'reprise') return selonFiche(f, ficheReprise);
  const reprises = (moduleIndex(f.module)?.reprises ?? []).map((d) => ({ element: { sorte: 'reprise', module: f.module, nom: d.nom }, titre: d.label }));
  const autres = modulesIndex().filter((m) => m.nom !== f.module && !aDesReprises(m) && !m.catalogue);
  const ailleurs = autres.length ? `<p class="studio-petit" data-autres-modules-reprises>Autres modules : ${autres.map((m) => lienElement({ sorte: 'module', module: m.nom, vue: 'reprises' }, m.label)).join(', ')}.</p>` : '';
  const fiche = ficheDe(f);
  const fichiers = fiche?.fichiersDImport?.length ? `<h3>Fichiers d'import d'essai</h3><ul class="studio-liens" data-fichiers-import>${fiche.fichiersDImport.map((x) => `<li>${echapper(x.nom)}${x.reprises.length ? ` <span class="studio-petit">${echapper(`joué par ${x.reprises.join(', ')}`)}</span>` : ' <span class="studio-petit">(aucun scénario ne le joue)</span>'}</li>`).join('')}</ul>` : '';
  return resumeModule(f.module, fiche, `${reprises.length ? `<h3>Reprises du module</h3>${listeLiens(reprises, 'data-reprises-module')}` : '<p class="studio-petit">Ce module ne déclare aucune reprise.</p>'}${fichiers}${surfaceModuleReprises(f.module, fiche)}${ailleurs}`);
}

const TYPES_DEVINES = { texte: 'texte', nombre: 'nombre', date: 'date', booleen: 'oui ou non', mixte: 'mélangé', vide: 'vide' };

/** Colonne de gauche : choix du fichier et inventaire de sa feuille lue (ou de chaque feuille d'un classeur). */
function colonneInventaire(d) {
  if (!d.fichiers.length) return '<wf-alert variant="info" title="Aucun fichier d\'essai">Déposez un fichier d\'import d\'essai sur la fiche du module pour voir son inventaire et ce que la reprise en ferait.</wf-alert>';
  const options = d.fichiers.map((f) => `${f.nom === d.fichier ? '*' : ''}${elementFil(`${f.nom}${f.joue ? ' (joué par un scénario)' : ''}`)}`).join('|');
  const choix = `<wf-select data-reprise-fichier="${echapper(`${d.module}:${d.nom}`)}" label="Fichier d'essai" options="${echapper(options)}"></wf-select>`;
  const inv = d.inventaire;
  if (!inv) return `${choix}<p class="studio-petit">Aucun fichier du format de la source : choisissez-en un.</p>`;
  if (inv.erreur) return `${choix}<wf-alert variant="error" title="Fichier illisible">${echapper(inv.erreur.message)}</wf-alert>`;
  const forme = inv.format === 'csv'
    ? `CSV${inv.encodage ? ` en ${inv.encodage}` : ''}${inv.separateur ? `, séparateur « ${inv.separateur === '\t' ? 'tabulation' : inv.separateur} »` : ''}${inv.devine ? ' (deviné pour l\'affichage)' : ''}`
    : `classeur xlsx, ${pluriel(inv.feuilles.length, 'feuille')}`;
  const feuilles = inv.feuilles.map((f) => `<div class="studio-feuille" data-feuille="${echapper(f.nom ?? '')}">
${f.nom !== null ? `<h4>${echapper(`Feuille « ${f.nom} »${f.masquee ? ' (masquée)' : ''}`)}</h4>` : ''}
<p class="studio-petit">${echapper(`${pluriel(f.lignes, 'ligne')} de données, en-tête ligne ${f.ligneDEnTete}`)}</p>
<ul class="studio-inventaire" data-inventaire>${f.colonnes.map((c) => `<li data-colonne-fichier="${echapper(c.entete)}"><code>${echapper(c.entete || '(sans en-tête)')}</code> <span class="studio-petit">${echapper([TYPES_DEVINES[c.type] ?? c.type, c.vides ? `${pluriel(c.vides, 'cellule vide', 'cellules vides')}` : null].filter(Boolean).join(' · '))}</span>${c.distinctes?.length ? `<span class="studio-petit studio-distinctes">${echapper(`${c.distinctes.join(', ')}${c.plusDeVingt ? '…' : ''}`)}</span>` : ''}</li>`).join('')}</ul>
</div>`).join('');
  return `${choix}<p class="studio-petit">${echapper(forme)}</p>${feuilles}`;
}

/** Valeurs distinctes d'une colonne dans l'inventaire (feuille lue). */
function distinctesDe(d, colonne) {
  const inv = d.inventaire;
  if (!inv || inv.erreur) return [];
  const feuille = d.source?.format === 'xlsx' ? inv.feuilles.find((f) => f.nom === d.source.sheet) : inv.feuilles[0];
  return feuille?.colonnes.find((c) => c.entete === colonne)?.distinctes ?? [];
}

function ficheReprise(d) {
  const s = surfacesReprise(d);
  const element = { sorte: 'reprise', module: d.module, nom: d.nom };
  const correspondance = d.correspondance.map((x) => `<li data-correspondance="${echapper(x.colonne)}">${echapper(x.phrase)}${x.absenteDuFichier ? ' <wf-badge variant="warning">absente du fichier</wf-badge>' : ''}
${s ? `<div class="studio-formulaire-champs">${champColonne(d, x.colonne, x.membre)}${champFormat(d, x.colonne)}</div>${tableDesValeurs(d, x.colonne, distinctesDe(d, x.colonne))}` : ''}</li>`).join('');
  const sans = d.sansCorrespondance.length ? `<h4>Colonnes sans correspondance</h4>
<p class="studio-petit">Elles sont ignorées à la reprise, et le compte rendu le dit.</p>
<ul class="studio-correspondance" data-sans-correspondance>${d.sansCorrespondance.map((x) => `<li data-colonne-libre="${echapper(x.colonne)}">${echapper(x.feuille ? `« ${x.colonne} » (feuille « ${x.feuille} »)` : `« ${x.colonne} »`)}${s && !x.feuille ? `<div class="studio-formulaire-champs">${champColonne(d, x.colonne, null)}</div>` : ''}</li>`).join('')}</ul>` : '';
  const fixes = (d.valeursFixes ?? []).map((v, i) => `<li>${echapper(v.phrase)} ${s?.retraitsFixes[i] ?? ''}</li>`).join('');
  const exemptions = (d.exemptions ?? []).map((x, i) => `<li>${echapper(x.phrase)} ${s?.leves[i] ?? ''}</li>`).join('');
  const roles = d.roles.filter((r) => r.autorise).map((r) => ({ element: { sorte: 'role', module: d.module, nom: r.nom }, titre: r.label }));
  return `<div class="studio-fiche" data-modele-reprise="${echapper(`${d.module}:${d.nom}`)}">
${enteteFiche(d.label, echapper(`${d.module}:${d.nom} · ${libelleModule(d.module)}${d.entite ? ` · remplit « ${d.entite.label} »` : ''}`), `<div class="studio-actions-fiche">${s?.menu ?? ''}${boutonProposer({ sorte: 'reprise', module: d.module, nom: d.nom, libelle: `Reprise ${d.label}` })}</div>`)}
${s?.tete ?? ''}
${d.description ? `<p class="studio-phrase">${echapper(d.description)}</p>` : ''}
<p class="studio-phrase" data-phrase-source>${echapper(`Fichier lu : ${d.source.phrase}. ${d.identite}. ${d.existant.phrase.charAt(0).toUpperCase()}${d.existant.phrase.slice(1)}.`)}</p>
${s?.proprietes ?? ''}
<div class="studio-document-trois studio-reprise-trois">
  <section class="studio-document-colonne" aria-labelledby="titre-inventaire-reprise" data-colonne-inventaire>
    <h3 id="titre-inventaire-reprise">Inventaire du fichier</h3>
    ${colonneInventaire(d)}
  </section>
  <section class="studio-document-colonne" aria-labelledby="titre-correspondance-reprise" data-colonne-correspondance>
    <h3 id="titre-correspondance-reprise">Correspondance</h3>
    ${correspondance ? `<ul class="studio-correspondance">${correspondance}</ul>` : '<p class="studio-petit">Aucune colonne n\'est encore liée.</p>'}
    ${d.feuilleAbsente ? `<wf-alert variant="warning" title="Feuille absente">${echapper(`Le fichier choisi n'a pas de feuille « ${d.feuilleAbsente} ».`)}</wf-alert>` : ''}
    ${sans}
  </section>
  <section class="studio-document-colonne" aria-labelledby="titre-controle-reprise" data-colonne-apercu>
    <h3 id="titre-controle-reprise">Compte rendu du contrôle</h3>
    <div data-reprise-controle aria-live="polite">${zoneControle(element, d)}</div>
  </section>
</div>
<h3>Valeurs fixes</h3>
${fixes ? `<ul class="studio-liens" data-valeurs-fixes>${fixes}</ul>` : '<p class="studio-petit">Aucune valeur n\'est fixée pour toutes les lignes.</p>'}
${s?.fixer ?? ''}
<h3>États et circuits</h3>
${(d.etats ?? []).map((e) => `<p class="studio-petit">${echapper(e.phrase)}.</p>`).join('')}
<p class="studio-petit" data-phrase-circuits>${echapper(d.circuits.phrase)}.</p>
${s?.etats ?? ''}
${s?.circuits ?? ''}
<h3>Contrôles levés</h3>
${exemptions ? `<ul class="studio-liens" data-exemptions>${exemptions}</ul>` : '<p class="studio-petit">Aucun : toutes les règles de l\'objet s\'appliquent aux lignes reprises.</p>'}
${s?.exempter ?? ''}
${d.lignes ? `<h3>Lignes de composition</h3><p class="studio-petit" data-phrase-lignes>${echapper(d.lignes.phrase)}.</p>${s?.delierLignes ?? ''}` : ''}
<h3>Qui peut la lancer</h3>
${roles.length ? listeLiens(roles) : '<p class="studio-petit">Aucun rôle : la reprise ne peut être lancée par personne.</p>'}
${s?.roles ?? ''}
${blocUtilisePar(d.utilisePar)}
</div>`;
}

// ---- Compte rendu du contrôle -----------------------------------------------------------------------------

const ISSUES = { created: 'créée', updated: 'mise à jour', unchanged: 'inchangée', rejected: 'refusée' };

function zoneControle(element, d) {
  const a = etat.repriseControle?.pour === cleFiche(element) ? etat.repriseControle : null;
  if (!a) return '<p class="studio-petit" data-controle-chargement>Contrôle du fichier par le moteur de référence…</p>';
  if (a.erreur) return `<wf-alert variant="error" title="Contrôle impossible">${echapper(a.erreur)}</wf-alert>`;
  const c = a.controle;
  if (!c?.ok) return `<wf-alert variant="info" title="Pas de compte rendu" data-controle-impossible>${echapper(c?.raison ?? 'le contrôle n\'a pas abouti')}</wf-alert>`;
  const n = c.lot.counts;
  const comptes = `<dl class="studio-definitions studio-comptes-reprise" data-comptes-reprise>
<dt>Créées</dt><dd>${n.created}</dd><dt>Mises à jour</dt><dd>${n.updated}</dd><dt>Inchangées</dt><dd>${n.unchanged}</dd><dt>Refusées</dt><dd>${n.rejected}</dd><dt>Avec avertissement</dt><dd>${n.warnings}</dd>
</dl>`;
  const ignorees = c.lot.ignoredColumns.length ? `<p class="studio-petit" data-colonnes-ignorees>${echapper(`Colonnes ignorées : ${c.lot.ignoredColumns.join(', ')}.`)}</p>` : '';
  const lignes = c.lignes.length ? `<ul class="studio-correspondance" data-lignes-controle>${c.lignes.map((l) => `<li data-ligne-controle="${l.line}"><strong>${echapper(`${l.sheet ? `Feuille « ${l.sheet} », ligne` : 'Ligne'} ${l.line}`)}</strong> <wf-badge variant="${l.outcome === 'rejected' ? 'error' : 'warning'}">${echapper(ISSUES[l.outcome] ?? l.outcome)}</wf-badge><ul>${l.errors.map((x) => `<li class="studio-petit">${echapper(x.message)}</li>`).join('')}</ul></li>`).join('')}</ul>${c.total > c.lignes.length ? `<p class="studio-petit">${echapper(`et ${c.total - c.lignes.length} autres lignes`)}</p>` : ''}` : '<p class="studio-petit">Aucune ligne refusée ni avertie.</p>';
  const statut = n.rejected ? `<wf-badge variant="error" data-statut-controle="refus">${echapper(`${pluriel(n.rejected, 'ligne refusée', 'lignes refusées')} : le lot ne s'appliquerait pas`)}</wf-badge>` : '<wf-badge variant="success" data-statut-controle="ok">Le lot s\'appliquerait en entier</wf-badge>';
  return `<p class="studio-petit">${echapper(`« ${a.fichier} », contrôlé à blanc pour ${c.persona}, sur le jeu d'essai ${etat.projet?.brouillon ? 'du brouillon ouvert' : 'du projet'}.`)}</p>
${statut}
${comptes}
${ignorees}
${lignes}`;
}

/** Compte rendu de la reprise ouverte, pour le fichier choisi : calculé à part, après le dessin. */
export async function chargerControleReprise({ forcer = false } = {}) {
  const r = route();
  if (r.vue !== 'reprises' || r.element?.sorte !== 'reprise') return;
  const [element] = fichesReprises(r);
  const d = ficheDe(element);
  if (!d || d.erreur) return;
  const cle = JSON.stringify([cleFiche(element), d.fichier ?? null, etat.signatureProjet, d.empreinte]);
  if (!forcer && cle === etat.repriseControleCle && etat.repriseControle) return;
  etat.repriseControleCle = cle;
  etat.repriseControle = null;
  const zone = () => document.querySelector('[data-reprise-controle]');
  if (zone()) { zone().innerHTML = zoneControle(element, d); contenuPerime(); }
  if (!d.fichier) {
    etat.repriseControle = { pour: cleFiche(element), fichier: null, controle: { ok: false, raison: 'aucun fichier d\'import d\'essai à contrôler : déposez-en un sur la fiche du module' } };
  } else {
    const q = new URLSearchParams({ module: element.module, nom: element.nom, fichier: d.fichier });
    let a;
    try { a = await appeler('GET', `/api/reprises/controle?${q}`); } catch (x) { a = { erreur: x.message }; }
    if (etat.repriseControleCle !== cle) return;
    etat.repriseControle = { ...a, pour: cleFiche(element) };
  }
  if (zone()) { zone().innerHTML = zoneControle(element, ficheDe(element) ?? d); contenuPerime(); }
}

/** Choix d'un fichier d'essai dans la colonne de gauche (wf-select data-reprise-fichier). */
export function choisirFichierDeReprise(pour, indice) {
  const [module, nom] = pour.split(':');
  const d = ficheDe(fichesReprises(route())[0]) ?? null;
  const f = d?.fichiers?.[indice];
  if (!f || f.nom === d.fichier) return;
  etat.repriseFichier = { pour: `${module}:${nom}`, fichier: f.nom };
}
