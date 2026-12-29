// Maquettes wf navigables (src/maquettes/, bin/maquettes.js) : gestion-salles, suivi-achats (si elle se charge) et cas limites.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, copyFile, rm, cp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { genererMaquettes, REGISTRE } from '../src/maquettes/index.js';
import { demarrer } from '../src/execution/demarrage.js';
import { arobaseDeLien, decouperListe, echapper, elementDeListe, serialiser } from '../src/maquettes/html.js';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const PROJET = join(RACINE, 'examples', 'gestion-salles');
const ACHATS = join(RACINE, 'examples', 'suivi-achats');
const CATALOGUE = join(RACINE, 'examples', 'catalogue');
const WF = process.env.DEFAR_WF ?? join(RACINE, '..', 'wf');

const OBJET_PIEGE = '<script>alert("piège")</script> | a@b.sn';

/** Création, avant la lecture des données, d'une réservation au texte piégé (échappement). */
async function piege(api) {
  const salles = api.traiter({ methode: 'GET', chemin: '/api/data/reservations/Salle', requete: {}, identifiant: 'awa' }).corps.items;
  const r = api.traiter({
    methode: 'POST', chemin: '/api/data/reservations/Reservation', identifiant: 'awa', requete: {},
    corps: { objet: OBJET_PIEGE, salle: salles[0].id, debut: '2027-01-20T09:00', fin: '2027-01-20T10:00', participants: 3 },
  });
  assert.equal(r.status, 201, JSON.stringify(r.corps));
}

const simple = await genererMaquettes({ dossier: PROJET, catalogue: CATALOGUE, wf: { mode: 'local' } });
const fichiers = new Map(simple.fichiers.map((f) => [f.chemin, f.contenu]));
const pagesHtml = [...fichiers.keys()].filter((c) => c.endsWith('.html'));

test('wf du CDN : wf.js et wf.css avec leur empreinte (integrity, crossorigin) ; rien de tel en local ou par adresse', async () => {
  const cdn = await genererMaquettes({ dossier: PROJET, catalogue: CATALOGUE });
  const base = `https://cdn.jsdelivr.net/gh/ismomh/wf@${REGISTRE.version}/lib/`;
  assert.match(REGISTRE.integrite['wf.js'], /^sha384-/);
  for (const f of cdn.fichiers.filter((x) => x.chemin.endsWith('.html'))) {
    assert.ok(f.contenu.includes(`<script src="${base}wf.js" integrity="${REGISTRE.integrite['wf.js']}" crossorigin="anonymous" defer>`), f.chemin);
    assert.ok(f.contenu.includes(`<link rel="stylesheet" href="${base}wf.css" integrity="${REGISTRE.integrite['wf.css']}" crossorigin="anonymous">`), f.chemin);
  }
  const url = await genererMaquettes({ dossier: PROJET, catalogue: CATALOGUE, wf: { mode: 'url', base: 'https://exemple.test/wf/' } });
  for (const f of [...simple.fichiers, ...url.fichiers].filter((x) => x.chemin.endsWith('.html'))) assert.doesNotMatch(f.contenu, /integrity=/, f.chemin);
});

test('génération sans avertissement', () => {
  assert.deepEqual(simple.avertissements, []);
  assert.ok(fichiers.has('index.html'));
  assert.ok(pagesHtml.length > 20, `${pagesHtml.length} pages`);
});

