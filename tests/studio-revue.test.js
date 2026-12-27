// « Demander une revue » (studio, docs/studio.md) : page de revue autonome en lecture seule (src/studio/revue.js),
// rendu statique des composants wf (src/studio/wf-statique.js), proposition notée « en revue » dans le registre
// (attribut, pas un statut), retours du relecteur ; sûreté de la page exportée (texte échappé, aucun script,
// aucun appel réseau, aucun scénario tenu à l'écart). Le parcours dans un navigateur est à la fin (Playwright).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { demarrerStudio } from '../src/studio/serveur.js';
import { creerVeille } from '../src/studio/flux.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { appliquerOperations } from '../src/edition.js';
import { clonerEspace, ecrireEspace, fichiersRetires, ouvrirEspace } from '../src/espace.js';
import { CSS_WF_STATIQUE, COMPOSANTS_RENDUS, entreeDeListe, rendreStatique, texteDeHtml } from '../src/studio/wf-statique.js';
import { jetonsAtelier, nomFichierRevue, pageDeRevue, POLITIQUE } from '../src/studio/revue.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const PIEGE = '<script>alert("x")</script><img src=x onerror=alert(1)>';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-revue-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
let n = 0;
const copie = (exemple = 'gestion-salles') => {
  n += 1;
  const d = join(temporaire, `${exemple}-${n}`);
  cpSync(join(racine, 'examples', exemple), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};

/** Aucune balise active ni attribut d'événement, aucune adresse externe, aucun composant wf non rendu. */
function assertInerte(html) {
  assert.doesNotMatch(html, /<script/i, 'balise script');
  assert.doesNotMatch(html, /<img/i, 'balise img');
  assert.doesNotMatch(html, /<(iframe|object|embed|link|form|a)\b/i, 'balise active');
  // Attributs des balises réelles (le texte échappé, « &lt;img onerror=… », n'en a pas).
  for (const [balise] of html.matchAll(/<[a-z][^>]*>/gi)) {
    assert.doesNotMatch(balise, /\son[a-z]+\s*=/i, `attribut d'événement : ${balise}`);
    assert.doesNotMatch(balise, /\s(href|src|action|style)\s*=/i, `lien, source ou style : ${balise}`);
  }
  assert.doesNotMatch(html, /https?:\/\//i, 'adresse externe');
  assert.doesNotMatch(html, /<wf-/i, 'composant wf laissé tel quel');
}

describe('rendu statique des composants wf', () => {
  test('texte d\'un contenu HTML et entrées de liste', () => {
    assert.equal(texteDeHtml('<span style="white-space: nowrap">12</span> &amp; <b>a</b>&lt;b&gt;&#39;'), '12 & a<b>\'');
    assert.equal(texteDeHtml('<script>alert(1)</script>ok'), 'ok');
    assert.deepEqual(entreeDeListe('*Salle de réunion'), { texte: 'Salle de réunion', marque: true });
    assert.deepEqual(entreeDeListe('Teranga@fournisseur--1.html'), { texte: 'Teranga', marque: false });
    assert.deepEqual(entreeDeListe('A \\| B \\@ C'), { texte: 'A | B @ C', marque: false });
    assert.deepEqual(entreeDeListe('\\*étoile'), { texte: '*étoile', marque: false });
  });

  test('formulaire, tableau, liste, onglets, assistant de saisie, graphique et calendrier', () => {
    const html = rendreStatique([
      { heading: { title: 'Réservation', subtitle: 'Fiche', content: [{ button: { primary: true, content: 'Enregistrer' } }] } },
      { card: { title: 'Identité', content: [
        { input: { label: 'Nom', required: true, value: 'Baobab' } },
        { select: { label: 'Type', options: ['Réunion', '*Formation'] } },
        { radio: { label: 'Urgence', options: ['*Normale', 'Urgente'], inline: true } },
        { checkbox: { label: 'Livrée', checked: true } },
        { switch: { label: 'Active' } },
        { input: { label: 'Notes', rows: 3, placeholder: 'Écrire…' } },
      ] } },
      { table: { columns: ['Nom', 'Capacité'], content: [['*<span>Baobab</span>', '12'], ['Teranga@x.html', '120']] } },
      { list: { content: ['Teranga Conseil@f--1.html | Évaluation : 5'] } },
      { tabs: { content: [{ tab: { label: 'Général', active: true, content: [{ input: { label: 'Objet', value: 'Atelier' } }] } }, { tab: { label: 'Participants', content: [{ input: { label: 'Caché', value: 'NE-PAS-VOIR' } }] } }] } },
      { wizard: { label: 'Nouvelle demande', current: 2, content: [{ step: { label: 'Besoin', content: [] } }, { step: { label: 'Fournisseur', description: 'Qui livre', content: [{ input: { label: 'Fournisseur' } }] } }] } },
      { chart: { label: 'Jours par service', series: ['Annuel', 'Maladie'], content: [['Études', 2, 1]] } },
      { calendar: { label: 'Planning', lanes: ['Baobab'], series: ['Soumise'], content: [['2027-01-05T10:00', '2027-01-05T11:00', 'Point projet', 'Baobab', 'Soumise']] } },
      { timeline: { content: ['Soumission | Par le demandeur', '* Décision | Directeur'] } },
      { stepper: { steps: ['Brouillon', 'Soumise', 'Visée'], current: 2 } },
      { progress: { label: 'Avancement', value: 1, max: 12 } },
      { kpi: { label: 'Jours ouvrés', value: '11' } },
      { modal: { title: 'Refuser', closed: true, content: ['FENETRE-FERMEE'] } },
      { accordion: { title: 'Lignes', open: true, content: ['dedans'] } },
      { inconnu: { titre: 'x' } },
    ]);
    assertInerte(html);
    for (const t of ['Réservation', 'Enregistrer', 'Baobab', 'Formation', 'Normale', 'Écrire…', 'Teranga Conseil', 'Évaluation : 5', 'Général', 'Participants', 'Atelier', 'Nouvelle demande', 'Qui livre', 'Jours par service', 'Annuel', 'Point projet', 'Décision', 'Visée', '1 sur 12', 'Jours ouvrés', 'composant non rendu : inconnu']) {
      assert.ok(html.includes(t), t);
    }
    assert.ok(!html.includes('NE-PAS-VOIR'), 'onglet fermé non rendu (comme wf)');
    assert.ok(!html.includes('FENETRE-FERMEE'), 'fenêtre fermée non rendue');
    assert.ok(!html.includes('x.html') && !html.includes('f--1'), 'liens retirés');
    assert.match(html, /<tr class="est-choisie"><td>Baobab<\/td>/, 'rangée sélectionnée');
    assert.match(html, /<details class="w-accordeon" open>/, 'accordéon sans script');
    assert.ok(COMPOSANTS_RENDUS.length >= 35);
  });

  test('les boutons du bas d\'une carte, ceux d\'un cadre vide et le fil d\'Ariane se voient', () => {
    const bouton = (content) => [{ button: { content } }];
    const html = rendreStatique([
      { card: { title: 'Détail', content: ['corps'], slots: { footer: bouton('Valider') } } },
      { empty: { title: 'Rien', slots: { actions: bouton('Ajouter') } } },
      { breadcrumb: { items: ['Demandes@liste.html', 'Fiche'] } },
    ]);
    assert.match(html, /corps<\/span><\/div><div class="w-actions"><span class="w-bouton">Valider</);
    assert.match(html, /<span class="w-bouton">Ajouter</);
    assert.match(html, />Demandes › Fiche</);
    assertInerte(html);
  });

  test('les vues d\'une liste : des onglets sans volet, le premier choisi', () => {
    const html = rendreStatique([{ tabs: { items: ['*Toutes', 'En <retard>'], label: 'Vues de la liste' } }]);
    assert.match(html, /est-actif" aria-current="true">Toutes</);
    assert.match(html, /class="w-onglet">En &lt;retard&gt;</);
  });

  test('texte du modèle échappé partout (attributs, contenus, listes)', () => {
    const html = rendreStatique([
      { heading: { title: PIEGE, subtitle: '"><script>alert(2)</script>' } },
      { input: { label: PIEGE, value: PIEGE, hint: PIEGE, placeholder: PIEGE } },
      { select: { label: 'x', options: [`*${PIEGE}`] } },
      { table: { columns: [PIEGE], content: [[PIEGE, '&lt;script&gt;alert(3)&lt;/script&gt;']] } },
      { list: { content: [`${PIEGE} | ${PIEGE}`] } },
      { badge: { variant: '"><script>', content: PIEGE } },
      PIEGE,
    ]);
    assertInerte(html);
    assert.ok(html.includes('&lt;script&gt;alert(3)&lt;/script&gt;'), 'une entité reste du texte');
    assert.ok(html.includes('est-neutral'), 'variante inconnue ramenée à neutre');
  });

  test('feuille de style : jetons --atelier-* seulement', () => {
    assert.doesNotMatch(CSS_WF_STATIQUE, /#[0-9a-f]{3,8}\b|rgba?\(|hsl/i);
  });
});

describe('page de revue (sans serveur)', () => {
  const proposition = {
    id: 'p7', date: '2026-12-07T10:00:00.000Z', statut: 'en attente', source: 'assistant', demande: `Motif de rejet ${PIEGE}`,
    perimetre: [{ module: 'reservations', entite: 'Reservation' }], valide: true, introduites: [], corrigees: [],
    lignes: [
      { indice: 0, operation: { op: 'ajouterAttribut' }, pourquoi: `parce que ${PIEGE}`, signalements: [], changements: [{ nature: 'ajout', bloc: 'domaine', fichier: 'modules/reservations/domain.json', chemin: '/entities/Reservation', resume: `Ajout de l'attribut ${PIEGE}`, details: [PIEGE], technique: [`/x${PIEGE}`] }] },
      { indice: 1, operation: { op: 'accorderFonctionnalite' }, pourquoi: 'consulter', signalements: ['hors périmètre'], changements: [{ nature: 'modification', bloc: 'roles', resume: 'Le rôle « Demandeur » a désormais accès à « Gérer les salles ».' }] },
      { indice: 2, operation: { op: 'modifierAttribut' }, signalements: ['ajouté par hypothèse'], changements: [] },
    ],
    revue: { demandes: [], retours: [{ date: '2026-12-07T11:00:00.000Z', auteur: PIEGE, texte: `Avis : ${PIEGE}` }] },
  };
  const vues = {
    entites: [{ module: 'reservations', entite: 'Reservation', label: PIEGE, nature: 'modification', attributs: [{ nom: 'motif', label: PIEGE, type: 'texte', obligatoire: true, marque: 'ajout' }], relations: [] }],
    workflows: [{ module: 'reservations', fonctionnalite: 'reserver-salle', label: 'Réservation', avant: 'a', apres: 'b', transitions: [{ id: 'rejeter', label: PIEGE, de: 'SOUMISE', vers: 'REJETEE', marque: 'modification', details: [PIEGE] }] }],
    ecrans: [{ module: 'reservations', fonctionnalite: 'valider', ecran: 'e', titre: PIEGE, nature: 'modification', composants: [{ nature: 'ajout', resume: PIEGE }] }],
    droits: [{ module: 'reservations', label: 'Réservations', fonctionnalites: { colonnes: [{ label: PIEGE }], lignes: [{ label: PIEGE, cases: [{ apres: true, marque: 'accorde' }] }] }, entites: [] }],
  };
  // « Ce que verra l'utilisateur » par écran (docs/conception-studio-echelle.md, décision 6) : chaque écran une fois.
  const awa = { id: 'awa', label: `Awa ${PIEGE}`, roles: ['agent'] };
  const apercu = {
    horloge: '2027-01-04T08:00', touches: 4, caches: [PIEGE], personasSansEcran: [PIEGE],
    ecrans: [{
      ref: 'reservations:e', titre: PIEGE, page: PIEGE, nature: 'modification', vuPar: awa, aussi: ['Moussa', PIEGE],
      noeuds: [{ 'defar-conditionne': { content: [{ 'defar-etiquette': { title: 'Description <b>gras</b> & "guillemets"', content: 'Affiché sous condition : Devis exigé' } }, { input: { label: PIEGE, value: PIEGE } }] } }],
      conditions: [{ sorte: 'when', texte: `Affiché sous condition : ${PIEGE}`, regle: { module: 'reservations', fonctionnalite: 'f', nom: 'r', label: PIEGE, description: PIEGE } }],
      masques: { roles: 2, condition: 1 },
    }],
    nonMontres: [{ ref: 'reservations:d', titre: `Fiche ${PIEGE}`, nature: 'modification', raison: `raison ${PIEGE}`, autres: ['Moussa'] }],
    indirects: [{ cause: 'objet', texte: '1 écran affiche un objet modifié', ecrans: [{ ref: 'reservations:l', titre: `Liste ${PIEGE}`, page: 'Liste', nature: 'indirect', causes: [`objet « ${PIEGE} »`], vuPar: awa, aussi: [], noeuds: [{ input: { label: 'Salle' } }] }] }],
    personasEnPlus: [{ persona: { id: 'moussa', label: 'Moussa', roles: [] }, ecrans: [{ ref: 'reservations:e', titre: PIEGE, page: PIEGE, nature: 'modification', html: '', noeuds: [{ input: { label: 'Pour Moussa' } }] }] }],
  };
  const html = pageDeRevue({ app: { label: PIEGE }, proposition, vues, apercu, date: '2026-12-07T12:00:00.000Z' });

  test('document complet, autonome et inerte : politique de contenu, aucun script, aucun appel réseau', () => {
    assert.match(html, /^<!doctype html>/);
    assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${POLITIQUE}">`));
    assert.match(POLITIQUE, /default-src 'none'/);
    assert.doesNotMatch(POLITIQUE, /script-src/);
    assertInerte(html);
  });

  test('tout texte de la proposition, des vues, de l\'aperçu et des retours est échappé', () => {
    assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
    assert.ok(html.includes('Avis : &lt;script&gt;'));
  });

  test('contenu de la revue : demande, lignes, points à trancher avec leur raison, aperçu par persona, vues métier', () => {
    for (const t of ['Dans le périmètre de la demande', 'À regarder de près (2)', 'Hors de la demande', 'touche autre chose que ce que la demande vise', 'Hypothèse de l&#39;assistant', 'la demande ne le dit pas : à confirmer', 'Ce que verra l\'utilisateur', 'Modèle : vues métier', 'Objets gérés', 'Cycles de vie', 'Droits', 'Retours déjà reçus', 'Lecture seule', 'en revue', 'Revue demandée le']) assert.ok(html.includes(t), t);
    // Aperçu par écran : vu par un persona, les autres nommés ; écran sans page nommé ; indirects repliés ; persona en plus.
    for (const t of ['Écrans modifiés (1)', 'tel que le voit Awa', 'Le voient aussi : Moussa et &lt;script&gt;', 'Écrans touchés sans page à montrer (1)', 'Raison &lt;script&gt;', 'Écrans touchés indirectement (1)', '<summary>1 écran affiche un objet modifié</summary>', 'Touché par : objet « &lt;script&gt;', 'Vu aussi par Moussa', 'Pour Moussa', '3 composants ne sont pas affichés pour cette personne : 2 réservés à un autre rôle, 1 sous condition.', 'Affiché sous condition : &lt;script&gt;', 'Personnes qui ne voient aucun écran touché', '4 écrans touchés, 2 montrés une fois chacun']) assert.ok(html.includes(t), t);
    // L'étiquette posée dans le rendu, sa description en info-bulle.
    assert.ok(html.includes('<span class="w-etiquette" title="Description &lt;b&gt;gras&lt;/b&gt; &amp; &quot;guillemets&quot;">Affiché sous condition : Devis exigé</span>'));
    assert.ok(html.includes('Proposée par l&#39;assistant'), 'origine reprise des règles d\'interface');
  });

  test('styles : jetons de studio.css (clair et sombre), aucune couleur hors des jetons', () => {
    const { clair, sombre } = jetonsAtelier();
    assert.ok(clair.length > 40 && sombre.length > 20);
    assert.ok(clair.includes('--atelier-bg: #ffffff;') && sombre.includes('--atelier-bg: #1c1c1e;'));
    const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    const horsJetons = css.split('\n').filter((l) => !/^\s*--atelier-/.test(l));
    for (const l of horsJetons) assert.doesNotMatch(l, /#[0-9a-f]{3,8}\b|rgba?\(/i, l);
  });

  test('nom de fichier : proposition et horodatage, sans « : » ni « . » sauf l\'extension', () => {
    assert.equal(nomFichierRevue('p3', '2026-12-07T20:32:27.020Z'), 'p3-2026-12-07T20-32-27-020Z.html');
  });
});

describe('registre : proposition en revue', () => {
  test('attribut « revue », statut inchangé ; retours ; refus hors attente ; acceptation possible', async () => {
    const dossier = copie();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await session.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS }, { source: 'studio' });
    await assert.rejects(session.noterRetour(p.id, { auteur: 'A', texte: 't' }), /n'a pas été demandée/);
    const revue = await session.demanderRevue(p.id, { date: '2026-12-07T10:00:00.000Z', fichier: 'p1-x.html' });
    assert.deepEqual(revue, { demandes: [{ date: '2026-12-07T10:00:00.000Z', fichier: 'p1-x.html' }], retours: [] });
    assert.equal(session.proposition(p.id).statut, 'en attente');
    assert.deepEqual(session.propositions()[0].revue, { demandee: '2026-12-07T10:00:00.000Z', demandes: 1, retours: 0 });
    await session.noterRetour(p.id, { auteur: 'Moussa', texte: 'D\'accord', date: '2026-12-07T11:00:00.000Z' });
    const enregistree = JSON.parse(readFileSync(join(dossier, '.defar/propositions', `${p.id}.json`), 'utf8'));
    assert.deepEqual(enregistree.revue.retours, [{ date: '2026-12-07T11:00:00.000Z', auteur: 'Moussa', texte: 'D\'accord' }]);
    assert.equal(enregistree.statut, 'en attente');
    // Une proposition en revue reste acceptable ; la trace de la revue reste.
    await session.accepter(p.id, null);
    assert.equal(session.proposition(p.id).statut, 'acceptée');
    assert.equal(session.proposition(p.id).revue.retours.length, 1);
    await assert.rejects(session.demanderRevue(p.id, { fichier: 'f' }), /est acceptée : seule une proposition en attente/);
    // Un retour arrivé après la décision s'enregistre encore.
    await session.noterRetour(p.id, { auteur: 'Moussa', texte: 'Vu après coup' });
    assert.equal(session.proposition(p.id).revue.retours.length, 2);
  });

  test('flux poussé : une revue demandée ou un retour publie « propositions / revue »', async () => {
    const dossier = copie();
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p = await session.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS }, { source: 'studio' });
    const publies = [];
    const veille = creerVeille(dossier, { catalogue: CATALOGUE, publier: (type, d) => publies.push([type, d]) });
    veille.demarrer();
    try {
      await session.demanderRevue(p.id, { fichier: 'p1-x.html' });
      veille.verifier();
      await session.noterRetour(p.id, { auteur: 'A', texte: 'B' });
      veille.verifier();
      assert.deepEqual(publies.filter(([t]) => t === 'propositions'), [
        ['propositions', { type: 'revue', id: p.id, statut: 'en attente' }],
        ['propositions', { type: 'revue', id: p.id, statut: 'en attente' }],
      ]);
    } finally { veille.arreter(); }
  });
});

describe('API du studio : demander une revue, retours, téléchargement', () => {
  let studio;
  let dossier;
  const h = () => ({ 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' });
  const poster = (chemin, corps = {}) => fetch(`${studio.base}${chemin}`, { method: 'POST', headers: h(), body: JSON.stringify(corps) });
  before(async () => {
    dossier = copie();
    studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
  });
  after(async () => { await studio.fermer(); });

  test('page enregistrée sous .defar/revues/, proposition en revue, page complète et inerte', async () => {
    let r = await poster('/api/propositions', { demande: `${DEMANDE} ${PIEGE}`, perimetre: PERIMETRE, operations: [...OPERATIONS.slice(0, 5), { ...OPERATIONS[5], pourquoi: `pour ${PIEGE}` }] });
    const p = await r.json();
    r = await poster(`/api/propositions/${p.id}/revue`);
    assert.equal(r.status, 201);
    const j = await r.json();
    assert.match(j.fichier, new RegExp(`^${p.id}-\\d{4}-\\d\\d-\\d\\dT\\d\\d-\\d\\d-\\d\\d-\\d{3}Z\\.html$`));
    assert.equal(j.chemin, `.defar/revues/${j.fichier}`);
    assert.equal(j.proposition.statut, 'en attente');
    assert.equal(j.proposition.revue.demandes.length, 1);
    const html = readFileSync(join(dossier, '.defar/revues', j.fichier), 'utf8');
    assert.equal(Buffer.byteLength(html), j.taille);
    assertInerte(html);
    assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'), 'demande échappée');
    assert.ok(html.includes('pour &lt;script&gt;'), 'pourquoi échappé');
    // Chaque écran touché une seule fois, vu par un persona qui le voit ; les autres personas qui le voient nommés ;
    // les personas qui n'en voient aucun nommés (docs/conception-studio-echelle.md, décision 6).
    const apercu = await (await fetch(`${studio.base}/api/propositions/${p.id}/apercu`, { headers: h() })).json();
    const concernes = apercu.personas.filter((x) => x.visibles);
    assert.ok(concernes.length >= 2);
    const titres = [...html.matchAll(/<h4>Écran « ([^<]*) »/g)].map((m) => m[1]);
    assert.ok(titres.length >= 1);
    assert.equal(new Set(titres).size, titres.length, `chaque écran une seule fois : ${titres.join(', ')}`);
    assert.doesNotMatch(html, /Vu aussi par/, 'aucun persona en plus sans demande');
    assert.ok(html.includes('Le voient aussi'), 'les autres personas qui voient l\'écran sont nommés');
    for (const x of apercu.personas.filter((y) => !y.visibles)) assert.ok(html.includes(x.label.replace(/'/g, '&#39;')), `sans écran : ${x.label}`);
    for (const t of ['À regarder de près (2)', 'Hors de la demande', 'Hypothèse de l&#39;assistant', 'Modèle : vues métier', 'Motif de rejet', 'Gestion des salles']) assert.ok(html.includes(t), t);
    // La liste dit « en revue » sans changer le statut.
    const liste = await (await fetch(`${studio.base}/api/propositions`, { headers: h() })).json();
    assert.equal(liste.find((x) => x.id === p.id).statut, 'en attente');
    assert.equal(liste.find((x) => x.id === p.id).revue.demandes, 1);

    // Téléchargement : pièce jointe, avec la même politique de contenu ; jeton exigé ; nom vérifié.
    r = await fetch(`${studio.base}/api/revues/${j.fichier}`, { headers: h() });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-disposition'), `attachment; filename="${j.fichier}"`);
    assert.equal(r.headers.get('content-security-policy'), POLITIQUE);
    assert.equal(await r.text(), html);
    assert.equal((await fetch(`${studio.base}/api/revues/${j.fichier}`)).status, 401);
    assert.equal((await fetch(`${studio.base}/api/revues/..%2Fpropositions%2Fp1.json`, { headers: h() })).status, 404);
    assert.equal((await fetch(`${studio.base}/api/revues/p99-2026-01-01T00-00-00-000Z.html`, { headers: h() })).status, 404);

    // Retours du relecteur : auteur et texte exigés, puis gardés avec la proposition.
    assert.equal((await poster(`/api/propositions/${p.id}/retours`, { auteur: '', texte: 'x' })).status, 400);
    assert.equal((await poster(`/api/propositions/${p.id}/retours`, { auteur: 'Moussa', texte: 'x'.repeat(5001) })).status, 400);
    r = await poster(`/api/propositions/${p.id}/retours`, { auteur: ' Moussa Fall ', texte: 'La ligne sur les droits est à écarter.' });
    assert.equal(r.status, 200);
    const retour = await r.json();
    assert.equal(retour.revue.retours[0].auteur, 'Moussa Fall');
    assert.equal(retour.proposition.revue.retours[0].texte, 'La ligne sur les droits est à écarter.');

    // Seconde demande, avec un persona en plus : un autre fichier, qui reprend le retour déjà reçu et montre tout ce
    // que voit ce persona à la suite. Un persona en plus se demande par son identifiant.
    assert.equal((await poster(`/api/propositions/${p.id}/revue`, { personas: 'x' })).status, 400);
    const enPlus = concernes.at(-1);
    r = await poster(`/api/propositions/${p.id}/revue`, { personas: [enPlus.id] });
    const j2 = await r.json();
    assert.notEqual(j2.fichier, j.fichier);
    assert.equal(j2.proposition.revue.demandes.length, 2);
    const html2 = readFileSync(join(dossier, '.defar/revues', j2.fichier), 'utf8');
    assert.ok(html2.includes('La ligne sur les droits est à écarter.'));
    assert.ok(html2.includes(`Vu aussi par ${enPlus.label.replace(/'/g, '&#39;')}`), 'persona demandé en plus');
    assertInerte(html2);

    // Toujours acceptable : la revue ne bloque rien.
    r = await poster(`/api/propositions/${p.id}/accepter`, { indices: [0, 1, 2, 3] });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).proposition.statut, 'acceptée');
    // Décidée : plus de revue demandée ; un retour arrivé après coup s'enregistre encore (trace).
    r = await poster(`/api/propositions/${p.id}/revue`);
    assert.equal(r.status, 409);
    r = await poster(`/api/propositions/${p.id}/retours`, { auteur: 'Moussa Fall', texte: 'Vu après la décision.' });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).revue.retours.length, 2);
    assert.equal(readdirSync(join(dossier, '.defar/revues')).length, 2);
    assert.equal((await poster('/api/propositions/p99/revue')).status, 400);
  });

  test('retours plafonnés : au plus 50 par proposition, le suivant est refusé (400) sans rien écrire', async () => {
    const propre = copie();
    const autre = await demarrerStudio(propre, { catalogue: CATALOGUE });
    try {
      const envoyer = (chemin, corps = {}) => fetch(`${autre.base}${chemin}`, { method: 'POST', headers: { 'x-defar-jeton': autre.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) });
      let r = await envoyer('/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS });
      const p = await r.json();
      assert.equal((await envoyer(`/api/propositions/${p.id}/revue`)).status, 201);
      for (let i = 1; i <= 50; i += 1) assert.equal((await envoyer(`/api/propositions/${p.id}/retours`, { auteur: 'Relecteur', texte: `retour ${i}` })).status, 200, `retour ${i}`);
      const fichier = join(propre, '.defar/propositions', `${p.id}.json`);
      const avant = readFileSync(fichier, 'utf8');
      r = await envoyer(`/api/propositions/${p.id}/retours`, { auteur: 'Relecteur', texte: 'un de trop' });
      assert.equal(r.status, 400);
      assert.match((await r.json()).erreur, /50 retours au plus/);
      assert.equal(readFileSync(fichier, 'utf8'), avant, 'proposition inchangée');
    } finally { await autre.fermer(); }
  });
});

describe('page de revue : aucune donnée des scénarios tenus à l\'écart, texte du modèle échappé', () => {
  test('renommage qui met à jour des scénarios tenus à l\'écart, et écriture directe dans l\'un d\'eux', async () => {
    const dossier = copie();
    const scenarios = JSON.parse(readFileSync(join(dossier, 'modules/reservations/features/reserver-salle/scenarios.json'), 'utf8')).scenarios;
    const rang = scenarios.findIndex((s) => s.holdout);
    const tenus = scenarios.filter((s) => s.holdout);
    assert.ok(tenus.length >= 2);
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
    try {
      const h = { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' };
      let r = await fetch(`${studio.base}/api/propositions`, {
        method: 'POST', headers: h, body: JSON.stringify({
          demande: 'Renommer l\'objet d\'une réservation en intitulé',
          perimetre: [{ module: 'reservations', entite: 'Reservation' }],
          operations: [
            { op: 'renommer', module: 'reservations', genre: 'membre', entite: 'Reservation', ancien: 'objet', nouveau: 'intitule', pourquoi: 'vocabulaire du service' },
            { op: 'modifierAttribut', module: 'reservations', entite: 'Reservation', attribut: 'intitule', changements: { label: PIEGE }, pourquoi: 'libellé' },
            { op: 'remplacer', fichier: 'modules/reservations/features/reserver-salle/scenarios.json', chemin: `/scenarios/${rang}/label`, valeur: 'SECRET-TENU-A-L-ECART', pourquoi: 'reformuler' },
          ],
        }),
      });
      assert.equal(r.status, 201);
      const p = await r.json();
      r = await fetch(`${studio.base}/api/propositions/${p.id}/revue`, { method: 'POST', headers: h, body: '{}' });
      assert.equal(r.status, 201);
      const html = readFileSync(join(dossier, '.defar/revues', (await r.json()).fichier), 'utf8');
      assertInerte(html);
      assert.ok(html.includes('&lt;script&gt;'), 'libellé piégé du modèle montré comme du texte');
      assert.ok(html.includes('Mise à jour de scénarios tenus à l&#39;écart (détail masqué).'));
      assert.ok(!html.includes('SECRET-TENU-A-L-ECART'));
      for (const s of tenus) {
        assert.ok(!html.includes(s.id), s.id);
        assert.ok(!html.includes(s.label.replace(/'/g, '&#39;')), s.label);
        for (const e of s.steps ?? []) if (e.label) assert.ok(!html.includes(e.label.replace(/'/g, '&#39;')), e.label);
      }
      assert.ok(!html.includes(`/scenarios/${rang}/`), 'pointeur vers un scénario tenu à l\'écart');
    } finally { await studio.fermer(); }
  });

  test('suppression d\'un scénario tenu à l\'écart référencé par une exigence : l\'anomalie de requirements.json est masquée', async () => {
    const dossier = copie('conges');
    const fichier = 'modules/conges/features/saisir-demandes/scenarios.json';
    const scenarios = JSON.parse(readFileSync(join(dossier, fichier), 'utf8')).scenarios;
    const rang = scenarios.findIndex((s) => s.holdout);
    const tenus = scenarios.filter((s) => s.holdout);
    const besoin = JSON.parse(readFileSync(join(dossier, 'requirements.json'), 'utf8'));
    assert.ok(besoin.requirements.some((e) => e.verifiedBy?.includes(`conges:${scenarios[rang].id}`)), 'une exigence vise le scénario supprimé');
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE });
    try {
      const h = { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' };
      let r = await fetch(`${studio.base}/api/propositions`, {
        method: 'POST', headers: h, body: JSON.stringify({
          demande: 'Retirer un scénario',
          perimetre: [{ module: 'conges', fonctionnalite: 'saisir-demandes' }],
          operations: [{ op: 'supprimer', fichier, chemin: `/scenarios/${rang}`, pourquoi: 'plus utile' }],
        }),
      });
      assert.equal(r.status, 201);
      const p = await r.json();
      r = await fetch(`${studio.base}/api/propositions/${p.id}/revue`, { method: 'POST', headers: h, body: '{}' });
      assert.equal(r.status, 201);
      const html = readFileSync(join(dossier, '.defar/revues', (await r.json()).fichier), 'utf8');
      assertInerte(html);
      assert.ok(html.includes('un scénario tenu à l&#39;écart ne correspond plus au modèle'), 'mention générique à la place de l\'anomalie');
      for (const s of tenus) {
        assert.ok(!html.includes(s.id), s.id);
        assert.ok(!html.includes(s.label.replace(/'/g, '&#39;')), s.label);
      }
    } finally { await studio.fermer(); }
  });
});

// ---- Navigateur ------------------------------------------------------------------------------------
const WF = process.env.DEFAR_WF ?? join(racine, '..', 'wf');
let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js'));
const obligatoire = process.env.DEFAR_NAVIGATEUR === 'obligatoire';
const raison = avecNavigateur || obligatoire ? false : `wf (${WF}) ou Playwright absent`;

test('navigateur : demander une revue, télécharger la page, enregistrer un retour ; page lue sans script ni réseau', { skip: raison }, async (t) => {
  const dossier = copie();
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p = await session.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS }, { source: 'studio' });
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav;
  try { nav = await playwright.chromium.launch(); } catch (e) { await studio.fermer(); if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 }, acceptDownloads: true });
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') problemes.push(m.text()); });
    await page.goto(`${studio.adresse}#/propositions/${p.id}`);
    const bouton = page.locator('.studio-barre wf-button[data-action="revue-demander"] button');
    await bouton.waitFor();
    assert.equal((await bouton.textContent()).trim(), 'Demander une revue');
    const [telechargement] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), bouton.click()]);
    assert.match(telechargement.suggestedFilename(), new RegExp(`^${p.id}-.+\\.html$`));
    const chemin = join(temporaire, telechargement.suggestedFilename());
    await telechargement.saveAs(chemin);
    assert.equal(readFileSync(chemin, 'utf8'), readFileSync(join(dossier, '.defar/revues', telechargement.suggestedFilename()), 'utf8'));
    await page.locator('[data-revue-demandee]').getByText('Revue demandée le').waitFor();
    assert.equal(await page.getByText(`Revue demandée : proposition ${p.id} en revue`).count(), 1);
    // Le focus n'est pas perdu (document.body) : il est sur l'encart « Revue demandée ».
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-revue-demandee')), true, 'focus sur l\'encart « Revue demandée »');
    assert.equal(await page.locator('.studio-revue-entete wf-badge', { hasText: 'en revue' }).count(), 1);
    // Toujours à décider : Accepter et Refuser restent là.
    assert.equal(await page.locator('wf-button[data-action="refuser"]').count(), 1);

    // Retour du relecteur, saisi puis affiché.
    assert.equal(await page.locator('[data-retour-saisie]').count(), 0, 'saisie repliée d\'office');
    await page.locator('wf-button[data-action="revue-retour-saisir"] button').click();
    await page.locator('wf-input[data-motif="retour-auteur"] input').waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.closest('wf-input')?.dataset.motif), 'retour-auteur', 'focus sur le relecteur');
    await page.locator('wf-input[data-motif="retour-auteur"] input').fill('Moussa Fall');
    await page.locator('wf-input[data-motif="retour-texte"] textarea').fill('Écarter la ligne sur les droits.\n<b>pas du HTML</b>');
    await page.locator('wf-button[data-action="revue-retour"] button').click();
    await page.locator('[data-retour]').first().waitFor();
    assert.match(await page.locator('[data-retour]').first().textContent(), /Écarter la ligne sur les droits\.\s*<b>pas du HTML<\/b>/);
    assert.equal(await page.locator('[data-retour] b').count(), 0);
    assert.match(await page.locator('[data-retour] footer').first().textContent(), /Moussa Fall/);
    assert.equal(await page.locator('[data-retour-saisie]').count(), 0, 'saisie refermée après l\'enregistrement');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.activeElement?.hasAttribute('data-retour')), true, 'focus sur le retour enregistré');
    // Liste : « en revue » à côté du statut.
    await page.goto(`${studio.adresse}#/propositions`);
    await page.locator('wf-table wf-badge', { hasText: 'en revue' }).waitFor();
    assert.deepEqual(problemes, []);

    // La page téléchargée, ouverte sans JavaScript : tout se lit, aucune requête, pas de défilement horizontal.
    for (const largeur of [1280, 390]) {
      const lecteur = await nav.newPage({ viewport: { width: largeur, height: 900 }, javaScriptEnabled: false });
      const requetes = [];
      lecteur.on('request', (q) => { if (!q.url().startsWith('file:')) requetes.push(q.url()); });
      await lecteur.goto(`file://${chemin}`);
      assert.equal(await lecteur.locator('h1').textContent(), DEMANDE);
      assert.ok(await lecteur.locator('h3', { hasText: 'Écrans modifiés' }).count() === 1);
      assert.ok(await lecteur.locator('.r-ecran', { hasText: 'tel que le voit' }).count() >= 1);
      assert.ok(await lecteur.locator('.w-ecran .w-champ').count() > 5, 'écrans rendus');
      assert.deepEqual(requetes, []);
      assert.ok(await lecteur.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `défilement horizontal à ${largeur} px`);
      await lecteur.close();
    }
  } finally {
    await nav.close();
    await studio.fermer();
  }
});

