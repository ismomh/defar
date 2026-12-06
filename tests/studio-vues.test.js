// Vues métier « écran » et « droits » d'un changement (src/studio/vues-ecrans.js, src/studio/vues-droits.js) :
// rendu wf de chaque écran touché avant et après avec ses composants marqués, matrice rôles ×
// fonctionnalités et droits par entité avec les cases changées ; sûreté du rendu ; API du studio.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clonerEspace, ouvrirEspace } from '../src/espace.js';
import { appliquerOperations } from '../src/edition.js';
import { comparer } from '../src/comparaison.js';
import { rendusEcrans } from '../src/studio/vues-ecrans.js';
import { vuesDroits } from '../src/studio/vues-droits.js';
import { vuesMetier } from '../src/studio/vues.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { DEMANDE_ECRAN_DROITS, OPERATIONS, OPERATIONS_ECRAN_DROITS } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const ECRAN = 'modules/reservations/features/valider-reservation/screens/reservation-validation.json';
const sansMotifs = (ops) => ops.map(({ pourquoi, hypothese, ...o }) => o);
const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const appliquer = (ops) => appliquerOperations(espace, sansMotifs(ops)).espace;
/** Contenu d'un wf-marker de numéro n dans un HTML de rendu. */
const marqueur = (html, n) => new RegExp(`<wf-marker(?: slot="[a-z]+")? n="${n}"[^>]*>([\\s\\S]*?)</wf-marker>`).exec(html);

