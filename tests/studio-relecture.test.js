// Relecture du studio (étapes du brouillon, vues métier, flux poussé) : défauts trouvés en relecture
// adverse, chacun prouvé par un cas qui échouait avant sa correction.
//  - vue « écran » : un attribut de liste écrit en chaîne (items d'une barre de navigation, d'un fil
//    d'Ariane…) gardait ses liens « Libellé@javascript:… » ;
//  - vue « droits » : des droits identiques écrits autrement (clés dans un autre ordre, forme longue
//    { access } au lieu de la forme courte) étaient montrés comme changés ;
//  - conversations : deux démarrages simultanés lançaient deux conversations, et un retour en arrière
//    pouvait passer pendant le démarrage d'une conversation ;
//  - vue « écran » : un texte modifié directement dans le contenu de l'écran n'était pas détaillé, et un
//    tiroir fermé montré comme une carte gardait des attributs inconnus de la carte ;
//  - retour en arrière : une modification du brouillon faite hors des étapes (à la main) était écartée
//    sans laisser de trace.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clonerEspace, ouvrirEspace } from '../src/espace.js';
import { rendusEcrans } from '../src/studio/vues-ecrans.js';
import { vuesDroits } from '../src/studio/vues-droits.js';
import { creerConversations, ConversationEnCours } from '../src/studio/conversation.js';
import { ouvrirSession } from '../src/assistant/outils.js';
import { brouillonOuvert, dossierBrouillon } from '../src/assistant/brouillon.js';
import { moteurSimule } from '../src/assistant/moteurs/simule.js';
import { demarrerStudio } from '../src/studio/serveur.js';
import { DEMANDE, OPERATIONS, PERIMETRE } from './studio-exemple.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const ECRAN = 'modules/reservations/features/valider-reservation/screens/reservation-validation.json';
const ROLES = 'modules/reservations/roles.json';
const espace = ouvrirEspace(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-relecture-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });
const copie = (nom) => {
  const d = join(temporaire, nom);
  cpSync(join(racine, 'examples/gestion-salles'), d, { recursive: true, filter: (s) => !/[\\/]\.defar($|[\\/])/.test(s) });
  return d;
};
const avecFichier = (fichier, doc) => {
  const e = clonerEspace(espace);
  e.fichiers.set(fichier, doc);
  return e;
};
const attendre = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

/** Valeurs des attributs de liste de wf (items, options, columns, steps, series) dans un rendu. */
const listes = (html) => [...html.matchAll(/ (items|options|columns|steps|series)="([^"]*)"/g)].map((m) => m[2].replace(/&amp;/g, '&'));

describe('vue « écran » : aucun lien venu du modèle', () => {
  test('les attributs de liste écrits en chaîne perdent leurs liens (« Libellé@lien »)', () => {
    const ecran = espace.fichiers.get(ECRAN);
    const piege = 'Accueil@javascript:alert(1)|Fiche@https://exemple.invalid/|*Actif';
    const doc = {
      ...ecran,
      content: [
        { nav: { brand: 'App', items: piege } },
        { breadcrumb: { items: piege } },
        { sidebar: { items: `# Groupe|[home]${piege}` } },
        { dropdown: { label: 'Actions', items: piege } },
        { tabs: { items: piege } },
        { select: { label: 'Choix', options: piege } },
        { stepper: { steps: piege } },
        ...ecran.content,
      ],
    };
    const [e] = rendusEcrans(espace, avecFichier(ECRAN, doc), []);
    const valeurs = listes(e.apres);
    assert.ok(valeurs.length >= 7, 'les attributs de liste sont rendus');
    for (const v of valeurs) {
      for (const element of v.split(/(?<!\\)\|/)) assert.doesNotMatch(element, /(?<!\\)@/, `lien neutralisé : ${element}`);
    }
    // Le texte reste lisible (wf rend « \@ » comme un @) et la marque « * » (entrée active) est gardée.
    assert.match(e.apres, /items="Accueil\\@javascript:alert\(1\)\|Fiche\\@https:\/\/exemple\.invalid\/\|\*Actif"/);
  });
});