// Péremption et recalcul (docs/conception-edition-directe.md, décisions 8 et 13, étape 3) : une proposition dont la
// ligne ne donne plus le même changement est « périmée » et se recalcule sous le même numéro (ligne marquée) ; une
// proposition rejouée à l'identique entre la relecture et le clic n'est pas écrite au premier clic.
test('navigateur : proposition périmée recalculée sur l\'état actuel ; acceptation refusée puis reprise après un rejeu', { skip: raison }, async (t) => {
  const dossier = copie();
  const libelle = (attribut, label) => ({ op: 'modifierAttribut', module: 'reservations', entite: 'Salle', attribut, changements: { label }, pourquoi: 'libellé' });
  const saisir = (operations) => {
    const avant = ouvrirEspace(dossier, { catalogue: CATALOGUE });
    const { espace: apres } = appliquerOperations(avant, operations);
    ecrireEspace(clonerEspace(apres), { supprimer: fichiersRetires(avant, apres), ecrivain: 'studio' });
  };
  const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
  const p1 = await session.proposer({ demande: 'Libellés de la salle', perimetre: [{ module: 'reservations' }], operations: [libelle('localisation', 'Emplacement'), libelle('nom', 'Nom de la salle')] }, { source: 'studio' });
  const p2 = await session.proposer({ demande: 'Libellé de la capacité', perimetre: [{ module: 'reservations' }], operations: [libelle('capacite', 'Nombre de places')] }, { source: 'studio' });
  saisir([libelle('nom', 'Désignation')]);
  const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, wf: WF });
  let nav;
  try { nav = await playwright.chromium.launch(); } catch (e) { await studio.fermer(); if (obligatoire) throw e; t.skip(`chromium indisponible : ${e.message}`); return; }
  try {
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    const problemes = [];
    page.on('pageerror', (e) => problemes.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/400 \(Bad Request\)/.test(m.text())) problemes.push(m.text()); });

    // Liste des propositions : l'origine est dite à l'analyste, jamais par l'identifiant de la source.
    await page.goto(`${studio.adresse}#/propositions`);
    await page.locator('wf-table').first().waitFor();
    const cellules = await page.locator('wf-table td').allTextContents();
    assert.ok(cellules.some((c) => c.trim() === 'Saisie dans le studio'), JSON.stringify(cellules));
    assert.ok(!cellules.some((c) => ['studio', 'assistant', 'ecrans-wf', 'analyste'].includes(c.trim())), 'aucune source brute');

    // Périmée : la ligne 2 donnerait maintenant autre chose ; Accepter n'est pas offert, Recalculer l'est.
    await page.goto(`${studio.adresse}#/propositions/${p1.id}`);
    await page.locator('[data-peremption]').waitFor();
    assert.match(await page.locator('[data-en-cause="1"]').textContent(), /Donnerait maintenant.*Désignation/s);
    assert.equal(await page.locator('wf-button[data-action="accepter"]').count(), 0, 'pas d\'acceptation d\'une proposition périmée');
    await page.locator('wf-button[data-action="recalculer"] button').click();
    await page.locator('[data-changee="1"]').waitFor();
    assert.match(await page.locator('[data-changee="1"]').textContent(), /Changée depuis votre relecture.*Avant.*Nom de la salle/s);
    assert.equal(await page.locator('[data-changee]').count(), 1, 'seule la ligne qui change est marquée');
    assert.match(await page.locator('[data-recalcul]').textContent(), /Recalculée sur l'état actuel le .*1 ligne changée/);
    assert.equal(await page.locator('[data-peremption]').count(), 0);
    const recalculee = JSON.parse(readFileSync(join(dossier, `.defar/propositions/${p1.id}.json`), 'utf8'));
    assert.equal(recalculee.statut, 'en attente');
    assert.equal(recalculee.recalculs.length, 1);

    // p2 : son fichier a changé, mais le rejeu à l'ouverture donne les mêmes lignes : en attente, « mise à jour ».
    await page.goto(`${studio.adresse}#/propositions/${p2.id}`);
    await page.locator('[data-rejeu]').waitFor();
    await page.locator('wf-button[data-action="revue-tout-garder"]').click();
    // Une saisie arrive pendant que l'analyste tape dans la recherche du haut : le flux relit la proposition (rejouée,
    // mêmes lignes, base mise à jour), mais la page ne la redessine pas sous la saisie. Le premier clic ne doit pas
    // accepter cette version jamais dessinée.
    const relues = (id) => {
      let n = 0;
      page.on('response', (r) => { if (r.url().endsWith(`/api/propositions/${id}`) && r.request().method() === 'GET') n += 1; });
      return () => n;
    };
    const lecturesP2 = relues(p2.id);
    const saisirPendantLaRecherche = async (operations, lectures) => {
      const recherche = page.locator('wf-input[data-recherche] input');
      await recherche.click();
      await recherche.type('sal', { delay: 20 });
      const avant = lectures();
      saisir(operations);
      await page.waitForFunction(() => document.activeElement?.closest('wf-input[data-recherche]'));
      for (let i = 0; i < 100 && lectures() === avant; i += 1) await page.waitForTimeout(50);
      assert.ok(lectures() > avant, 'la page a relu la proposition après la saisie');
      await page.waitForTimeout(800);
    };
    const rejeuAvant = await page.locator('[data-rejeu]').textContent();
    await saisirPendantLaRecherche([libelle('localisation', 'Lieu')], lecturesP2);
    assert.notEqual(JSON.parse(readFileSync(join(dossier, `.defar/propositions/${p2.id}.json`), 'utf8')).rejeu.date, null);
    assert.equal(await page.locator('[data-rejeu]').textContent(), rejeuAvant, 'la revue n\'est pas redessinée sous la saisie');
    const domaine = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
    await page.locator('wf-button[data-action="accepter"] button').click();
    await page.getByText('Rien n\'est écrit : le projet a changé depuis votre relecture').waitFor();
    assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), domaine, 'rien n\'est écrit au premier clic');
    assert.match(await page.locator('wf-alert[variant="warning"]').first().textContent(), /n'ont pas changé : relisez-la/, 'rien n\'est marqué : le message ne le prétend pas');
    await page.locator('[data-rejeu]').waitFor();
    await page.locator('wf-button[data-action="accepter"] button').click();
    await page.waitForFunction(() => !document.querySelector('wf-button[data-action="accepter"]'));
    const ecrit = JSON.parse(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8')).entities.Salle.attributes;
    assert.equal(ecrit.capacite.label, 'Nombre de places', 'écrit au second clic');
    assert.equal(ecrit.localisation.label, 'Lieu', 'la saisie reste');

    // p3 : retirer la photo des salles (l'attribut et son champ), valide. Sous la recherche du haut, un autre écrivain
    // ajoute « photo » à la recherche de la liste des salles, un fichier que p3 n'écrit pas : le rejeu garde les mêmes
    // lignes, avec une anomalie nouvelle, jamais dessinée. Le premier clic n'écrit rien, la revue redessinée la marque,
    // le second clic écrit (avec son erreur, vue).
    const DETAIL = 'modules/reservations/features/gerer-salles/screens/salle-detail.json';
    const LISTE = 'modules/reservations/features/gerer-salles/screens/salle-list.json';
    const cheminDe = (n, chemin = '') => {
      if (Array.isArray(n)) { for (const [k, x] of n.entries()) { const r = cheminDe(x, `${chemin}/${k}`); if (r) return r; } return null; }
      if (n && typeof n === 'object') {
        for (const [k, v] of Object.entries(n)) {
          if (v && typeof v === 'object' && v.bind === 'photo') return chemin;
          const r = cheminDe(v, `${chemin}/${k}`);
          if (r) return r;
        }
      }
      return null;
    };
    const champPhoto = cheminDe(JSON.parse(readFileSync(join(dossier, DETAIL), 'utf8')));
    const p3 = await session.proposer({ demande: 'Retirer la photo des salles', perimetre: [{ module: 'reservations' }], operations: [
      { op: 'supprimer', fichier: DETAIL, chemin: champPhoto, pourquoi: 'retirer le champ' },
      { op: 'supprimer', fichier: 'modules/reservations/domain.json', chemin: '/entities/Salle/attributes/photo', pourquoi: 'retirer l\'attribut' },
    ] }, { source: 'studio' });
    assert.equal(p3.valide, true);
    await page.goto(`${studio.adresse}#/propositions/${p3.id}`);
    await page.locator('wf-button[data-action="accepter"]').waitFor();
    // Lignes de suppression à trancher : gardées toutes les deux.
    await page.evaluate(() => { for (const e of document.querySelectorAll('wf-segmented[data-decision]')) e.dispatchEvent(new CustomEvent('wf-change', { bubbles: true, detail: { index: 0 } })); });
    await page.waitForFunction(() => document.querySelector('wf-button[data-action="accepter"] button') && !document.querySelector('wf-button[data-action="accepter"] button').disabled);
    assert.equal(await page.locator('[data-anomalies-nouvelles]').count(), 0);
    const lecturesP3 = relues(p3.id);
    await saisirPendantLaRecherche([{ op: 'ajouter', fichier: LISTE, chemin: '/content/1/table/search/-', valeur: 'photo' }], lecturesP3);
    assert.equal(await page.locator('[data-anomalies-nouvelles]').count(), 0, 'l\'anomalie nouvelle n\'est pas encore dessinée');
    const domaineAvantP3 = readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8');
    await page.locator('wf-button[data-action="accepter"] button').click();
    await page.locator('[data-anomalies-nouvelles]').waitFor();
    assert.equal(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8'), domaineAvantP3, 'rien n\'est écrit au premier clic');
    assert.match(await page.locator('[data-anomalies-nouvelles]').textContent(), /photo/);
    assert.match(await page.locator('wf-alert[variant="warning"]').first().textContent(), /Relisez ce qui est marqué/);
    await page.locator('wf-button[data-action="accepter"] button').click();
    await page.waitForFunction(() => !document.querySelector('wf-button[data-action="accepter"]'));
    assert.equal(JSON.parse(readFileSync(join(dossier, 'modules/reservations/domain.json'), 'utf8')).entities.Salle.attributes.photo, undefined, 'écrit au second clic');
    assert.deepEqual(problemes, []);
  } finally {
    await nav.close();
    await studio.fermer();
  }
});
