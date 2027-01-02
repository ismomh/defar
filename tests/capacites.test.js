// Capacités activables (docs/conception-capacites.md, étapes 2 et 3) : relevé (src/capacites.js) et contrôles
// (src/validateur-capacites.js). Les contrôles se testent par mutation de l'exemple de référence
// gestion-salles, avec le catalogue d'exemple : chaque cas introduit une seule incohérence et produit
// exactement l'anomalie attendue (section 13).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { verifierProjet } from '../src/validateur.js';
import { resoudreProjet } from '../src/resolution.js';
import { capacitesRequises } from '../src/primitives.js';
import { CAPACITES_DU_NOYAU, correspondances, formaterReleve, releverCapacites } from '../src/capacites.js';
import { ajvPartage, valider } from '../src/schemas.js';
import { formaterAnomalies } from '../src/anomalies.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const PROJETS = ['gestion-salles', 'suivi-achats', 'conges', 'epreuve-primitives', 'guichet-epreuve'];
const charges = Object.fromEntries(await Promise.all(PROJETS.map(async (p) => [p, await chargerProjet(join(racine, 'examples', p), { catalogue: CATALOGUE })])));
const reference = charges['gestion-salles'];
const sansCatalogue = await chargerProjet(join(racine, 'examples/gestion-salles'));

const DOMAINE = 'modules/reservations/domain.json';
const MODULE = 'modules/reservations/module.json';
const res = (p) => p.modules.get('reservations');
const rh = (p) => p.modules.get('rh-socle');

function verifier(base, mutation) {
  const projet = structuredClone(base);
  mutation(projet);
  return verifierProjet(projet);
}

/** L'unique anomalie de la gravité attendue est celle décrite ; rend son message. */
function attendre({ anomalies }, { code, fichier, chemin, gravite = 'erreur' }) {
  const retenues = anomalies.filter((a) => a.gravite === gravite);
  assert.equal(retenues.length, 1, `une seule anomalie « ${gravite} » attendue, obtenu :\n${formaterAnomalies(anomalies)}`);
  assert.deepEqual({ code: retenues[0].code, fichier: retenues[0].fichier, chemin: retenues[0].chemin }, { code, fichier, chemin }, formaterAnomalies(anomalies));
  return retenues[0].message;
}

const activer = (activations) => (p) => { p.app.activations = activations; };
const resume = (releve) => releve.capacites.map((c) => `${c.capacite}:${c.activee ? 'oui' : 'non'}:${c.source}:${c.usages.length}`);

describe('capacités du noyau', () => {
  test('les noms sont ceux de l\'énumération d\'activations (schemas/app.schema.json)', () => {
    const schema = JSON.parse(readFileSync(join(racine, 'schemas/app.schema.json'), 'utf8'));
    assert.deepEqual(Object.keys(CAPACITES_DU_NOYAU), schema.properties.activations.propertyNames.enum);
  });

  test('chaque descripteur, sans ses chemins d\'usage, est un bloc activation valide, jamais du cœur', () => {
    for (const [nom, { usages, ...activation }] of Object.entries(CAPACITES_DU_NOYAU)) {
      const module = { name: 'essai', label: 'Essai', version: '1.0.0', activation };
      const { valide, erreurs } = valider(ajvPartage(), 'module', module);
      assert.ok(valide, `${nom} : ${JSON.stringify(erreurs)}`);
      assert.ok(usages.length > 0, `${nom} : au moins un chemin d'usage`);
    }
  });

  test('motifs : « * » vaut un segment, « ** » zéro ou plusieurs', () => {
    const doc = { a: [{ b: { measure: 1 } }, { measure: 2 }], measure: 0 };
    assert.deepEqual(correspondances(doc, '/**/measure').map((c) => c.segments), [['measure'], ['a', 0, 'b', 'measure'], ['a', 1, 'measure']]);
    assert.deepEqual(correspondances(doc, '/a/*/measure').map((c) => c.valeur), [2]);
  });
});

