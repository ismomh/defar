// Studio, client : vue « Documents » du groupe « Modèle » (docs/conception-documents.md, section 11, « Studio »,
// étape 7), en liste et fiche : les documents groupés par module ; la fiche d'un document en trois colonnes : à
// gauche l'inventaire du gabarit, au centre la correspondance en phrases, à droite l'aperçu du spécimen rendu par la
// référence à la fin d'un scénario ordinaire que l'analyste choisit, pour un persona, et « Approuver ce rendu ».
// Sans document choisi, le résumé du module : déposer un gabarit, ajouter un document. Saisies : surfaces-documents.js.
import * as S from '../interface.js';
import { adresseApi, appeler, JETON } from './api.js';
import { echapper, elementFil, pluriel } from './commun.js';
import { etat, route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, cleFiche, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, libelleModule, lienElement, ligneObjet, listeEtFiche, listeLiens, moduleIndex,
  modulesIndex, resumeModule, selonFiche,
} from './modele.js';
import { blocLignesRepetees, champSource, etatDesRangees, libelleEtatChamp, surfaceModuleDocuments, surfacesDocument } from './surfaces-documents.js';
import { moduleCourant } from './vue-objets.js';
import { contenuPerime } from './dessin.js';

const aDesDocuments = (m) => (m.documents ?? []).length > 0;

export function fichesDocuments(r) {
  const e = r.element;
  if (e?.sorte === 'document') return [{ sorte: 'document', module: e.module, nom: e.nom }];
  const m = r.element?.module ?? (modulesIndex().find(aDesDocuments) ?? modulesIndex().find((x) => !x.catalogue))?.nom ?? moduleCourant(r, aDesDocuments);
  return m ? [{ sorte: 'module', module: m }] : [];
}

export function vueDocuments() {
  const r = route();
  const [ouvert] = fichesDocuments(r);
  const groupes = modulesIndex().filter(aDesDocuments).map((m) => ({
    cle: m.nom,
    titre: m.label,
    nombre: String(m.documents.length),
    lignes: m.documents.map((d) => ({ html: ligneObjet({ element: { sorte: 'document', module: m.nom, nom: d.nom }, titre: d.label, detail: d.label !== d.nom ? d.nom : '', actif: ouvert?.sorte === 'document' && ouvert.module === m.nom && ouvert.nom === d.nom }) })),
  }));
  const total = groupes.reduce((n, g) => n + Number(g.nombre), 0);
  const colonne = colonneObjets({
    vue: 'documents', titre: 'Documents', compte: pluriel(total, 'document'), groupes, ouvert: moduleCourant(r, aDesDocuments),
    vide: '<wf-empty title="Aucun document" icon="file">Le modèle ne déclare aucun document : déposez un gabarit puis « Ajouter un document », sur la fiche du module.</wf-empty>',
  });
  return listeEtFiche('documents', colonne, detailDocuments(r, ouvert), 'Fiche du document');
}

function detailDocuments(r, f) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="file">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'document') return selonFiche(f, ficheDocument);
  const docs = (moduleIndex(f.module)?.documents ?? []).map((d) => ({ element: { sorte: 'document', module: f.module, nom: d.nom }, titre: d.label }));
  const autres = modulesIndex().filter((m) => m.nom !== f.module && !aDesDocuments(m) && !m.catalogue);
  const ailleurs = autres.length ? `<p class="studio-petit" data-autres-modules-documents>Autres modules : ${autres.map((m) => lienElement({ sorte: 'module', module: m.nom, vue: 'documents' }, m.label)).join(', ')}.</p>` : '';
  const fiche = ficheDe(f);
  const gabarits = fiche?.gabarits?.length ? `<h3>Gabarits déposés</h3><ul class="studio-liens" data-gabarits-module>${fiche.gabarits.map((g) => `<li>${echapper(g.nom)}${g.cite ? '' : ' <span class="studio-petit">(aucun document ne le cite)</span>'}</li>`).join('')}</ul>` : '';
  return resumeModule(f.module, fiche, `${docs.length ? `<h3>Documents du module</h3>${listeLiens(docs, 'data-documents-module')}` : '<p class="studio-petit">Ce module ne déclare aucun document.</p>'}${gabarits}${surfaceModuleDocuments(f.module, fiche, moduleIndex(f.module)?.entites ?? [])}${ailleurs}`);
}

