// Studio, client : vue « Automatismes » du groupe « Modèle » (maquette UX-L5 ; docs/studio.md, « Automatismes »), en
// liste et fiche : traitements planifiés, services externes, numéros automatiques et réactions aux événements, chacun lu par sa phrase, avec ses
// réglages (surfaces-automatismes.js). Un traitement montre ses prochains passages et s'essaie à une date sur le jeu
// d'essai ; un service, ce qu'il échange et ce qui suit chacune de ses réponses ; un numéro, ce qu'il donnera.
import { adresseDe } from '../adresses.js';
import { appeler } from './api.js';
import { echapper, pluriel } from './commun.js';
import { dessiner } from './dessin.js';
import { etat, route } from './etat.js';
import {
  blocUtilisePar, boutonProposer, cleFiche, colonneObjets, enteteFiche, ficheDe, ficheIntrouvable, fonctionnalitesAvec, lienElement, ligneObjet, listeEtFiche,
  moduleIndex, modulesIndex, resumeModule, selonFiche,
} from './modele.js';
// Avant les surfaces : vue-objets.js charge saisie.js dans l'ordre qu'attendent les surfaces des objets (imports croisés).
import { moduleCourant } from './vue-objets.js';
import { statutSaisie } from './saisie.js';
import { apercuDuNumero, insererDansLeFormat, pageCreation, surfacesNumero, surfacesReaction, surfacesService, surfacesTraitement } from './surfaces-automatismes.js';

const aDesAutomatismes = (m) => fonctionnalitesAvec(m, 'automatismes').length > 0 || fonctionnalitesAvec(m, 'reactions').length > 0 || (m.numeros ?? []).length > 0;
const LIENS = { automatisme: ['module', 'fonctionnalite', 'nom'], reaction: ['module', 'fonctionnalite', 'nom'], numero: ['module', 'entite', 'nom'] };

export function fichesAutomatismes(r) {
  const e = r.element;
  if (LIENS[e?.sorte]) return [{ sorte: e.sorte, ...Object.fromEntries(LIENS[e.sorte].map((c) => [c, e[c]])) }];
  // La page d'ajout écrit dans un module : sa fiche garde la saisie.
  if (e?.sorte === 'nouvelAutomatisme') return etat.creationAutomatisme?.module ? [{ sorte: 'module', module: etat.creationAutomatisme.module }] : [];
  const m = moduleCourant(r, aDesAutomatismes);
  return m ? [{ sorte: 'module', module: m }] : [];
}

const GROUPES = [['job', 'Traitements planifiés'], ['service', 'Services externes'], ['autre', 'Autres automatismes'], ['numero', 'Numéros automatiques'], ['reaction', 'Réactions aux événements']];
const boutonAjouter = (module) => `<a class="studio-bouton-lien" href="${echapper(adresseDe({ sorte: 'nouvelAutomatisme', ...(module ? { module } : {}) }))}" data-ajouter-automatisme><wf-icon name="plus"></wf-icon>Ajouter un automatisme</a>`;