describe('relevé des projets de référence', () => {
  const attendus = {
    'gestion-salles': ['notifications:oui:niveau:4', 'files:oui:niveau:1', 'externalApi:oui:niveau:1', 'changes:oui:niveau:2', 'business-lifecycle:oui:modules.catalog:1'],
    'suivi-achats': ['notifications:oui:niveau:10', 'aggregates:oui:niveau:1', 'files:oui:niveau:1', 'externalApi:oui:niveau:2', 'changes:oui:niveau:2', 'business-lifecycle:oui:modules.catalog:1'],
    conges: ['notifications:oui:niveau:4', 'aggregates:oui:niveau:6', 'settings:oui:niveau:2', 'changes:oui:niveau:2', 'business-lifecycle:oui:modules.catalog:2', 'planification:oui:modules.catalog:1', 'integrations:oui:modules.catalog:2'],
    'epreuve-primitives': ['notifications:oui:niveau:4', 'business-lifecycle:oui:modules.catalog:3', 'planification:oui:modules.catalog:2', 'integrations:oui:modules.catalog:2'],
  };
  const differees = {
    'gestion-salles': ['events.delivery.retries /events/ReservationValidee/delivery/retries', 'events.delivery.deadLetter /events/ReservationValidee/delivery/deadLetter'],
    'suivi-achats': ['events.delivery.retries /events/DemandeApprouvee/delivery/retries', 'events.delivery.deadLetter /events/DemandeApprouvee/delivery/deadLetter'],
  };
  for (const projet of PROJETS) {
    test(`${projet} : zéro anomalie, relevé attendu`, () => {
      const r = verifierProjet(charges[projet]);
      assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
      // Notions sans effet (section 8) : retries et deadLetter de gestion-salles et suivi-achats.
      assert.deepEqual(r.releve.differees.map((d) => `${d.notion} ${d.chemin}`), differees[projet] ?? []);
      if (attendus[projet]) assert.deepEqual(resume(r.releve), attendus[projet]);
      // Le relevé ne dépend que du projet chargé : releverCapacites seul rend le même.
      assert.deepEqual(releverCapacites(charges[projet]), r.releve);
      for (const c of r.releve.capacites) assert.ok(c.verifiee && c.activee && c.usages.length, `${projet} : ${c.capacite}`);
    });

    test(`${projet} : toute capacité d'exécution requise est couverte par une capacité utilisée`, () => {
      const { releve } = verifierProjet(charges[projet]);
      const { modele } = resoudreProjet(structuredClone(charges[projet]));
      const couvertes = new Set(releve.capacites.filter((c) => c.usages.length).flatMap((c) => c.execution));
      for (const requise of capacitesRequises(modele)) {
        if (requise.startsWith('element:')) continue; // type sans traducteur, de n'importe quel module
        // L'export est au cœur de la plateforme, sans capacité à activer (docs/conception-rapports.md, section 5.1).
        if (requise === 'exports/1') continue;
        assert.ok(couvertes.has(requise), `${projet} : ${requise} requise, mais aucune capacité utilisée ne la porte`);
      }
    });
  }

  test('gestion-salles : usages cités par fichier et chemin', () => {
    const { releve } = verifierProjet(reference);
    const par = Object.fromEntries(releve.capacites.map((c) => [c.capacite, c]));
    assert.deepEqual(par.files.usages, [{ fichier: DOMAINE, chemin: '/entities/Salle/attributes/photo' }]);
    assert.deepEqual(par.externalApi.usages, [{ fichier: 'modules/reservations/features/valider-reservation/feature.json', chemin: '/api/0' }]);
    assert.deepEqual(par['business-lifecycle'].usages, [{ fichier: 'modules/reservations/features/reserver-salle/workflow.json', chemin: '' }]);
    assert.deepEqual(par['business-lifecycle'], { ...par['business-lifecycle'], label: 'Cycle de vie et approbations', level: 'default', origine: 'catalogue', execution: ['actions/1', 'delegation/1', 'excludedApprovers/1', 'systemTransitions/1'] });
    assert.equal(releve.capacites.some((c) => c.capacite === 'rh-socle'), false, 'rh-socle est un module de contenu');
  });

  test('conges : une réaction compte pour la capacité de l\'élément visé (callService, transition)', () => {
    const { releve } = verifierProjet(charges.conges);
    const par = Object.fromEntries(releve.capacites.map((c) => [c.capacite, c.usages.map((u) => u.chemin)]));
    assert.ok(par.integrations.includes('/subscriptions/0/reaction/callService'));
    assert.ok(par['business-lifecycle'].includes('/subscriptions/0/reaction/transition'));
  });

  test('activation écrite et inutilisée : au relevé, sans anomalie', () => {
    const r = verifier(reference, activer({ aggregates: true }));
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    assert.deepEqual(r.releve.capacites.find((c) => c.capacite === 'aggregates'),
      { capacite: 'aggregates', label: 'Agrégats', level: 'default', origine: 'noyau', activee: true, source: 'activations', verifiee: true, execution: ['stepDurations/1'], usages: [] });
  });

  test('désactivation écrite et inutilisée : au relevé, sans anomalie', () => {
    const r = verifier(reference, activer({ aggregates: false }));
    assert.deepEqual(r.anomalies, []);
    assert.ok(resume(r.releve).includes('aggregates:non:activations:0'));
  });

  test('capacité du noyau ni utilisée ni écrite : absente du relevé', () => {
    assert.equal(verifierProjet(reference).releve.capacites.some((c) => c.capacite === 'aggregates'), false);
  });

  test('résolution identique avec ou sans activation inutilisée', () => {
    const avec = structuredClone(reference);
    avec.app.activations = { aggregates: true, notifications: true };
    assert.deepEqual(resoudreProjet(avec).modele, resoudreProjet(structuredClone(reference)).modele);
  });

  test('sans catalogue : modules du catalogue non vérifiés, aucune anomalie de capacité', () => {
    const r = verifier(sansCatalogue, activer({ aggregates: false }));
    attendre(r, { code: 'catalogue-non-verifie', fichier: 'app.json', chemin: '/modules/catalog', gravite: 'avertissement' });
    assert.equal(r.anomalies.filter((a) => a.gravite === 'erreur').length, 0);
    const catalogue = r.releve.capacites.filter((c) => c.origine === 'catalogue');
    assert.deepEqual(catalogue.map((c) => [c.capacite, c.level, c.verifiee]), [['rh-socle', null, false], ['business-lifecycle', null, false]]);
  });

  test('npm run valider : le relevé s\'affiche comme information', () => {
    const texte = formaterReleve(verifierProjet(reference).releve);
    assert.match(texte, /^INFORMATION {2}Capacité Notifications \(notifications\), par défaut, du noyau\n {2}activée par son niveau, 4 usage\(s\)/);
    assert.match(texte, /Cycle de vie et approbations \(business-lifecycle\), par défaut, du catalogue\n {2}activée par modules\.catalog d'app\.json, 1 usage\(s\) ; capacités d'exécution possibles : actions\/1, delegation\/1, excludedApprovers\/1, systemTransitions\/1/);
    assert.equal(formaterReleve({ capacites: [], differees: [] }), '');
  });
});