const ETATS_APPROBATION = {
  approuve: ['success', 'Rendu approuvé'],
  'non-approuve': ['warning', 'Rendu non approuvé'],
  'version-changee': ['warning', 'Non approuvé sur sa version courante'],
};

/** Valeurs de l'aperçu, [nom, texte] ; les rangées que rien ne remplit, toujours les dernières, tiennent en une ligne. */
function valeursDuRendu(d, valeurs) {
  const absente = (v) => v === null || v === undefined;
  const sautees = new Set();
  const vides = [];
  for (const r of (d.rangees ?? []).filter((x) => x.etat === 'lie')) {
    const noms = (i) => r.correspondance.map((x) => `${r.prefixe}.${i}.${x.colonne}`).filter((n) => Object.hasOwn(valeurs, n));
    let premiere = r.nombre + 1;
    while (premiere > 1 && noms(premiere - 1).every((n) => absente(valeurs[n]))) premiere -= 1;
    if (premiere > r.nombre) continue;
    for (let i = premiere; i <= r.nombre; i += 1) for (const n of noms(i)) sautees.add(n);
    vides.push([premiere === r.nombre ? `${r.prefixe}.${premiere}` : `${r.prefixe}.${premiere} à ${r.nombre}`, premiere === r.nombre ? 'rangée vide' : 'rangées vides']);
  }
  return [...Object.entries(valeurs).filter(([n]) => !sautees.has(n)).map(([n, v]) => [n, texteValeur(v)]), ...vides];
}

