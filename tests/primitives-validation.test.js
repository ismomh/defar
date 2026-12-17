// Validation des primitives d'exécution (docs/conception-primitives.md, étape 2) : chargement des types
// (code réservé au catalogue, chemins confinés, version), traducteurs appelés et vérifiés par le noyau,
// références des primitives, réactions callService et transition, cycles d'appels, simulations.
// Chaque cas part du petit projet de test tests/projets/primitives (pas un exemple), y introduit une
// seule incohérence et vérifie qu'elle produit exactement l'anomalie attendue.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet, validerProjet } from '../src/validateur.js';
import { formaterAnomalies } from '../src/anomalies.js';
import { appliquerOperations } from '../src/edition.js';
import { ouvrirEspace } from '../src/espace.js';
import { referencesDuType } from '../src/references.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'tests/projets/primitives');
const CATALOGUE = join(racine, 'examples/catalogue');
const F = 'modules/dossiers/features/suivre-dossiers';
const MODULE = 'modules/dossiers/module.json';
const ABONNEMENTS = `${F}/subscriptions.json`;
const CLASSEMENT = `${F}/classement.json`;
const RAPPEL = `${F}/rappel.json`;
const REGISTRE = `${F}/registre.json`;
const CONTRAT = 'contracts/registre.openapi.json';
const SCHEMA_JOB = 'https://fabrique.local/catalogue/planification/schemas/job';

const reference = await chargerProjet(PROJET, { catalogue: CATALOGUE });

const mod = (p) => p.modules.get('dossiers');
const feat = (p) => mod(p).features.get('suivre-dossiers');
const element = (p, nom) => feat(p).elements.get(nom).document;
const abonnement = (p, id) => feat(p).subscriptions.document.subscriptions.find((a) => a.id === id);
const appel = (p) => abonnement(p, 'enregistrer-au-registre').reaction.callService;
const evenements = (p) => mod(p).events.events;
const contrat = (p) => JSON.parse(mod(p).annexes[CONTRAT]);
const ecrireContrat = (p, c) => { mod(p).annexes[CONTRAT] = JSON.stringify(c); };
const CS = '/subscriptions/1/reaction/callService';

function verifier(mutation) {
  const projet = structuredClone(reference);
  mutation(projet);
  return verifierProjet(projet);
}

/** L'unique anomalie de la gravité attendue est celle décrite. */
function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin }, { code, fichier, chemin }, formaterAnomalies(anomalies));
}

