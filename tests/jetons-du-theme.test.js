// Jetons minimaux du thème (docs/conception-documents.md, décision 10, section 7 ; étape 6) : logo et police du système
// de design en ressources du projet, contrôlés par le validateur, résolus par leur empreinte, servis anonymement par
// GET /api/meta/assets/{empreinte}, cités par /api/meta/public et /api/meta/app ; police embarquée dans les documents.
// Sur le projet d'épreuve fictif examples/epreuve-documents (logo fictif, police DejaVu Serif) et gestion-salles.
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { mkdtempSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { ajvPartage, valider } from '../src/schemas.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { entreeDeRessource, ecrireRessourcesDuTransport, empreinteOctets } from '../src/ressources.js';
import { octetsDeLaPoliceParDefaut } from '../src/pdf/pdf.js';
import { fermerLePont } from '../src/pdf/pont.js';
import { ttf } from './ressources-fictives.js';
import { policeAvecFsType, policeReduite } from '../scripts/polices-d-essai.mjs';
import { CARACTERES_DU_FRANCAIS } from '../src/documents.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const base = await chargerProjet(join(racine, 'examples/epreuve-documents'), { catalogue: CATALOGUE });
const salles = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
const LOGO = 'assets/logo.png';
const POLICE = 'assets/polices/texte.ttf';
after(() => fermerLePont());

function verifier(mutation, projet = base) {
  const p = structuredClone(projet);
  mutation(p);
  return verifierProjet(p);
}

/** L'unique anomalie de la gravité attendue est celle décrite ; rend son message. */
function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin }, { code, fichier, chemin }, formaterAnomalies(anomalies));
  return retenues[0].message;
}

/** Moteur et API d'essai d'un projet chargé, après une mutation facultative. */
function demarrer(projet = base, mutation = () => {}) {
  const p = structuredClone(projet);
  mutation(p);
  const { modele, essai, ressources } = resoudreProjet(p);
  const moteur = creerMoteur(modele, { implementations: new Map(), essai, ressources });
  moteur.reinitialiser();
  const api = creerApi(moteur);
  const appel = (methode, chemin, identifiant = null, requete = {}) => api.traiter({ methode, chemin, requete, identifiant });
  return { modele, ressources, moteur, appel };
}