function ficheDocument(d) {
  const s = surfacesDocument(d);
  const element = { sorte: 'document', module: d.module, nom: d.nom };
  const g = d.gabarit;
  // Champs numérotés d'un groupe de rangées : une seule entrée, à la place du premier (docs/conception-rapports.md, R7).
  const vues = new Set();
  const rangeesDe = (c) => {
    const r = c.rangees && (d.rangees ?? []).find((x) => x.prefixe === c.rangees);
    if (!r) return null;
    if (vues.has(r.prefixe)) return '';
    vues.add(r.prefixe);
    const { etat: e, libelle } = etatDesRangees(d, r);
    return `<li data-rangees="${echapper(r.prefixe)}"><code>${echapper(`${r.prefixe}.1`)}</code> à <code>${echapper(`${r.prefixe}.${r.nombre}`)}</code> <span class="studio-petit">${echapper(`${pluriel(r.nombre, 'rangée')} · ${r.colonnes.map((x) => x.nom).join(', ')}`)}</span> <wf-badge variant="${e === 'lie' ? 'success' : 'warning'}">${echapper(libelle)}</wf-badge></li>`;
  };
  const inventaire = g?.absent ? `<wf-alert variant="error" title="Gabarit absent">${echapper(`Aucun fichier « ${g.nom} » dans le module : déposez-le d'abord.`)}</wf-alert>`
    : g?.illisible ? `<wf-alert variant="error" title="Gabarit illisible">${echapper(`« ${g.nom} » ne se lit pas comme un PDF à champs.`)}</wf-alert>`
      : `<p class="studio-petit">${echapper(`${g?.nom ?? '—'} · ${pluriel(g?.pages ?? 0, 'page')} · ${pluriel(d.inventaire.length, 'champ')}`)}</p>
<ul class="studio-inventaire" data-inventaire>${d.inventaire.map((c) => rangeesDe(c) ?? `<li data-champ-gabarit="${echapper(c.nom)}"><code>${echapper(c.nom)}</code> <span class="studio-petit">${echapper([c.typeLabel, c.multiligne && 'plusieurs lignes', c.options && `options : ${c.options.join(', ')}`].filter(Boolean).join(' · '))}</span> <wf-badge variant="${c.etat === 'lie' ? 'success' : c.etat === 'vide' ? 'neutral' : 'warning'}">${echapper(libelleEtatChamp(c.etat))}</wf-badge></li>`).join('')}</ul>`;
  const lignes = d.correspondance.map((x) => `<li data-correspondance="${echapper(x.champ)}"><strong>${echapper(x.champ)}</strong> : ${echapper(x.phrase)}${x.horsGabarit ? ' <wf-badge variant="error">absent du gabarit</wf-badge>' : ''}</li>`).join('');
  const vides = d.vides.length ? `<p class="studio-petit" data-champs-vides>${echapper(`Laissés vides : ${d.vides.map((v) => v.champ).join(', ')}.`)}</p>` : '';
  const libres = d.inventaire.filter((c) => c.etat === 'libre' && !c.rangees);
  const sources = s && d.inventaire.length ? `<details class="studio-technique" data-sources-document><summary>Changer ce que montre un champ</summary><div class="studio-formulaire-champs">${d.inventaire.filter((c) => !(c.rangees && c.etat === 'lie')).map((c) => champSource(d, c)).join('\n')}</div></details>` : '';
  const roles = d.roles.filter((r) => r.autorise).map((r) => ({ element: { sorte: 'role', module: d.module, nom: r.nom }, titre: r.label }));
  const productions = (d.productions ?? []).map((p, i) => `<li>${lienElement({ sorte: 'transition', module: d.module, fonctionnalite: p.fonctionnalite, cycle: p.cycle, nom: p.transition }, p.label)} <span class="studio-petit">${echapper(`joint à « ${p.attribut} »`)}</span> ${s?.retraits[i] ?? ''}</li>`).join('');
  return `<div class="studio-fiche" data-modele-document="${echapper(`${d.module}:${d.nom}`)}">
${enteteFiche(d.label, echapper(`${d.module}:${d.nom} · ${libelleModule(d.module)}${d.entite ? ` · rempli depuis « ${d.entite.label} »` : ''}`), `<div class="studio-actions-fiche">${s?.menu ?? ''}${boutonProposer({ sorte: 'document', module: d.module, nom: d.nom, libelle: `Document ${d.label}` })}</div>`)}
${s?.tete ?? ''}
${d.description ? `<p class="studio-phrase">${echapper(d.description)}</p>` : ''}
${s?.proprietes ?? ''}
<div class="studio-document-trois">
  <section class="studio-document-colonne" aria-labelledby="titre-inventaire" data-colonne-inventaire>
    <h3 id="titre-inventaire">Inventaire du gabarit</h3>
    ${inventaire}
  </section>
  <section class="studio-document-colonne" aria-labelledby="titre-correspondance" data-colonne-correspondance>
    <h3 id="titre-correspondance">Correspondance</h3>
    ${lignes ? `<ul class="studio-correspondance">${lignes}</ul>` : '<p class="studio-petit">Aucun champ n\'est encore lié.</p>'}
    ${vides}
    ${libres.length ? `<wf-alert variant="warning" title="${echapper(`${pluriel(libres.length, 'champ')} ni ${libres.length > 1 ? 'liés' : 'lié'} ni ${libres.length > 1 ? 'laissés vides' : 'laissé vide'}`)}">${echapper(libres.map((c) => c.nom).join(', '))}</wf-alert>` : ''}
    ${sources}
    ${(d.rangees ?? []).map((r) => blocLignesRepetees(d, r)).join('\n')}
  </section>
  <section class="studio-document-colonne" aria-labelledby="titre-apercu-document" data-colonne-apercu>
    <h3 id="titre-apercu-document">Aperçu du spécimen</h3>
    <div data-document-apercu aria-live="polite">${zoneApercuDocument(element, d)}</div>
  </section>
</div>
<h3>Qui l'obtient à la demande</h3>
${roles.length ? listeLiens(roles) : '<p class="studio-petit">Aucun rôle : le document n\'est obtenu qu\'une fois produit.</p>'}
${s?.roles ?? ''}
<h3>Production figée</h3>
${productions ? `<ul class="studio-liens" data-productions>${productions}</ul>` : '<p class="studio-petit">Le document n\'est produit à la clôture d\'aucune transition.</p>'}
${s?.production ?? ''}
${d.specimens ? `<p class="studio-petit" data-specimens>${echapper(`Signatures rendues depuis le registre des spécimens : ${d.specimens.label}.`)}</p>` : ''}
${blocUtilisePar(d.utilisePar)}
</div>`;
}

// ---- Aperçu et approbation -------------------------------------------------------------------------------

