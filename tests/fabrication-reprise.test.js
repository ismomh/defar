// Famille de contrôles dérivés « reprise » (docs/conception-reprise.md, sections 12 et 17, étape 4) : chaque mutant
// imite une cible fautive (moteur de référence altéré, joué comme application, face à l'exécution de référence saine
// du même modèle, l'oracle) et doit faire échouer au moins un contrôle de la famille ; le moteur sain les passe tous.
// Les mutants sont ceux de la section 17, plus l'approbation d'une étape sur deux, reportée de l'étape 2 : un circuit
// en deux étapes dont la première est décidée après la reprise n'avance pas la version, et seule l'entrée d'historique
// dit que l'enregistrement a changé depuis. S'y ajoutent ceux de la relecture de l'étape 4 (_audit absent ou au nom du
// système, entrée de reprise au nom de l'auteur du circuit ou sans état ni lot, aucun circuit ouvert, portée d'un rôle
// écrivain ignorée), joués sans oracle quand le contrôle propre doit suffire, et un fichier refusé comme lot, qui
// passe. La section « Reprise de données » du bon est vérifiée à la fin.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles, FAMILLES } from '../src/fabrication/controles.js';
import { droitDeReprise, parcoursDeReprise } from '../src/fabrication/controles/reprise.js';
import { decrireReprise, repriseEnMarkdown, LIGNES_FIXES, HORS_CHAMP_REPRISE } from '../src/fabrication/bon-reprise.js';
import { fabriquer } from '../src/fabrication/chaine.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';
import { classeurDesDemandes, demandesDeBase, lignesDeBase } from '../scripts/fichiers-d-import-d-essai.mjs';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

async function charger(nom) {
  const projet = await chargerProjet(join(racine, 'examples', nom), { catalogue: CATALOGUE });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  return { modele, essai, ressources, implementations };
}
const epreuve = await charger('epreuve-reprise');
const DEMANDE = 'fournitures:Demande';

/**
 * Joue la famille sur le moteur de référence altéré (l'application), face au moteur sain du même modèle (l'oracle) :
 * `alterer(moteur)` est appelé après chaque réinitialisation ; `envelopper(traiter, moteur)` remplace le routeur ;
 * `oracle: false` la joue sans oracle (cible « reference »).
 */