/** Copie le projet de test et le catalogue dans un dossier temporaire, les prépare, puis valide. */
async function surCopie(preparer) {
  const tmp = mkdtempSync(join(tmpdir(), 'defar-primitives-'));
  try {
    const projet = join(tmp, 'primitives');
    const catalogue = join(tmp, 'catalogue');
    cpSync(PROJET, projet, { recursive: true });
    cpSync(CATALOGUE, catalogue, { recursive: true });
    const modifierJson = (fichier, f) => {
      const chemin = join(projet, fichier);
      const doc = JSON.parse(readFileSync(chemin, 'utf8'));
      f(doc);
      writeFileSync(chemin, JSON.stringify(doc));
    };
    preparer({ projet, catalogue, modifierJson });
    return await validerProjet(projet, { catalogue });
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

describe('projet de test des primitives', () => {
  test('valide sans aucune anomalie', () => {
    const r = verifierProjet(reference);
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('le contrat du service est lu au chargement, comme fichier annexe du module', () => {
    assert.deepEqual(Object.keys(mod(reference).annexes), [CONTRAT]);
  });
});

describe('fuseau de l\'application', () => {
  test('fuseau IANA inconnu : fuseau-inconnu (les échéances des minuteurs en dépendent)', () => {
    attendre(verifier((p) => { p.app.locale.timezone = 'Africa/Dakkar'; }), { code: 'fuseau-inconnu', fichier: 'app.json', chemin: '/locale/timezone' });
  });

  test('fuseau mal écrit (casse) : fuseau-inconnu, un socle Java le refuserait', () => {
    attendre(verifier((p) => { p.app.locale.timezone = 'africa/dakar'; }), { code: 'fuseau-inconnu', fichier: 'app.json', chemin: '/locale/timezone' });
  });
});

describe('chargement des types : confiance et version', () => {
  test('code déclaré par un module local : code-hors-catalogue', async () => {
    attendre(await surCopie(({ projet, modifierJson }) => {
      mkdirSync(join(projet, 'modules/dossiers/schemas'));
      writeFileSync(join(projet, 'modules/dossiers/schemas/note.schema.json'), JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'https://fabrique.local/essai/note/v1.json', type: 'object' }));
      writeFileSync(join(projet, 'modules/dossiers/validators.js'), 'export default () => ({});\n');
      modifierJson(MODULE, (m) => { m.elementTypes = { note: { schema: 'schemas/note.schema.json', validator: 'validators.js' } }; });
    }), { code: 'code-hors-catalogue', fichier: MODULE, chemin: '/elementTypes/note/validator' });
  });

  test('traducteur qui sort du module par un lien : refusé au chargement', async () => {
    attendre(await surCopie(({ catalogue }) => {
      writeFileSync(join(catalogue, 'ailleurs.js'), 'export default () => ({});\n');
      rmSync(join(catalogue, 'planification/resolvers/job.js'));
      symlinkSync(join(catalogue, 'ailleurs.js'), join(catalogue, 'planification/resolvers/job.js'));
    }), { code: 'type-element-invalide', fichier: '../catalogue/planification/module.json', chemin: '/elementTypes/job/resolver' });
  });

  test('traducteur introuvable', async () => {
    attendre(await surCopie(({ catalogue }) => rmSync(join(catalogue, 'integrations/resolvers/service.js'))),
      { code: 'type-element-invalide', fichier: '../catalogue/integrations/module.json', chemin: '/elementTypes/service/resolver' });
  });

  test('$id du schéma du type qui ne porte pas la version du type', async () => {
    attendre(await surCopie(({ modifierJson }) => modifierJson('../catalogue/planification/module.json', (m) => { m.elementTypes.job.version = 2; })),
      { code: 'type-element-invalide', fichier: '../catalogue/planification/module.json', chemin: '/elementTypes/job/schema' });
  });

  test('lien symbolique cassé ou en boucle dans un module : ignoré, sans exception', async () => {
    const r = await surCopie(({ projet }) => {
      symlinkSync(join(projet, 'nexistepas'), join(projet, 'modules/dossiers/contracts/casse.json'));
      symlinkSync(join(projet, 'modules/dossiers'), join(projet, 'modules/dossiers/contracts/boucle'));
    });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('schéma d\'un type local modifié entre deux validations du même processus : pas de fausse collision de $id', async () => {
    const tmp = mkdtempSync(join(tmpdir(), 'defar-primitives-'));
    try {
      cpSync(PROJET, tmp, { recursive: true });
      const lire = (f) => JSON.parse(readFileSync(join(tmp, f), 'utf8'));
      const ecrire = (f, d) => { mkdirSync(join(tmp, f, '..'), { recursive: true }); writeFileSync(join(tmp, f), JSON.stringify(d)); };
      const app = lire('app.json');
      app.modules.local.push('notes');
      ecrire('app.json', app);
      ecrire('modules/notes/module.json', { $schema: 'https://fabrique.local/schemas/module/v1.json', name: 'notes', label: 'Notes', version: '0.1.0', features: [],
        elementTypes: { note: { label: 'Note', schema: 'schemas/note.schema.json' } } });
      const schema = { type: 'object', properties: { type: { const: 'note' }, texte: { type: 'string' } }, required: ['type'], additionalProperties: false };
      ecrire('modules/notes/schemas/note.schema.json', schema);
      const module = lire(MODULE);
      module.dependsOn.push({ module: 'notes', uses: ['elementTypes.note'] });
      ecrire(MODULE, module);
      ecrire(`${F}/memo.json`, { type: 'note', texte: 'x', auteur: 'awa' });
      const premiere = await validerProjet(tmp, { catalogue: CATALOGUE });
      attendre(premiere, { code: 'schema', fichier: `${F}/memo.json`, chemin: '' });
      ecrire('modules/notes/schemas/note.schema.json', { ...schema, properties: { ...schema.properties, auteur: { type: 'string' } } });
      const seconde = await validerProjet(tmp, { catalogue: CATALOGUE });
      assert.deepEqual(seconde.anomalies, [], formaterAnomalies(seconde.anomalies));
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test('generators, obsolète : avertissement', () => {
    const r = verifier((p) => { p.modules.get('planification').module.elementTypes.job.generators = { 'spring-react': 'integre' }; });
    assert.equal(r.valide, true);
    attendre(r, { code: 'generators-obsolete', fichier: reference.modules.get('planification').fichiers.module, chemin: '/elementTypes/job/generators', gravite: 'avertissement' });
  });

  test('élément d\'une version supérieure à celle du type', () => {
    attendre(verifier((p) => { element(p, 'rappel.json').$schema = `${SCHEMA_JOB}/v2.json`; }), { code: 'type-element-version-inconnue', fichier: RAPPEL, chemin: '/$schema' });
  });

  test('élément dont le $schema n\'est pas celui du type', () => {
    attendre(verifier((p) => { element(p, 'rappel.json').$schema = 'https://fabrique.local/catalogue/autre/schemas/job/v1.json'; }),
      { code: 'type-element-version-inconnue', fichier: RAPPEL, chemin: '/$schema' });
  });

  test('élément d\'une version antérieure à celle du type', () => {
    attendre(verifier((p) => {
      const types = p.modules.get('planification').types;
      types.job = { ...types.job, version: 2, schemaId: `${SCHEMA_JOB}/v2.json` };
      feat(p).elements.delete('rappel.json');
    }), { code: 'type-element-perime', fichier: CLASSEMENT, chemin: '/$schema' });
  });
});

describe('validateurs des types branchés sur le noyau', () => {
  const cas = [
    ['nom de fichier hors kebab-case', (p) => {
      const el = feat(p).elements.get('rappel.json');
      feat(p).elements.delete('rappel.json');
      feat(p).elements.set('Rappel.json', { ...el, fichier: `${F}/Rappel.json` });
    }, 'nom-d-element-invalide', `${F}/Rappel.json`, ''],
    ['événement d\'un minuteur avec forEach sans entité', (p) => { element(p, 'classement.json').emit = 'RappelHebdomadaire'; },
      'evenement-de-minuteur-invalide', CLASSEMENT, '/emit'],
    ['règle filter d\'une autre entité (option entity de verifierRegle)', (p) => {
      mod(p).domain.entities.Piece = { label: { singular: 'Pièce', plural: 'Pièces' }, attributes: { nom: { type: 'text' } } };
      feat(p).rules.document.rules.piecesVides = { usage: 'filter', entity: 'Piece', expr: { '==': [{ var: 'nom' }, ''] } };
      element(p, 'classement.json').forEach.filter = 'piecesVides';
    }, 'entite-regle-incompatible', CLASSEMENT, '/forEach/filter'],
    ['contrat absent (lireFichier)', (p) => { element(p, 'registre.json').contract = 'contracts/absent.json'; }, 'contrat-illisible', REGISTRE, '/contract'],
    ['contrat hors du sous-ensemble', (p) => {
      const c = contrat(p);
      c.components.schemas.Dossier.properties.agent = { oneOf: [{ type: 'string' }, { type: 'null' }] };
      ecrireContrat(p, c);
    }, 'contrat-hors-sous-ensemble', REGISTRE, '/contract'],
    ['authentification indéterminée', (p) => {
      const c = contrat(p);
      c.components.securitySchemes = { cle: { type: 'apiKey', in: 'query', name: 'cle' } };
      c.security = [{ cle: [] }];
      ecrireContrat(p, c);
    }, 'authentification-indeterminee', REGISTRE, ''],
  ];
  for (const [nom, mutation, code, fichier, chemin] of cas) {
    test(nom, () => attendre(verifier(mutation), { code, fichier, chemin }));
  }

  test('opération sans operationId : avertissement', () => {
    const r = verifier((p) => {
      const c = contrat(p);
      c.paths['/dossiers'].get = { responses: { 200: { description: 'liste' } } };
      ecrireContrat(p, c);
    });
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    attendre(r, { code: 'operation-sans-identifiant', fichier: REGISTRE, chemin: '/contract', gravite: 'avertissement' });
  });

  test('auth qui contredit le contrat : avertissement', () => {
    const r = verifier((p) => { element(p, 'registre.json').auth = 'bearer'; });
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    attendre(r, { code: 'auth-incoherente', fichier: REGISTRE, chemin: '/auth', gravite: 'avertissement' });
  });

  test('même service dans deux fonctionnalités : service-en-double', () => {
    attendre(verifier((p) => {
      mod(p).module.features.push('archiver');
      mod(p).roles.roles.gestionnaire.features.push('archiver');
      const registre = feat(p).elements.get('registre.json');
      mod(p).features.set('archiver', {
        document: { name: 'archiver', label: 'Archiver' }, fichier: 'modules/dossiers/features/archiver/feature.json',
        screens: new Map(), rules: null, subscriptions: null, scenarios: null,
        elements: new Map([['registre.json', { document: structuredClone(registre.document), fichier: 'modules/dossiers/features/archiver/registre.json' }]]),
      });
    }), { code: 'service-en-double', fichier: 'modules/dossiers/features/archiver/registre.json', chemin: '' });
  });
});

describe('traducteurs vérifiés par le noyau', () => {
  const avecTraducteur = (fichier, code) => surCopie(({ catalogue }) => writeFileSync(join(catalogue, fichier), code));
  const JOB = 'planification/resolvers/job.js';
  const minuteur = (corps) => `export default (job, ctx) => ({ timers: [{ id: ctx.id, module: ctx.module, feature: ctx.feature, label: job.label, schedule: { frequency: 'daily', at: '02:00' }, emit: ctx.qualifier(job.emit)${corps} }] });\n`;

  test('traducteur qui lève une exception : traduction-en-echec', async () => {
    const r = await avecTraducteur(JOB, "export default () => { throw new Error('boum'); };\n");
    assert.equal(r.anomalies.filter((a) => a.code === 'traduction-en-echec').length, 2, formaterAnomalies(r.anomalies));
    assert.ok(r.anomalies.every((a) => a.code === 'traduction-en-echec' && a.chemin === ''), formaterAnomalies(r.anomalies));
  });

  test('traducteur qui modifie l\'élément (copie gelée) : traduction-en-echec', async () => {
    const r = await avecTraducteur(JOB, "export default (job) => { job.label = 'x'; return {}; };\n");
    assert.ok(r.anomalies.length === 2 && r.anomalies.every((a) => a.code === 'traduction-en-echec'), formaterAnomalies(r.anomalies));
  });

  test('traducteur qui garde un état : traduction-instable', async () => {
    const r = await avecTraducteur(JOB, `let n = 0;\n${minuteur(', description: String(n++)')}`);
    assert.ok(r.anomalies.length === 2 && r.anomalies.every((a) => a.code === 'traduction-instable'), formaterAnomalies(r.anomalies));
  });

  test('sortie hors du schéma des primitives : traduction-invalide', async () => {
    const r = await avecTraducteur(JOB, minuteur(", fingerprint: 'sha256:00'"));
    assert.ok(r.anomalies.length === 2 && r.anomalies.every((a) => a.code === 'traduction-invalide'), formaterAnomalies(r.anomalies));
    assert.match(r.anomalies[0].message, /fingerprint est calculé par la résolution/);
  });

  test('rubrique inconnue dans la sortie : traduction-invalide', async () => {
    const r = await avecTraducteur(JOB, 'export default () => ({ entities: {} });\n');
    assert.ok(r.anomalies.length === 2 && r.anomalies.every((a) => a.code === 'traduction-invalide'), formaterAnomalies(r.anomalies));
  });

  test('identifiant qui n\'est pas celui de l\'élément : traduction-invalide', async () => {
    const r = await avecTraducteur(JOB, minuteur('').replace('id: ctx.id', "id: 'dossiers:suivre-dossiers/autre'"));
    assert.ok(r.anomalies.some((a) => a.code === 'traduction-invalide' && a.fichier === CLASSEMENT && /doit être « dossiers:suivre-dossiers\/classement »/.test(a.message)), formaterAnomalies(r.anomalies));
  });

  test('identifiant produit deux fois : traduction-invalide', async () => {
    const r = await avecTraducteur(JOB, `const t = (job, ctx) => ({ id: ctx.id + '/a', module: ctx.module, feature: ctx.feature, label: job.label, schedule: { frequency: 'daily', at: '02:00' }, emit: ctx.qualifier(job.emit) });
export default (job, ctx) => ({ timers: [t(job, ctx), t(job, ctx)] });\n`);
    assert.ok(r.anomalies.length === 2 && r.anomalies.every((a) => a.code === 'traduction-invalide' && /produit deux fois/.test(a.message)), formaterAnomalies(r.anomalies));
  });

  test('référence de la sortie inconnue (événement) : contrôlée comme si l\'analyste l\'avait écrite', async () => {
    const r = await avecTraducteur(JOB, minuteur('').replace('emit: ctx.qualifier(job.emit)', "emit: 'dossiers:Inexistant'"));
    const erreurs = r.anomalies.filter((a) => a.gravite === 'erreur');
    assert.ok(erreurs.length === 2 && erreurs.every((a) => a.code === 'evenement-inconnu' && a.chemin === ''), formaterAnomalies(r.anomalies));
  });

  test('service avec un paramètre à la fois de requête et propriété du corps : parametre-ambigu', async () => {
    const r = await avecTraducteur('integrations/resolvers/service.js', `export default (s, ctx) => ({ services: { 'dossiers:registre': {
  id: 'dossiers:registre', module: ctx.module, feature: ctx.feature, label: s.label, auth: { kind: 'none' }, timeout: 'PT10S', retries: 5,
  operations: { enregistrerDossier: { method: 'POST', path: '/dossiers', pathParams: [], queryParams: [{ name: 'reference', required: false, schema: { type: 'string' } }],
    body: { type: 'object', properties: { reference: { type: 'string' }, echeance: { type: 'string', format: 'date' }, statut: { type: 'string' } } },
    response: { status: 201, schema: { type: 'object', properties: { numero: { type: 'string' } } } } } } } } });\n`);
    attendre(r, { code: 'parametre-ambigu', fichier: ABONNEMENTS, chemin: `${CS}/with/reference` });
  });

  test('service produit avec un motif hors du sous-ensemble : traduction-invalide (point douteux 18)', async () => {
    const r = await avecTraducteur('integrations/resolvers/service.js', `export default (s, ctx) => ({ services: { 'dossiers:registre': {
  id: 'dossiers:registre', module: ctx.module, feature: ctx.feature, label: s.label, auth: { kind: 'none' }, timeout: 'PT10S', retries: 5,
  operations: { enregistrerDossier: { method: 'POST', path: '/dossiers', pathParams: [], queryParams: [],
    body: { type: 'object', properties: { reference: { type: 'string', pattern: '^(a+)+$' }, echeance: { type: 'string', format: 'date' }, statut: { type: 'string' } } },
    response: { status: 201, schema: { type: 'object', properties: { numero: { type: 'string' } } } } } } } } });\n`);
    assert.ok(r.anomalies.some((a) => a.code === 'traduction-invalide' && /motif hors du sous-ensemble/.test(a.message) && /\(a\+\)\+/.test(a.message)), formaterAnomalies(r.anomalies));
  });

  // Valeurs levées ou rendues qui ne sont pas du JSON : une anomalie, jamais une exception du validateur.
  const enveloppe = (corps) => surCopie(({ catalogue }) => {
    const chemin = join(catalogue, JOB);
    writeFileSync(join(catalogue, 'planification/resolvers/job-orig.js'), readFileSync(chemin, 'utf8'));
    writeFileSync(chemin, `import orig from './job-orig.js';\nexport default function traduire(element, ctx) {\n${corps}\n}\n`);
  });
  const deuxFois = (r, code, motif) => {
    const erreurs = r.anomalies.filter((a) => a.gravite === 'erreur');
    assert.ok(erreurs.length === 2 && erreurs.every((a) => a.code === code && a.chemin === '' && (!motif || motif.test(a.message))), formaterAnomalies(r.anomalies));
  };

  test('traducteur qui lève null : traduction-en-echec', async () => {
    deuxFois(await enveloppe('throw null;'), 'traduction-en-echec', /null/);
  });

  test('sortie dont un accesseur lève : traduction-invalide', async () => {
    deuxFois(await enveloppe('orig(element, ctx); return { get timers() { throw new Error("accesseur"); } };'), 'traduction-invalide', /accesseur/);
  });

  test('sortie qui contient un BigInt : traduction-invalide', async () => {
    deuxFois(await enveloppe('const s = orig(element, ctx); s.timers[0].x = 1n; return s;'), 'traduction-invalide');
  });

  test('sortie circulaire : traduction-invalide', async () => {
    deuxFois(await enveloppe('const s = orig(element, ctx); s.self = s; return s;'), 'traduction-invalide');
  });

  test('traducteur asynchrone : traduction-invalide (un traducteur est synchrone)', async () => {
    deuxFois(await enveloppe('return Promise.resolve(orig(element, ctx));'), 'traduction-invalide', /synchrone/);
  });

  test('traducteur asynchrone qui échoue : traduction-invalide, sans rejet laissé sans suite', async () => {
    const rejets = [];
    const noter = (e) => rejets.push(e);
    process.on('unhandledRejection', noter);
    try {
      const r = await avecTraducteur(JOB, "export default async function traduire() { throw new Error('boum'); }\n");
      await new Promise((fin) => { setImmediate(fin); });
      deuxFois(r, 'traduction-invalide', /synchrone/);
      assert.deepEqual(rejets, []);
    } finally {
      process.off('unhandledRejection', noter);
    }
  });

  test('sortie qui n\'est pas un objet simple (instance de Map) : traduction-invalide', async () => {
    deuxFois(await enveloppe('return new Map([["timers", orig(element, ctx).timers]]);'), 'traduction-invalide', /objet simple/);
  });

  test('validateur de type qui lève null : validateur-en-echec', async () => {
    const r = await avecTraducteur('integrations/validators/service.js', 'export default () => { throw null; };\n');
    attendre(r, { code: 'validateur-en-echec', fichier: REGISTRE, chemin: '' });
  });

  // Abonnements produits : contrôlés comme ceux de l'analyste (section 6.4, point 4), rapportés sur
  // le fichier de l'élément avec un chemin vide. Seul l'élément rappel.json en produit ici.
  const produit = (reaction) => enveloppe(`const s = orig(element, ctx);
if (ctx.id.endsWith('/rappel')) s.subscriptions = [{ id: ctx.id + '/a', module: ctx.module, feature: ctx.feature, event: 'dossiers:RappelHebdomadaire', reaction: ${JSON.stringify(reaction)} }];
return s;`);
  const erreursSurRappel = (r) => {
    const erreurs = r.anomalies.filter((a) => a.gravite === 'erreur');
    assert.ok(erreurs.length > 0 && erreurs.every((a) => a.fichier === RAPPEL && a.chemin === ''), formaterAnomalies(r.anomalies));
    return erreurs.map((a) => a.code).sort();
  };

  test('abonnement produit qui notifie un rôle et un modèle inconnus', async () => {
    const codes = erreursSurRappel(await produit({ notify: { to: { role: 'dossiers:inexistant' }, template: 'dossiers:inexistant' } }));
    assert.ok(codes.includes('reference-inconnue') && codes.length === 2, codes.join(', '));
  });

  test('abonnement produit qui appelle une API inconnue', async () => {
    assert.deepEqual(erreursSurRappel(await produit({ callApi: 'dossiers:inexistante' })), ['reference-inconnue']);
  });

  test('abonnement produit qui cite un élément d\'un autre module', async () => {
    assert.deepEqual(erreursSurRappel(await produit({ callApi: 'planification:inexistante' })), ['reference-inconnue']);
  });

  test('abonnement produit dont with ne correspond pas à l\'opération', async () => {
    assert.deepEqual(erreursSurRappel(await produit({ callService: { service: 'dossiers:registre', operation: 'enregistrerDossier', with: { inconnu: 1 } } })),
      ['parametre-inconnu', 'parametre-manquant', 'parametre-manquant']);
  });

  test('abonnement produit dont with contient un opérateur inconnu', async () => {
    assert.deepEqual(erreursSurRappel(await produit({ callService: { service: 'dossiers:registre', operation: 'enregistrerDossier', with: { reference: { opInconnu: [1] }, echeance: '2027-01-01' } } })),
      ['operateur-inconnu']);
  });

  test('abonnement produit qui appelle une opération nommée toString', async () => {
    assert.deepEqual(erreursSurRappel(await produit({ callService: { service: 'dossiers:registre', operation: 'toString' } })), ['operation-inconnue']);
  });
});

describe('événements et abonnements', () => {
  const cas = [
    ['transition sur un événement sans entité', (p) => { abonnement(p, 'rappeler').reaction = { transition: 'classer' }; },
      'reaction-sans-enregistrement', '/subscriptions/4/reaction/transition'],
    ['API update sur un événement sans entité', (p) => { abonnement(p, 'ranger-reference').event = 'RappelHebdomadaire'; },
      'reaction-sans-enregistrement', '/subscriptions/2/reaction/callApi'],
    ['transition inconnue du workflow de l\'entité', (p) => { abonnement(p, 'classer-perime').reaction.transition = 'archiver'; },
      'transition-inconnue', '/subscriptions/0/reaction/transition'],
    ['service inconnu', (p) => { appel(p).service = 'annuaire'; }, 'service-inconnu', `${CS}/service`],
    ['opération inconnue', (p) => { appel(p).operation = 'supprimerDossier'; }, 'operation-inconnue', `${CS}/operation`],
    ['paramètre inconnu', (p) => { appel(p).with.priorite = 1; }, 'parametre-inconnu', `${CS}/with/priorite`],
    ['propriété obligatoire sans valeur', (p) => { delete appel(p).with.echeance; }, 'parametre-manquant', `${CS}/with`],
    ['variable de type incompatible', (p) => { appel(p).with.echeance = { var: 'reference' }; }, 'parametre-incompatible', `${CS}/with/echeance`],
    ['littéral refusé par le contrat', (p) => { appel(p).with.statut = 'PERDU'; }, 'parametre-incompatible', `${CS}/with/statut`],
    ['énumération dont un code n\'est pas admis par le contrat', (p) => {
      const c = contrat(p);
      c.components.schemas.Dossier.properties.statut.enum = ['OUVERT', 'TRANSMIS'];
      ecrireContrat(p, c);
    }, 'parametre-incompatible', `${CS}/with/statut`],
    ['événement de résultat dont un champ est alimenté depuis l\'entité', (p) => { appel(p).onFailure.emit = 'DossierPerime'; }, 'charge-de-reponse', `${CS}/onFailure/emit`],
    ['correspondance vers un champ que l\'événement n\'a pas', (p) => { appel(p).onSuccess.payload.numero = '/numero'; }, 'charge-de-reponse', `${CS}/onSuccess/payload/numero`],
    ['pointeur hors de la réponse', (p) => { appel(p).onSuccess.payload.referenceExterne = '/reference'; }, 'reponse-inconnue', `${CS}/onSuccess/payload/referenceExterne`],
    ['pointeur vers une propriété de type incompatible', (p) => {
      const c = contrat(p);
      c.paths['/dossiers'].post.responses['201'].content['application/json'].schema.properties.numero = { type: 'integer' };
      ecrireContrat(p, c);
      evenements(p).DossierEnregistre.payload.referenceExterne.type = 'date';
    }, 'reponse-inconnue', `${CS}/onSuccess/payload/referenceExterne`],
    ['événement de résultat non déclaré', (p) => { appel(p).onFailure.emit = 'EchecInconnu'; }, 'evenement-inconnu', `${CS}/onFailure/emit`],
    ['résultat d\'appel qui réémet l\'événement qui le déclenche', (p) => {
      feat(p).subscriptions.document.subscriptions.push({
        id: 'reenregistrer', event: 'DossierEnregistre',
        reaction: { callService: { service: 'registre', operation: 'enregistrerDossier', with: { reference: 'R', echeance: '2027-01-01' }, onSuccess: { emit: 'DossierEnregistre' } } },
      });
    }, 'cycle-d-appels', '/subscriptions/5'],
    // Expressions de with, vérifiées comme celles de create.set (opérateurs, variables, règles).
    ['opérateur inconnu dans with', (p) => { appel(p).with.reference = { operateurInconnu: [1] }; }, 'operateur-inconnu', `${CS}/with/reference`],
    ['variable de with hors de la charge utile', (p) => { appel(p).with.reference = { var: 'champInexistant' }; }, 'reference-inconnue', `${CS}/with/reference/var`],
    ['variable de with prise dans le prototype', (p) => { appel(p).with.reference = { var: 'constructor' }; }, 'reference-inconnue', `${CS}/with/reference/var`],
    ['règle inconnue dans with', (p) => { appel(p).with.reference = { rule: 'regleInexistante' }; }, 'regle-inconnue', `${CS}/with/reference`],
    // Noms pris dans le prototype d'un objet : refusés comme tout nom inconnu, sans exception.
    ['opération nommée constructor', (p) => { appel(p).operation = 'constructor'; }, 'operation-inconnue', `${CS}/operation`],
    ['opération nommée toString', (p) => { appel(p).operation = 'toString'; }, 'operation-inconnue', `${CS}/operation`],
  ];
  for (const [nom, mutation, code, chemin] of cas) {
    test(nom, () => attendre(verifier(mutation), { code, fichier: ABONNEMENTS, chemin }));
  }

  test('champ facultatif passé à un paramètre obligatoire : avertissement', () => {
    const r = verifier((p) => { delete evenements(p).DossierTransmis.payload.reference.required; });
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    attendre(r, { code: 'parametre-peut-etre-vide', fichier: ABONNEMENTS, chemin: `${CS}/with/reference`, gravite: 'avertissement' });
  });

  test('boucle à travers une transition : avertissement', () => {
    const r = verifier((p) => { feat(p).subscriptions.document.subscriptions.push({ id: 'retransmettre', event: 'DossierTransmis', reaction: { transition: 'transmettre' } }); });
    assert.equal(r.valide, true, formaterAnomalies(r.anomalies));
    attendre(r, { code: 'cycle-d-appels', fichier: ABONNEMENTS, chemin: '/subscriptions/5', gravite: 'avertissement' });
  });

  test('événement émis par un résultat d\'appel : pas d\'avertissement evenement-jamais-emis', () => {
    const r = verifier((p) => { delete appel(p).onFailure; });
    attendre(r, { code: 'evenement-jamais-emis', fichier: 'modules/dossiers/events.json', chemin: '/events/EnregistrementEchoue', gravite: 'avertissement' });
  });

  test('workflow qui émet un événement sans entité', () => {
    attendre(verifier((p) => { element(p, 'workflow.json').transitions[0].onComplete = [{ emit: 'RappelHebdomadaire' }]; }),
      { code: 'entite-evenement-incoherente', fichier: `${F}/workflow.json`, chemin: '/transitions/0/onComplete/0/emit' });
  });
});

describe('simulations', () => {
  test('service simulé inconnu au jeu d\'essai', () => {
    attendre(verifier((p) => { p.trial.document.services['dossiers:annuaire'] = { chercher: { status: 200 } }; }),
      { code: 'simulation-inconnue', fichier: 'trial.json', chemin: '/services/dossiers:annuaire' });
  });

  test('opération simulée inconnue', () => {
    attendre(verifier((p) => { p.trial.document.services['dossiers:registre'].supprimer = { status: 204 }; }),
      { code: 'simulation-inconnue', fichier: 'trial.json', chemin: '/services/dossiers:registre/supprimer' });
  });

  test('simulation inconnue dans un scénario (nom court qualifié par le module)', () => {
    attendre(verifier((p) => {
      feat(p).scenarios = { fichier: `${F}/scenarios.json`, document: { scenarios: [{ id: 'essai', label: 'Essai', services: { annuaire: { chercher: { status: 200 } } }, steps: [{ as: 'awa', list: 'Dossier' }] }] } };
    }), { code: 'simulation-inconnue', fichier: `${F}/scenarios.json`, chemin: '/scenarios/0/services/annuaire' });
  });

  test('service simulé d\'un module inexistant', () => {
    attendre(verifier((p) => { p.trial.document.services['absent:registre'] = { enregistrerDossier: { status: 200 } }; }),
      { code: 'simulation-inconnue', fichier: 'trial.json', chemin: '/services/absent:registre' });
  });

  test('opération simulée nommée toString', () => {
    attendre(verifier((p) => { p.trial.document.services['dossiers:registre'].toString = { status: 200 }; }),
      { code: 'simulation-inconnue', fichier: 'trial.json', chemin: '/services/dossiers:registre/toString' });
  });

  test('opération appelée sans réponse simulée : avertissement', () => {
    const r = verifier((p) => { delete p.trial.document.services; });
    assert.equal(r.valide, true);
    attendre(r, { code: 'appel-non-simule', fichier: 'trial.json', chemin: '', gravite: 'avertissement' });
  });
});

describe('outillage', () => {
  const espace = ouvrirEspace(PROJET, { catalogue: CATALOGUE });

  test('les opérations génériques n\'écrivent pas elementTypes d\'un module.json', () => {
    const types = { note: { schema: 'schemas/note.schema.json', resolver: 'resolvers/note.js' } };
    assert.throws(() => appliquerOperations(espace, [{ op: 'ajouter', fichier: MODULE, chemin: '/elementTypes', valeur: types }]), /elementTypes/);
    assert.throws(() => appliquerOperations(espace, [{ op: 'remplacer', fichier: MODULE, chemin: '', valeur: { ...espace.fichiers.get(MODULE), elementTypes: types } }]), /elementTypes/);
    assert.throws(() => appliquerOperations(espace, [{ op: 'ajouter', fichier: 'modules/autre/module.json', chemin: '', valeur: { name: 'autre', elementTypes: types } }]), /elementTypes/);
    // Le reste du fichier reste modifiable par les opérations génériques.
    appliquerOperations(espace, [{ op: 'remplacer', fichier: MODULE, chemin: '/label', valeur: 'Dossiers suivis' }]);
  });

  test('références d\'un type : fournisseur unique parmi les dépendances, comme le validateur', () => {
    assert.deepEqual(referencesDuType(espace, 'dossiers', 'job').map((r) => r.motif), ['/forEach/entity', '/forEach/filter']);
    const ambigu = { ...espace, fichiers: new Map(espace.fichiers) };
    const module = structuredClone(espace.fichiers.get(MODULE));
    module.dependsOn.push({ module: 'autre' });
    ambigu.fichiers.set(MODULE, module);
    ambigu.fichiers.set('modules/autre/module.json', { name: 'autre', elementTypes: { job: { schema: 's.json', references: [] } } });
    assert.deepEqual(referencesDuType(ambigu, 'dossiers', 'job'), []);
  });
});