const NOM_ANALYSTE = 'defar-studio-analyste';
export function nomRetenu() {
  if (etat.documentPar !== undefined) return etat.documentPar;
  try { etat.documentPar = localStorage.getItem(NOM_ANALYSTE) ?? ''; } catch { etat.documentPar = ''; }
  return etat.documentPar;
}
export function retenirNom(v) {
  etat.documentPar = v;
  try { localStorage.setItem(NOM_ANALYSTE, v); } catch { /* sans stockage, le nom vaut pour la page */ }
}

const texteValeur = (v) => {
  if (v === null || v === undefined || v === '') return '—';
  if (v === true) return 'coché';
  if (v === false) return 'décoché';
  if (typeof v === 'object' && 'image' in v) return v.image ? 'signature rendue depuis le spécimen' : 'aucun spécimen : emplacement laissé vide';
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
};

function zoneApercuDocument(element, d) {
  const a = etat.documentApercu?.pour === cleFiche(element) ? etat.documentApercu : null;
  if (!a) return '<p class="studio-petit" data-apercu-chargement>Calcul de l\'aperçu : le scénario est joué par le moteur de référence…</p>';
  if (a.erreur) return `<wf-alert variant="error" title="Aperçu impossible">${echapper(a.erreur)}</wf-alert>`;
  const { choix, choisi, rendu } = a;
  if (!choisi) return `<wf-alert variant="info" title="Aucun scénario à rejouer">${echapper(rendu.raison)}</wf-alert>`;
  const optionsScenarios = choix.scenarios.map((x) => `${x.id === choisi.scenario ? '*' : ''}${elementFil(x.label)}`).join('|');
  const optionsPersonas = choix.personas.map((x) => `${x.id === choisi.persona ? '*' : ''}${elementFil(x.label)}`).join('|');
  const approbation = d.approbation;
  const memeChoix = approbation && approbation.scenario === choisi.scenario && approbation.persona === choisi.persona && approbation.enregistrement === choisi.enregistrement;
  const quand = approbation ? `par ${approbation.par} le ${S.horlogeEnClair(String(approbation.le).slice(0, 10))}, à la fin du scénario ${choix.scenarios.find((x) => x.id === approbation.scenario)?.label ?? approbation.scenario}, pour ${choix.personas.find((x) => x.id === approbation.persona)?.label ?? approbation.persona}` : '';
  // État sur les empreintes (gabarit, définition, police), calculé par la fiche sans rien rejouer : une version
  // changée depuis l'approbation se voit ici, avant le bon (décision 9).
  const etatApprobation = !approbation ? `<wf-badge variant="warning" data-etat-approbation="non-approuve">${echapper(ETATS_APPROBATION['non-approuve'][1])}</wf-badge>`
    : approbation.etat === 'version-changee'
      ? `<p class="studio-petit" data-etat-approbation="version-changee"><wf-badge variant="warning">${echapper(ETATS_APPROBATION['version-changee'][1])}</wf-badge> ${echapper(`Rendu approuvé ${quand}, mais ${approbation.raison ?? 'le document a changé depuis'} : approuvez de nouveau.`)}</p>`
      : `<p class="studio-petit" data-etat-approbation="approuve">${echapper(`Rendu approuvé ${quand}. Le bon de livraison rejoue ce scénario et recompare les valeurs.`)}</p>`;
  const valeurs = rendu.ok ? `<dl class="studio-definitions studio-valeurs-document" data-valeurs-document>${valeursDuRendu(d, rendu.valeurs).map(([k, v]) => `<dt>${echapper(k).replaceAll('.', '.<wbr>')}</dt><dd>${echapper(v)}</dd>`).join('')}</dl>` : `<wf-alert variant="warning" title="Pas de rendu" data-rendu-impossible>${echapper(rendu.raison)}</wf-alert>`;
  const parametres = new URLSearchParams({ module: d.module, nom: d.nom, scenario: choisi.scenario, enregistrement: choisi.enregistrement, persona: choisi.persona, format: 'pdf', jeton: JETON });
  const nom = nomRetenu();
  return `<div class="studio-vu-par studio-vu-par-document">
  <wf-select data-document-choix="scenario" label="À la fin du scénario" options="${echapper(optionsScenarios)}"></wf-select>
  <wf-select data-document-choix="persona" label="Pour" options="${echapper(optionsPersonas)}"></wf-select>
</div>
${etatApprobation}
${valeurs}
${rendu.ok ? `<p class="studio-petit"><a href="${echapper(adresseApi(`/api/documents/apercu?${parametres}`))}" download data-telecharger-apercu>Télécharger le PDF de cet aperçu</a> (« Document non définitif »).</p>
<div class="studio-approbation" data-approbation>
  <wf-input data-document-par label="Votre nom" value="${echapper(nom)}" hint="Consigné dans l'approbation (signoffs.json)"></wf-input>
  <wf-button primary icon="check" data-action="approuver-rendu" data-module="${echapper(d.module)}" data-nom="${echapper(d.nom)}">${memeChoix ? 'Approuver de nouveau ce rendu' : 'Approuver ce rendu'}</wf-button>
</div>` : ''}
<p class="studio-petit">Rendu par le moteur de référence à la fin du scénario, jamais tenu à l'écart ; l'approbation s'écrit ${etat.projet?.brouillon ? 'dans le brouillon ouvert' : 'dans le projet'}.</p>`;
}

