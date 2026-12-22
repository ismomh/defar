// Matrice des voies d'accès (SEC-01, docs/matrice-acces.md) : table fermée, égale aux routes des deux moteurs, et
// contrôles qui l'exercent, chacun vérifié par mutation (modèle, moteur ou transport altéré).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { FAMILLES, jouerControles, rapportControles } from '../src/fabrication/controles.js';
import { VOIES } from '../src/fabrication/voies-acces.js';
import { typeAdmis, tailleMaximale } from '../src/fichiers-admis.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

async function preparer(exemple) {
  const projet = await chargerProjet(join(racine, 'examples', exemple), { catalogue: CATALOGUE });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  const demarrer = (m = modele) => {
    const moteur = creerMoteur(m, { implementations, essai, ressources });
    moteur.reinitialiser();
    return moteur;
  };
  return { modele, essai, ressources, demarrer };
}

/** Contrôles du vrai modèle contre une application altérée : son modèle (modele), son moteur (moteur) ou son transport. */
async function controler(exemple, familles, { modele: altererModele = null, moteur: altererMoteur = null, transport = (t) => t } = {}) {
  const { modele, essai, ressources, demarrer } = await preparer(exemple);
  const execute = structuredClone(modele);
  altererModele?.(execute);
  const moteur = demarrer(execute);
  altererMoteur?.(moteur);
  return jouerControles({ modele, essai, ressources, transport: transport(transportLocal(creerApi(moteur))), familles });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);
const pris = (bilan, motif) => assert.ok(echecs(bilan).some((d) => motif.test(d)), rapportControles(bilan));

/** Clé d'une voie, noms des paramètres neutralisés : les deux moteurs ne les nomment pas tous pareil. */
const cle = ({ methode, motif }) => `${methode} ${motif.replace(/:[a-zA-Z]+/g, ':')}`;