export function vueAutomatismes() {
  const r = route();
  const ajout = r.element?.sorte === 'nouvelAutomatisme';
  const [ouvert] = fichesAutomatismes(r);
  const actif = (e) => !ajout && ouvert && cleFiche(ouvert) === cleFiche(e);
  const plusieurs = modulesIndex().filter(aDesAutomatismes).length > 1;
  const detail = (texte, m) => (plusieurs ? `${texte} · ${m.label}` : texte);
  const lignes = { job: [], service: [], autre: [], numero: [], reaction: [] };
  for (const m of modulesIndex()) {
    for (const f of fonctionnalitesAvec(m, 'automatismes')) {
      for (const a of f.automatismes) {
        const element = { sorte: 'automatisme', module: m.nom, fonctionnalite: f.nom, nom: a.nom };
        lignes[lignes[a.type] ? a.type : 'autre'].push({ html: ligneObjet({ element, titre: a.label, detail: detail(f.label, m), actif: actif(element) }) });
      }
    }
    for (const f of fonctionnalitesAvec(m, 'reactions')) {
      for (const x of f.reactions) {
        const element = { sorte: 'reaction', module: m.nom, fonctionnalite: f.nom, nom: x.nom };
        lignes.reaction.push({ html: ligneObjet({ element, titre: x.label, detail: detail(f.label, m), actif: actif(element) }) });
      }
    }
    for (const n of m.numeros ?? []) {
      const element = { sorte: 'numero', module: m.nom, entite: n.entite, nom: n.nom };
      lignes.numero.push({ html: ligneObjet({ element, titre: n.label, detail: detail(`Par exemple ${n.exemple}`, m), actif: actif(element) }) });
    }
  }
  const groupes = GROUPES.filter(([cle]) => lignes[cle].length).map(([cle, titre]) => ({ cle, titre, nombre: String(lignes[cle].length), lignes: lignes[cle], deplie: true }));
  const total = groupes.reduce((n, g) => n + g.lignes.length, 0);
  const colonne = colonneObjets({
    vue: 'automatismes', titre: 'Automatismes', compte: pluriel(total, 'automatisme', 'automatismes'), groupes, ouvert: null,
    ajouter: total ? boutonAjouter(ouvert?.module) : '',
    vide: '<p class="studio-petit">Rien n\'est automatique dans cette application.</p>',
  });
  return listeEtFiche('automatismes', colonne, ajout ? pageCreation(boutonProposer) : detailAutomatismes(r, ouvert, total), ajout ? 'Ajouter un automatisme' : 'Fiche de l\'automatisme');
}

function detailAutomatismes(r, f, total) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun élément.');
  if (!f) return '<wf-empty title="Aucun module" icon="clock">Le modèle ne décrit encore aucun module.</wf-empty>';
  if (f.sorte === 'automatisme') return selonFiche(f, ficheAutomatisme);
  if (f.sorte === 'numero') return selonFiche(f, ficheNumero);
  if (f.sorte === 'reaction') return selonFiche(f, ficheReaction);
  const fiche = ficheDe(f);
  const ok = fiche && !fiche.erreur ? fiche : {};
  const reactions = (ok.reactions ?? []).map((x) => `<li data-reaction="${echapper(`${f.module}:${x.id}`)}">${echapper(x.phrase)} ${lienElement({ sorte: 'reaction', module: f.module, fonctionnalite: x.fonctionnalite, nom: x.id }, 'Ouvrir')}</li>`).join('');
  if (!total && !r.element) {
    return `<div class="studio-fiche">${statutSaisie(cleFiche(f))}<wf-empty title="Rien n'est automatique dans cette application" icon="clock" data-aucun-automatisme>Vous pouvez faire agir l'application à date fixe, appeler un autre système, ou numéroter des enregistrements.<div class="studio-actions">${boutonAjouter(f.module)}</div></wf-empty></div>`;
  }
  const elements = (ok.automatismes ?? []).map((a) => `<li data-automatisme-module="${echapper(`${f.module}:${a.fonctionnalite}:${a.nom}`)}">${lienElement({ sorte: 'automatisme', module: f.module, fonctionnalite: a.fonctionnalite, nom: a.nom }, a.label)} <span class="studio-petit">${echapper(a.typeLabel)}</span><p class="studio-phrase" data-phrase>${echapper(a.phrase)}</p></li>`).join('');
  const numeros = (ok.numeros ?? []).map((n) => `<li>${lienElement({ sorte: 'numero', module: f.module, entite: n.entite, nom: n.nom }, n.label)} <span class="studio-petit">${echapper(`Numéro automatique, par exemple ${n.exemple}`)}</span></li>`).join('');
  const contenu = `${elements || numeros ? `<h3>Automatismes du module</h3><ul class="studio-liens studio-automatismes" data-automatismes-module>${elements}${numeros}</ul>` : (fiche ? (reactions ? '' : '<p class="studio-petit">Rien n\'est automatique dans ce module.</p>') : '')}
${reactions ? `<h3>Réactions aux événements</h3><ul class="studio-regles" data-reactions>${reactions}</ul>` : ''}`;
  return `${statutSaisie(cleFiche(f))}${resumeModule(f.module, fiche, contenu)}`;
}

