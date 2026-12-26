// Studio, client : bon de livraison (maquette UX-A, docs/design/maquettes/UX-A-B-C-L5) : le résultat de la dernière
// fabrication en mots de l'analyste, les réserves à lire une par une, ce qui a été vérifié, puis les signatures. La vue
// d'ensemble en montre un résumé. Tous les textes viennent du serveur (src/studio/bon.js, reserves.js).
import { JETON, adresseApi, appeler } from './api.js';
import { dateLongue, echapper, lienLigne, messages, pluriel } from './commun.js';
import { charger, dessiner } from './dessin.js';
import { etat, lectureWeb } from './etat.js';

/** Au-delà, les réserves se rangent par groupes repliables, le premier ouvert. */
const SANS_GROUPES = 8;
const ICONES = { reussi: 'check', reserve: 'warning', echoue: 'x' };
const LUS = { reussi: 'réussi', reserve: 'avec réserve', echoue: 'en échec', 'en-cours': 'en cours', attente: 'en attente', 'non-fait': 'non fait' };

/** Verdict d'un bon : [texte, état]. */
function verdict(b) {
  if (!b.conforme) return b.verdict === 'incomplet' ? ['Incomplet', 'reserve'] : ['Non conforme', 'echoue'];
  if (b.perime) return ['Périmé', 'reserve'];
  return b.verdict === 'conforme' ? ['Conforme', 'reussi'] : ['Conforme avec réserves', 'reserve'];
}
function phraseVerdict(b, signe) {
  if (!b.conforme) return 'Une vérification a échoué. Ce bon ne peut pas être signé.';
  if (b.perime) return `Il était ${b.total ? `conforme avec ${pluriel(b.total, 'réserve')}` : 'conforme'}, mais le modèle a changé depuis.`;
  const reste = b.total - b.lues;
  const suite = signe ? 'Il est signé.' : reste ? `Il reste ${pluriel(reste, 'réserve')} à lire avant de signer.` : b.total ? 'Les réserves sont lues : le bon peut être signé.' : 'Le bon peut être signé.';
  return `Tout ce qui pouvait être vérifié l'a été, sans échec. ${suite}`;
}

const pastille = (etat_, i) => `<span class="studio-bon-rang est-${etat_}">${ICONES[etat_] ? `<wf-icon name="${ICONES[etat_]}"></wf-icon>` : i + 1}<span class="wf-sr">${LUS[etat_] ?? ''}</span></span>`;
/** Frise des vérifications : [{ court, etat, bilan? }]. */
export const frise = (rangs) => `<ol class="studio-bon-frise"${rangs.length > 6 ? ' data-longue' : ''}>${rangs.map((r, i) => `<li${r.etat === 'en-cours' ? ' aria-current="step"' : ''}>${pastille(r.etat, i)}<span><strong>${echapper(r.court)}</strong>${r.bilan ? `<span class="studio-petit">${echapper(r.bilan)}</span>` : ''}</span></li>`).join('')}</ol>`;
const statut = (e, t) => `<span class="studio-bon-statut est-${e}">${echapper(t)}</span>`;
const PHRASE_EN_COURS = 'Vous pouvez continuer à travailler : le bon décrira le modèle tel qu\'il était au lancement.';

// ---- Vue d'ensemble ---------------------------------------------------------------------------------------

/** Carte « Dernier bon de livraison » de la vue d'ensemble (résumé porté par GET /api/projet). */
export function carteBon(p) {
  const b = p.bon;
  const boite = (etat_, corps, actions) => `<section class="studio-bon-carte" aria-labelledby="studio-dernier-bon" data-carte-bon><div class="studio-bon-tete"><h2 id="studio-dernier-bon">Dernier bon de livraison</h2>${etat_}</div>${corps}<div class="studio-actions">${actions}</div></section>`;
  if (b?.enCours) return boite(statut('en-cours', 'Fabrication en cours'), `<p>${PHRASE_EN_COURS}</p>${frise(b.enCours.verifications.map(([court, e]) => ({ court, etat: e })))}`, '<wf-button secondary href="#/bon">Suivre</wf-button>');
  if (!b?.id) return boite('', `<p>${b?.erreur ? 'La dernière fabrication s\'est interrompue avant de rendre un bon.' : 'Fabriquer vérifie l\'application entière à partir du modèle, puis rend un bon à lire et à signer.'}</p>`, '<wf-button primary data-action="bon-fabriquer">Fabriquer</wf-button>');
  const [t, e] = verdict(b);
  return boite(statut(e, t), `<p>${echapper(phraseVerdict(b, b.signe > 0))}</p>${frise(b.verifications.map(([court, x]) => ({ court, etat: x })))}`, `<wf-button primary href="#/bon">Lire le bon</wf-button><wf-button secondary data-action="bon-fabriquer">Fabriquer à nouveau</wf-button><span class="studio-petit">Fabriqué le ${echapper(dateLongue(b.date))}</span>${etat.projetWeb?.fabrique ? '<a href="#/livrees">Télécharger l\'application</a>' : ''}`);
}