async function controler({ projet = epreuve, modele = projet.modele, essai = projet.essai, ressources = projet.ressources, alterer = () => {}, envelopper = (t) => t, oracle = true } = {}) {
  const creer = () => creerMoteur(modele, { implementations: projet.implementations, essai, ressources });
  const moteur = creer();
  const reinitialiser = moteur.reinitialiser;
  moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); alterer(this); return r; };
  moteur.reinitialiser();
  const sain = creer();
  sain.reinitialiser();
  const traiter = envelopper(creerApi(moteur).traiter, moteur);
  return jouerControles({ modele, essai, ressources, transport: transportLocal({ traiter }), oracle: oracle ? transportLocal(creerApi(sain)) : null, familles: ['reprise'] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);
const echoue = (bilan, motif) => echecs(bilan).some((d) => motif.test(d));
const tue = (bilan, motif) => assert.ok(echoue(bilan, motif), `aucun échec ne répond à ${motif} :\n${echecs(bilan).join('\n')}`);

const routeDeReprise = (appel) => appel.chemin.startsWith('/api/imports/');
const application = (appel) => appel.methode === 'POST' && /^\/api\/imports\/.+\/runs\/[^/]+\/apply$/.test(appel.chemin);
/** Le temps d'un appel aux routes de reprise, `poser(moteur)` altère le moteur ; la fonction qu'elle rend le remet. */
const pendantLaReprise = (poser, garde = routeDeReprise) => (traiter, moteur) => (appel) => {
  if (!garde(appel)) return traiter(appel);
  const remettre = poser(moteur, appel);
  try { return traiter(appel); } finally { remettre?.(); }
};
/** Remplace une méthode du magasin le temps d'un appel. */
const remplacerDuMagasin = (moteur, nom, fabrique) => {
  const m = moteur.magasin;
  const avant = m[nom];
  m[nom] = fabrique(avant.bind(m));
  return () => { m[nom] = avant; };
};

/** Le jeu d'essai augmenté de scénarios d'une étape, chacun un fichier fabriqué ici : [{ nom, import, octets, mediaType, expect }]. */
function avecDesEtapes(etapes) {
  const ressources = new Map(epreuve.ressources);
  const essai = structuredClone(epreuve.essai);
  for (const x of etapes) {
    const resource = createHash('sha256').update(x.octets).digest('hex');
    ressources.set(resource, { octets: x.octets, mediaType: x.mediaType, extension: x.nom.split('.').pop(), essaiSeulement: true });
    essai.scenarios.push({
      id: `fournitures:${x.nom}`, label: x.nom, module: 'fournitures', covers: [`fournitures:imports.${x.import.split(':').pop()}`],
      steps: [{ as: 'zoe', import: x.import, file: { resource, name: x.nom, mediaType: x.mediaType }, ...(x.expect ? { expect: x.expect } : {}) }],
    });
  }
  return { essai, ressources };
}
const fichierDeVecteur = (nom) => readFileSync(join(racine, 'tests/vecteurs/fichiers', nom));

/** Le jeu d'essai augmenté d'un scénario qui reprend demandes-essai.xlsx, puis un fichier fabriqué ici. */
function avecUnFichier(nom, octets) {
  const resource = createHash('sha256').update(octets).digest('hex');
  const ressources = new Map(epreuve.ressources);
  ressources.set(resource, { octets, mediaType: XLSX, extension: 'xlsx', essaiSeulement: true });
  const essai = structuredClone(epreuve.essai);
  const premier = essai.scenarios.find((s) => s.id === 'fournitures:correction-du-fichier').steps[0];
  essai.scenarios.push({
    id: `fournitures:${nom}`, label: nom, covers: ['fournitures:imports.demandes'],
    steps: [
      { as: 'zoe', import: 'fournitures:demandes', file: premier.file, apply: true },
      { as: 'zoe', import: 'fournitures:demandes', file: { resource, name: `${nom}.xlsx`, mediaType: XLSX }, apply: true },
    ],
  });
  return { essai, ressources };
}

/** Le modèle augmenté d'un rôle de module qui cite la reprise des demandes sans les écrire, et d'un rôle applicatif qui l'unit à demandeur. */
function avecUnLanceur(modele) {
  const m = structuredClone(modele);
  m.moduleRoles['fournitures:lanceur'] = {
    label: 'Lanceur de reprise', scope: 'all', imports: ['fournitures:demandes'],
    entities: { [DEMANDE]: { access: 'read', create: false, update: false, delete: false, attributes: {}, filter: null } },
  };
  m.roles.lanceur = { label: 'Lanceur', includes: ['fournitures:lanceur', 'fournitures:demandeur'] };
  return m;
}

describe('famille « reprise »', () => {
  test('est enregistrée, après numerotation et avant validation, et le titre des transitions dit « hors reprise de données »', () => {
    assert.ok(FAMILLES.reprise);
    const noms = Object.keys(FAMILLES);
    assert.ok(noms.indexOf('numerotation') < noms.indexOf('reprise') && noms.indexOf('reprise') < noms.indexOf('validation'));
    assert.match(FAMILLES.transitions, /hors reprise de données/);
  });

  test('droits relus du modèle : rubrique, rôle écrivain, membre non saisi', () => {
    const { modele } = epreuve;
    assert.deepEqual(droitDeReprise(modele, ['fournitures:repreneur'], 'fournitures:demandes'), { cite: true, permise: true, refus: null, membre: null });
    assert.equal(droitDeReprise(modele, ['fournitures:demandeur'], 'fournitures:demandes').refus, 'forbidden');
    const altere = structuredClone(modele);
    altere.moduleRoles['fournitures:repreneur'].entities[DEMANDE].attributes = { ...altere.moduleRoles['fournitures:repreneur'].entities[DEMANDE].attributes, objet: 'read' };
    assert.deepEqual(droitDeReprise(altere, ['fournitures:repreneur'], 'fournitures:demandes'), { cite: true, permise: false, refus: 'attribute-not-writable', membre: 'objet' });
    // Un rôle écrivain restreint par sa portée, par for ou par un filter ne vaut pas pour la reprise.
    for (const [quoi, alterer] of [
      ['portée structure', (def) => { def.scope = 'structure'; }],
      ['for', (def) => { def.for = { structure: 'SITE-NORD', includeDescendants: false }; }],
      ['filter', (def) => { def.entities[DEMANDE].filter = { '==': [{ var: 'urgent' }, true] }; }],
    ]) {
      const m = structuredClone(modele);
      alterer(m.moduleRoles['fournitures:repreneur']);
      assert.deepEqual(droitDeReprise(m, ['fournitures:repreneur'], 'fournitures:demandes'), { cite: true, permise: false, refus: 'forbidden', membre: null }, quoi);
    }
    // Un rôle qui cite la reprise sans écrire l'entité, avec un rôle écrivain de portée structure : refusé. Le modèle
    // reste valide (reprise-role-restreint ne porte que sur le rôle qui cite la reprise).
    const lanceur = avecUnLanceur(modele);
    assert.deepEqual(droitDeReprise(lanceur, ['fournitures:lanceur', 'fournitures:demandeur'], 'fournitures:demandes'), { cite: true, permise: false, refus: 'forbidden', membre: null });
    // Les parcours suivent les scénarios, fenêtre fermée exclue, doublons fondus.
    const parcours = parcoursDeReprise(modele, epreuve.essai);
    assert.ok(parcours.some((p) => p.etapes.map((x) => x.fichier.name).join(' > ') === 'structures.xlsx > agents.xlsx'));
    assert.ok(parcours.some((p) => p.etapes.map((x) => x.fichier.name).join(' > ') === 'demandes-essai.xlsx > demandes-corrige.xlsx'));
    assert.ok(!parcours.some((p) => p.scenario === 'fournitures:fenetre-fermee'));
  });

  test('passe sur le moteur de référence sain (epreuve-reprise), chaque règle de la section 12 couverte', async () => {
    const bilan = await controler();
    assert.ok(bilan.total > 300, `${bilan.total} contrôles`);
    assert.deepEqual(echecs(bilan), []);
    const descriptions = bilan.controles.map((c) => c.description).join('\n');
    for (const motif of [
      /leo : le contrôle à blanc de « fournitures:demandes » est refusé \(403 forbidden\)/,
      /zoe : le contrôle à blanc de « fournitures:demandes » passe les droits et la fenêtre/,
      /zoe : fenêtre fermée, le contrôle à blanc de « fournitures:categories » est refusé \(409 import-closed\)/,
      /fenêtre fermée, le journal des lots de .* reste lisible/,
      /sans reprise permise : l'OpenAPI ne décrit ni chemin/,
      /porte la marque _import/,
      /le contrôle à blanc n'écrit rien/,
      /agents\.xlsx : un lot contrôlé avec 2 refus ne s'applique pas \(409 import-has-rejections\)/,
      /un autre fichier que celui du contrôle est refusé \(409 import-file-changed\)/,
      /l'application n'a aucun effet/,
      /un lot déjà appliqué ne s'applique pas deux fois/,
      /_audit n'est pas falsifié/,
      /l'historique s'ouvre par une entrée created de source import/,
      /l'état écrit sans transition est un état admis/,
      /l'auteur déclaré du circuit \(demandeur\) n'est pas parmi les approbateurs attendus/,
      /au second passage, le contrôle à blanc ne trouve rien à créer ni à modifier/,
      /le même fichier repris de nouveau refuse la ligne \(modifie-depuis\)/,
      /après les seuls contrôles à blanc .* \(aucun compteur avancé\), l'attribution suivante rend « DF-2027-0001 »/,
      /après le parcours de .*, l'attribution suivante rend « DF-2027-0008 »/,
      /rend 422 import-rejected et n'écrit rien/,
      /valeurs, lignes et approbateurs attendus égaux à ceux de l'exécution de référence/,
    ]) assert.match(descriptions, motif);
  });

  test('ne joue rien pour un projet sans reprise', async () => {
    const salles = await charger('gestion-salles');
    const bilan = await controler({ projet: salles });
    assert.equal(bilan.total, 0);
  });

  test('mutant « émet l\'événement de création » : la reprise appliquée publie un événement', async () => {
    const bilan = await controler({
      envelopper: (traiter, moteur) => (appel) => {
        const r = traiter(appel);
        if (application(appel) && r.status === 200) {
          for (const l of moteur.magasin.tous('_import_lines').filter((x) => x.run === r.corps.id && x.outcome === 'created')) {
            moteur.magasin.inserer('_events', { id: moteur.magasin.nouvelIdentifiant(), event: 'fournitures:creee', version: 1, entity: l.entity, record: l.record, payload: {}, at: moteur.instant() });
          }
        }
        return r;
      },
    });
    tue(bilan, /l'application n'a aucun effet/);
  });

  test('mutant « applique un lot avec refus » : la garde import-has-rejections manque', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur, appel) => {
        const id = /\/runs\/([^/]+)\/apply$/.exec(appel.chemin)[1];
        const lot = moteur.magasin.lire('_imports', id);
        if (lot?.counts?.rejected) moteur.magasin.remplacer('_imports', { ...lot, counts: { ...lot.counts, rejected: 0 } });
        return null;
      }, application),
    });
    tue(bilan, /ne s'applique pas \(409 import-has-rejections\)/);
  });

  test('mutant « garde les lignes valides d\'un lot refusé » : l\'application refusée n\'annule rien', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'transaction', () => function (fn) {
        if (this.journal) return fn();
        this.journal = [];
        try { return fn(); } finally { this.journal = null; }
      }), application),
    });
    tue(bilan, /rend 422 import-rejected et n'écrit rien/);
  });

  test('mutant « ignore la fenêtre » : importClosed n\'est pas entendu', async () => {
    const bilan = await controler({ alterer: (moteur) => { moteur.repriseFermee = false; } });
    tue(bilan, /fenêtre fermée, le contrôle à blanc de .* est refusé \(409 import-closed\)/);
    tue(bilan, /fenêtre fermée, GET \/api\/imports le dit/);
  });

  test('mutant « n\'avance pas le compteur » : les références reprises ne portent pas le compteur', async () => {
    const bilan = await controler({ envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'porterCompteur', () => () => {})) });
    tue(bilan, /après le parcours de .*, l'attribution suivante rend « DF-2027-0008 »/);
  });

  test('mutant « réécrit _audit avec une date d\'origine » : la création reprise est datée de l\'ancien outil', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur) => {
        const auditer = moteur.auditer;
        moteur.auditer = function (enr, session, creation) {
          auditer.call(this, enr, session, creation);
          if (creation && enr.dateOrigine) enr._audit.createdAt = `${enr.dateOrigine}T08:00:00Z`;
        };
        return () => { moteur.auditer = auditer; };
      }),
    });
    tue(bilan, /_audit n'est pas falsifié, créé par l'opérateur à l'instant de la reprise/);
  });

  test('mutant « change l\'état d\'un existant » : le fichier qui refuse une demande validée la met à jour', async () => {
    const demandes = demandesDeBase();
    demandes[0][9] = 'Refusée';
    demandes[0][10] = 'Hors budget';
    const { essai, ressources } = avecUnFichier('demandes-etat', classeurDesDemandes(demandes, lignesDeBase()));
    // Sain : la ligne est refusée (etat-modifie), le lot ne s'applique pas.
    assert.deepEqual(echecs(await controler({ essai, ressources })), []);
    const bilan = await controler({
      essai, ressources,
      envelopper: pendantLaReprise((moteur) => {
        if (!moteur.magasin.tous(DEMANDE).length) return null;
        const avant = moteur.workflowsDe;
        moteur.workflowsDe = new Map([...avant].map(([ref, ws]) => [ref, ref === DEMANDE ? ws.map((w) => ({ ...w, stateField: '_aucun' })) : ws]));
        return () => { moteur.workflowsDe = avant; };
      }),
    });
    tue(bilan, /demandes-etat\.xlsx, contrôle à blanc : même réponse et même compte rendu que l'exécution de référence/);
  });

  test('mutant « ouvre un circuit sans auteur » : la cheffe reprise comme demandeuse approuve sa propre demande', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'inserer', (inserer) => (nom, x) => inserer(nom, nom === '_approvals' ? { ...x, openedBy: null } : x))),
    });
    tue(bilan, /demandes-erreurs\.xlsx, contrôle à blanc : même réponse et même compte rendu que l'exécution de référence/);
  });

  test('mutant « rend un autre code sur une ligne » : doublon devient unique', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'inserer', (inserer) => (nom, x) => inserer(nom, nom === '_import_lines'
        ? { ...x, errors: x.errors.map((e) => (e.code === 'doublon' ? { ...e, code: 'unique' } : e)) } : x))),
    });
    tue(bilan, /demandes-erreurs\.xlsx, contrôle à blanc : même réponse et même compte rendu que l'exécution de référence/);
  });

  test('mutant « arrondit un flottant » : le montant repris perd ses décimales', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'inserer', (inserer) => (nom, x) => {
        if (nom === DEMANDE && typeof x.montant === 'number') x.montant = Math.round(x.montant);
        return inserer(nom, x);
      })),
    });
    tue(bilan, /valeurs, lignes et approbateurs attendus égaux à ceux de l'exécution de référence/);
  });

  test('mutant « met à jour un enregistrement modifié depuis la reprise » : la garde lit la version du moment', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'tous', (tous) => (nom) => (nom !== '_import_lines' ? tous(nom) : tous(nom).map((l) => {
        const enr = l.record ? moteur.magasin.lire(l.entity, l.record) : null;
        if (!enr || l.version === null) return l;
        return { ...l, version: enr._version, history: tous('_history').filter((h) => h.record === l.record).length };
      })))),
    });
    tue(bilan, /ne se corrige plus par le fichier \(modifie-depuis\)/);
    tue(bilan, /le même fichier repris de nouveau refuse la ligne \(modifie-depuis\)/);
  });

  test('mutant « approbation d\'une étape sur deux » : la garde ne lit que la version, pas l\'historique', async () => {
    // Circuit en deux étapes ; un fichier qui corrige la demande en attente (R-103), dont la première étape est
    // décidée après la reprise sans que la version change.
    const modele = structuredClone(epreuve.modele);
    const visa = modele.workflows.find((w) => w.entity === DEMANDE).approvals.visa;
    visa.steps.push({ name: 'second', label: 'Second visa', approver: { role: 'fournitures:chef' } });
    const demandes = demandesDeBase();
    demandes[2][2] = 'Classeurs à levier, dos large';
    const { essai, ressources } = avecUnFichier('demandes-attente', classeurDesDemandes(demandes, lignesDeBase()));
    const sain = await controler({ modele, essai, ressources });
    assert.deepEqual(echecs(sain), []);
    assert.match(sain.controles.map((c) => c.description).join('\n'), /demandes-attente\.xlsx après demandes-essai\.xlsx : la ligne 4, reprise puis valider par hugo/);
    const bilan = await controler({
      modele, essai, ressources,
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'tous', (tous) => (nom) => (nom === '_history' ? tous(nom).filter((h) => h.kind !== 'step') : tous(nom)))),
    });
    tue(bilan, /demandes-attente\.xlsx après demandes-essai\.xlsx : la ligne 4, reprise puis valider par hugo dans l'application, ne se corrige plus par le fichier \(modifie-depuis\)/);
  });

  test('mutant « rattache l\'enregistrement repris à la structure de l\'opérateur » : le demandeur devient l\'agent de l\'opérateur', async () => {
    const bilan = await controler({
      envelopper: pendantLaReprise((moteur, appel) => {
        const u = moteur.annuaire.get(appel.identifiant) ?? [...moteur.annuaire.values()].find((x) => x.id === appel.identifiant);
        const login = u?.login ?? appel.identifiant;
        const agent = moteur.magasin.tous('rh-socle:Agent').find((a) => a.matricule === login);
        return remplacerDuMagasin(moteur, 'inserer', (inserer) => (nom, x) => inserer(nom, nom === DEMANDE && agent ? { ...x, demandeur: agent.id } : x));
      }),
    });
    tue(bilan, /valeurs, lignes et approbateurs attendus égaux à ceux de l'exécution de référence/);
  });

  test('un fichier refusé comme lot (encodage, pas un classeur) que l\'étape attend : issue admise, rien n\'est écrit', async () => {
    const etapes = [
      { nom: 'categories-mal-encodees.csv', import: 'fournitures:categories', octets: fichierDeVecteur('import-1252-octet-non-defini.csv'), mediaType: 'text/csv', expect: { refused: 'encodage' } },
      { nom: 'demandes-pas-un-classeur.xlsx', import: 'fournitures:demandes', octets: fichierDeVecteur('import-pas-un-classeur.xlsx'), mediaType: XLSX, expect: { refused: 'fichier-illisible' } },
    ];
    const { essai, ressources } = avecDesEtapes(etapes);
    const sain = await controler({ essai, ressources });
    assert.deepEqual(echecs(sain), []);
    const descriptions = sain.controles.map((c) => c.description).join('\n');
    assert.match(descriptions, /categories-mal-encodees\.csv : le fichier est refusé comme lot \(422 encodage\), rien n'est écrit/);
    assert.match(descriptions, /demandes-pas-un-classeur\.xlsx : le fichier est refusé comme lot \(422 fichier-illisible\), rien n'est écrit/);
    assert.match(descriptions, /categories-mal-encodees\.csv, contrôle à blanc : même réponse et même compte rendu que l'exécution de référence/);
    assert.doesNotMatch(descriptions, /categories-mal-encodees\.csv : le contrôle à blanc rend le lot contrôlé/);
    // Une étape qui attend un autre code, ou aucun refus : la famille le note en échec.
    const autre = avecDesEtapes([{ ...etapes[0], expect: { refused: 'colonne-absente' } }]);
    tue(await controler({ ...autre, oracle: false }), /categories-mal-encodees\.csv : le fichier est refusé comme lot \(422 colonne-absente\)/);
    const aucun = avecDesEtapes([{ ...etapes[0], expect: undefined }]);
    tue(await controler({ ...aucun, oracle: false }), /categories-mal-encodees\.csv : le fichier est refusé comme lot \(422 encodage\)/);
  });

  test('mutant « ne sert pas _audit sur un enregistrement repris » : la fiche d\'une entité auditée doit le porter', async () => {
    const bilan = await controler({
      oracle: false,
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.methode !== 'GET' || !appel.chemin.startsWith('/api/data/') || r.status !== 200 || !r.corps?._import) return r;
        const { _audit: _a, ...reste } = r.corps;
        return { ...r, corps: reste };
      },
    });
    tue(bilan, /\(créée\) : _audit n'est pas falsifié, créé par l'opérateur à l'instant de la reprise/);
    tue(bilan, /\(modifiée\) : _audit dit la modification par l'opérateur à l'instant de la reprise/);
  });

  test('mutant « modification reprise auditée au nom du système » : updatedBy n\'est pas l\'opérateur', async () => {
    const bilan = await controler({
      oracle: false,
      envelopper: pendantLaReprise((moteur) => {
        const auditer = moteur.auditer;
        moteur.auditer = function (enr, session, creation) { auditer.call(this, enr, creation ? session : { systeme: true }, creation); };
        return () => { moteur.auditer = auditer; };
      }, application),
    });
    tue(bilan, /\(modifiée\) : _audit dit la modification par l'opérateur à l'instant de la reprise/);
  });

  test('mutant « entrée de reprise au nom de l\'auteur du circuit » : by est le demandeur, non l\'opérateur', async () => {
    const envelopper = pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'inserer', (inserer) => (nom, x) => {
      if (nom !== '_history' || x.source !== 'import' || x.entity !== DEMANDE) return inserer(nom, x);
      const login = moteur.loginDe(moteur.magasin.lire(DEMANDE, x.record)?.demandeur);
      return inserer(nom, { ...x, by: { login, label: moteur.nomDe(login) } });
    }), application);
    tue(await controler({ envelopper, oracle: false }), /l'historique s'ouvre par une entrée created de source import, au nom de l'opérateur/);
    tue(await controler({ envelopper }), /l'entrée d'historique de la reprise est celle de l'exécution de référence/);
  });

  test('mutant « entrée de reprise sans état ni lot » : to et run manquent', async () => {
    const bilan = await controler({
      oracle: false,
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'inserer', (inserer) => (nom, x) => inserer(nom, nom === '_history' && x.source === 'import' ? { ...x, to: null, toLabel: null, run: null } : x)), application),
    });
    tue(bilan, /l'historique s'ouvre par une entrée created de source import, au nom de l'opérateur, du lot, avec l'état écrit/);
  });

  test('circuit ouvert à la reprise : une demande en attente d\'une cheffe approbatrice ne l\'attend pas d\'elle', async () => {
    // R-106, en attente, demandée par Inès (N005), cheffe adjointe du site Nord : approbatrice avec Hugo.
    const demandes = [...demandesDeBase(), ['R-106', null, 'Stylos à bille', '21/12/2026', '20/02/2027', 'N005', 'BUR', 18, 'Non', 'En attente', null, null]];
    const { essai, ressources } = avecUnFichier('demandes-ines', classeurDesDemandes(demandes, lignesDeBase()));
    const motif = /demandes-ines\.xlsx, ligne 6 \(créée\) : un circuit est ouvert \(openCircuits\), et l'auteur déclaré du circuit \(demandeur\) n'est pas parmi les approbateurs attendus/;
    const sain = await controler({ essai, ressources });
    assert.deepEqual(echecs(sain), []);
    assert.match(sain.controles.map((c) => c.description).join('\n'), motif);
    // Sans auteur écarté : Inès s'attend elle-même ; le contrôle dédié le voit, sans oracle.
    const sansAuteur = await controler({
      essai, ressources, oracle: false,
      envelopper: pendantLaReprise((moteur) => remplacerDuMagasin(moteur, 'inserer', (inserer) => (nom, x) => inserer(nom, nom === '_approvals' ? { ...x, openedBy: null } : x))),
    });
    tue(sansAuteur, motif);
  });

  test('mutant « n\'ouvre aucun circuit » : sans oracle, la demande reprise en attente n\'attend personne', async () => {
    const bilan = await controler({
      oracle: false,
      envelopper: (traiter, moteur) => (appel) => {
        const r = traiter(appel);
        if (application(appel) && r.status === 200) {
          const repris = new Set(moteur.magasin.tous('_import_lines').filter((l) => l.run === r.corps.id && l.outcome === 'created').map((l) => l.record));
          for (const x of moteur.magasin.tous('_approvals').filter((y) => repris.has(y.record))) moteur.magasin.retirer('_approvals', x.id);
        }
        return r;
      },
    });
    tue(bilan, /demandes-essai\.xlsx, ligne 4 \(créée\) : un circuit est ouvert \(openCircuits\)/);
  });

  test('mutant « reprise à qui tient l\'écriture d\'un rôle de portée structure » : la restriction est ignorée', async () => {
    const modele = avecUnLanceur(epreuve.modele);
    const essai = structuredClone(epreuve.essai);
    essai.personas.paul = { label: 'Paul Exemple, agent de l\'antenne B, lanceur de reprise', login: 'N006', roles: ['lanceur'] };
    const sain = await controler({ modele, essai });
    assert.deepEqual(echecs(sain), []);
    const motif = /paul : le contrôle à blanc de « fournitures:demandes » est refusé \(403 forbidden\)/;
    assert.match(sain.controles.map((c) => c.description).join('\n'), motif);
    const bilan = await controler({
      modele, essai,
      envelopper: pendantLaReprise((moteur) => {
        const def = moteur.modele.moduleRoles['fournitures:demandeur'];
        const avant = def.scope;
        def.scope = 'all';
        return () => { def.scope = avant; };
      }),
    });
    tue(bilan, motif);
  });

  test('mutant « décrit les routes de reprise dans l\'OpenAPI d\'un persona sans reprise »', async () => {
    const bilan = await controler({
      envelopper: (traiter) => (appel) => {
        const r = traiter(appel);
        if (appel.chemin !== '/api/openapi.json' || r.status !== 200 || r.corps.paths['/api/imports']) return r;
        return { ...r, corps: { ...r.corps, paths: { ...r.corps.paths, '/api/imports': { get: { summary: 'Reprises permises' } } } } };
      },
    });
    tue(bilan, /sans reprise permise : l'OpenAPI ne décrit ni chemin \/api\/imports… ni schéma de reprise/);
  });
});