describe('validation du système de design', () => {
  test('le projet d\'épreuve cite son logo et sa police : aucune ressource orpheline', () => {
    const { anomalies, valide } = verifierProjet(base);
    assert.deepEqual(anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(anomalies));
    assert.equal(valide, true);
  });

  test('un logo et une police que designSystem ne cite plus sont orphelins (avertissement)', () => {
    const r = verifier((p) => { delete p.app.designSystem.logo; });
    assert.match(attendre(r, { code: 'ressource-orpheline', fichier: LOGO, chemin: '', gravite: 'avertissement' }), /designSystem\.logo/);
    const s = verifier((p) => { delete p.app.designSystem.font; });
    assert.match(attendre(s, { code: 'ressource-orpheline', fichier: POLICE, chemin: '', gravite: 'avertissement' }), /designSystem\.font/);
  });

  test('un logo ou une police cités et absents : ressource-introuvable sur app.json', () => {
    const r = verifier((p) => { p.ressources.delete(LOGO); });
    assert.match(attendre(r, { code: 'ressource-introuvable', fichier: 'app.json', chemin: '/designSystem/logo' }), /le logo « assets\/logo\.png » n'existe pas/);
    const s = verifier((p) => { p.ressources.delete(POLICE); });
    assert.match(attendre(s, { code: 'ressource-introuvable', fichier: 'app.json', chemin: '/designSystem/font' }), /la police « assets\/polices\/texte\.ttf » n'existe pas/);
  });

  test('une URL de logo ou de police est refusée par le schéma, avec le message de la décision 10', () => {
    for (const [jeton, url] of [['logo', 'https://exemple.invalid/logo.png'], ['font', 'https://exemple.invalid/texte.ttf']]) {
      const app = structuredClone(base.app);
      app.designSystem[jeton] = url;
      const { valide, erreurs } = valider(ajvPartage(), 'app', app);
      assert.equal(valide, false);
      assert.ok(erreurs.some((e) => e.instancePath === `/designSystem/${jeton}` && /URL n'est pas admise/.test(e.message)), JSON.stringify(erreurs));
    }
  });

  test('un logo et une police aux noms en majuscules ou accentués se citent comme ils se déposent', () => {
    const r = verifier((p) => {
      p.ressources.set('assets/Logo société.PNG', p.ressources.get(LOGO));
      p.ressources.delete(LOGO);
      p.ressources.set('assets/polices/Texte Courant.TTF', p.ressources.get(POLICE));
      p.ressources.delete(POLICE);
      p.app.designSystem.logo = 'assets/Logo société.PNG';
      p.app.designSystem.font = 'assets/polices/Texte Courant.TTF';
    });
    assert.deepEqual(r.anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(r.anomalies));
  });

  test('un logo qui n\'est pas une image : ressource-invalide, sur la ressource', () => {
    const r = verifier((p) => { p.ressources.set(LOGO, entreeDeRessource(Buffer.from('ceci n\'est pas une image'))); });
    attendre(r, { code: 'ressource-invalide', fichier: LOGO, chemin: '' });
  });

  test('police à contours CFF (OTTO) d\'un projet à documents : police-non-embarquable', () => {
    const otf = Buffer.concat([Buffer.from('OTTO', 'latin1'), Buffer.alloc(60)]);
    const r = verifier((p) => {
      p.ressources.delete(POLICE);
      p.ressources.set('assets/polices/texte.otf', entreeDeRessource(otf));
      p.app.designSystem.font = 'assets/polices/texte.otf';
    });
    assert.match(attendre(r, { code: 'police-non-embarquable', fichier: 'app.json', chemin: '/designSystem/font' }), /contours CFF/);
  });

  test('police illisible par la bibliothèque PDF d\'un projet à documents : police-non-embarquable', () => {
    const r = verifier((p) => { p.ressources.set(POLICE, entreeDeRessource(ttf())); });
    assert.match(attendre(r, { code: 'police-non-embarquable', fichier: 'app.json', chemin: '/designSystem/font' }), /n'est pas lisible par la bibliothèque PDF/);
  });

  test('police lisible qui ne dessine pas « é » : police-non-embarquable, qui cite « é » et la mention', () => {
    const ascii = CARACTERES_DU_FRANCAIS.slice(0, 95);
    const sansAccent = policeReduite(base.ressources.get(POLICE).octets, ascii);
    const r = verifier((p) => { p.ressources.set(POLICE, entreeDeRessource(sansAccent)); });
    const message = attendre(r, { code: 'police-non-embarquable', fichier: 'app.json', chemin: '/designSystem/font' });
    assert.match(message, /ne dessine pas « à », « â », « ä », « é »/);
    assert.match(message, /la mention « Document non définitif »/);
    assert.match(message, /et \d+ autre\(s\)/);
  });

  test('police qui écrit la mention mais pas tout le français (ni « ç » ni « ’ ») : police-non-embarquable', () => {
    const reduite = policeReduite(base.ressources.get(POLICE).octets, CARACTERES_DU_FRANCAIS.replace(/[ç’]/g, ''));
    const r = verifier((p) => { p.ressources.set(POLICE, entreeDeRessource(reduite)); });
    const message = attendre(r, { code: 'police-non-embarquable', fichier: 'app.json', chemin: '/designSystem/font' });
    assert.match(message, /ne dessine pas « ç », « ’ », caractères du français/);
    // Une police réduite au seul jeu fermé du français est admise.
    const juste = policeReduite(base.ressources.get(POLICE).octets, CARACTERES_DU_FRANCAIS);
    const s = verifier((p) => { p.ressources.set(POLICE, entreeDeRessource(juste)); });
    assert.equal(s.valide, true, formaterAnomalies(s.anomalies));
  });

  test('police dont la licence inscrite (fsType) interdit l\'embarquement : police-non-embarquable', () => {
    for (const [fsType, motif] of [[0x0002, /en interdit l'embarquement \(« Restricted License embedding »\)/], [0x0006, /Restricted License embedding/],
      [0x0200, /n'en permet que l'embarquement en image \(« Bitmap embedding only »\)/]]) {
      const restreinte = policeAvecFsType(base.ressources.get(POLICE).octets, fsType);
      const r = verifier((p) => { p.ressources.set(POLICE, entreeDeRessource(restreinte)); });
      const message = attendre(r, { code: 'police-non-embarquable', fichier: 'app.json', chemin: '/designSystem/font' });
      assert.match(message, motif, `fsType ${fsType}`);
      assert.match(message, /déposer une police dont la licence permet l'embarquement/);
    }
  });

  test('licence qui permet l\'embarquement mais pas le sous-ensemble (fsType 0x0100) : admise, embarquée entière', () => {
    for (const fsType of [0x0000, 0x0004, 0x0008, 0x0100]) {
      const r = verifier((p) => { p.ressources.set(POLICE, entreeDeRessource(policeAvecFsType(base.ressources.get(POLICE).octets, fsType))); });
      assert.equal(r.valide, true, `fsType ${fsType} : ${formaterAnomalies(r.anomalies)}`);
    }
  });

  test('sans document, la police n\'est pas essayée : une police CFF est admise pour le seul client', () => {
    const otf = Buffer.concat([Buffer.from('OTTO', 'latin1'), Buffer.alloc(60)]);
    const r = verifier((p) => {
      p.ressources.set('assets/polices/texte.otf', entreeDeRessource(otf));
      p.app.designSystem.font = 'assets/polices/texte.otf';
    }, salles);
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    assert.deepEqual(r.anomalies.filter((a) => a.gravite !== 'information'), [], formaterAnomalies(r.anomalies));
  });
});

describe('modèle résolu et transport', () => {
  test('logo et police deviennent { resource, mediaType } et voyagent avec le modèle, jeu d\'essai ou non', () => {
    const { modele, ressources } = resoudreProjet(structuredClone(base));
    const logo = base.ressources.get(LOGO);
    const police = base.ressources.get(POLICE);
    assert.deepEqual(modele.app.designSystem, {
      primaryColor: '#7A3E12',
      logo: { resource: logo.empreinte, mediaType: 'image/png' },
      font: { resource: police.empreinte, mediaType: 'font/ttf' },
    });
    assert.equal(ressources.get(logo.empreinte).essaiSeulement, undefined);
    assert.equal(ressources.get(police.empreinte).essaiSeulement, undefined);
    const dossier = mkdtempSync(join(tmpdir(), 'defar-jetons-'));
    try {
      ecrireRessourcesDuTransport(join(dossier, 'ressources'), ressources, { avecEssai: false });
      const ecrits = readdirSync(join(dossier, 'ressources'));
      assert.ok(ecrits.includes(`${logo.empreinte}.png`) && ecrits.includes(`${police.empreinte}.ttf`), ecrits.join(', '));
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });

  test('le moteur de référence refuse de démarrer sans le logo ou la police parmi les ressources reçues', () => {
    const { modele, essai, ressources } = resoudreProjet(structuredClone(base));
    for (const [jeton, sujet] of [['font', 'la police'], ['logo', 'le logo']]) {
      const empreinte = modele.app.designSystem[jeton].resource;
      const sans = new Map([...ressources].filter(([e]) => e !== empreinte));
      assert.throws(() => creerMoteur(modele, { implementations: new Map(), essai, ressources: sans }),
        { message: `${sujet} du système de design (${empreinte}) manque aux ressources transportées` });
    }
    assert.doesNotThrow(() => creerMoteur(modele, { implementations: new Map(), essai, ressources }));
  });

  test('gestion-salles, sans logo ni police : designSystem recopié tel quel', () => {
    const { modele } = resoudreProjet(structuredClone(salles));
    assert.deepEqual(modele.app.designSystem, salles.app.designSystem);
  });
});

describe('métadonnées et route des ressources du thème', () => {
  const ctx = demarrer();
  const logo = base.ressources.get(LOGO);
  const police = base.ressources.get(POLICE);
  const chemin = (empreinte) => `/api/meta/assets/${empreinte}`;

  test('/api/meta/public et /api/meta/app citent le logo et la police par leur chemin', () => {
    const attendu = { primaryColor: '#7A3E12', logo: chemin(logo.empreinte), font: chemin(police.empreinte) };
    const publique = ctx.appel('GET', '/api/meta/public');
    assert.equal(publique.status, 200);
    assert.deepEqual(publique.corps.designSystem, attendu);
    assert.deepEqual(ctx.appel('GET', '/api/meta/app', 'awa').corps.app.designSystem, attendu);
  });

  test('la route est anonyme et sert les octets, le type et un cache immuable', () => {
    for (const [r, type] of [[logo, 'image/png'], [police, 'font/ttf']]) {
      const reponse = ctx.appel('GET', chemin(r.empreinte));
      assert.equal(reponse.status, 200);
      assert.equal(reponse.type, type);
      assert.equal(reponse.cache, 'public, max-age=31536000, immutable');
      assert.equal(empreinteOctets(Buffer.from(reponse.corps, 'base64')), r.empreinte);
    }
  });

  test('elle ne sert ni un gabarit, ni un fichier d\'essai, ni une empreinte inconnue (404)', () => {
    const gabarit = base.ressources.get('modules/materiel/templates/bon-de-sortie.pdf');
    const specimen = base.ressources.get('modules/materiel/data/files/specimen-a001.png');
    for (const empreinte of [gabarit.empreinte, specimen.empreinte, '0'.repeat(64), 'inconnue']) {
      assert.equal(ctx.appel('GET', chemin(empreinte)).status, 404, empreinte);
      assert.equal(ctx.appel('GET', chemin(empreinte), 'awa').status, 404, empreinte);
    }
  });

  test('l\'OpenAPI décrit la route si le système de design cite une ressource, et seulement alors', () => {
    const doc = ctx.appel('GET', '/api/openapi.json', 'awa').corps;
    const route = doc.paths['/api/meta/assets/{resource}'];
    assert.ok(route, Object.keys(doc.paths).join(', '));
    assert.deepEqual(route.get.security, []);
    assert.deepEqual(Object.keys(route.get.responses[200].content), ['image/png', 'image/jpeg', 'font/ttf', 'font/otf']);
    assert.deepEqual(route.get.responses[200].content['font/ttf'].schema, { type: 'string', format: 'binary' });
    const sans = demarrer(salles);
    assert.equal(sans.appel('GET', '/api/openapi.json', 'fatou').corps.paths['/api/meta/assets/{resource}'], undefined);
    assert.equal(sans.appel('GET', chemin('0'.repeat(64))).status, 404);
  });
});

describe('police des documents', () => {
  const D = '/api/data/materiel/DemandeSortie';
  const pdfDe = (ctx) => {
    const equipement = ctx.appel('GET', '/api/data/materiel/Equipement', 'awa').corps.items[0].id;
    const cree = ctx.moteur.magasin.transaction(() => ctx.moteur.creer(ctx.moteur.session('awa'), 'materiel:DemandeSortie', {
      reference: 'DS-2027-0201', equipement, quantite: 1, urgent: false, priorite: 'HAUTE', dateSortie: '2027-01-15', motif: 'Essai fictif',
    }));
    const id = cree.id;
    const r = ctx.appel('GET', `${D}/${id}/_documents/bon-de-sortie`, 'awa');
    assert.equal(r.status, 200, JSON.stringify(r.corps));
    return Buffer.from(r.corps, 'base64').toString('latin1');
  };

  test('le document embarque la police du projet (DejaVu Serif), jamais la police par défaut', () => {
    const pdf = pdfDe(demarrer());
    assert.match(pdf, /\/BaseFont \/DejaVuSerif-\d+/);
    assert.doesNotMatch(pdf, /\/BaseFont \/DejaVuSans/);
  });

  test('une police dont la licence interdit le sous-ensemble (fsType 0x0100) est embarquée entière', () => {
    const entiere = policeAvecFsType(base.ressources.get(POLICE).octets, 0x0100);
    const sousEnsemble = pdfDe(demarrer()).length;
    const pdf = pdfDe(demarrer(base, (p) => { p.ressources.set(POLICE, entreeDeRessource(entiere)); }));
    assert.match(pdf, /\/BaseFont \/DejaVuSerif/);
    assert.ok(pdf.length > sousEnsemble + 100_000, `PDF de ${pdf.length} octets, contre ${sousEnsemble} en sous-ensemble`);
  });

  test('sans police déclarée, le document embarque DejaVu Sans', () => {
    const pdf = pdfDe(demarrer(base, (p) => { delete p.app.designSystem.font; p.ressources.delete(POLICE); }));
    assert.match(pdf, /\/BaseFont \/DejaVuSans-\d+/);
    assert.doesNotMatch(pdf, /\/BaseFont \/DejaVuSerif/);
    assert.ok(octetsDeLaPoliceParDefaut().length > 0);
  });
});