/** Premières réserves du bon, sur la vue d'ensemble ; rien si le bon n'a plus cours. */
export function reservesOuvertes(p) {
  const b = p.bon;
  if (!b?.reserves?.length || !b.conforme || b.perime || b.enCours) return '';
  const reste = b.total - b.reserves.length;
  return `<section class="studio-section" aria-labelledby="studio-reserves-ouvertes"><h2 id="studio-reserves-ouvertes">Réserves ouvertes</h2>
<div class="studio-liste">${b.reserves.map((r) => lienLigne('#/bon', r.lue ? 'check' : 'info', r.titre, r.lue ? 'Lue' : 'À lire')).join('')}</div>${reste > 0 ? `<p class="studio-petit">et ${pluriel(reste, 'autre')} dans le bon.</p>` : ''}
</section>
`;
}

// ---- Page du bon ------------------------------------------------------------------------------------------

const section = (cle, titre, corps, note = '') => `<section class="studio-bon-section" data-bon-section="${cle}" aria-labelledby="studio-bon-${cle}"><div class="studio-bon-tete"><h2 id="studio-bon-${cle}" tabindex="-1">${echapper(titre)}</h2>${note ? `<span class="studio-petit">${echapper(note)}</span>` : ''}</div>${corps}</section>`;
const puces = (l) => `<ul class="studio-bon-puces">${l.map((x) => `<li>${echapper(x)}</li>`).join('')}</ul>`;

function carteReserve(r, fige, lisible) {
  return `<article class="studio-bon-reserve" data-reserve="${r.id}"><div><h3>${echapper(r.titre)}</h3>
${r.explication ? `<p>${echapper(r.explication)}</p>` : ''}${r.consequence ? `<p class="studio-petit">${echapper(r.consequence)}</p>` : ''}
${r.liens.length ? `<p class="studio-bon-liens">${r.liens.map((l) => `<a href="${echapper(l.adresse)}">${echapper(l.libelle)}</a>`).join('')}</p>` : ''}
<details class="studio-technique"><summary>Détail technique</summary><p>${echapper(r.texte)}</p></details></div>
${lisible ? `<wf-checkbox data-reserve-lue="${r.id}" label="Lue"${r.lue ? ' checked' : ''}${fige ? ' disabled' : ''}></wf-checkbox>` : ''}</article>`;
}

function sectionReserves(b, fige) {
  const intro = '<p class="studio-petit">Une réserve est un point que la fabrication n\'a pas pu vérifier, ou que quelqu\'un doit accepter en connaissance de cause. En la marquant lue, vous dites l\'avoir comprise, pas qu\'elle est résolue.</p>';
  const cartes = (l) => `<div class="studio-liste">${l.map((r) => carteReserve(r, fige, b.conforme)).join('')}</div>`;
  const corps = b.total <= SANS_GROUPES
    ? cartes(b.groupes.flatMap((g) => g.reserves))
    : b.groupes.map((g, i) => `<details class="studio-bon-groupe" data-groupe-reserves="${g.cle}"${i === 0 ? ' open' : ''}><summary>${echapper(g.titre)} <span class="studio-petit">${b.conforme ? `${pluriel(g.reserves.filter((r) => r.lue).length, 'lue')} sur ${g.reserves.length}` : g.reserves.length}</span></summary>${cartes(g.reserves)}</details>`).join('');
  return section('reserves', b.conforme ? 'Réserves à lire avant de signer' : 'Réserves', (b.conforme ? intro : '') + corps, b.conforme ? `${pluriel(b.lues, 'lue')} sur ${b.total}` : '');
}