describe('bon de livraison : reprise de données', () => {
  test('rien pour un projet sans reprise', async () => {
    const salles = await charger('gestion-salles');
    assert.equal(decrireReprise({ modele: salles.modele, essai: salles.essai }), null);
  });

  test('section, réserves, lignes fixes et hors du champ de epreuve-reprise', () => {
    const d = decrireReprise({ modele: epreuve.modele, essai: epreuve.essai });
    assert.equal(d.section.reprises.length, 4);
    const demandes = d.section.reprises.find((x) => x.id === 'fournitures:demandes');
    assert.equal(demandes.entite, 'Demande de fournitures');
    assert.match(demandes.source, /xlsx, feuille « Demandes »/);
    assert.ok(demandes.correspondance.includes('La colonne « Date de la demande » donne « Date de la demande d\'origine », au format JJ/MM/AAAA'));
    assert.ok(demandes.roles.some((r) => /repreneur/i.test(r)));
    assert.ok(demandes.scenarios.length >= 5);
    assert.ok(demandes.fichiers.includes('demandes-corrige.xlsx'));
    assert.deepEqual(d.section.lignesFixes, LIGNES_FIXES);
    assert.deepEqual(d.horsChamp, [HORS_CHAMP_REPRISE]);
    const reserves = d.reserves.join('\n');
    assert.match(reserves, /`notInPast` n'est pas contrôlé sur « Date du besoin » pendant la reprise « Demandes de l'ancien registre »/);
    assert.match(reserves, /la règle « Montant estimé plafonné » \(`montantPlafonne`\) n'est pas appliquée pendant la reprise « Demandes de l'ancien registre »/);
    assert.match(reserves, /s'écrivent sans transition : aucune action, aucun événement, aucune notification\./);
    assert.match(reserves, /un fichier corrigé modifie les enregistrements que la reprise a écrits et que rien n'a touchés depuis, même clos/);
    // Chaque reprise de l'épreuve est jouée par un scénario : pas de réserve « jouée par aucun scénario ».
    assert.doesNotMatch(reserves, /aucun scénario/);
    const md = repriseEnMarkdown(d.section).join('\n');
    assert.match(md, /^## Reprise de données/m);
    assert.match(md, /Les enregistrements repris n'émettent aucun événement/);
  });

  test('une reprise jouée par aucun scénario est une réserve', () => {
    const essai = structuredClone(epreuve.essai);
    essai.scenarios = essai.scenarios.filter((s) => !(s.steps ?? []).some((x) => x.import === 'fournitures:categories'));
    const d = decrireReprise({ modele: epreuve.modele, essai });
    assert.ok(d.reserves.some((r) => /« Catégories de l'ancien registre » n'est jouée par aucun scénario/.test(r)), d.reserves.join('\n'));
  });

  test('l\'avertissement reprise-sans-droit devient une réserve de la section', () => {
    const avertissement = { code: 'reprise-sans-droit', fichier: 'modules/fournitures/imports.json', chemin: '/imports/categories', message: 'aucun rôle ne lance la reprise « Catégories de l\'ancien registre »' };
    const d = decrireReprise({ modele: epreuve.modele, essai: epreuve.essai, avertissements: [avertissement, { code: 'autre', fichier: 'x', chemin: '', message: 'y' }] });
    const reserves = d.reserves.filter((r) => r.startsWith('Reprise de données (avertissement'));
    assert.deepEqual(reserves, [`Reprise de données (avertissement reprise-sans-droit) — modules/fournitures/imports.json /imports/categories : ${avertissement.message}`]);
  });

  test('une fabrication redit reprise-sans-fichier-d-essai par la seule réserve de la section', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-reprise-bon-'));
    try {
      cpSync(join(racine, 'examples/epreuve-reprise'), dossier, { recursive: true });
      // Sans les scénarios qui jouent la reprise des catégories.
      const chemin = join(dossier, 'modules/fournitures/features/reprendre/scenarios.json');
      const fichier = JSON.parse(readFileSync(chemin, 'utf8'));
      const categories = (x) => x.import === 'categories' || x.import === 'fournitures:categories';
      fichier.scenarios = fichier.scenarios.filter((s) => !s.steps.some(categories));
      writeFileSync(chemin, `${JSON.stringify(fichier, null, 2)}\n`);
      const bon = await fabriquer({ dossierProjet: dossier, catalogue: CATALOGUE, cible: 'reference', jusquA: 1 });
      assert.deepEqual(bon.rangs.slice(0, 2).map((r) => r.statut), ['réussi', 'réussi']);
      assert.ok(bon.reprise, 'section de la reprise');
      const reserves = bon.reserves.join('\n');
      assert.doesNotMatch(reserves, /Avertissement du validateur \(reprise-sans-fichier-d-essai\)/);
      assert.doesNotMatch(reserves, /Avertissement du validateur \(reprise-sans-droit\)/);
      assert.equal(bon.reserves.filter((r) => /n'est jouée par aucun scénario/.test(r)).length, 1, reserves);
      assert.match(reserves, /« Catégories de l'ancien registre » n'est jouée par aucun scénario/);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });

  test('le bon d\'une fabrication porte la section, en Markdown aussi, et sa ligne hors du champ', async () => {
    const bon = await fabriquer({ dossierProjet: join(racine, 'examples/epreuve-reprise'), catalogue: CATALOGUE, cible: 'reference', jusquA: 1 });
    assert.ok(bon.reprise);
    assert.ok(bon.horsChamp.includes(HORS_CHAMP_REPRISE));
    const md = bonEnMarkdown(bon);
    assert.match(md, /## Reprise de données/);
    assert.match(md, /Demandes de l'ancien registre/);
  });
});
