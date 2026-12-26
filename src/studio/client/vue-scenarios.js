// Studio, client : vue « Scénarios » du groupe « Modèle » (docs/conception-ecrans-scenarios.md, sections 6 et 7), en
// liste et fiche : les scénarios groupés par module et fonctionnalité, avec l'état de leur dernier passage ; la fiche
// d'un scénario : ce qu'il démontre et vérifie, sa situation de départ, ses étapes en phrases avec ce qu'on en attend,
// et, une fois joué, ce qui est vérifié ou non. Un résultat dépassé par une modification n'est plus montré comme vrai,
// et une panne n'efface pas le résultat d'avant. Sans scénario choisi : le bilan, et les fonctionnalités sans scénario.
import { adresseDe } from '../adresses.js';
import { appeler } from './api.js';
import { amenerEnHaut, date, echapper, pluriel } from './commun.js';
import { charger, dessiner } from './dessin.js';
import { etat, route } from './etat.js';
import { enLecture } from './saisie.js';
import { adresseNouveau, chargerVocabulaire, confirmationEtape, constatsDeLEtape, formulaireEtape, menuEtape, menuScenario, pageNouveauScenario, surfacesDuScenario } from './surfaces-scenarios.js';
import { boutonProposer, colonneObjets, enteteFiche, ficheIntrouvable, lienElement, ligneObjet, listeEtFiche, modulesIndex, selonFiche } from './modele.js';

const ETATS = { vert: 'Vert', rouge: 'Rouge', périmé: 'À jouer de nouveau', 'non joué': 'Non joué' };
/** Au-delà, une étape verte se replie sur sa phrase : le passage reste lisible d'un coup d'œil. */
const LONG = 8;

const elementDe = (e) => ({ sorte: 'scenario', module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom });
const idDe = (e) => `${e.module}:${e.nom}`;
const liste = () => etat.scenarios?.scenarios ?? [];
const erreursDuModele = () => etat.projet?.validation.erreurs ?? 0;

export function fichesScenarios(r) {
  if (r.creation) return [{ sorte: 'fonctionnalite', module: r.creation.module, nom: r.creation.fonctionnalite }];
  return r.element?.sorte === 'scenario' ? [elementDe(r.element)] : [];
}

/** Liste des scénarios et dernier passage de celui qui est ouvert, lus avec le reste de la page. */
export async function chargerScenarios(r) {
  const e = r.element?.sorte === 'scenario' ? r.element : null;
  const q = e ? new URLSearchParams({ module: e.module, fonctionnalite: e.fonctionnalite, nom: e.nom }) : null;
  const [scenarios, passage] = await Promise.all([appeler('GET', '/api/scenarios'), q ? appeler('GET', `/api/scenarios/passage?${q}`).catch(() => null) : null, chargerVocabulaire(r)]);
  if (JSON.stringify(route()) !== JSON.stringify(r)) return; // la personne a déjà ouvert une autre page
  etat.scenarios = scenarios;
  etat.passage = passage && { ...passage, pour: idDe(e) };
}

/** « Jouer », « Rejouer » et « Tout rejouer » depuis cette page. */
export async function jouerDepuisLaPage(id) {
  etat.jeuEnCours = id ?? '*';
  etat.passageArrete = null;
  dessiner();
  let panne = null;
  try {
    await appeler('POST', '/api/scenarios/jouer', id ? { scenario: id } : {});
  } catch (e) {
    panne = e.message;
  }
  etat.jeuEnCours = null;
  if (panne) etat.passageArrete = { id: id ?? '*', message: panne };
  await charger();
  dessiner();
  const rouge = document.querySelector('[data-etape-scenario].est-rouge');
  if (rouge) amenerEnHaut(rouge);
}

const etatEnClair = (s) => `${ETATS[s.etat] ?? s.etat}${s.etat === 'rouge' && s.etape ? ` à l'étape ${s.etape}` : ''}`;
const CLASSES = { vert: 'est-vert', rouge: 'est-rouge', périmé: 'est-perime', 'non joué': '' };