function sectionEchecs(b) {
  const e = b.echecs;
  const suite = e.rang < 3 ? ' La fabrication s\'est arrêtée là : les vérifications suivantes n\'ont pas été faites.' : '';
  const lien = e.rang === 0 ? '<a href="#/anomalies">Voir les anomalies</a>' : [1, 3].includes(e.rang) ? '<a href="#/modele/scenarios">Ouvrir les scénarios</a>' : '';
  return section('echecs', 'Ce qui a échoué', `<p class="studio-petit">${echapper(`Vérification « ${e.verification} ».${suite}`)}</p>
<div class="studio-liste">${e.lignes.slice(0, 50).map((l) => `<div class="studio-bon-ligne"><span><strong>${echapper(l.titre)}</strong>${l.detail ? `<span class="studio-petit">${echapper(l.detail)}</span>` : ''}</span>${l.tenuAEcart ? '<span class="studio-petit">Tenu à l\'écart</span>' : ''}</div>`).join('')}</div>${e.lignes.length > 50 ? `<p class="studio-petit">et ${pluriel(e.lignes.length - 50, 'autre')}, dans le bon détaillé.</p>` : ''}${lien ? `<p>${lien}</p>` : ''}`, pluriel(e.lignes.length, 'échec'));
}

function sectionVerifications(b) {
  const n = b.familles.reduce((s, f) => s + f.total, 0);
  return section('verifications', 'Ce qui a été vérifié', `<div class="studio-bon-tableau"><table><thead><tr><th scope="col">Vérification</th><th scope="col">Ce que cela prouve</th><th scope="col">Résultat</th></tr></thead><tbody>${b.verifications.map((v) => `<tr><th scope="row">${echapper(v.titre)}</th><td>${echapper(v.preuve)}</td><td>${statut(v.etat, v.bilan)}</td></tr>`).join('')}</tbody></table></div>
${n ? `<details class="studio-technique"><summary>Le détail des ${n.toLocaleString('fr-FR')} contrôles tirés du modèle</summary><ul class="studio-bon-familles">${b.familles.map((f) => `<li><span>${echapper(f.label)}</span><span>${f.reussis === f.total ? f.total.toLocaleString('fr-FR') : `${f.reussis.toLocaleString('fr-FR')} sur ${f.total.toLocaleString('fr-FR')}`}</span></li>`).join('')}</ul></details>` : ''}`);
}

function sectionStructures(b) {
  const s = b.structures;
  return section('structures', 'Qui voit quelles structures', `<div class="studio-liste">${s.lignes.map((l) => `<div class="studio-bon-ligne"><span>${echapper(l.role)}</span><span>${echapper(l.texte)}</span></div>`).join('')}</div>
${s.controles ? `<p class="studio-petit">Contrôlé sur le jeu d'essai : ${pluriel(s.reussis, 'contrôle réussi', 'contrôles réussis')} sur ${s.controles}. <a href="#/modele/structures">Voir en tant qu'une personne</a></p>` : ''}`);
}

const sectionParties = (b) => section('parties', 'Règles à développer', `<div class="studio-liste">${b.parties.map((p) => `<div class="studio-bon-ligne"><span><strong>${echapper(p.label)}</strong><span class="studio-petit">${echapper(p.detail)}</span></span>${statut(p.etat, p.texte)}</div>`).join('')}</div>`);

const sectionLimites = (b) => section('limites', 'Ce que ce bon ne couvre pas', `${puces(b.limites)}
${b.autresLimites.length ? `<details class="studio-technique"><summary>${pluriel(b.autresLimites.length, 'limite propre', 'limites propres')} à ce que ce projet utilise</summary>${puces(b.autresLimites)}</details>` : ''}
${b.limitesCloisonnement.length ? `<details class="studio-technique"><summary>${pluriel(b.limitesCloisonnement.length, 'limite')} du cloisonnement par structure</summary>${puces(b.limitesCloisonnement)}</details>` : ''}`);

const sectionSignatures = (b) => section('signatures', 'Signatures', `<div class="studio-bon-signatures">${b.signatures.map((s) => `<div class="studio-bon-signature" data-signature="${s.role}"><h3>${echapper(s.titre)}</h3><p>${echapper(s.phrase)}</p>
${s.signe
    ? `<p class="studio-bon-statut est-reussi">Signé par ${echapper(s.signe.nom)}, le ${echapper(dateLongue(s.signe.date))}</p>`
    : `<wf-input data-signataire="${s.role}" label="Nom du signataire" value="${echapper(etat.signataires[s.role] ?? '')}"${s.motif ? ' disabled' : ''}></wf-input><wf-button ${s.role === 'analyste' ? 'primary' : 'secondary'} data-action="bon-signer" data-role="${s.role}"${s.motif ? ' disabled' : ''}>Signer</wf-button><p class="studio-petit">${echapper(s.motif ?? 'La signature garde votre nom, la date et l\'empreinte du modèle. Elle ne remplace pas une signature électronique.')}</p>`}</div>`).join('')}</div>`);