describe('contrôles, par mutation de gestion-salles', () => {
  test('capacité désactivée utilisée (files: false) : capacite-non-activee sur le premier usage', () => {
    const message = attendre(verifier(reference, activer({ files: false })),
      { code: 'capacite-non-activee', fichier: DOMAINE, chemin: '/entities/Salle/attributes/photo' });
    assert.match(message, /« Fichiers » \(files\)/);
    assert.match(message, /activations\.files vaut false/);
    assert.match(message, /activerCapacite, capacité « files »/);
  });

  test('aggregates: false avec une mesure : capacite-non-activee sur le composant agrégé', () => {
    const r = verifier(reference, (p) => {
      p.app.activations = { aggregates: false };
      res(p).features.get('gerer-salles').screens.get('salle-list').document.content.push({ kpi: { label: 'Salles', entity: 'Salle', measure: 'count' } });
    });
    const contenu = reference.modules.get('reservations').features.get('gerer-salles').screens.get('salle-list').document.content;
    attendre(r, { code: 'capacite-non-activee', fichier: 'modules/reservations/features/gerer-salles/screens/salle-list.json', chemin: `/content/${contenu.length}/kpi` });
  });

  test('une anomalie par capacité, jusqu\'à cinq usages cités', () => {
    const r = verifier(reference, (p) => {
      p.app.activations = { files: false };
      const attributs = res(p).domain.entities.Salle.attributes;
      for (let i = 1; i <= 6; i += 1) attributs[`piece${i}`] = { type: 'file' };
    });
    const message = attendre(r, { code: 'capacite-non-activee', fichier: DOMAINE, chemin: '/entities/Salle/attributes/photo' });
    assert.match(message, /piece4 \(et 2 autres\)/);
    assert.doesNotMatch(message, /piece5/);
  });

  test('capacité désactivée utilisée par un module du catalogue : sur /activations/<c> d\'app.json, qui le nomme', () => {
    const r = verifier(reference, (p) => {
      p.app.activations = { aggregates: false };
      rh(p).features.get('structures').screens.get('structure-list').document.content.push({ kpi: { label: 'Structures', entity: 'Structure', measure: 'count' } });
    });
    const message = attendre(r, { code: 'capacite-non-activee', fichier: 'app.json', chemin: '/activations/aggregates' });
    assert.match(message, /module du catalogue « rh-socle » s'en sert/);
  });

  test('bloc activation dans un module local : activation-hors-catalogue', () => {
    attendre(verifier(reference, (p) => { res(p).module.activation = { label: 'Réservations', level: 'default' }; }),
      { code: 'activation-hors-catalogue', fichier: MODULE, chemin: '/activation' });
  });

  test('élément d\'un type fourni par une capacité disponible non déclarée : message enrichi', () => {
    const message = attendre(verifier(reference, (p) => {
      const f = res(p).features.get('reserver-salle');
      f.elements.set('rappel.json', { document: { type: 'job', label: 'Rappel', schedule: { daily: '07:00' }, emit: 'Rappel' }, fichier: 'modules/reservations/features/reserver-salle/rappel.json' });
    }), { code: 'type-element-inconnu', fichier: 'modules/reservations/features/reserver-salle/rappel.json', chemin: '/type' });
    assert.match(message, /^aucune dépendance du module « reservations » ne fournit le type « job » ; il vient de la capacité « Traitements planifiés » \(planification\), disponible au catalogue mais non activée/);
    assert.match(message, /activerCapacite, capacité « planification », module « reservations », version « \^1\.1 »/);
  });

  test('type d\'un module déclaré mais absent des dépendances : le message nomme ajouterDependance', () => {
    const r = verifier(charges['suivi-achats'], (p) => {
      const budget = p.modules.get('budget');
      const [f] = budget.features.values();
      f.elements.set('cycle.json', { document: { type: 'workflow' }, fichier: `${budget.affiche}/features/x/cycle.json` });
    });
    const anomalie = r.anomalies.find((a) => a.code === 'type-element-inconnu');
    assert.ok(anomalie, formaterAnomalies(r.anomalies));
    assert.match(anomalie.message, /le module du catalogue « business-lifecycle », déclaré par le projet, le fournit : ajoutez-le aux dépendances du module « budget » \(ajouterDependance/);
  });

  test('type sans fournisseur au catalogue : message inchangé', () => {
    const message = attendre(verifier(reference, (p) => {
      res(p).features.get('reserver-salle').elements.get('workflow.json').document.type = 'flux';
    }), { code: 'type-element-inconnu', fichier: 'modules/reservations/features/reserver-salle/workflow.json', chemin: '/type' });
    assert.equal(message, 'aucune dépendance du module « reservations » ne fournit le type « flux »');
  });

  test('capacité activée qui en requiert une non activée (catalogue de test) : dependance-de-capacite', () => {
    const message = attendre(verifier(reference, (p) => {
      rh(p).module.activation = { label: 'Socle RH', level: 'default', requires: ['planification'] };
    }), { code: 'dependance-de-capacite', fichier: 'app.json', chemin: '/modules/catalog/0' });
    assert.match(message, /« Socle RH » \(rh-socle\) requiert la capacité « Traitements planifiés » \(planification\), qui n'est pas activée : activez-la d'abord \(activerCapacite, capacité « planification »\)/);
  });

  test('exigence introuvable au catalogue : dependance-de-capacite, sans remède', () => {
    const message = attendre(verifier(reference, (p) => {
      rh(p).module.activation = { label: 'Socle RH', level: 'default', requires: ['paie'] };
    }), { code: 'dependance-de-capacite', fichier: 'app.json', chemin: '/modules/catalog/0' });
    assert.match(message, /que le catalogue ne propose pas$/);
  });

  test('exigence d\'une capacité du noyau désactivée : notifications: false', () => {
    const r = verifier(reference, activer({ notifications: false }));
    // business-lifecycle requiert notifications, et le module s'en sert : deux anomalies, chacune une fois.
    assert.deepEqual(r.anomalies.map((a) => [a.code, a.fichier, a.chemin]), [
      ['capacite-non-activee', 'modules/reservations/notifications.json', '/notifications/reservation-validee'],
      ['dependance-de-capacite', 'app.json', '/modules/catalog/1'],
    ]);
  });

  test('sans catalogue : une capacité désactivée d\'un module du catalogue n\'est pas vérifiée', () => {
    const r = verifier(sansCatalogue, activer({ notifications: false }));
    assert.deepEqual(r.anomalies.map((a) => a.code), ['capacite-non-activee', 'catalogue-non-verifie']);
  });
});

describe('relecture des étapes 1 à 3', () => {
  const ECRAN_SALLES = 'modules/reservations/features/gerer-salles/screens/salle-list.json';
  const ajouterAuContenu = (p, composant) => res(p).features.get('gerer-salles').screens.get('salle-list').document.content.push(composant);

  test('capacité du catalogue utilisée par dependsOn mais non déclarée : le message de dependance-absente-du-manifeste nomme la capacité', () => {
    const message = attendre(verifier(reference, (p) => {
      p.app.modules.catalog = p.app.modules.catalog.filter((d) => d.name !== 'business-lifecycle');
      p.modules.delete('business-lifecycle');
    }), { code: 'dependance-absente-du-manifeste', fichier: MODULE, chemin: '/dependsOn/1/module' });
    assert.match(message, /^« business-lifecycle » n'est pas déclaré dans le manifeste du projet ; il vient de la capacité « Cycle de vie et approbations » \(business-lifecycle\), disponible au catalogue mais non activée : activez-la \(activerCapacite, capacité « business-lifecycle », version « \^2\.9 »\)$/);
  });

  test('conges sans integrations dans modules.catalog : une seule anomalie, qui nomme « Appels sortants »', () => {
    const r = verifier(charges.conges, (p) => {
      p.app.modules.catalog = p.app.modules.catalog.filter((d) => d.name !== 'integrations');
      p.modules.delete('integrations');
    });
    assert.equal(r.anomalies.length, 1, formaterAnomalies(r.anomalies));
    assert.equal(r.anomalies[0].code, 'dependance-absente-du-manifeste');
    assert.match(r.anomalies[0].message, /capacité « Appels sortants » \(integrations\).*activerCapacite, capacité « integrations », version « \^1\.1 »/);
  });

  test('module de contenu absent du manifeste : message inchangé', () => {
    const r = verifier(reference, (p) => {
      p.app.modules.catalog = p.app.modules.catalog.filter((d) => d.name !== 'rh-socle');
      p.modules.delete('rh-socle');
    });
    const a = r.anomalies.find((x) => x.code === 'dependance-absente-du-manifeste');
    assert.equal(a.message, '« rh-socle » n\'est pas déclaré dans le manifeste du projet');
  });

  test('fichier dans la charge utile d\'un événement : usage de files', () => {
    const r = verifier(reference, (p) => {
      p.app.activations = { files: false };
      res(p).domain.entities.Salle.attributes.photo = { type: 'string' };
      res(p).events.events.ReservationValidee.payload = { ...res(p).events.events.ReservationValidee.payload, piece: { type: 'file' } };
    });
    attendre(r, { code: 'capacite-non-activee', fichier: 'modules/reservations/events.json', chemin: '/events/ReservationValidee/payload/piece' });
  });

  test('fichier dans les entrées ou les sorties d\'une API : usage de files', () => {
    for (const sens of ['inputs', 'outputs']) {
      const r = verifier(reference, (p) => {
        p.app.activations = { files: false };
        res(p).domain.entities.Salle.attributes.photo = { type: 'string' };
        const api = res(p).features.get('valider-reservation').document.api[0];
        api[sens] = { ...api[sens], piece: { type: 'image' } };
      });
      attendre(r, { code: 'capacite-non-activee', fichier: 'modules/reservations/features/valider-reservation/feature.json', chemin: `/api/0/${sens}/piece` });
    }
  });

  test('graphique statique (sans measure) : pas un usage des agrégats', () => {
    const statique = { chart: { kind: 'bar', label: 'Démo', content: 'A | 1\nB | 2' } };
    const parDefaut = verifier(reference, (p) => ajouterAuContenu(p, statique));
    assert.equal(parDefaut.releve.capacites.some((c) => c.capacite === 'aggregates'), false);
    const r = verifier(reference, (p) => { p.app.activations = { aggregates: false }; ajouterAuContenu(p, statique); });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
  });

  test('graphique agrégé : un seul usage, au composant', () => {
    const contenu = reference.modules.get('reservations').features.get('gerer-salles').screens.get('salle-list').document.content;
    const r = verifier(reference, (p) => ajouterAuContenu(p, { chart: { kind: 'bar', label: 'Par type', entity: 'Salle', group: 'type', measure: 'count' } }));
    assert.deepEqual(r.releve.capacites.find((c) => c.capacite === 'aggregates').usages, [{ fichier: ECRAN_SALLES, chemin: `/content/${contenu.length}/chart` }]);
  });

  test('catalogue fourni, module déclaré introuvable : absent du relevé (l\'erreur suffit), jamais « sans le catalogue »', () => {
    const p = structuredClone(charges.conges);
    const charge = p.modules.get('planification');
    Object.assign(charge, { module: null, domain: null, valide: false, dossier: null, features: new Map() });
    const releve = releverCapacites(p);
    assert.equal(releve.capacites.some((c) => c.capacite === 'planification'), false);
    assert.doesNotMatch(formaterReleve(releve), /sans le catalogue/);
  });

  test('écran masqué par hide : ses usages ne comptent pas', () => {
    const r = verifier(reference, (p) => {
      p.app.activations = { aggregates: false };
      rh(p).features.get('agent-carriere').screens.get('agent-carriere').document.content.push({ kpi: { label: 'Agents', entity: 'Agent', measure: 'count' } });
    });
    assert.deepEqual(r.anomalies, [], formaterAnomalies(r.anomalies));
    assert.equal(r.releve.capacites.find((c) => c.capacite === 'aggregates').usages.length, 0);
  });

  test('fonctionnalité masquée par hide : ses usages ne comptent pas', () => {
    const r = verifier(reference, (p) => {
      p.app.customizations = { 'rh-socle': { hide: ['screens.agent-carriere', 'features.structures'] } };
      p.app.activations = { aggregates: false };
      rh(p).features.get('structures').screens.get('structure-list').document.content.push({ kpi: { label: 'Structures', entity: 'Structure', measure: 'count' } });
    });
    assert.deepEqual(r.anomalies.filter((a) => a.code === 'capacite-non-activee'), [], formaterAnomalies(r.anomalies));
  });

  test('module du catalogue homonyme d\'une capacité du noyau : refusé, et au relevé', () => {
    const r = verifier(reference, (p) => {
      const base = rh(p);
      p.modules.set('notifications', {
        ...base, nom: 'notifications', features: new Map(), roles: null, events: null, notifications: null, data: new Map(),
        domain: { entities: {} }, affiche: '../catalogue/notifications',
        fichiers: Object.fromEntries(Object.keys(base.fichiers).map((k) => [k, `../catalogue/notifications/${k}.json`])),
        module: { name: 'notifications', label: 'Notifications', version: '1.0.0', activation: { label: 'Notifications avancées', level: 'default' } },
      });
      p.app.modules.catalog.push({ name: 'notifications', version: '^1.0' });
    });
    attendre(r, { code: 'capacite-homonyme', fichier: 'app.json', chemin: '/modules/catalog/2' });
    assert.deepEqual(r.releve.capacites.filter((c) => c.capacite === 'notifications').map((c) => c.origine), ['noyau', 'catalogue']);
  });
});

describe('relecture : nom de propriété refusé (schéma)', () => {
  test('une clé du cœur dans activations : une seule erreur, sur la clé, qui la nomme', () => {
    const app = JSON.parse(readFileSync(join(racine, 'examples/gestion-salles/app.json'), 'utf8'));
    const { erreurs } = valider(ajvPartage(), 'app', { ...app, activations: { events: false } });
    assert.deepEqual(erreurs.map((e) => [e.instancePath, e.keyword]), [['/activations/events', 'enum']]);
    assert.match(erreurs[0].message, /^« events » : capacité du noyau attendue parmi notifications, aggregates, files, externalApi, settings, organization, documents, import, sequences et changes/);
  });

  test('un nom refusé n\'est pas écarté par une erreur plus profonde sous la même clé', () => {
    const { erreurs } = valider(ajvPartage(), 'domain', { entities: { 'mauvais nom': { label: 'X', attributes: {} } } });
    assert.ok(erreurs.some((e) => e.instancePath === '/entities/mauvais nom' && e.keyword === 'pattern'), JSON.stringify(erreurs));
    assert.equal(erreurs.some((e) => e.keyword === 'propertyNames'), false);
  });
});
