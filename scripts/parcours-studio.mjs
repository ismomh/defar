#!/usr/bin/env node
// Épreuve d'usage du studio (docs/refonte-studio-defar.md, section 8) : cinq parcours joués dans un navigateur, clics,
// champs remplis et pages ouvertes comptés. Mesure de départ (lot S0) : le client d'avant la refonte.
//   node scripts/parcours-studio.mjs [--wf <clone de wf>] [--seuls 1,3] [--captures <dossier>] [--sortie <fichier.json>]
// Un clic = un bouton, un lien, une case, un menu ou un choix dans une liste (ouvrir la liste et choisir : un seul).
// Une saisie = un champ de texte rempli. Rien n'est atteint par une adresse tapée : tout part de l'accueil.
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { demarrerStudio } from '../src/studio/serveur.js';

const RACINE = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(RACINE, 'examples/catalogue');
const { values: o } = parseArgs({ options: { wf: { type: 'string' }, seuls: { type: 'string' }, captures: { type: 'string' }, sortie: { type: 'string' } } });
const wf = o.wf ?? process.env.DEFAR_WF ?? join(RACINE, '..', 'wf');
const { chromium } = createRequire(import.meta.url)('playwright');
const temporaire = mkdtempSync(join(tmpdir(), 'defar-parcours-'));

const copie = (source, nom) => {
  const d = join(temporaire, nom);
  cpSync(join(RACINE, source), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
function projetVide() {
  const d = copie('pilote/projet', 'vide');
  rmSync(join(d, 'modules'), { recursive: true, force: true });
  const app = JSON.parse(readFileSync(join(d, 'app.json'), 'utf8'));
  app.modules = { local: [], catalog: [] };
  delete app.roles;
  delete app.menu;
  writeFileSync(join(d, 'app.json'), `${JSON.stringify(app, null, 2)}\n`);
  for (const f of ['requirements.json', 'trial.json']) rmSync(join(d, f), { force: true });
  return d;
}

/** Gestes comptés sur l'ancien client (composants wf). */
function gestes(page) {
  const compte = { clics: 0, saisies: 0, pages: 0 };
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) compte.pages += 1; });
  const calme = (ms = 250) => page.evaluate((x) => new Promise((ok) => {
    let t = setTimeout(fin, x);
    const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(fin, x); });
    function fin() { obs.disconnect(); ok(); }
    obs.observe(document.body, { subtree: true, childList: true, attributes: true });
  }), ms);
  const loc = (s, texte) => { const l = typeof s === 'string' ? page.locator(s) : s; return (texte ? l.filter({ hasText: texte }) : l).filter({ visible: true }).first(); };
  const clic = async (s, texte) => { await loc(s, texte).click(); compte.clics += 1; await calme(); };
  const saisir = async (s, valeur) => { const l = loc(s); await l.fill(valeur); compte.saisies += 1; };
  const choisir = async (s, option) => { await loc(s).selectOption(option); compte.clics += 1; await calme(150); };
  const menu = (adresse) => clic(`wf-sidebar a[href="${adresse}"]`);
  const ouvrir = async (id) => { await clic(`[data-action="panneau-ouvrir"][data-panneau="${id}"]`); await loc(`[data-formulaire="${id}"]`).waitFor(); };
  const enregistrer = async (id) => {
    const rep = page.waitForResponse((r) => r.url().endsWith('/api/saisies'));
    await clic(`[data-formulaire="${id}"] wf-button[data-action="formulaire-enregistrer"]`);
    const r = await rep;
    if (r.status() !== 200) throw new Error(`${id} : ${await r.text()}`);
    await calme();
  };
  /** Formulaire rempli et enregistré, panneau ouvert d'abord. */
  const remplir = async (id, champs) => {
    for (const [cle, v] of Object.entries(champs)) {
      const c = `[data-cle-champ="${id}:${cle}"]`;
      if (v === true) await clic(`${c} input`); else if (typeof v === 'object') await choisir(`${c} select`, v); else await saisir(`${c} :is(input, textarea)`, v);
    }
  };
  /** Champs obligatoires encore vides : la première valeur d'une liste, un texte d'essai. */
  const completer = async (id) => {
    for (const h of await page.locator(`[data-formulaire="${id}"] [data-requis]`).filter({ visible: true }).all()) {
      const type = await h.getAttribute('data-type-champ');
      if (type === 'choix') { if (!(await h.locator('select').evaluate((x) => x.selectedIndex))) await choisir(h.locator('select'), { index: 1 }); continue; }
      const champ = h.locator('input, textarea').first();
      if (!(await champ.inputValue())) await saisir(champ, type === 'nombre' ? '3' : 'Essai');
    }
  };
  const formulaire = async (id, champs) => { await ouvrir(id); await remplir(id, champs); await enregistrer(id); };
  return { compte, calme, loc, clic, saisir, choisir, menu, ouvrir, enregistrer, remplir, completer, formulaire };
}