const lienSommaire = (cle, titre, compte = '', e = '') => `<button type="button" data-action="bon-section" data-section="${cle}" data-element="${cle}"><span>${echapper(titre)}</span>${compte ? statut(e, compte) : ''}</button>`;

export function vueBon() {
  const { enCours, erreur, bon: b } = etat.bon ?? {};
  const alerteErreur = erreur ? `<wf-alert variant="error" title="La fabrication s'est interrompue">${echapper(erreur.message)}. Aucun nouveau bon n'a été rendu.</wf-alert>` : '';
  const cadre = (sommaire, contenu, sousTitre) => `<div class="studio-revue studio-bon" data-vue-bon>
<nav class="studio-bon-sommaire" aria-label="Sommaire du bon"><div><strong>Bon de livraison</strong><span class="studio-petit">${echapper(sousTitre)}</span></div>${sommaire}</nav>
<div class="studio-revue-detail studio-bon-detail">${messages()}${contenu}</div>
</div>`;
  const version = etat.projet?.app.version ? `Version ${etat.projet.app.version}` : '';
  if (enCours) {
    const contenu = `<header class="studio-entete"><div><h1>Bon en préparation</h1><p>Lancé le ${echapper(dateLongue(enCours.lance))}${enCours.brouillon ? ' sur le brouillon ouvert' : ''}</p></div></header>
<section class="studio-bon-carte" data-bon-section="resultat" aria-labelledby="studio-bon-resultat"><h2 id="studio-bon-resultat" class="studio-bon-verdict" tabindex="-1">Fabrication en cours</h2><p role="status">${PHRASE_EN_COURS}</p>${frise(enCours.verifications)}</section>`;
    return cadre(lienSommaire('resultat', 'Résultat'), contenu, version);
  }
  if (!b) {
    return cadre('', `${alerteErreur}<header class="studio-entete"><div><h1>Bon de livraison</h1><p>Aucun bon pour ce projet.</p></div></header>
<section class="studio-bon-carte"><p>Fabriquer vérifie l'application entière à partir du modèle : ses scénarios, puis les droits, les structures et les règles, personne par personne. Le bon dit ce qui est prouvé, et ce qui reste à accepter avant de signer.</p><p class="studio-petit">La fabrication dure quelques secondes à une minute. Elle ne change rien au projet.</p><div class="studio-actions"><wf-button primary data-action="bon-fabriquer">Fabriquer</wf-button></div></section>`, version);
  }
  const [t, e] = verdict(b);
  const signees = b.signatures.filter((s) => s.signe).length;
  const fige = Boolean(lectureWeb()) || Boolean(b.perime) || !b.conforme || signees > 0;
  const alertePerime = b.perime ? `<wf-alert variant="warning" title="Ce bon ne décrit plus le modèle" data-bon-perime><p>${echapper(`${pluriel(b.perime.total, 'changement')} depuis sa fabrication :`)}</p>${puces(b.perime.textes)}${b.perime.total > b.perime.textes.length ? `<p>et ${pluriel(b.perime.total - b.perime.textes.length, 'autre')}.</p>` : ''}<p>On ne peut plus le signer. Fabriquez à nouveau pour en obtenir un à jour.</p></wf-alert>` : '';
  const sommaire = [
    lienSommaire('resultat', 'Résultat', b.echecs ? 'Échec' : '', 'echoue'),
    b.echecs ? lienSommaire('echecs', 'Ce qui a échoué', String(b.echecs.lignes.length), 'echoue') : '',
    b.total ? lienSommaire('reserves', 'Réserves', b.conforme ? `${b.lues} / ${b.total}` : String(b.total), !b.conforme ? '' : b.lues === b.total ? 'reussi' : 'reserve') : '',
    lienSommaire('verifications', 'Ce qui a été vérifié'),
    b.structures ? lienSommaire('structures', 'Qui voit quelles structures') : '',
    b.parties.length ? lienSommaire('parties', 'Règles à développer', String(b.parties.length)) : '',
    lienSommaire('limites', 'Ce que ce bon ne couvre pas'),
    lienSommaire('signatures', 'Signatures', signees ? `${signees} / ${b.signatures.length}` : ''),
  ].join('');
  return cadre(sommaire, `${alerteErreur}<header class="studio-entete"><div><h1>${echapper(b.version ? `Bon de la version ${b.version}` : 'Bon de livraison')}</h1><p>Fabriqué le ${echapper(dateLongue(b.date))} · ${b.reference ? 'Aperçu, sans application de production' : echapper(`Cible ${b.cible}`)}${b.brouillon ? ' · Fait sur un brouillon' : ''}</p></div>
<div class="studio-actions"><wf-button ghost data-action="bon-detail">Bon détaillé</wf-button><wf-button secondary data-action="bon-exporter">Exporter la page</wf-button><wf-button ${b.perime ? 'primary' : 'secondary'} data-action="bon-fabriquer">Fabriquer à nouveau</wf-button></div></header>
${alertePerime}
<section class="studio-bon-carte" data-bon-section="resultat" aria-labelledby="studio-bon-resultat"><h2 id="studio-bon-resultat" class="studio-bon-verdict est-${e}" tabindex="-1">${t}</h2><p>${echapper(phraseVerdict(b, signees > 0))}</p>${frise(b.verifications)}</section>
${b.echecs ? sectionEchecs(b) : ''}
${b.total ? sectionReserves(b, fige) : ''}
${sectionVerifications(b)}
${b.structures ? sectionStructures(b) : ''}
${b.parties.length ? sectionParties(b) : ''}
${sectionLimites(b)}
${sectionSignatures(b)}`, b.version ? `Version ${b.version}` : version);
}