describe('matrice des voies d\'accès', () => {
  test('la table est celle des routes de la référence, hors mode essai', async () => {
    // Les rubriques settings, imports et documents n'ouvrent leurs routes que si le modèle en déclare.
    const routes = new Map();
    for (const exemple of ['conges', 'epreuve-documents', 'epreuve-reprise', 'epreuve-cloisonnement']) {
      const { demarrer } = await preparer(exemple);
      for (const r of creerApi(demarrer()).routes) if (!r.motif.startsWith('essai/')) routes.set(cle(r), r.anonyme);
    }
    assert.deepEqual([...routes.keys()].sort(), VOIES.map(cle).sort());
    assert.deepEqual([...routes].filter(([, anonyme]) => anonyme).map(([k]) => k).sort(), VOIES.filter((v) => v.acces === 'anonyme').map(cle).sort());
  });

  test('la table est celle des routes de spring-react, hors mode essai', () => {
    const source = readFileSync(join(racine, 'cibles/spring-react/socle/src/main/java/defar/socle/api/Routeur.java'), 'utf8');
    const routes = [...source.matchAll(/^\s+(route|anonyme)\((TOUTES|"[A-Z]+"), "([^"]+)"/gm)].map(([, sorte, methode, motif]) => ({ methode: methode === 'TOUTES' ? '*' : methode.slice(1, -1), motif, anonyme: sorte === 'anonyme' }));
    assert.deepEqual(routes.map(cle).sort(), VOIES.map(cle).sort());
    assert.deepEqual(routes.filter((r) => r.anonyme).map(cle).sort(), VOIES.filter((v) => v.acces === 'anonyme').map(cle).sort());
  });

  test('chaque voie nomme des familles de contrôles qui existent, et figure au document avec elles', () => {
    const document = readFileSync(join(racine, 'docs/matrice-acces.md'), 'utf8');
    for (const v of VOIES) {
      assert.ok(v.controles.length > 0, `${cle(v)} : aucun contrôle`);
      for (const f of v.controles) assert.ok(Object.hasOwn(FAMILLES, f), `${cle(v)} : famille inconnue ${f}`);
      const ligne = `| \`${v.methode === '*' ? 'toutes' : v.methode}\` | \`/api/${v.motif}\` |`;
      const lue = document.split('\n').find((l) => l.startsWith(ligne));
      assert.ok(lue, `docs/matrice-acces.md : ligne absente : ${ligne}`);
      for (const f of v.controles) assert.ok(lue.includes(`\`${f}\``), `docs/matrice-acces.md : ${ligne} ne cite pas ${f}`);
    }
  });
});

describe('contrôles des voies d\'accès, vérifiés par mutation', () => {
  test('anonyme : une écriture servie sans authentification est détectée', async () => {
    const bilan = await controler('conges', ['anonyme'], { transport: (t) => (methode, chemin, o = {}) => t(methode, chemin, methode === 'POST' && chemin.endsWith('/validate') && !o.persona ? { ...o, persona: 'awa' } : o) });
    pris(bilan, /^sans authentification, POST \/api\/data\/:module\/:entite\/validate est refusé/);
  });

  test('cloisonnement : les voies détournées qui oublient la portée sont détectées', async () => {
    // Chaque voie répond comme à une personne qui voit l'enregistrement : le contrôle doit nommer chacune.
    const detournees = [
      [/\/transitions\/[^/]+\/validate$/, /valider à blanc « /],
      [/^\/api\/data\/[^/]+\/[^/]+\/validate$/, /valider à blanc \(corps avec id\)/],
      [/^\/api\/data\/[^/]+\/[^/]+\/[0-9a-f-]{36}\/[a-z][A-Za-z]+$/, /lire « /],
      [/^\/api\/screens\/.*\/conditions$/, /évaluer les conditions/],
    ];
    for (const [chemins, motif] of detournees) {
      const bilan = await controler('suivi-achats', ['cloisonnement'], {
        transport: (t) => async (methode, chemin, o) => {
          const r = await t(methode, chemin, o);
          return chemins.test(chemin) && r.status === 404 ? { status: 200, corps: {} } : r;
        },
      });
      pris(bilan, motif);
    }
  });

  test('voies : une API ouverte à tort, un champ de trop, un écran fermé et une OpenAPI commune sont détectés', async () => {
    const toutes = (m) => { for (const r of Object.values(m.moduleRoles)) r.features = Object.keys(m.features); };
    const ouvert = await controler('gestion-salles', ['voies'], { modele: toutes });
    pris(ouvert, /l'API .* hors de ses fonctionnalités, lui est refusée/);
    pris(ouvert, /les conditions de l'écran .* lui sont refusées/);
    const champs = await controler('suivi-achats', ['voies'], { modele: (m) => { for (const f of Object.values(m.features)) for (const a of f.api ?? []) delete a.fields; } });
    pris(champs, /ne sert que ses champs déclarés/);
    const commune = await controler('gestion-salles', ['voies'], { transport: (t) => (methode, chemin, o = {}) => t(methode, chemin, chemin === '/api/openapi.json' ? { ...o, persona: 'fatou' } : o) });
    pris(commune, /son OpenAPI ne décrit que ce à quoi il a droit/);
  });

  test('voies : une API déclarée qui atteint un enregistrement caché est détectée', async () => {
    const bilan = await controler('suivi-achats', ['voies'], {
      transport: (t) => async (methode, chemin, o) => { const r = await t(methode, chemin, o); return chemin.startsWith('/api/services/') && r.status === 404 ? { status: 200, corps: {} } : r; },
    });
    pris(bilan, /n'atteint pas un enregistrement qu'il ne voit pas/);
  });

  test('fichiers : lecture ouverte, rattachement d\'un fichier d\'autrui, type et taille non contrôlés sont détectés', async () => {
    const lisible = await controler('gestion-salles', ['fichiers'], { moteur: (m) => { m.fichierLisible = () => true; } });
    pris(lisible, /ne lit pas le fichier déposé pour/);
    const rattache = await controler('pilote-formulaires', ['fichiers'], {
      moteur: (m) => { const normaliser = m.normaliser.bind(m); m.normaliser = (ref, entree, o = {}) => normaliser(ref, entree, { ...o, confiance: true }); },
    });
    pris(rattache, /ne rattache pas à .* un fichier de/);
    pris(rattache, /déposé sans nommer l'attribut, est refusé au rattachement/);
    const libre = await controler('gestion-salles', ['fichiers'], { modele: (m) => { for (const e of Object.values(m.entities)) for (const x of Object.values(e.members)) { delete x.accept; delete x.maxSize; } } });
    pris(libre, /type non admis est refusé au dépôt/);
    pris(libre, /est refusé au dépôt \(422, max\)/);
    const perdu = await controler('gestion-salles', ['fichiers'], { moteur: (m) => { m.fichierLisible = (session, f) => f.by === session.login; } });
    pris(perdu, / lit le fichier de .* porté par/);
  });

  test('personnel : tâches ou notifications d\'autrui servies, ou marquées lues, sont détectées', async () => {
    const chez = (autre, chemins) => (t) => (methode, chemin, o = {}) => t(methode, chemin, chemins.test(chemin) ? { ...o, persona: autre } : o);
    pris(await controler('gestion-salles', ['personnel'], { transport: chez('fatou', /^\/api\/tasks$/) }), /de tâche sur l'enregistrement/);
    pris(await controler('gestion-salles', ['personnel'], { transport: chez('fatou', /^\/api\/notifications$/) }), /reçoit ses notifications et elles seules/);
    const lue = await controler('gestion-salles', ['personnel'], {
      transport: (t) => async (methode, chemin, o) => { const r = await t(methode, chemin, o); return chemin.endsWith('/read') && r.status === 404 ? { status: 204, corps: null } : r; },
    });
    pris(lue, /ne marque pas lue une notification de/);
    const ouverte = await controler('gestion-salles', ['personnel'], {
      transport: (t) => async (methode, chemin, o) => { const r = await t(methode, chemin, o); return methode === 'GET' && r.status === 404 && /^\/api\/notifications\/[^/]+$/.test(chemin) ? { status: 200, corps: {} } : r; },
    });
    pris(ouverte, /ne lit pas une notification de/);
  });
});

describe('fichiers joints : limites et rattachement (référence)', () => {
  test('accept : type exact, famille, extension ; maxSize en multiples de 1024', () => {
    assert.equal(typeAdmis(['application/pdf'], { name: 'a.pdf', contentType: 'application/pdf' }), true);
    assert.equal(typeAdmis(['application/pdf'], { name: 'a.pdf', contentType: 'APPLICATION/PDF' }), false);
    assert.equal(typeAdmis(['image/*'], { name: 'a', contentType: 'image/webp' }), true);
    assert.equal(typeAdmis(['image/*'], { name: 'a.png', contentType: 'imagerie/x' }), false);
    assert.equal(typeAdmis(['.docx'], { name: 'Note.DOCX', contentType: 'application/octet-stream' }), true);
    assert.equal(typeAdmis(['.docx'], { name: 'docx', contentType: '.docx' }), false);
    assert.equal(typeAdmis(undefined, { name: 'a', contentType: 'x/y' }), true);
    assert.equal(tailleMaximale('5MB'), 5 * 1024 ** 2);
    assert.equal(tailleMaximale(undefined), Infinity);
  });

  test('un fichier déjà porté par l\'attribut n\'est pas rejugé quand une autre personne enregistre la fiche', async () => {
    const { modele, demarrer } = await preparer('gestion-salles');
    const moteur = demarrer();
    const appel = transportLocal(creerApi(moteur));
    const [ref, nom] = Object.entries(modele.entities).flatMap(([r, e]) => Object.entries(e.members).filter(([, m]) => m.type === 'file' || m.type === 'image').map(([n]) => [r, n]))[0];
    const chemin = `/api/data/${ref.replace(':', '/')}`;
    const { corps: { items } } = await appel('GET', chemin, { persona: 'fatou' });
    const x = items[0];
    // Posé par le système, d'un type que l'attribut n'admet plus : comme après un accept resserré.
    moteur.magasin.inserer('_files', { id: 'ancien', name: 'ancien.bin', contentType: 'application/x-ancien', size: 1, content: 'AA==', by: 'parti', at: moteur.instant() });
    const enr = moteur.magasin.lire(ref, x.id);
    const valeur = { id: 'ancien', name: 'ancien.bin', size: 1, contentType: 'application/x-ancien' };
    moteur.magasin.remplacer(ref, { ...enr, [nom]: valeur });
    const garde = await appel('PATCH', `${chemin}/${x.id}`, { persona: 'fatou', corps: { [nom]: valeur } });
    assert.equal(garde.status, 200, JSON.stringify(garde.corps));
    const autre = await appel('PATCH', `${chemin}/${items[1].id}`, { persona: 'fatou', corps: { [nom]: valeur } });
    assert.equal(autre.status, 422, 'le même fichier, sur une autre fiche, est jugé');
  });
});