export function vueScenarios() {
  const r = route();
  const ouvert = r.element?.sorte === 'scenario' ? idDe(r.element) : null;
  const tous = liste();
  const groupes = modulesIndex().filter((m) => tous.some((s) => s.module === m.nom)).map((m) => {
    const duModule = tous.filter((s) => s.module === m.nom);
    return {
      cle: m.nom, titre: m.label, nombre: String(duModule.length),
      lignes: m.fonctionnalites.flatMap((f) => {
        const lignes = duModule.filter((s) => s.fonctionnalite === f.nom);
        return lignes.length ? [{ sousTitre: f.label }, ...lignes.map((s) => ({ html: ligneObjet({ element: elementDe(s), titre: s.label, detail: [etatEnClair(s), s.tenu && 'tenu à l\'écart'].filter(Boolean).join(' · '), actif: ouvert === idDe(s), data: ` data-etat-scenario="${echapper(s.etat)}"` }) }))] : [];
      }),
    };
  });
  const colonne = colonneObjets({
    vue: 'scenarios', titre: 'Scénarios', compte: pluriel(tous.length, 'scénario'), groupes, ouvert: r.element?.module ?? r.creation?.module ?? groupes[0]?.cle,
    vide: '<wf-empty title="Aucun scénario" icon="check">Un scénario montre un cas concret : qui agit, ce qu\'il fait, et ce qu\'on en attend.</wf-empty>',
  });
  return listeEtFiche('scenarios', colonne, detail(r), 'Fiche du scénario');
}

function boutonJouer(id, deja) {
  const enCours = etat.jeuEnCours !== null;
  const cible = id === '*' ? 'data-action="scenarios-jouer"' : `data-action="scenario-jouer" data-scenario="${echapper(id)}"`;
  const texte = enCours ? 'En cours…' : id === '*' ? (deja ? 'Tout rejouer' : 'Tout jouer') : deja ? 'Rejouer' : 'Jouer';
  return `<wf-button primary icon="play" ${cible}${enCours || erreursDuModele() ? ' disabled' : ''}>${texte}</wf-button>`;
}

/** Ce qui empêche de jouer, ou ce qui a arrêté le dernier passage. */
function alertes(id) {
  const n = erreursDuModele();
  const a = etat.passageArrete;
  return `${n ? `<wf-alert variant="warning" title="${echapper(`Le modèle a ${pluriel(n, 'erreur')}`)}" data-scenario-bloque>Aucun scénario ne peut se jouer tant qu'${n > 1 ? 'elles restent' : 'elle reste'}. <a href="#/anomalies">${n > 1 ? `Voir les ${n} erreurs` : 'Voir l\'erreur'}</a></wf-alert>` : ''}
${etat.scenarios && !etat.scenarios.personnes ? '<wf-alert variant="info" title="Le jeu d\'essai n\'a encore personne" data-scenario-sans-personne>Un scénario a besoin de quelqu\'un qui agit. <a href="#/modele/essai">Ajouter une personne et son rôle</a></wf-alert>' : ''}
${a && (a.id === id || a.id === '*' || id === '*') ? `<wf-alert variant="error" title="Le passage s'est arrêté" data-passage-arrete>${echapper(`${a.message}. Vos étapes sont enregistrées, et aucun résultat n'a été gardé.`)}</wf-alert>` : ''}`;
}