// ---- Gestes -----------------------------------------------------------------------------------------------

/** Un geste refusé : dit en haut de la page, avec l'état à jour (le bon a pu être remplacé ou périmer entre-temps). */
async function refuse(titre, e) {
  etat.message = { variant: 'warning', titre, texte: `${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.`.replace(/\.\.$/, '.') };
  await charger({ garderMessage: true });
  scrollTo({ top: 0 });
}

/** Lance une fabrication, et montre son avancement. */
export async function fabriquerBon() {
  try { await appeler('POST', '/api/bon/fabriquer', {}); } catch (e) { await refuse('La fabrication n\'a pas été lancée', e); return; }
  etat.signataires = {};
  etat.message = null;
  if (location.hash !== '#/bon') { location.hash = '#/bon'; return; }
  await charger();
  scrollTo({ top: 0 });
}

/** Marque une réserve lue (ou de nouveau à lire) ; les gestes rapprochés passent un par un. */
let file = Promise.resolve();
export function marquerReserve(reserve, lue) {
  const bon = etat.bon?.bon?.id;
  file = file.then(async () => {
    try {
      const r = await appeler('POST', '/api/bon/reserves', { bon, reserve, lue });
      etat.bon = r;
      if (etat.projet?.bon && r.bon) { etat.projet.bon.lues = r.bon.lues; }
      dessiner();
    } catch (e) { await refuse('La réserve n\'a pas été marquée', e); }
  });
  return file;
}

export function retenirSignataire(role, nom) { etat.signataires[role] = nom; }

export async function signerBon(role) {
  const nom = (etat.signataires[role] ?? '').trim();
  if (!nom) { await refuse('Le bon n\'est pas signé', new Error('écrivez le nom du signataire')); return; }
  try {
    etat.bon = await appeler('POST', '/api/bon/signer', { bon: etat.bon?.bon?.id, role, nom });
    delete etat.signataires[role];
  } catch (e) { await refuse('Le bon n\'est pas signé', e); return; }
  await charger();
}

function telecharger(contenu, fichier) {
  const lien = document.createElement('a');
  lien.href = URL.createObjectURL(new Blob([contenu], { type: 'application/octet-stream' }));
  lien.download = fichier;
  document.body.append(lien);
  lien.click();
  lien.remove();
  setTimeout(() => URL.revokeObjectURL(lien.href), 1000);
}

/** « Exporter la page » : le bon en un fichier HTML, sans les scénarios tenus à l'écart. */
export async function exporterBon() {
  const r = await fetch(adresseApi('/api/bon/page'), { headers: { 'x-defar-jeton': JETON } });
  if (!r.ok) { await refuse('La page n\'a pas été exportée', new Error((await r.json().catch(() => ({}))).erreur ?? `erreur ${r.status}`)); return; }
  const fichier = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'bon-de-livraison.html';
  telecharger(await r.arrayBuffer(), fichier);
  etat.message = { variant: 'success', titre: 'La page du bon est prête', texte: `${fichier}. Les scénarios tenus à l'écart n'y figurent pas.` };
  dessiner();
  scrollTo({ top: 0 });
}

/** « Bon détaillé » : le document de la chaîne de fabrication, en Markdown, scénarios tenus à l'écart compris. */
export async function telechargerBonDetaille() {
  const r = await appeler('GET', '/api/bon/detail');
  telecharger(r.markdown, r.fichier);
}