const PROPOSITION_AGENT = {
  demande: 'Une demande urgente doit pouvoir partir pour le lendemain.',
  perimetre: [{ module: 'acces' }],
  operations: [
    { op: 'ajouterAttribut', module: 'acces', entite: 'DemandeAcces', attribut: 'urgente', definition: { type: 'boolean', label: 'Urgente', default: false }, pourquoi: 'Demandes urgentes.' },
    { op: 'definirPortee', module: 'acces', role: 'responsable-materiel', portee: 'all', pourquoi: 'Suivre tous les sites.' },
    { op: 'modifierDroits', module: 'acces', role: 'responsable-materiel', entite: 'Equipement', acces: 'write', pourquoi: 'Suivre les équipements.' },
  ],
};

const PARCOURS = [
  {
    n: 1, nom: 'Projet vide, demande avec un circuit, scénario vert', projet: projetVide,
    async jouer({ page, clic, menu, ouvrir, remplir, enregistrer, formulaire, completer, calme }) {
      await menu('#/modele/application');
      await formulaire('module-nouveau', { label: 'Prêts' });
      await menu('#/modele/application');
      await formulaire('module-catalogue', {});
      await formulaire('connexion', {});
      await formulaire('capacite:business-lifecycle', {});
      await menu('#/modele/objets');
      await formulaire('creer-entite:prets', { singulier: 'Demande de prêt', pluriel: 'Demandes de prêt', champLabel: 'Matériel' });
      await clic('a[href="#/modele/objets/prets/DemandeDePret"]');
      await clic('[data-menu-actions] summary');
      await formulaire('attribut:DemandeDePret', { nom: 'statut', label: 'Statut' });
      await clic('main a[href="#/modele/objets/prets/DemandeDePret?membre=statut"]');
      await clic('[data-surface-membre] [data-menu-actions] summary');
      await formulaire('liste:statut', { valeurs: 'Brouillon\nEn validation\nValidée\nRefusée' });
      // Fonctionnalité, rôles.
      await menu('#/modele/regles');
      await formulaire('fonctionnalite-nouvelle', { nom: 'demander-pret', label: 'Demander un prêt' });
      await menu('#/modele/droits');
      await formulaire('role-nouveau:prets', { nom: 'demandeur', label: 'Demandeur' });
      await clic('main a[href="#/modele/droits/prets"]');
      await clic('[data-menu-actions="droits:prets"] summary');
      await formulaire('role-nouveau:prets', { nom: 'approbateur', label: 'Approbateur' });
      // Cycle de vie : états tirés de la liste, transitions, circuit.
      await menu('#/modele/regles');
      await clic('main a[href="#/modele/regles/prets/demander-pret"]');
      await formulaire('cycle-nouveau:demander-pret', { etat: { index: 1 }, label: 'Demande de prêt' });
      for (const [id, label, de, vers, role] of [['valider', 'Valider', 'En validation', 'Validée', null], ['refuser', 'Refuser', 'En validation', 'Refusée', null], ['soumettre', 'Soumettre', 'Brouillon', 'En validation', 'Demandeur']]) {
        await clic('[data-modele-cycle] .studio-actions-fiche [data-menu-actions] summary');
        await formulaire('transition-nouvelle', { id, label, de: { label: de }, vers: { label: vers }, ...(role ? { role: { label: role } } : {}) });
      }
      await clic('[data-modele-cycle] .studio-actions-fiche [data-menu-actions] summary');
      await formulaire('circuit-nouveau', { id: 'validation', label: 'Validation', etape: 'Responsable', approbateur: { label: 'Rôle : Approbateur' }, transition: { label: 'Valider' } });
      // Droits : chaque rôle ouvre la fonctionnalité et voit l'objet ; puis les rôles applicatifs qui les réunissent.
      const saisie = async (geste) => { const r = page.waitForResponse((x) => x.url().endsWith('/api/saisies')); await geste(); const y = await r; if (y.status() !== 200) throw new Error(await y.text()); await calme(); };
      for (const [role, label, acces] of [['demandeur', 'Demandeur', 'Consultation et modification'], ['approbateur', 'Approbateur', 'Consultation et modification']]) {
        await menu('#/modele/droits');
        // Dès qu'un rôle applicatif existe, le groupe du module est replié.
        if (role !== 'demandeur') await clic('main summary', 'Prêts');
        await clic(`main a[href="#/modele/droits/prets/${role}"]`);
        await saisie(() => clic(`[data-cle-champ="role:prets:${role}:fct:demander-pret"] input`));
        await clic('[data-modele-role] .studio-actions-fiche [data-menu-actions] summary');
        await formulaire('acces-nouveau', { entite: { label: 'Demande de prêt' }, acces: { label: acces } });
        await menu('#/modele/droits');
        await formulaire('role-applicatif-nouveau', { nom: role, label, premier: { label: `${label} (Prêts)` } });
      }
      // Deux personnes de l'annuaire d'essai, et ce qu'elles portent.
      const agent = 'enregistrement-nouveau:rh-socle:Agent';
      for (const [matricule, nomComplet, role] of [['Z901', 'Awa Fictive', 'Demandeur'], ['Z902', 'Omar Fictif', 'Approbateur']]) {
        await menu('#/modele/essai');
        await clic('main a[href="#/modele/essai/rh-socle/Agent"]');
        await ouvrir(agent);
        await remplir(agent, { matricule, nomComplet, email: `${matricule.toLowerCase()}@exemple.org` });
        await completer(agent);
        await enregistrer(agent);
        await menu('#/modele/essai');
        await ouvrir('persona-nouveau');
        await remplir('persona-nouveau', { login: { label: `${nomComplet} (${matricule})` } });
        await clic(page.locator('[data-formulaire="persona-nouveau"] label'), role);
        await enregistrer('persona-nouveau');
      }
      // L'écran, tel qu'il est proposé.
      await menu('#/modele/ecrans');
      await clic('main a[href="#/modele/ecrans?nouveau=prets/demander-pret"]');
      await page.locator('[data-creation-ecran-rendu]').waitFor();
      await calme();
      await saisie(() => clic('wf-button[data-action="creation-creer"]'));
      // Le scénario : créer, soumettre, valider, jouer.
      await menu('#/modele/scenarios');
      await clic('main a[href="#/modele/scenarios?nouveau=prets/demander-pret"]');
      await remplir('scenario-nouveau', { titre: 'Un prêt est validé', v_DemandeDePret_materiel: 'Vidéoprojecteur' });
      await enregistrer('scenario-nouveau');
      for (const [n, qui, action] of [[0, 'Awa Fictive', 'Soumettre'], [1, 'Omar Fictif', 'Valider']]) {
        await clic(page.locator(`[data-panneau="etape-apres:${n}"]`).last());
        const e = `etape-apres:${n}`;
        await remplir(e, { qui: { label: qui }, transition: { label: action } });
        await enregistrer(e);
      }
      await clic('.studio-scenario [data-action="scenario-jouer"]');
      await page.locator('.studio-scenario-tete .studio-scenario-etat', { hasText: /^Vert/ }).waitFor();
    },
  },
  {
    n: 2, nom: 'Champ obligatoire ajouté et montré sur la fiche', projet: () => copie('examples/gestion-salles', 'salles'),
    async jouer({ menu, clic, formulaire }) {
      await menu('#/modele/objets');
      await clic('main a[href="#/modele/objets/reservations/Reservation"]');
      await clic('[data-menu-actions] summary');
      await formulaire('attribut:Reservation', { nom: 'motif', label: 'Motif', requis: true });
      await menu('#/modele/ecrans');
      await clic('main a[href="#/modele/ecrans/reservations/reserver-salle/reservation-detail"]');
      await formulaire('plan:ajout', { chemin: { label: 'Motif' } });
    },
  },
  {
    n: 3, nom: 'Pourquoi une personne ne voit pas un dossier', projet: () => copie('examples/epreuve-cloisonnement', 'cloison'),
    async jouer({ menu, clic, choisir, loc, calme }) {
      await menu('#/modele/droits');
      await clic('main :is(a, button)', 'Expliquer un droit');
      const poser = async (cle, option) => { await choisir(`wf-select[data-explication-choix="${cle}"] select`, option); await calme(); };
      await poser('personne', { index: 2 });
      await poser('objet', { index: 1 });
      await poser('enregistrement', { index: 1 });
      await loc('[data-explication-reponse]').waitFor();
    },
  },
  {
    n: 4, nom: 'Proposition d\'un agent acceptée en partie', projet: () => copie('examples/epreuve-cloisonnement', 'agent'), proposition: PROPOSITION_AGENT,
    async jouer({ menu, clic, loc }) {
      await menu('#/propositions');
      await clic('main a[href="#/propositions/p1"]');
      const choix = (i, texte) => clic(`wf-segmented[data-decision="${i}"] button`, texte);
      await choix(0, 'Garder');
      await choix(1, 'Écarter');
      await choix(2, 'Garder');
      await clic('wf-button[data-action="accepter-brouillon"] button');
      await loc('main', 'Acceptée').waitFor();
    },
  },
  {
    n: 5, nom: 'Un écran retrouvé par son objet', projet: () => copie('examples/guichet-epreuve', 'guichet'),
    async jouer({ menu, clic, loc }) {
      await menu('#/modele/objets');
      await clic('main .studio-colonne summary, main summary', 'Santé');
      await clic('main a[href="#/modele/objets/sante/VisiteAptitude"]');
      await clic('main a[href^="#/modele/ecrans/sante/"]');
      await loc('[data-modele-ecran]').waitFor();
    },
  },
];