function detail(r) {
  if (r.adresseInvalide) return ficheIntrouvable('Cette adresse ne désigne aucun scénario.');
  if (r.creation) return pageNouveauScenario(r);
  if (r.element?.sorte === 'scenario') return selonFiche(elementDe(r.element), ficheScenario);
  const module = r.element?.module ?? null;
  const tous = liste().filter((s) => !module || s.module === module);
  const nombre = (e) => tous.filter((s) => s.etat === e).length;
  const tuile = (n, titre, cle) => `<div class="studio-tuile" data-compte-scenarios="${cle}"><span class="studio-nombre">${n}</span><span class="studio-petit">${echapper(titre)}</span></div>`;
  const rouges = tous.filter((s) => s.etat === 'rouge');
  const sans = modulesIndex().filter((m) => !module || m.nom === module).flatMap((m) => m.fonctionnalites.filter((f) => !liste().some((s) => s.module === m.nom && s.fonctionnalite === f.nom)).map((f) => ({ m, f })));
  const avec = modulesIndex().filter((x) => !module || x.nom === module).flatMap((x) => x.fonctionnalites.filter((f) => !sans.some((y) => y.m === x && y.f === f)).map((f) => ({ m: x, f })));
  const ecrire = (x, f) => `<a href="${echapper(adresseNouveau(x.nom, f.nom))}">Écrire un scénario<span class="wf-sr"> pour ${echapper(f.label)}</span></a>`;
  const m = module ? modulesIndex().find((x) => x.nom === module) : null;
  const joues = tous.some((s) => s.etat !== 'non joué');
  return `<div class="studio-fiche" data-bilan-scenarios>
${enteteFiche(m ? `Scénarios du module « ${m.label} »` : 'Tous les scénarios', 'Joués sur le moteur de référence, avec les données du jeu d\'essai. Ceux tenus à l\'écart de l\'assistant y sont aussi.', tous.length ? `<div class="studio-actions-fiche">${boutonJouer('*', joues)}</div>` : '')}
${alertes('*')}
${tous.length ? `<div class="studio-tuiles" aria-live="polite">${tuile(nombre('vert'), 'Verts', 'vert')}${tuile(nombre('rouge'), 'Rouges', 'rouge')}${tuile(nombre('périmé'), 'À jouer de nouveau', 'perime')}${tuile(nombre('non joué'), 'Non joués', 'non-joue')}</div>` : ''}
${rouges.length ? `<h3>À regarder</h3><ul class="studio-liens" data-scenarios-rouges>${rouges.map((s) => `<li>${lienElement(elementDe(s), s.label)} <span class="studio-petit">${echapper(etatEnClair(s))}</span></li>`).join('')}</ul>` : ''}
${sans.length ? `<h3>Fonctionnalités sans scénario</h3><ul class="studio-liens" data-sans-scenario>${sans.map(({ m: x, f }) => `<li>${lienElement({ sorte: 'fonctionnalite', module: x.nom, nom: f.nom }, f.label)}${m ? '' : ` <span class="studio-petit">${echapper(x.label)}</span>`} · ${ecrire(x, f)}</li>`).join('')}</ul>` : ''}
${avec.length ? `<h3>Ajouter un scénario</h3><ul class="studio-liens" data-ajouter-scenario>${avec.map(({ m: x, f }) => `<li>${echapper(f.label)}${m ? '' : ` <span class="studio-petit">${echapper(x.label)}</span>`} · ${ecrire(x, f)}</li>`).join('')}</ul>` : ''}
<p class="studio-petit">Un passage n'est gardé que tant que le studio reste ouvert : seul le bon de livraison fait preuve.</p>
</div>`;
}

/** Sous le titre : l'état du dernier passage, en clair. */
function etatDuPassage(p, n) {
  if (etat.jeuEnCours) return '<span class="studio-scenario-etat">En cours</span>';
  if (!p || p.etat === 'non joué') return `<span class="studio-scenario-etat">Non joué</span>${pluriel(n, 'étape')}`;
  if (p.etat === 'périmé') return '<span class="studio-scenario-etat est-perime">À jouer de nouveau</span>';
  return `<span class="studio-scenario-etat ${CLASSES[p.etat]}">${p.etat === 'vert' ? 'Vert' : p.etape ? `Rouge à l'étape ${p.etape}` : 'Rouge'}</span>${pluriel(n, 'étape')}`;
}