describe('vue « écran » : fenêtre fermée montrée comme une carte', () => {
  test('les attributs propres au tiroir ne passent pas sur la carte (rendu conforme au registre wf)', () => {
    const ecran = espace.fichiers.get(ECRAN);
    const doc = { ...ecran, content: [...ecran.content, { drawer: { title: 'Filtres', side: 'left', width: '360px', closed: true, content: ['Texte'] } }] };
    const [e] = rendusEcrans(espace, avecFichier(ECRAN, doc), []);
    assert.match(e.apres, /<wf-card title="Filtres \(fenêtre\)">/);
    assert.equal(e.problemes, undefined, JSON.stringify(e.problemes));
  });
});

describe('vue « droits » : rien de marqué sans changement réel', () => {
  test('mêmes droits écrits autrement : aucune vue', () => {
    const roles = structuredClone(espace.fichiers.get(ROLES));
    const d = roles.roles.demandeur.entities;
    // Filtre identique, clés dans un autre ordre ; « read » écrit { "access": "read" }.
    d.Reservation = { filter: { description: d.Reservation.filter.description, field: 'demandeur', rule: 'currentUser' }, access: 'write' };
    d.Salle = { access: 'read' };
    assert.deepEqual(vuesDroits(espace, avecFichier(ROLES, roles)), []);
  });

  test('un vrai changement reste marqué, et seulement sa case', () => {
    const roles = structuredClone(espace.fichiers.get(ROLES));
    const d = roles.roles.demandeur.entities;
    d.Reservation = { filter: { ...d.Reservation.filter }, access: 'write', delete: false };
    d.Salle = { access: 'read' };
    const [v] = vuesDroits(espace, avecFichier(ROLES, roles));
    assert.deepEqual(v.entites.map((e) => e.entite), ['Reservation']);
    const ligne = v.entites[0].lignes.find((l) => l.role === 'demandeur');
    assert.deepEqual(ligne.changees, ['operations']);
  });
});

describe('vue « écran » : tout changement de l\'écran est détaillé', () => {
  test('un texte changé dans le contenu de l\'écran est numéroté dans « Ce qui change »', () => {
    const ecran = espace.fichiers.get(ECRAN);
    const avant = avecFichier(ECRAN, { ...ecran, content: ['Choisissez une réservation.', ...ecran.content] });
    const apres = avecFichier(ECRAN, { ...ecran, content: ['Choisissez une réservation à valider.', ...ecran.content] });
    const [e] = rendusEcrans(avant, apres, []);
    assert.equal(e.composants.length, 1, 'le changement est détaillé');
    assert.equal(e.composants[0].nature, 'modification');
    assert.match(e.composants[0].resume, /Contenu modifié/);
  });
});

/** Moteur simulé dont la disponibilité se fait attendre (comme claude-code, qui lance « claude --version »). */
const moteurLent = (script) => {
  const m = { ...moteurSimule({ script }), verifications: 0 };
  m.disponibilite = async () => { m.verifications += 1; await attendre(150); return { disponible: true }; };
  return m;
};