describe('vue « écran »', () => {
  const apres = appliquer(OPERATIONS_ECRAN_DROITS);
  const [e] = rendusEcrans(espace, apres, comparer(espace, apres));

  test('l\'écran touché, avant et après, composants numérotés comme leurs pastilles', () => {
    assert.equal(rendusEcrans(espace, apres).length, 1);
    assert.equal(e.fichier, ECRAN);
    assert.equal(e.titre, 'Réservations à valider');
    assert.equal(e.fonctionnaliteLabel, 'Valider une réservation');
    assert.equal(e.nature, 'modification');
    assert.deepEqual(e.composants.map((c) => [c.n, c.nature]), [[1, 'modification'], [2, 'suppression'], [3, 'ajout']]);
    assert.match(e.composants[0].resume, /Bouton « Valider » modifié.*« Confirmer »/);
    // Après : le bouton renommé (1) et le champ ajouté (3), rendu d'après le domaine (relation → liste).
    assert.match(marqueur(e.apres, 1)[0], /class="studio-marque studio-marque-modification"[\s\S]*<wf-button[^>]*primary[^>]*>Confirmer<\/wf-button>/);
    assert.match(marqueur(e.apres, 3)[1], /<wf-select label="Salle" required><\/wf-select>/);
    assert.equal(marqueur(e.apres, 2), null, 'le champ retiré n\'est pas dans la version après');
    assert.doesNotMatch(e.apres, /Participants/);
    // Avant : le bouton d'origine (1) et le champ retiré (2).
    assert.match(marqueur(e.avant, 1)[1], />Valider<\/wf-button>/);
    assert.match(marqueur(e.avant, 2)[0], /studio-marque-suppression[\s\S]*<wf-input label="Participants" type="number">/);
    assert.equal(marqueur(e.avant, 3), null);
    assert.equal(e.problemes, undefined, 'seuls des composants et attributs du registre wf');
  });

  test('rendu tel qu\'écrit : ajouts de la plateforme traduits en composants wf, libellés du domaine', () => {
    assert.match(e.apres, /^<wf-device type="desktop" url="reservations\/reservation-validation">/);
    // Colonnes du tableau d'après le domaine, y compris à travers une relation vers le catalogue (rh-socle:Agent).
    assert.match(e.apres, /<wf-table selectable empty="Aucune réservation à valider" columns="Objet\|Salle\|Début\|Demandeur"><\/wf-table>/);
    assert.match(e.apres, /<wf-input label="Début" required type="datetime-local"><\/wf-input>/);
    assert.match(e.apres, /<wf-input label="Commentaire" rows="3" hint="Obligatoire en cas de rejet"><\/wf-input>/);
    assert.match(e.apres, /<wf-button slot="footer" danger>Rejeter<\/wf-button>/);
    for (const attribut of ['bind=', 'transition=', 'filter=', 'sort=', '<wf-field', 'roles=']) assert.ok(!e.apres.includes(attribut), attribut);
  });

  test('un changement dans un onglet fermé l\'ouvre ; fenêtre fermée montrée comme une carte', () => {
    const a = clonerEspace(espace);
    a.fichiers.set(ECRAN, { id: 'reservation-validation', title: 'Réservations à valider', entity: 'Reservation', content: [
      { tabs: { content: [{ tab: { label: 'Général', active: true, content: [{ field: { bind: 'objet' } }] } }, { tab: { label: 'Suite', content: [{ field: { bind: 'fin' } }] } }] } },
      { modal: { title: 'Rejet', closed: true, id: 'rejet', content: [{ field: { bind: 'commentaire' } }] } },
    ] });
    const b = clonerEspace(a);
    const doc = b.fichiers.get(ECRAN);
    doc.content[0].tabs.content[1].tab.content.push({ field: { bind: 'participants' } });
    const [r] = rendusEcrans(a, b);
    assert.deepEqual(r.composants.map((c) => c.nature), ['ajout']);
    assert.match(r.apres, /<wf-tab label="Général">/);
    assert.match(r.apres, /<wf-tab label="Suite" active>/);
    assert.match(r.avant, /<wf-tab label="Général" active>/, 'sans changement dans un onglet, l\'onglet actif reste celui de l\'écran');
    assert.match(r.apres, /<wf-card title="Rejet \(fenêtre\)">/);
    assert.doesNotMatch(r.apres, /closed|id="rejet"/);
  });

  test('sûreté : texte du modèle échappé, liens et attributs inconnus écartés, composant inconnu remplacé', () => {
    const a = clonerEspace(espace);
    const b = clonerEspace(espace);
    b.fichiers.set(ECRAN, { ...b.fichiers.get(ECRAN), content: [
      { heading: { title: '"><script>alert(1)</script>', content: '<img src=x onerror=alert(2)>' } },
      { button: { content: 'Aller', href: 'javascript:alert(3)', onclick: 'alert(4)', style: 'x', opens: 'y' } },
      { 'app-inconnu': { label: 'x' } },
      { field: { bind: 'inconnu' } },
      { alert: { content: [{ field: { bind: 'objet', label: '<b>gras</b>' } }] } },
    ] });
    const [r] = rendusEcrans(a, b);
    assert.ok(!/<script|<img|<b>|javascript:|onclick|style=|opens=/.test(r.apres), r.apres);
    assert.match(r.apres, /title="&quot;&gt;&lt;script&gt;alert\(1\)&lt;\/script&gt;"/);
    assert.match(r.apres, /&lt;img src=x onerror=alert\(2\)&gt;/);
    assert.match(r.apres, /<wf-placeholder label="Composant app-inconnu"><\/wf-placeholder>/);
    assert.match(r.apres, /<wf-input label="inconnu \(attribut inconnu\)" readonly><\/wf-input>/);
    assert.match(r.apres, /label="&lt;b&gt;gras&lt;\/b&gt;"/);
    assert.equal(r.problemes, undefined);
  });

  test('écran ajouté ou retiré : une seule version, sans pastille', () => {
    const b = clonerEspace(espace);
    b.fichiers.set('modules/reservations/features/valider-reservation/screens/nouvel-ecran.json', { id: 'nouvel-ecran', title: 'Nouvel écran', entity: 'Salle', content: [{ field: { bind: 'nom' } }] });
    b.fichiers.delete(ECRAN);
    const r = rendusEcrans(espace, b);
    assert.deepEqual(r.map((x) => [x.ecran, x.nature, Boolean(x.avant), Boolean(x.apres), x.composants.length]), [
      ['nouvel-ecran', 'ajout', false, true, 0], ['reservation-validation', 'suppression', true, false, 0]]);
    assert.match(r[0].apres, /<wf-input label="Nom" required/);
  });
});