function ficheScenario(d) {
  const id = `${d.module}:${d.nom}`;
  const p = etat.passage?.pour === id ? etat.passage : null;
  const joue = !etat.jeuEnCours && (p?.etat === 'vert' || p?.etat === 'rouge') ? p : null;
  const lien = (x) => (x.sorte && adresseDe(x) ? lienElement(x, x.label) : echapper(x.label));
  const sousTitre = [etatDuPassage(p, d.etapes.length), lienElement({ sorte: 'fonctionnalite', module: d.module, nom: d.fonctionnalite }, d.fonctionnaliteLabel)].join(' · ');
  const verifie = [
    ...d.exigences.map((x) => `<li><a href="#/besoin">${echapper(x.id)}</a> · ${echapper(x.texte)}</li>`),
    ...d.hypotheses.map((x) => `<li><a href="#/besoin">${echapper(x.id)}</a> · ${echapper(x.texte)} <span class="studio-petit">hypothèse</span></li>`),
  ].join('');
  const perime = p?.etat === 'périmé' && !etat.jeuEnCours
    ? `<wf-alert variant="info" title="À jouer de nouveau" data-passage-perime>${echapper(p.cause.startsWith('avant') ? `Dernier passage : ${p.avant}, ${p.cause}.` : `Dernier passage : ${p.avant} ; depuis, ${p.cause}.`)}</wf-alert>` : '';
  const long = d.etapes.length > LONG;
  return `<div class="studio-fiche studio-scenario" data-scenario="${echapper(id)}">
<div class="studio-scenario-tete">${enteteFiche(d.label, sousTitre, `<div class="studio-actions-fiche">${boutonJouer(id, Boolean(p && p.etat !== 'non joué'))}${d.tenu ? '' : boutonProposer({ ...elementDe(d), libelle: `Scénario ${d.label}` })}${menuScenario(d)}</div>`)}</div>
${surfacesDuScenario(d)}
${alertes(id)}
${perime}
${joue?.erreur ? `<wf-alert variant="error" title="La situation de départ n'a pas pu être posée">${echapper(joue.erreur)}</wf-alert>` : ''}
${d.tenu ? '<p class="studio-petit" data-scenario-tenu><wf-badge variant="neutral">Tenu à l\'écart de l\'assistant</wf-badge> Vous le voyez et le jouez ; l\'assistant ne le voit jamais. Il sert à vérifier un travail de l\'assistant sur un cas qu\'il n\'a pas pu préparer.</p>' : ''}
${d.description ? `<p class="studio-phrase">${echapper(d.description)}</p>` : ''}
${verifie ? `<h3>Ce qu'il vérifie</h3><ul class="studio-liens" data-scenario-exigences>${verifie}</ul>` : ''}
${d.couvre.length ? `<p class="studio-petit" data-scenario-couvre>Couvre : ${d.couvre.map(lien).join(', ')}</p>` : ''}
${d.depart.length ? `<h3>Situation de départ</h3><ul class="studio-correspondance" data-scenario-depart>${d.depart.map((t) => `<li>${echapper(t)}</li>`).join('')}</ul><p class="studio-petit">En plus du jeu d'essai. Elle se lit ici, sans se modifier.</p>` : ''}
<div class="studio-scenario-titre"><h3>Étapes</h3>${long ? '<wf-button ghost data-action="scenario-deplier">Tout déplier</wf-button>' : ''}</div>
<ol class="studio-scenario-etapes" data-etapes-scenario>${d.etapes.map((e, i) => etape(d, e, i, joue, long)).join('')}</ol>
<div class="studio-actions"><wf-button ghost icon="plus" data-action="panneau-ouvrir" data-panneau="etape-apres:${d.etapes.length - 1}"${enLecture() ? ' disabled' : ''}>Ajouter une étape</wf-button></div>
${joue ? `<p class="studio-petit">${echapper(`Joué le ${date(joue.date)}, sur le moteur de référence.`)}</p>` : ''}
</div>`;
}

const MOTS = { true: ['vérifié', 'est-vert'], false: ['attendu', 'est-rouge'], null: ['non joué', ''] };

function etape(d, e, i, joue, long) {
  const insertion = etat.panneau === `etape-apres:${i}` ? `<li class="studio-scenario-etape est-formulaire">${formulaireEtape(d, i + 1, { nouvelle: true, id: `etape-apres:${i}` })}</li>` : '';
  if (etat.panneau === `etape:${i}` || etat.panneau === `etape:${i}:attente`) return `<li class="studio-scenario-etape est-formulaire" data-etape-scenario="${i + 1}">${formulaireEtape(d, i, { id: etat.panneau })}</li>`;
  const p = joue?.etapes?.[i] ?? null;
  const classe = p ? (p.ok ? 'est-vert' : 'est-rouge') : '';
  const attentes = e.attentes.map((a, j) => {
    const x = p?.attentes[j] ?? { ok: null };
    const [mot, c] = joue ? MOTS[String(x.ok)] : ['attendu', ''];
    return `<li data-attente="${echapper(a.cle)}"><span class="studio-scenario-mot ${c}">${mot}</span><span>${echapper(a.phrase)}${x.ok === false ? ` <span class="studio-scenario-obtenu" data-obtenu>obtenu : ${echapper(x.obtenu)}</span>` : ''}</span></li>`;
  }).join('');
  const corps = attentes ? `<ul class="studio-scenario-attentes">${attentes}</ul>` : '';
  const replie = long && e.attentes.length && p?.ok !== false;
  const refus = p?.refus ? `<strong>L'application a refusé.</strong> ${echapper([p.refus.message, ...p.refus.details.filter((t) => !p.refus.message.includes(t))].join(' '))}` : '';
  const autres = (p?.autres ?? []).map((t) => `<p>${echapper(t)}</p>`).join('');
  // Après un échec : corriger l'étape, ce qu'on attend, ou aller voir l'élément ; jamais « prendre le résultat obtenu ».
  const corriger = (panneau, texte) => (enLecture() ? '' : `<wf-button data-action="panneau-ouvrir" data-panneau="${panneau}">${texte}</wf-button>`);
  const ouvrir = p?.ok === false ? `<div class="studio-actions">${p.manque !== undefined ? corriger(`etape:${p.manque}`, `Compléter l'étape ${p.manque + 1}`) : ''}${e.lecture ? '' : `${corriger(`etape:${i}`, 'Corriger l\'étape')}${corriger(`etape:${i}:attente`, 'Corriger ce qu\'on attend')}`}${e.vise && adresseDe(e.vise) ? `<wf-button ghost href="${echapper(adresseDe(e.vise))}">${echapper(`Ouvrir « ${e.vise.label} »`)}</wf-button>` : ''}</div>` : '';
  return `<li class="studio-scenario-etape ${classe}" data-etape-scenario="${i + 1}">
<span class="studio-scenario-rang" aria-hidden="true">${i + 1}</span>
<div>
<div class="studio-scenario-ligne"><p class="studio-scenario-phrase">${e.qui ? `<strong>${echapper(e.qui)}</strong> ` : ''}${echapper(e.texte)}.${e.nom ? ` Son nom ici : <strong>${echapper(e.nom)}</strong>.` : ''}${joue && !e.attentes.length ? ` <span class="studio-scenario-mot ${classe}">${p ? (p.ok ? 'vérifié' : 'rouge') : 'non joué'}</span>` : ''}</p>${menuEtape(d, i)}</div>
${e.libelle ? `<p class="studio-petit" data-libelle-etape>${echapper(e.libelle)}</p>` : ''}
${replie ? `<details class="studio-technique"><summary>${echapper(pluriel(e.attentes.length, p?.ok ? 'vérification' : 'attente'))}</summary>${corps}</details>` : corps}
${refus || autres || ouvrir ? `<div class="studio-scenario-echec" data-echec-etape>${refus ? `<p>${refus}</p>` : ''}${autres}${ouvrir}</div>` : ''}
${p?.ok ? constatsDeLEtape(d, i, p.constats) : ''}
${confirmationEtape(i)}
</div></li>${insertion}`;
}