test('chaque composant émis existe dans le registre wf, avec des attributs connus', () => {
  const problemes = [];
  for (const chemin of pagesHtml) {
    for (const m of fichiers.get(chemin).matchAll(/<(wf-[a-z-]+)((?:\s+[a-z][a-z0-9-]*(?:="[^"]*")?)*)\s*>/g)) {
      const def = REGISTRE.composants[m[1]];
      if (!def) { problemes.push(`${chemin} : <${m[1]}> inconnu`); continue; }
      const connus = new Set([...def.attributs, ...REGISTRE.attributsGlobaux]);
      for (const a of m[2].matchAll(/\s([a-z][a-z0-9-]*)(?:="[^"]*")?/g)) {
        if (!connus.has(a[1]) && !/^(data|aria)-/.test(a[1])) problemes.push(`${chemin} : <${m[1]}> attribut « ${a[1]} »`);
      }
    }
  }
  assert.deepEqual(problemes, []);
});

test('aucun lien mort (href, entrées « Libellé@lien » des menus et listes)', () => {
  const morts = [];
  for (const chemin of pagesHtml) {
    const html = fichiers.get(chemin);
    const cibles = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]);
    const lien = (x) => { const i = arobaseDeLien(x.trim()); if (i > 0) cibles.push(x.trim().slice(i + 1)); };
    for (const m of html.matchAll(/\s(?:items|options)="([^"]*)"/g)) decouperListe(m[1]).forEach(lien);
    // Lignes « Titre@lien | … » des wf-list et des wf-table à lien de rangée (link="1").
    for (const m of html.matchAll(/<wf-(list|table)([^>]*)>([\s\S]*?)<\/wf-\1>/g)) {
      if (m[1] === 'table' && !/\slink="1"/.test(m[2])) continue;
      for (const l of m[3].split('\n')) if (l.trim()) lien(decouperListe(l.trim().replace(/^\*/, ''))[0]);
    }
    for (const c of cibles) {
      if (/^https?:/.test(c)) continue;
      const cible = posix.normalize(posix.join(posix.dirname(chemin), c.replace(/&amp;/g, '&').replace(/#.*$/, '')));
      if (!fichiers.has(cible) && !cible.startsWith('lib/')) morts.push(`${chemin} → ${c}`);
    }
  }
  assert.deepEqual(morts, []);
});

test('une page par écran visible et par persona', async () => {
  const { api, essai } = await demarrer(PROJET, { catalogue: CATALOGUE });
  for (const persona of Object.keys(essai.personas)) {
    const meta = api.traiter({ methode: 'GET', chemin: '/api/meta/app', requete: {}, identifiant: persona }).corps;
    for (const s of Object.values(meta.screens)) {
      const presentes = pagesHtml.filter((c) => c === `${persona}/${s.id}.html` || c.startsWith(`${persona}/${s.id}--`));
      assert.ok(presentes.length, `${persona} : aucune page pour l'écran ${s.id}`);
    }
    // Rien de ce que le persona ne voit pas.
    for (const c of pagesHtml.filter((x) => x.startsWith(`${persona}/`) && x !== `${persona}/taches.html`)) {
      const id = c.slice(persona.length + 1).replace(/(--[^/]*)?\.html$/, '');
      assert.ok(Object.values(meta.screens).some((s) => s.id === id), `${c} : écran non visible pour ${persona}`);
    }
  }
});

test('les boutons suivent _allowed : le demandeur ne voit pas « Valider », le chef de service si', () => {
  const bouton = (html, libelle) => new RegExp(`<wf-button[^>]*>${libelle}</wf-button>`).test(html);
  const awa = pagesHtml.filter((c) => c.startsWith('awa/reservation-detail--'));
  assert.ok(awa.length >= 3);
  for (const c of awa) assert.ok(!bouton(fichiers.get(c), 'Valider'), c);
  // Point projet SI : soumise, en attente du chef de service (Moussa).
  const point = 'reservation-detail--083c839b.html';
  assert.ok(bouton(fichiers.get(`moussa/${point}`), 'Valider'));
  assert.ok(bouton(fichiers.get(`awa/${point}`), 'Annuler la réservation'));
  assert.ok(!bouton(fichiers.get(`awa/${point}`), 'Enregistrer'));
  assert.match(fichiers.get(`awa/${point}`), /<wf-timeline>/);
  // Brouillon d'Awa : elle peut enregistrer et soumettre.
  const brouillon = fichiers.get('awa/reservation-detail--a156b658.html');
  assert.ok(bouton(brouillon, 'Soumettre') && bouton(brouillon, 'Enregistrer'));
  // Nouveau : valeurs par défaut (demandeur = Awa) ; « Soumettre » dès la création (_allowed de /defaults),
  // pas de transition qui ne part pas de l'état initial.
  const nouveau = fichiers.get('awa/reservation-detail--nouveau.html');
  assert.match(nouveau, /label="Demandeur"[^>]*options="\*Awa Diop"/);
  assert.ok(bouton(nouveau, 'Soumettre'));
  assert.ok(!bouton(nouveau, 'Annuler la réservation'));
});

test('calendrier : la liste filtrée de la semaine de l\'horloge, une ligne par salle, une couleur par état, chaque élément vers sa fiche', () => {
  const page = fichiers.get('fatou/planning-salles.html');
  const cal = /<wf-calendar([^>]*)>([\s\S]*?)<\/wf-calendar>/.exec(page);
  assert.ok(cal, 'wf-calendar absent');
  assert.match(cal[1], /view="week" date="2027-01-04" today="2027-01-04"/);
  assert.match(cal[1], /lanes="Baobab\|Teranga"/);
  assert.match(cal[1], /series="Brouillon\|Soumise\|Validée\|Rejetée\|Annulée"/);
  const lignes = cal[2].trim().split('\n').map((l) => l.trim());
  assert.deepEqual(lignes.map((l) => decouperListe(l).map((x) => x.trim()).filter((_, i) => i !== 2)), [
    ['2027-01-05T10:00', '2027-01-05T11:00', 'Baobab', 'Soumise'],
    ['2027-01-06T09:00', '2027-01-06T12:00', 'Teranga', 'Validée'],
  ]);
  for (const l of lignes) {
    const libelle = decouperListe(l)[2].trim();
    assert.ok(fichiers.has(`fatou/${libelle.slice(arobaseDeLien(libelle) + 1)}`), libelle);
  }
  assert.match(page, /Calendrier — Réservations \| semaine du 04\/01\/2027 au 10\/01\/2027/);
});

test('les données sont échappées', async () => {
  const r = await genererMaquettes({ dossier: PROJET, catalogue: CATALOGUE, preparer: piege });
  assert.deepEqual(r.avertissements, []);
  const liste = r.fichiers.find((f) => f.chemin === 'awa/reservation-list.html').contenu;
  assert.ok(!liste.includes('<script>alert'), 'balise non échappée');
  assert.match(liste, /&lt;script&gt;alert\(&quot;piège&quot;\)&lt;\/script&gt; \\\| a\\@b\.sn/);
  for (const f of r.fichiers.filter((x) => x.chemin.endsWith('.html'))) assert.ok(!f.contenu.includes('<script>alert'), f.chemin);
  assert.equal(echapper('<a href="x">\'&'), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  assert.equal(elementDeListe('*a|b@c\nd'), '\\*a\\|b\\@c d');
  assert.equal(elementDeListe('# titre'), '\u200b# titre');
  assert.equal(serialiser({ input: { label: 'A "B" <C>', disabled: true } }), '<wf-input label="A &quot;B&quot; &lt;C&gt;" disabled></wf-input>\n');
});

test('sortie déterministe', async () => {
  const deux = await genererMaquettes({ dossier: PROJET, catalogue: CATALOGUE, wf: { mode: 'local' } });
  assert.deepEqual(deux.fichiers, simple.fichiers);
});

test('applications au format de wf : composants du registre, liens vers des écrans du fichier', () => {
  for (const [chemin, contenu] of fichiers) {
    if (!chemin.startsWith('editeur/')) continue;
    const app = JSON.parse(contenu);
    assert.equal(app.app.lib, '../../lib/');
    const noms = new Set(app.screens.map((s) => s.file));
    const visiter = (n) => {
      if (Array.isArray(n)) { n.forEach(visiter); return; }
      if (!n || typeof n !== 'object') {
        for (const m of String(n ?? '').matchAll(/href="([^"]*)"/g)) assert.ok(noms.has(m[1]), `${chemin} : lien ${m[1]}`);
        return;
      }
      const [nom] = Object.keys(n);
      assert.ok(REGISTRE.composants[`wf-${nom}`], `${chemin} : ${nom}`);
      const corps = n[nom];
      if (corps && typeof corps === 'object' && !Array.isArray(corps)) {
        if (typeof corps.href === 'string') assert.ok(noms.has(corps.href), `${chemin} : lien ${corps.href}`);
        visiter(corps.content);
        Object.values(corps.slots ?? {}).forEach(visiter);
      }
    };
    for (const s of app.screens) visiter(s.content);
  }
});


// ---- Recette : défauts trouvés à la relecture des pages, et cas limites ------------------------------

/** Attribut d'une balise wf (première occurrence qui correspond au motif). */
const attributDe = (html, motif, nom) => new RegExp(`${motif}[^>]*\\s${nom}="([^"]*)"`).exec(html)?.[1] ?? null;

test('pagination de wf seulement s\'il y a plus d\'une page ; lignes au-delà de 20 signalées', async () => {
  // 2 réservations pour Awa : pas de « 1–2 sur 2 » avec des boutons de pages 1 2 3.
  assert.doesNotMatch(fichiers.get('awa/reservation-list.html'), /<wf-table[^>]*\spaged/);
  const r = await genererMaquettes({
    dossier: PROJET, catalogue: CATALOGUE,
    preparer: async (api) => {
      const type = api.traiter({ methode: 'GET', chemin: '/api/data/reservations/TypeSalle', identifiant: 'fatou', requete: {} }).corps.items[0].id;
      for (let i = 0; i < 25; i += 1) {
        const c = api.traiter({ methode: 'POST', chemin: '/api/data/reservations/Salle', identifiant: 'fatou', requete: {}, corps: { nom: `Salle ${String(i).padStart(2, '0')}`, type, capacite: 10 } });
        assert.equal(c.status, 201, JSON.stringify(c.corps));
      }
    },
  });
  const liste = r.fichiers.find((f) => f.chemin === 'fatou/salle-list.html').contenu;
  assert.match(liste, /<wf-table[^>]*\spaged/);
  assert.equal(attributDe(liste, '<wf-table', 'total'), '29');
  assert.match(liste, /29 enregistrements dans le jeu d&#39;essai ; 20 premiers affichés/);
});

test('enregistrement non modifiable : champs en lecture seule (readonly de wf) et annotation explicite', () => {
  const html = fichiers.get('awa/reservation-detail--083c839b.html');
  assert.doesNotMatch(html, /<style>/);
  assert.match(html, /<wf-input label="Objet"[^>]*readonly/);
  assert.doesNotMatch(html, /<wf-input label="Objet"[^>]*disabled/);
  assert.match(html, /tous les champs : ce persona ne peut pas modifier cet enregistrement dans l&#39;état « Soumise »/);
  // Brouillon d'Awa : modifiable, pas d'annotation « tous les champs ».
  assert.doesNotMatch(fichiers.get('awa/reservation-detail--a156b658.html'), /tous les champs : ce persona/);
});

test('fil d\'Ariane et menu suivent la page qui mène vraiment à l\'enregistrement (Mes tâches)', () => {
  // Moussa ne voit pas « Point projet SI » dans « Mes réservations » (il n'en est pas le demandeur) : il l'ouvre depuis ses tâches.
  const html = fichiers.get('moussa/reservation-detail--083c839b.html');
  assert.match(html, /<wf-breadcrumb items="Accueil@\.\.\/index\.html\|Mes tâches@taches\.html\|/);
  assert.match(html, /<wf-sidebar[^>]*active="Mes tâches"/);
  // Awa l'ouvre depuis sa liste.
  assert.match(fichiers.get('awa/reservation-detail--083c839b.html'), /<wf-breadcrumb items="Accueil@\.\.\/index\.html\|Mes réservations@reservation-list\.html\|/);
});

test('maître-détail sans ligne : état vide à la place de champs vides', () => {
  const html = fichiers.get('fatou/reservation-validation.html');
  assert.match(html, /<wf-empty icon="inbox" title="Aucune sélection">/);
  assert.doesNotMatch(html, /<wf-input label="Objet"/);
});

test('application sans jeu d\'essai : accueil et processus seulement, avec un avertissement', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'defar-maquettes-sans-essai-'));
  try {
    await cp(PROJET, dossier, { recursive: true });
    await rm(join(dossier, 'trial.json'));
    for (const f of ['reserver-salle', 'valider-reservation', 'gerer-salles']) await rm(join(dossier, 'modules/reservations/features', f, 'scenarios.json'));
    const r = await genererMaquettes({ dossier, catalogue: CATALOGUE });
    assert.deepEqual(r.fichiers.map((f) => f.chemin), ['index.html', 'processus/reservations-reserver-salle-workflow.html']);
    assert.equal(r.avertissements.length, 1);
    assert.match(r.avertissements[0], /aucun persona/);
    const accueil = r.fichiers[0].contenu;
    assert.match(accueil, /<wf-alert variant="warning" title="Aucun persona">/);
    assert.doesNotMatch(accueil, /<wf-columns cols="0"/);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
});

test('persona sans aucun écran : une page de tâches qui le dit, aucun lien mort', async () => {
  const racine = await mkdtemp(join(tmpdir(), 'defar-maquettes-invite-'));
  try {
    const dossier = join(racine, 'projet');
    const catalogue = join(racine, 'catalogue');
    await cp(PROJET, dossier, { recursive: true });
    await cp(CATALOGUE, catalogue, { recursive: true });
    const agents = join(catalogue, 'rh-socle', 'data', 'agents.json');
    const donnees = JSON.parse(await readFile(agents, 'utf8'));
    donnees.rows.push({ ...donnees.rows.at(-1), matricule: 'X999', nomComplet: 'Invité Sans Rôle', email: 'invite@exemple.org' });
    await writeFile(agents, JSON.stringify(donnees));
    const essai = JSON.parse(await readFile(join(dossier, 'trial.json'), 'utf8'));
    essai.personas.invite = { label: 'Invité sans rôle', login: 'X999', roles: [] };
    await writeFile(join(dossier, 'trial.json'), JSON.stringify(essai));
    const r = await genererMaquettes({ dossier, catalogue });
    assert.deepEqual(r.avertissements, []);
    const siens = r.fichiers.filter((f) => f.chemin.startsWith('invite/')).map((f) => f.chemin);
    assert.deepEqual(siens, ['invite/taches.html']);
    assert.match(r.fichiers.find((f) => f.chemin === 'invite/taches.html').contenu, /<wf-alert variant="warning" title="Aucun écran">/);
    // Les autres personas l'atteignent par « Voir en tant que » : sa page de tâches.
    assert.match(r.fichiers.find((f) => f.chemin === 'awa/reservation-list.html').contenu, /Invité Sans Rôle@\.\.\/invite\/taches\.html/);
  } finally {
    await rm(racine, { recursive: true, force: true });
  }
});

// Seconde application (si elle se charge) : défauts trouvés sur ses pages.
let achats = null;
try { achats = await genererMaquettes({ dossier: ACHATS, catalogue: CATALOGUE, wf: { mode: 'local' } }); } catch { /* en cours de création */ }
const fichiersAchats = new Map((achats?.fichiers ?? []).map((f) => [f.chemin, f.contenu]));
const sansAchats = achats ? false : 'examples/suivi-achats absent ou invalide';

test('suivi-achats : génération sans avertissement, une page par écran visible', { skip: sansAchats }, async () => {
  assert.deepEqual(achats.avertissements, []);
  const { api, essai } = await demarrer(ACHATS, { catalogue: CATALOGUE });
  for (const persona of Object.keys(essai.personas)) {
    const meta = api.traiter({ methode: 'GET', chemin: '/api/meta/app', requete: {}, identifiant: persona }).corps;
    for (const s of Object.values(meta.screens)) {
      assert.ok([...fichiersAchats.keys()].some((c) => c === `${persona}/${s.id}.html` || c.startsWith(`${persona}/${s.id}--`)), `${persona} : ${s.id}`);
    }
  }
});

test('suivi-achats : fil d\'Ariane de l\'écran remplacé, étapes du workflow d\'après l\'état', { skip: sansAchats }, () => {
  const demande = [...fichiersAchats.keys()].filter((c) => /^mariama\/demande-detail--[0-9a-f]/.test(c));
  assert.ok(demande.length);
  for (const c of demande) assert.equal(fichiersAchats.get(c).match(/<wf-breadcrumb/g).length, 1, c);
  // Étapes « Brouillon|Soumise|… » : l'étape en cours suit l'état de chaque demande.
  const courants = new Set(demande.map((c) => attributDe(fichiersAchats.get(c), '<wf-stepper steps="Brouillon', 'current')));
  assert.ok(courants.size >= 3, [...courants].join(','));
});

test('suivi-achats : un seul état vide quand l\'écran en prévoit un après une liste', { skip: sansAchats }, () => {
  const html = fichiersAchats.get('ibrahima/budget-tableau-de-bord.html');
  assert.equal(html.match(/<wf-empty/g).length, 1);
  assert.match(html, /title="Rien à signaler"/);
});

test('suivi-achats : périmètre des rôles et effets des transitions lisibles', { skip: sansAchats }, () => {
  const pilotage = fichiersAchats.get('fatou/pilotage-achats.html');
  assert.match(pilotage, /Acheteur : Statut parmi « Approuvée », « Commandée », « Reçue »/);
  assert.match(pilotage, /\(partie à implémenter\)/);
  assert.doesNotMatch(pilotage, /filtre propre au rôle/);
  assert.match(pilotage, /Évaluation interne : 5/);
  const processus = [...fichiersAchats.entries()].find(([c]) => c.startsWith('processus/'))[1];
  assert.match(processus, /met à jour « Date de soumission » \(aujourd&#39;hui\)/);
  assert.doesNotMatch(processus, /met à jour field/);
  assert.match(fichiersAchats.get('ibrahima/budget-tableau-de-bord.html'), /<span style="white-space: nowrap">2027-LOG-MOB<\/span>/);
});

test('suivi-achats : notification flottante dessinée dans la page, fil d\'Ariane par la liste de l\'entité, contrainte d\'unicité lisible', { skip: sansAchats }, () => {
  const commandes = fichiersAchats.get('fatou/commande-list.html');
  assert.match(commandes, /<wf-toast[^>]*>/);
  assert.doesNotMatch(commandes, /<wf-toast[^>]*\sfloating/);
  const fournisseur = [...fichiersAchats.keys()].find((c) => c.startsWith('fatou/fournisseur-detail--') && !c.includes('nouveau'));
  assert.match(fichiersAchats.get(fournisseur), /<wf-breadcrumb items="Accueil@\.\.\/index\.html\|Fournisseurs@fournisseur-list\.html\|/);
  const ligne = [...fichiersAchats.keys()].find((c) => c.startsWith('ibrahima/ligne-budgetaire-detail--') && !c.includes('nouveau'));
  assert.match(fichiersAchats.get(ligne), /combinaison unique : Exercice, Structure, Catégorie d&#39;achat/);
});

test('suivi-achats : assistant de demande ouvert sur un enregistrement neuf, étape conditionnelle masquée, « Soumettre » à la création', { skip: sansAchats }, () => {
  const page = fichiersAchats.get('awa/demande-assistant.html');
  assert.match(page, /<wf-wizard label="Nouvelle demande d&#39;achat" current="1">/);
  assert.deepEqual([...page.matchAll(/<wf-step label="([^"]*)"/g)].map((m) => m[1]), ['Besoin', 'Lignes', 'Récapitulatif']);
  assert.match(page, /Étape « Devis » \| affiché seulement si « Devis exigé » — ici : fausse, masqué/);
  assert.match(page, /<wf-button slot="actions" primary>Soumettre la demande<\/wf-button>/);
  assert.match(page, /<wf-input label="Objet" required><\/wf-input>/);
  assert.match(page, /validate\?step=n/);
});

test('suivi-achats : sortie déterministe', { skip: sansAchats }, async () => {
  const deux = await genererMaquettes({ dossier: ACHATS, catalogue: CATALOGUE, wf: { mode: 'local' } });
  assert.deepEqual(deux.fichiers, achats.fichiers);
});

// ---- Dans un navigateur, avec la copie locale de wf (ignoré si wf ou Playwright manquent) -------------

let playwright = null;
try { playwright = createRequire(import.meta.url)('playwright'); } catch { /* absent */ }
if (playwright && !existsSync(playwright.chromium.executablePath())) playwright = null; // sans son navigateur
const avecNavigateur = playwright && existsSync(join(WF, 'lib', 'wf.js')) && existsSync(join(WF, 'scripts', 'generate.mjs'));

test('dans un navigateur : pages sans erreur, applications wf acceptées par le générateur de wf', { skip: avecNavigateur ? false : `wf (${WF}) ou Playwright absent` }, async () => {
  const sortie = await mkdtemp(join(tmpdir(), 'defar-maquettes-'));
  try {
    for (const f of simple.fichiers) {
      await mkdir(dirname(join(sortie, f.chemin)), { recursive: true });
      await writeFile(join(sortie, f.chemin), f.contenu);
    }
    await mkdir(join(sortie, 'lib'));
    for (const n of ['wf.js', 'wf.css']) await copyFile(join(WF, 'lib', n), join(sortie, 'lib', n));
    // Pages de la seconde application (si elle se charge), dans achats/.
    const pagesAchats = [];
    for (const f of achats?.fichiers ?? []) {
      await mkdir(dirname(join(sortie, 'achats', f.chemin)), { recursive: true });
      await writeFile(join(sortie, 'achats', f.chemin), f.contenu);
      if (f.chemin.endsWith('.html')) pagesAchats.push(`achats/${f.chemin}`);
    }
    if (achats) {
      await mkdir(join(sortie, 'achats', 'lib'));
      for (const n of ['wf.js', 'wf.css']) await copyFile(join(WF, 'lib', n), join(sortie, 'achats', 'lib', n));
    }

    // Générateur de wf : chaque application de persona, pages écrites à côté de son app.json (comme wf generate).
    const { generateApp } = await import(pathToFileURL(join(WF, 'scripts', 'generate.mjs')).href);
    const pagesWf = [];
    for (const f of simple.fichiers.filter((x) => x.chemin.startsWith('editeur/'))) {
      const { files, warnings } = await generateApp(join(sortie, f.chemin));
      assert.deepEqual(warnings, [], f.chemin);
      for (const g of files) {
        await writeFile(g.path, g.content);
        if (!g.path.endsWith('layout.html')) pagesWf.push(g.path.slice(sortie.length + 1));
      }
    }

    // Toutes les pages (les nôtres et celles du générateur de wf), servies en HTTP pour wf-import.
    const { serve } = await import(pathToFileURL(join(WF, 'scripts', 'server.mjs')).href);
    const serveur = serve(sortie);
    await serveur.ready;
    const navigateur = await playwright.chromium.launch();
    const problemes = [];
    try {
      const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 900 } });
      for (const chemin of [...pagesHtml, ...pagesWf, ...pagesAchats]) {
        const page = await contexte.newPage();
        page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problemes.push(`${chemin} : ${m.text()}`); });
        page.on('pageerror', (e) => problemes.push(`${chemin} : ${e.message}`));
        await page.goto(serveur.base + chemin);
        await page.evaluate(() => window.WF?.ready?.());
        const casses = await page.locator('.wf-broken').count();
        if (casses) problemes.push(`${chemin} : ${casses} composant(s) .wf-broken`);
        // Pas de débordement horizontal de la page.
        const deborde = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        if (deborde) problemes.push(`${chemin} : débordement horizontal`);
        await page.close();
      }
    } finally {
      await navigateur.close();
      serveur.close();
    }
    assert.deepEqual(problemes, []);
    assert.ok(pagesWf.length > 20);
  } finally {
    await rm(sortie, { recursive: true, force: true });
  }
});

test('suivi-achats : l\'aide d\'un attribut (help du domaine) s\'affiche sous son champ, comme dans le client', { skip: sansAchats }, () => {
  const pages = [...fichiersAchats.values()].join('\n');
  assert.match(pages, /hint="F suivi de trois chiffres\."/);
  assert.match(pages, /hint="Année, structure, catégorie \(ex\. 2027-ETU-INFO\)\."/);
});

test('une icône que wf n\'a pas lui est jointe avec son dessin, avant son rendu ; les siennes restent', async () => {
  const dossier = await mkdtemp(join(tmpdir(), 'defar-maquettes-icones-'));
  try {
    await cp(PROJET, dossier, { recursive: true });
    await writeFile(join(dossier, 'icons.json'), JSON.stringify({ icons: { 'projet-carre': { label: 'Carré', viewBox: '0 0 10 10', shapes: [['rect', { x: '1', y: '1', width: '8', height: '8' }]] } } }));
    const chemin = join(dossier, 'app.json');
    const app = JSON.parse(await readFile(chemin, 'utf8'));
    app.menu[0].icon = 'projet-carre';
    await writeFile(chemin, JSON.stringify(app));
    const { fichiers: pages } = await genererMaquettes({ dossier, catalogue: CATALOGUE, wf: { mode: 'local' } });
    const page = pages.find((f) => f.chemin.endsWith('.html') && f.contenu.includes('projet-carre')).contenu;
    const script = /<script>(window\.WF = [\s\S]*?)<\/script>/.exec(page);
    assert.ok(script && script.index < page.indexOf('wf.js"'), 'le script passe avant wf.js');
    // wf.js garde le WF déjà présent, puis pose ses icônes.
    const window = {};
    runInNewContext(`${script[1]}\nconst WF = (window.WF = window.WF || {}); WF.icons = { home: '<path/>' };`, { window });
    assert.equal(window.WF.icons.home, '<path/>');
    assert.match(window.WF.icons['projet-carre'], /^<svg[^>]*viewBox="0 0 10 10".*<rect/);
  } finally { await rm(dossier, { recursive: true, force: true }); }
});