const section = (titre, contenu, attribut = '') => `<section class="studio-automatisme-section"${attribut ? ` ${attribut}` : ''}><h3>${echapper(titre)}</h3>${contenu}</section>`;
const lignesDe = (items, vide) => (items.length ? `<ul class="studio-liste">${items.map((x) => `<li>${x}</li>`).join('')}</ul>` : `<p class="studio-petit">${echapper(vide)}</p>`);
const ligneReaction = (r) => `<span>${echapper(r.phrase)}</span>${lienElement({ sorte: 'reaction', module: r.module, fonctionnalite: r.fonctionnalite, nom: r.id }, 'Ouvrir')}`;
const technique = (a) => `<details class="studio-technique"><summary>${echapper(`Description technique (fichier ${a.nom}.json)`)}</summary><pre><code>${echapper(a.document)}</code></pre></details>`;

function ficheAutomatisme(a) {
  const element = { sorte: 'automatisme', module: a.module, fonctionnalite: a.fonctionnalite, nom: a.nom, libelle: a.label };
  const fct = moduleIndex(a.module)?.fonctionnalites.find((x) => x.nom === a.fonctionnalite)?.label ?? a.fonctionnalite;
  const s = a.traitement ? surfacesTraitement(a) : a.service ? surfacesService(a) : null;
  const corps = a.traitement ? corpsTraitement(a, s) : a.service ? corpsService(a, s) : '';
  return `<div class="studio-fiche" data-modele-automatisme="${echapper(`${a.module}:${a.fonctionnalite}:${a.nom}`)}">
${enteteFiche(a.label, echapper(`${a.typeLabel} · ${fct}`), `<div class="studio-actions">${boutonProposer(element)}${s?.supprimer ?? ''}</div>`)}
${s?.tete ?? ''}
<p class="studio-phrase" data-phrase>${echapper(a.phrase)}</p>
${!s && a.description ? `<p class="studio-petit">${echapper(a.description)}</p>` : ''}
${corps}
${technique(a)}
${blocUtilisePar(a.utilisePar)}
</div>`;
}

function corpsTraitement(a, s) {
  const t = a.traitement;
  return `<div class="studio-automatisme-colonnes"><div>
${s.horaire}
${section('Ce qui se passe', `${lignesDe(t.reactions.map(ligneReaction), 'Rien encore : ce traitement passe, sans effet.')}${s.ajout}`, 'data-ce-qui-se-passe')}
${section('Essayer à une date', '<div data-essai-traitement aria-live="polite">' + zoneEssai() + '</div>')}
${section('Nom et description', s.proprietes)}
</div><aside class="studio-aside" aria-labelledby="titre-passages"><h2 id="titre-passages">Prochains passages</h2><div data-passages>${zonePassages()}</div></aside></div>`;
}

// ---- Essai d'un traitement, calculé à part après le dessin ---------------------------------------------------------------

const lecture = '<p class="studio-petit" role="status">Calcul en cours…</p>';
const illisible = (e) => `<p class="studio-petit">${echapper(e.indisponible ? 'Le modèle a des erreurs : corrigez-les pour voir ce que fera ce traitement.' : `Essai impossible : ${e.erreur}.`)}${e.indisponible ? ' <a href="#/anomalies">Voir les anomalies</a>' : ''}</p>`;

function zonePassages() {
  const e = etat.essaiTraitement;
  if (!e) return lecture;
  if (e.indisponible || e.erreur) return illisible(e);
  return `<ol class="studio-passages">${e.passages.map((p) => `<li>${echapper(p)}</li>`).join('')}</ol><p class="studio-petit">${echapper(`Calculés à partir du ${e.depart}, date du jeu d'essai. Si l'application est arrêtée à l'heure dite, un seul passage est rattrapé au redémarrage.`)}</p>`;
}