/** Aperçu du document ouvert pour le scénario et le persona choisis : calculé à part, après le dessin. */
export async function chargerApercuDocument({ forcer = false } = {}) {
  const r = route();
  if (r.vue !== 'documents' || r.element?.sorte !== 'document') return;
  const element = { sorte: 'document', module: r.element.module, nom: r.element.nom };
  const d = ficheDe(element);
  if (!d || d.erreur) return;
  const choix = etat.documentChoix?.pour === cleFiche(element) ? etat.documentChoix : null;
  const cle = JSON.stringify([cleFiche(element), choix?.scenario ?? null, choix?.persona ?? null, etat.signatureProjet, d.empreinte]);
  if (!forcer && cle === etat.documentApercuCle && etat.documentApercu) return;
  etat.documentApercuCle = cle;
  etat.documentApercu = null;
  const zone = () => document.querySelector('[data-document-apercu]');
  if (zone()) { zone().innerHTML = zoneApercuDocument(element, d); contenuPerime(); }
  const q = new URLSearchParams({ module: element.module, nom: element.nom, ...(choix?.scenario ? { scenario: choix.scenario } : {}), ...(choix?.persona ? { persona: choix.persona } : {}) });
  let a;
  try { a = await appeler('GET', `/api/documents/apercu?${q}`); } catch (x) { a = { erreur: x.message }; }
  if (etat.documentApercuCle !== cle) return;
  etat.documentApercu = { ...a, pour: cleFiche(element) };
  if (zone()) { zone().innerHTML = zoneApercuDocument(element, ficheDe(element) ?? d); contenuPerime(); }
}

/** Choix d'un scénario ou d'un persona dans l'aperçu (wf-select data-document-choix). */
export function choisirDansLApercu(quoi, indice) {
  const a = etat.documentApercu;
  if (!a?.choix) return;
  const courant = { scenario: a.choisi?.scenario, persona: a.choisi?.persona };
  if (quoi === 'scenario') {
    const s = a.choix.scenarios[indice];
    if (!s || s.id === courant.scenario) return;
    courant.scenario = s.id;
    courant.persona = s.persona ?? courant.persona;
  } else {
    const p = a.choix.personas[indice];
    if (!p || p.id === courant.persona) return;
    courant.persona = p.id;
  }
  etat.documentChoix = { pour: a.pour, ...courant };
  chargerApercuDocument();
}

/** « Approuver ce rendu » : le rendu montré, approuvé par l'analyste (POST /api/documents/approuver). */
export async function approuverRendu(module, nom) {
  const a = etat.documentApercu;
  if (!a?.rendu?.ok) throw new Error('aucun rendu à approuver');
  const par = (etat.documentPar ?? '').trim();
  if (!par) throw new Error('indiquez votre nom : il est consigné dans l\'approbation');
  try {
    const r = await appeler('POST', '/api/documents/approuver', { module, nom, scenario: a.choisi.scenario, enregistrement: a.choisi.enregistrement, persona: a.choisi.persona, par, valeurs: a.rendu.valeurs });
    return r;
  } catch (e) {
    // Le rendu a changé depuis son affichage : le nouveau est montré, à relire avant d'approuver.
    if (e.code === 'rendu-change' && e.donnees?.apercu) etat.documentApercu = { ...e.donnees.apercu, pour: a.pour };
    throw e;
  }
}