describe('conversations et retour en arrière', () => {
  test('deux démarrages simultanés : une seule conversation', async () => {
    const dossier = copie('deux-conversations');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const conversations = creerConversations({ session, catalogue: CATALOGUE, moteur: moteurLent(() => [{ attente: 200 }, { reponse: 'fini' }]) });
    const resultats = await Promise.allSettled([conversations.demarrer({ demande: 'première' }), conversations.demarrer({ demande: 'seconde' })]);
    assert.equal(resultats.filter((r) => r.status === 'fulfilled').length, 1, 'une seule conversation démarre');
    assert.ok(resultats.find((r) => r.status === 'rejected').reason instanceof ConversationEnCours);
    await conversations.attendre();
    assert.equal(conversations.lister().length, 1);
  });

  test('pendant le démarrage d\'une conversation, le retour en arrière est refusé (409)', async () => {
    const dossier = copie('retour-demarrage');
    const moteur = moteurLent(() => [{ attente: 300 }, { reponse: 'fini' }]);
    const studio = await demarrerStudio(dossier, { catalogue: CATALOGUE, moteur });
    const appeler = async (methode, chemin, corps) => {
      const r = await fetch(studio.base + chemin, { method: methode, headers: { 'x-defar-jeton': studio.jeton, 'content-type': 'application/json' }, body: corps !== undefined ? JSON.stringify(corps) : undefined });
      return { status: r.status, corps: await r.json().catch(() => null) };
    };
    try {
      const p1 = (await appeler('POST', '/api/propositions', { demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) })).corps.id;
      await appeler('POST', `/api/propositions/${p1}/accepter`, { brouillon: true });
      const p2 = (await appeler('POST', '/api/propositions', { demande: 'Préciser le commentaire', perimetre: [{ module: 'reservations', entite: 'Reservation' }], operations: [OPERATIONS[4]] })).corps.id;
      await appeler('POST', `/api/propositions/${p2}/accepter`, {});
      // La conversation est demandée ; pendant que le moteur vérifie sa disponibilité, l'analyste revient en arrière.
      const verifiees = moteur.verifications;
      const demarrage = appeler('POST', '/api/conversation', { demande: 'une demande' });
      while (moteur.verifications === verifiees) await attendre(5); // le moteur vérifie sa disponibilité
      const retour = await appeler('POST', '/api/brouillon/revenir', { etape: 1 });
      assert.equal((await demarrage).status, 202);
      assert.equal(retour.status, 409, 'le retour attend la fin de la conversation');
      assert.equal((await appeler('GET', '/api/brouillon')).corps.etape, 2);
      await studio.conversations.attendre();
      assert.equal((await appeler('POST', '/api/brouillon/revenir', { etape: 1 })).status, 200);
    } finally {
      await studio.fermer();
    }
  });
});

describe('retour en arrière : traçabilité', () => {
  test('une modification du brouillon faite hors des étapes est gardée dans la trace du retour', async () => {
    const dossier = copie('hors-etapes');
    const session = ouvrirSession(dossier, { catalogue: CATALOGUE, enregistrer: true, source: 'studio' });
    const p1 = await session.proposer({ demande: DEMANDE, perimetre: PERIMETRE, operations: OPERATIONS.slice(0, 2) });
    await session.accepter(p1.id, null, { brouillon: true });
    const p2 = await session.proposer({ demande: 'Préciser le commentaire', perimetre: [{ module: 'reservations', entite: 'Reservation' }], operations: [OPERATIONS[4]] });
    await session.accepter(p2.id);
    // L'analyste retouche le brouillon à la main après l'étape 2.
    const domaine = join(dossierBrouillon(dossier), 'modules/reservations/domain.json');
    const doc = JSON.parse(readFileSync(domaine, 'utf8'));
    doc.entities.Salle.label.singular = 'Salle de réunion';
    writeFileSync(domaine, `${JSON.stringify(doc, null, 2)}\n`);
    const r = await session.revenirBrouillon(1);
    assert.equal(r.etape, 1);
    const [retour] = brouillonOuvert(dossier).retours;
    assert.equal(retour.depuis, 2);
    assert.deepEqual(retour.annulees, [2]);
    assert.ok(retour.horsEtapes?.some((x) => /Salle de réunion/.test(x)), `modification écartée tracée : ${JSON.stringify(retour.horsEtapes)}`);
    // Un retour sans modification hors des étapes n'en mentionne pas.
    const p3 = await session.proposer({ demande: 'Le demandeur consulte les salles', perimetre: [{ module: 'reservations', role: 'demandeur' }], operations: [OPERATIONS[5]] });
    await session.accepter(p3.id);
    await session.revenirBrouillon(1);
    assert.equal(brouillonOuvert(dossier).retours[1].horsEtapes, undefined);
  });
});