function zoneEssai() {
  const e = etat.essaiTraitement;
  if (!e) return lecture;
  if (e.indisponible || e.erreur) return illisible(e);
  const n = e.retenus?.total;
  const resultat = !e.retenus ? 'un passage, sans enregistrement.' : !n ? 'aucun enregistrement concerné.' : `${pluriel(n, 'enregistrement concerné', 'enregistrements concernés')} : ${e.retenus.premiers.map((x) => `« ${x} »`).join(', ')}${n > e.retenus.premiers.length ? '…' : ''}.`;
  return `<wf-input type="date" data-date-essai label="Date du passage" value="${echapper(e.date)}"></wf-input>
<p class="studio-automatisme-essai" data-resultat-essai>${echapper(`${e.passage.charAt(0).toUpperCase()}${e.passage.slice(1)} : ${resultat}`)}</p>
<p class="studio-petit">${n === 0 ? 'Ce n\'est pas une erreur : choisissez une date plus lointaine, ou complétez le jeu d\'essai. ' : ''}L'essai se fait sur le jeu d'essai. Il ne modifie rien et n'envoie rien.</p>`;
}

export async function chargerEssaiTraitement() {
  const r = route();
  const e = r.vue === 'automatismes' && r.element?.sorte === 'automatisme' ? r.element : null;
  const f = e && ficheDe({ sorte: 'automatisme', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom });
  // Aperçu d'un modèle de numéro : la page d'ajout le demande pour le modèle proposé.
  const format = document.querySelector('[data-creation-automatisme] .studio-champ-format [data-nom="format"] input')?.value;
  if (format && etat.apercuFormatDe !== format) {
    etat.apercuFormatDe = format;
    etat.apercuFormat = await appeler('GET', `/api/automatismes/format?format=${encodeURIComponent(format)}`).catch(() => null);
    const zone = document.querySelector('[data-apercu-numero]');
    if (zone && etat.apercuFormat) zone.innerHTML = apercuDuNumero(etat.apercuFormat);
  }
  if (!f?.traitement) return;
  const pour = `${e.module}:${e.fonctionnalite}/${e.nom}`;
  const date = etat.dateEssai?.pour === pour ? etat.dateEssai.date : null;
  const cle = JSON.stringify([pour, date, etat.signatureProjet, f.empreinte]);
  if (cle === etat.essaiTraitementCle && etat.essaiTraitement) return;
  if (!etat.essaiTraitementCle?.startsWith(`["${pour}"`)) etat.essaiTraitement = null;
  etat.essaiTraitementCle = cle;
  let essai;
  try { essai = await appeler('GET', `/api/automatismes/essai?${new URLSearchParams({ module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom, ...(date ? { date } : {}) })}`); } catch (x) { essai = { erreur: x.message }; }
  if (etat.essaiTraitementCle !== cle) return;
  etat.essaiTraitement = essai;
  const passages = document.querySelector('[data-passages]');
  if (passages) passages.innerHTML = zonePassages();
  const zone = document.querySelector('[data-essai-traitement]');
  if (!zone) return;
  // Le champ de date garde le focus : seul le résultat change sous lui.
  const garde = zone.contains(document.activeElement) && zone.querySelector('[data-resultat-essai]');
  const neuf = document.createElement('div');
  neuf.innerHTML = zoneEssai();
  if (garde && neuf.querySelector('[data-resultat-essai]')) garde.textContent = neuf.querySelector('[data-resultat-essai]').textContent;
  else zone.innerHTML = zoneEssai();
}

export function choisirDateEssai(date) {
  const e = route().element;
  if (!date || !e?.nom) return;
  etat.dateEssai = { pour: `${e.module}:${e.fonctionnalite}/${e.nom}`, date };
  chargerEssaiTraitement();
}

// ---- Service externe ---------------------------------------------------------------------------------------------------

const REPONSES = [['acceptee', 'Réponse acceptée'], ['refusee', 'Demande refusée'], ['muette', 'Service indisponible']];