describe('vue « droits »', () => {
  test('matrice rôles × fonctionnalités et droits par entité, cases changées', () => {
    const apres = appliquer(OPERATIONS_ECRAN_DROITS);
    const [d] = vuesDroits(espace, apres);
    assert.equal(d.module, 'reservations');
    assert.deepEqual(d.fonctionnalites.colonnes.map((c) => [c.nom, c.marque]), [['reserver-salle', null], ['valider-reservation', null], ['gerer-salles', null]]);
    const demandeur = d.fonctionnalites.lignes.find((l) => l.role === 'demandeur');
    assert.deepEqual(demandeur.cases.map((c) => [c.avant, c.apres, c.marque]), [[true, true, null], [false, false, null], [false, true, 'accorde']]);
    assert.ok(d.fonctionnalites.lignes.filter((l) => l.role !== 'demandeur').every((l) => l.cases.every((c) => !c.marque)));
    assert.deepEqual(d.entites.map((e) => e.entite), ['Reservation'], 'seules les entités dont les droits changent');
    const [reservation] = d.entites;
    const ligne = (r) => reservation.lignes.find((l) => l.role === r);
    assert.deepEqual(ligne('demandeur').changees, ['operations']);
    assert.equal(ligne('demandeur').avant.operations, 'création, modification, suppression');
    assert.equal(ligne('demandeur').apres.operations, 'création, modification');
    assert.equal(ligne('demandeur').apres.filtre, 'Un agent ne voit que ses réservations');
    assert.deepEqual(ligne('directeur').changees, ['masques']);
    assert.equal(ligne('directeur').apres.masques, 'Commentaire');
    assert.equal(ligne('directeur').avant.masques, '—');
    assert.deepEqual(ligne('gestionnaire').changees, []);
    assert.equal(ligne('gestionnaire').marque, null);
  });

  test('rôle ajouté, fonctionnalité nouvelle sans accès, filtre et exception', () => {
    const b = clonerEspace(espace);
    const roles = b.fichiers.get('modules/reservations/roles.json');
    roles.roles.auditeur = { label: 'Auditeur', features: ['valider-reservation'], entities: { Reservation: { access: 'read', attributes: { commentaire: 'none', participants: 'write' }, filter: { rule: 'expr', expr: { '==': [1, 1] } } } } };
    b.fichiers.get('modules/reservations/module.json').features.push('statistiques');
    const [d] = vuesDroits(espace, b);
    assert.deepEqual(d.fonctionnalites.colonnes.at(-1), { nom: 'statistiques', label: 'statistiques', marque: 'ajout' });
    const auditeur = d.fonctionnalites.lignes.find((l) => l.role === 'auditeur');
    assert.equal(auditeur.marque, 'ajout');
    assert.deepEqual(auditeur.cases.map((c) => c.marque), [null, 'accorde', null, null]);
    const ligne = d.entites[0].lignes.find((l) => l.role === 'auditeur');
    assert.equal(ligne.marque, 'ajout');
    assert.equal(ligne.avant, null);
    assert.deepEqual(ligne.apres, { acces: 'Lecture', operations: '—', filtre: 'Expression', masques: 'Commentaire', exceptions: 'Participants : écriture' });
  });

  test('rien quand le changement ne touche ni écran ni droit', () => {
    const apres = appliquer([OPERATIONS[0], OPERATIONS[1], OPERATIONS[4]]);
    const v = vuesMetier(espace, apres);
    assert.ok(v.entites.length > 0);
    assert.deepEqual(v.ecrans, []);
    assert.deepEqual(v.droits, []);
    // Accorder une fonctionnalité déjà accordée ne change rien : pas de vue.
    assert.deepEqual(vuesDroits(espace, clonerEspace(espace)), []);
  });
});

describe('API du studio', () => {
  let temporaire;
  before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-vues-')); });
  after(() => { rmSync(temporaire, { recursive: true, force: true }); });

  test('GET /api/propositions/<id>/vues rend écrans et droits, figés à la décision', async () => {
    const dossier = join(temporaire, 'gestion-salles');
    cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur: 'simule' });
    const appeler = async (methode, chemin, corps) => {
      const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, ...(corps !== undefined ? { 'content-type': 'application/json' } : {}) }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
      return { status: r.status, corps: await r.json() };
    };
    try {
      const p = (await appeler('POST', '/api/propositions', { demande: DEMANDE_ECRAN_DROITS, perimetre: [{ module: 'reservations', fonctionnalite: 'valider-reservation' }], operations: OPERATIONS_ECRAN_DROITS })).corps;
      const v = (await appeler('GET', `/api/propositions/${p.id}/vues`)).corps;
      assert.deepEqual(v.ecrans.map((e) => [e.ecran, e.composants.length]), [['reservation-validation', 3]]);
      assert.equal(v.droits[0].entites[0].entite, 'Reservation');
      assert.equal((await fetch(`${studio.base}/api/propositions/${p.id}/vues`)).status, 401);
      const acc = await appeler('POST', `/api/propositions/${p.id}/accepter`, {});
      assert.equal(acc.status, 200);
      assert.equal(acc.corps.proposition.vues.ecrans[0].composants.length, 3, 'vues figées à la décision');
      assert.equal((await appeler('GET', `/api/propositions/${p.id}/vues`)).corps.droits[0].fonctionnalites.lignes[0].cases[2].marque, 'accorde');
    } finally { await studio.fermer(); }
  });
});