const voulus = o.seuls ? o.seuls.split(',').map(Number) : PARCOURS.map((p) => p.n);
if (o.captures) mkdirSync(resolve(o.captures), { recursive: true });
const nav = await chromium.launch();
const mesurer = async (p) => {
  const studio = await demarrerStudio(p.projet(), { catalogue: CATALOGUE, moteur: 'simule', wf });
  try {
    const appeler = (m, c, corps) => fetch(`${studio.base}${c}`, { method: m, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: JSON.stringify(corps) }).then(async (r) => { if (!r.ok) throw new Error(await r.text()); return r.json(); });
    if (p.proposition) await appeler('POST', '/api/propositions', p.proposition);
    const page = await nav.newPage({ viewport: { width: 1360, height: 900 } });
    page.setDefaultTimeout(6000);
    await page.goto(studio.adresse);
    await page.locator('wf-sidebar').waitFor();
    const g = gestes(page);
    await g.calme();
    try { await p.jouer({ page, ...g }); return { n: p.n, nom: p.nom, ...g.compte }; } catch (e) { return { n: p.n, nom: p.nom, ...g.compte, echec: e.message.split('\n').slice(0, 4).join(' '), visibles: await page.evaluate(() => ({ options: [...document.querySelectorAll('main [data-formulaire] select')].map((x) => [...x.options].map((y) => y.text).slice(0, 8).join(' / ')), adresse: location.hash, panneaux: [...document.querySelectorAll('main [data-panneau]')].filter((x) => x.checkVisibility()).map((x) => x.dataset.panneau), champs: [...document.querySelectorAll('main [data-formulaire] [data-cle-champ]')].map((x) => x.dataset.cleChamp + (x.hasAttribute('data-requis') ? '*' : '')) })).catch(() => null) }; } finally {
      if (o.captures) await page.screenshot({ path: join(resolve(o.captures), `parcours-${p.n}.png`), fullPage: true });
      await page.close();
    }
  } finally { await studio.fermer(); }
};
try {
  const r = await Promise.all(PARCOURS.filter((p) => voulus.includes(p.n)).map(mesurer));
  for (const x of r) process.stdout.write(`${x.echec ? '✗' : '✓'} ${x.n}. ${x.nom} : ${x.clics} clics, ${x.saisies} saisies, ${x.pages} pages${x.echec ? ` ; ${x.echec}\n   ${JSON.stringify(x.visibles)}` : ''}\n`);
  if (o.sortie) writeFileSync(resolve(o.sortie), `${JSON.stringify(r, null, 2)}\n`);
  if (r.some((x) => x.echec)) process.exitCode = 1;
} finally { await nav.close(); rmSync(temporaire, { recursive: true, force: true }); }