function suiteDeLaReponse(appel, service) {
  if (etat.reponseService === 'refusee') return ['Aucun nouvel essai : le service a répondu non.', ...appel.echec.map((r) => r.phrase)];
  if (etat.reponseService === 'muette') return [service.tentatives ? `L'application réessaie ${service.tentatives} fois, pendant ${service.durees[service.tentatives]}.` : 'L\'application ne réessaie pas.', ...appel.echec.map((r) => r.phrase)];
  return appel.succes.length ? appel.succes.map((r) => r.phrase) : ['Rien de plus : la réponse n\'est pas gardée.'];
}

const duree = (min) => (min < 60 ? `${min} min` : `${min / 60} h`);

function corpsService(a, s) {
  const v = a.service;
  const n = s.tentatives;
  const frise = [['1', 'Premier envoi', 'tout de suite'], ...v.delais.slice(0, n).map((d, i) => [String(i + 2), 'Nouvel essai', `${duree(d)} après`]), ['!', 'Échec', 'ce qui suit un échec']];
  const reponse = etat.reponseService ?? 'acceptee';
  const appels = v.appels.map((x) => `${section(x.operation, `<p class="studio-petit">${echapper(`Quand « ${x.quand} » survient`)}${x.declencheurs.length ? ` (${x.declencheurs.map((d) => (d.element ? lienElement(d.element, d.label) : echapper(d.label))).join(', ')})` : ''}. ${lienElement({ sorte: 'reaction', module: x.reaction.module, fonctionnalite: x.reaction.fonctionnalite, nom: x.reaction.id }, 'Ouvrir la réaction')}</p>
<div class="studio-automatisme-echange"><div><h4>Ce que l'application envoie</h4>${lignesDe(x.envoie.map((l) => `<span>${echapper(l.champ)}</span><span class="studio-petit">depuis ${echapper(l.depuis)}</span>`), 'Rien.')}</div>
<div><h4>Ce qu'elle reçoit</h4>${lignesDe(x.recoit.map((l) => `<span>${echapper(l.champ)}</span>${l.vers ? `<span class="studio-petit">rangé dans ${echapper(l.vers)}</span>` : ''}`), 'Rien n\'est gardé de la réponse.')}</div></div>`, 'data-appel')}`).join('');
  const suites = v.appels.map((x) => `${v.appels.length > 1 ? `<h4>${echapper(x.operation)}</h4>` : ''}<ol class="studio-liste">${suiteDeLaReponse(x, v).map((t) => `<li>${echapper(t)}</li>`).join('')}</ol>`).join('');
  return `${appels || '<p class="studio-petit">Aucune réaction n\'appelle encore ce service.</p>'}
${s.essais}
<ol class="studio-automatisme-frise" data-frise-essais>${frise.map(([rang, titre, quand]) => `<li><strong>${echapper(rang === '!' ? titre : `${rang}. ${titre}`)}</strong><span class="studio-petit">${echapper(quand)}</span></li>`).join('')}</ol>
<p>${echapper(n ? `L'échec est retenu au bout d'${v.durees[n]}, si aucun essai n'a abouti.` : 'L\'échec est retenu dès le premier envoi manqué.')}</p>
${v.appels.length ? section('Ce qui se passe ensuite', `<wf-segmented data-reponse-service label="Réponse du service" items="${REPONSES.map(([cle, l]) => `${cle === reponse ? '*' : ''}${l}`).join('|')}"></wf-segmented>${suites}<p class="studio-petit">À l'essai, aucun appel ne part : les trois réponses sont simulées.</p>`, 'data-suites') : ''}
${section('Nom et description', s.proprietes)}
<aside class="studio-aside" aria-labelledby="titre-exploitant"><h2 id="titre-exploitant">À régler par l'exploitant</h2><p>L'adresse du service et son mot de passe se règlent au moment de l'installation. Ils ne figurent jamais dans le modèle.</p>
<details><summary>Contrat du service</summary><p class="studio-petit">${echapper(`${v.contrat.fichier}${v.contrat.version ? `, version ${v.contrat.version}` : ''}. L'assistant peut en importer une nouvelle version ; vous la relisez avant de la garder.`)}</p></details></aside>`;
}

// ---- Numéro automatique, réaction ------------------------------------------------------------------------------------------

function ficheNumero(n) {
  const s = surfacesNumero(n);
  const element = { sorte: 'module', module: n.module, libelle: `Numéro ${n.label}` };
  return `<div class="studio-fiche" data-modele-numero="${echapper(`${n.module}:${n.entite}:${n.nom}`)}">
${enteteFiche(n.label, `${echapper('Numéro automatique · ')}${lienElement({ sorte: 'entite', module: n.module, nom: n.entite }, n.entiteLabel)}`, `<div class="studio-actions">${boutonProposer(element)}${s.retirer}</div>`)}
${s.tete}
<p class="studio-phrase" data-phrase>${echapper(n.phrase)}</p>
<div class="studio-automatisme-colonnes"><div>
${s.formulaire}
<wf-alert variant="info" title="Aucun numéro n'est perdu ni donné deux fois">Les numéros déjà attribués ne changent pas si vous modifiez le format.</wf-alert>
<div class="studio-automatisme-section">${s.nom}</div>
</div><aside class="studio-aside" aria-labelledby="titre-apercu-numero"><h2 id="titre-apercu-numero">Aperçu</h2><div data-apercu-numero aria-live="polite">${apercuDuNumero(n)}</div></aside></div>
${blocUtilisePar(n.utilisePar)}
</div>`;
}

function ficheReaction(x) {
  const s = surfacesReaction(x);
  const element = { sorte: 'module', module: x.module, libelle: `Réaction ${x.label}` };
  return `<div class="studio-fiche" data-modele-reaction="${echapper(`${x.module}:${x.fonctionnalite}:${x.nom}`)}">
${enteteFiche(x.label, echapper(`Réaction à « ${x.evenement.label} »`), `<div class="studio-actions">${boutonProposer(element)}${s.retirer}</div>`)}
${s.tete}
<p class="studio-phrase" data-phrase>${echapper(x.phrase)}</p>
${x.conditionnee ? '<p class="studio-petit">Sous une condition écrite dans le modèle : l\'assistant peut la changer.</p>' : ''}
${section('Ce qui la déclenche', lignesDe(x.declencheurs.map((d) => (d.element ? lienElement(d.element, d.label) : echapper(d.label))), 'Rien ne déclenche encore cet événement dans ce module.'))}
${x.service ? section('Service appelé', `<p>${lienElement(x.service, x.service.label)}</p>`) : ''}
${s.message}
${s.transition ? section('Ce qui se passe', s.transition) : ''}
<div class="studio-automatisme-section">${s.nom}</div>
${blocUtilisePar(x.utilisePar)}
</div>`;
}

// ---- Gestes --------------------------------------------------------------------------------------------------------------

export function agirAutomatisme(action, cible) {
  if (action === 'automatisme-inserer') { insererDansLeFormat(cible); return; }
  if (action === 'automatisme-sorte') {
    etat.automatismeSorte = cible.dataset.sorte;
    etat.valeursPanneau = null;
    etat.apercuFormatDe = null;
    dessiner();
    document.querySelector(`[data-action="automatisme-sorte"][data-sorte="${cible.dataset.sorte}"]`)?.focus();
    chargerEssaiTraitement();
  }
}

export function choisirModuleAutomatisme(indice) {
  const m = etat.creationAutomatisme?.modules?.[indice];
  if (m) location.hash = adresseDe({ sorte: 'nouvelAutomatisme', module: m.nom });
}

export function montrerReponse(indice) {
  etat.reponseService = REPONSES[indice]?.[0] ?? 'acceptee';
  dessiner();
  document.querySelector('[data-reponse-service] [aria-pressed="true"], [data-reponse-service] [aria-checked="true"]')?.focus();
}
