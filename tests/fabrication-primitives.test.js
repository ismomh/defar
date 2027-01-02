// Fabrication et primitives d'exécution (docs/conception-primitives.md, section 13 et étape 5) :
// familles de contrôles dérivés « minuteurs » et « appels », tentatives comparées à l'oracle, chacune
// vérifiée par mutation du moteur qui joue l'application ; capacités et refus de démarrer au rang 2 ;
// section « Services et traitements planifiés », réserves et hors du champ du bon.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { demarrer } from '../src/execution/demarrage.js';
import * as faits from '../src/execution/evenements.js';
import { prochaineEcheance } from '../src/execution/minuteurs.js';
import { jouerControles, rapportControles } from '../src/fabrication/controles.js';
import { fabriquer, RANGS } from '../src/fabrication/chaine.js';
import { cibleDeReference } from '../src/fabrication/cibles.js';
import { bonEnMarkdown } from '../src/fabrication/bon.js';
import { decrirePrimitives, minuteurEnPhrase, variablesDuService } from '../src/fabrication/bon-primitives.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const PROJET = join(racine, 'examples/epreuve-primitives');
const CATALOGUE = join(racine, 'examples/catalogue');
const APPEL = 'fournitures:passer-commande (fournitures:fournisseur passerCommande)';
const CLASSEMENT = 'fournitures:demander-fournitures/classement';
const RAPPEL = 'fournitures:commander-fournitures/rappel';
const URL_FOURNISSEUR = 'DEFAR_SERVICE__FOURNITURES__FOURNISSEUR__URL';

let temporaire;
before(() => { temporaire = mkdtempSync(join(tmpdir(), 'defar-test-fabrication-primitives-')); });
after(() => { rmSync(temporaire, { recursive: true, force: true }); });

let prepare = null;
async function preparer() {
  if (!prepare) {
    const projet = await chargerProjet(PROJET, { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    prepare = { modele, essai, implementations };
  }
  return prepare;
}

/**
 * Joue les contrôles du VRAI modèle contre le moteur de référence altéré par `alterer(moteur)` (appelé
 * après chaque réinitialisation, qui remplace le magasin). Avec oracle : un second moteur, intact.
 */
async function controler(familles, alterer = () => {}, { avecOracle = false } = {}) {
  const { modele, essai, implementations } = await preparer();
  const demarrerMoteur = (fausser) => {
    const moteur = creerMoteur(modele, { implementations, essai });
    const reinitialiser = moteur.reinitialiser;
    moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); fausser(this); return r; };
    moteur.reinitialiser();
    return transportLocal(creerApi(moteur));
  };
  return jouerControles({ modele, essai, transport: demarrerMoteur(alterer), oracle: avecOracle ? demarrerMoteur(() => {}) : null, familles });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok).map((c) => c.description);

/** Remplace l'écriture d'une ligne d'une table du magasin par une écriture faussée. */
function fausserEcriture(moteur, table, fausser, methode = 'remplacer') {
  const magasin = moteur.magasin;
  const ecrire = magasin[methode].bind(magasin);
  magasin[methode] = (t, ligne) => ecrire(t, t === table ? fausser(ligne, magasin.lire(t, ligne.id)) : ligne);
}

describe('contrôles dérivés des primitives', () => {
  test('l\'application d\'épreuve conforme passe les familles minuteurs, appels et reference (tentatives comparées)', async () => {
    const bilan = await controler(['minuteurs', 'appels', 'reference'], () => {}, { avecOracle: true });
    assert.equal(bilan.ok, true, rapportControles(bilan));
    assert.deepEqual(bilan.familles.minuteurs, { total: 20, reussis: 20 });
    assert.deepEqual(bilan.familles.appels, { total: 18, reussis: 18 });
    const descriptions = bilan.controles.map((c) => c.description);
    for (const attendu of [
      // Fuseau de l'application : Europe/Paris, UTC+1 en janvier (une cible qui compterait en UTC est vue).
      `${CLASSEMENT} : la prochaine échéance est 2027-01-05T01:00:00.000Z`,
      `${RAPPEL} : la prochaine échéance est 2027-01-11T07:00:00.000Z`,
      `${CLASSEMENT} : après la fusion, la dernière échéance traitée est 2027-01-08T01:00:00.000Z`,
      `${RAPPEL} : les échéances fusionnées ne sont pas rattrapées ensuite (même instant à nouveau)`,
      `${APPEL} : « fournitures:CommandeEchouee » (onFailure) porte les valeurs de with de même nom (article, quantite)`,
      `${CLASSEMENT} : la même échéance n'est pas exécutée deux fois (même instant à nouveau)`,
      `${APPEL} : la clé d'idempotence est « <identifiant de l'événement>:<identifiant de l'abonnement> »`,
      `${APPEL} : la seconde tentative part 1 min exactement après la première, même clé, succeeded`,
      `${APPEL} : 503 répété, chaque reprise part après son délai (1 min, 5 min, 15 min, 1 h, 4 h), toujours la même clé ; la tentative 6 est failed`,
      `${APPEL} : « fournitures:CommandeConfirmee » (onSuccess) est émis une seule fois`,
      `${APPEL} : « fournitures:CommandeEchouee » (onFailure) est émis une seule fois`,
      'awa : « commander » (émet fournitures:DemandeCommandee) lui est refusée et ne met aucun appel en file',
      'fatou : la validation à blanc de « commander » (émet fournitures:DemandeCommandee) répond et ne met aucun appel en file',
      'scénario fournitures:commande-echec-definitif : mêmes tentatives d\'appel que l\'exécution de référence',
    ]) assert.ok(descriptions.includes(attendu), attendu);
  });

  test('les applications sans primitive n\'ont ni contrôle de minuteur ni contrôle d\'appel', async () => {
    const projet = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    const bilan = await jouerControles({ modele, essai, transport: transportLocal(creerApi(moteur)), familles: ['minuteurs', 'appels'] });
    assert.equal(bilan.total, 0);
  });

  test('mutation : un minuteur exécuté deux fois pour la même échéance (dernière échéance non avancée) est pris en défaut', async () => {
    const bilan = await controler(['minuteurs'], (m) => fausserEcriture(m, '_timers', (ligne, avant) => (avant && ligne.runs > avant.runs ? { ...ligne, last: avant.last } : ligne)));
    const ko = echecs(bilan);
    assert.ok(ko.includes(`${CLASSEMENT} : la même échéance n'est pas exécutée deux fois (même instant à nouveau)`), rapportControles(bilan));
    assert.ok(ko.includes(`${RAPPEL} : la même échéance n'est pas exécutée deux fois (même instant à nouveau)`));
    assert.ok(!ko.some((d) => /une seconde (avant|après) l'échéance/.test(d)), 'seule la double exécution est relevée');
  });

  test('mutation : un minuteur exécuté à l\'initialisation est pris en défaut', async () => {
    const bilan = await controler(['minuteurs'], (m) => {
      for (const t of m.modele.timers) {
        const ligne = m.magasin.lire('_timers', t.id);
        m.magasin.remplacer('_timers', { ...ligne, last: new Date(Date.parse(ligne.last) - 7 * 86_400_000).toISOString() });
      }
      m.passage();
    });
    assert.ok(echecs(bilan).some((d) => d.startsWith(`${CLASSEMENT} : rien n'est exécuté à l'initialisation`)), rapportControles(bilan));
  });

  test('mutation : une seule échéance rattrapée par passage, au lieu de la fusion, est prise en défaut', async () => {
    // La cible avance la dernière échéance traitée d'une période à chaque exécution, au lieu de la porter
    // à l'échéance due : trois échéances manquées donnent trois exécutions sur trois passages.
    const uneParPassage = (m) => fausserEcriture(m, '_timers', (ligne, avant) => {
      if (!avant || ligne.runs <= avant.runs) return ligne;
      const t = m.modele.timers.find((x) => x.id === ligne.id);
      return { ...ligne, last: new Date(prochaineEcheance(t.schedule, Date.parse(avant.last), m.fuseau)).toISOString() };
    });
    const bilan = await controler(['minuteurs'], uneParPassage);
    const ko = echecs(bilan);
    for (const t of [CLASSEMENT, RAPPEL]) {
      assert.ok(ko.some((d) => d.startsWith(`${t} : après la fusion, la dernière échéance traitée est`)), rapportControles(bilan));
      assert.ok(ko.includes(`${t} : les échéances fusionnées ne sont pas rattrapées ensuite (même instant à nouveau)`), rapportControles(bilan));
    }
    assert.ok(!ko.some((d) => /une seconde (avant|après) l'échéance|deux fois/.test(d)), 'une seule échéance manquée reste juste');
  });

  test('mutation : une charge utile de onFailure qui ne reprend pas les valeurs de with est prise en défaut', async () => {
    const vider = (m) => fausserEcriture(m, '_events', (ligne) => (ligne.event === 'fournitures:CommandeEchouee'
      ? { ...ligne, payload: Object.fromEntries(Object.keys(ligne.payload ?? {}).map((k) => [k, null])) } : ligne), 'inserer');
    const bilan = await controler(['appels'], vider);
    const ko = echecs(bilan);
    assert.deepEqual(ko, [`${APPEL} : « fournitures:CommandeEchouee » (onFailure) porte les valeurs de with de même nom (article, quantite)`], rapportControles(bilan));
  });

  test('conges (étape 7) : le droit sur une transition à circuit d\'approbation est celui des approbateurs attendus', async () => {
    const projet = await chargerProjet(join(racine, 'examples/conges'), { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    const jouer = async (alterer = () => {}) => {
      const moteur = creerMoteur(modele, { implementations, essai });
      const reinitialiser = moteur.reinitialiser;
      moteur.reinitialiser = function (...args) { const r = reinitialiser.apply(this, args); alterer(this); return r; };
      moteur.reinitialiser();
      return jouerControles({ modele, essai, transport: transportLocal(creerApi(moteur)), familles: ['minuteurs', 'appels'] });
    };
    const bilan = await jouer();
    assert.equal(bilan.ok, true, rapportControles(bilan));
    assert.deepEqual(bilan.familles.minuteurs, { total: 10, reussis: 10 });
    assert.deepEqual(bilan.familles.appels, { total: 22, reussis: 22 });
    const descriptions = bilan.controles.map((c) => c.description);
    // « valider » n'a pas de rôles : sans la règle des approbateurs, Moussa et Khady, qui ont le droit de
    // modifier une demande (la leur), auraient dû la valider à blanc sur la demande de Moussa, qu'attend Ibrahima.
    for (const p of ['awa', 'moussa', 'khady']) assert.ok(descriptions.includes(`${p} : « valider » (émet conges:DemandeValidee) lui est refusée et ne met aucun appel en file`), p);
    assert.ok(descriptions.includes('ibrahima : la validation à blanc de « valider » (émet conges:DemandeValidee) répond et ne met aucun appel en file'));
    // Mutation : la validation à blanc met l'appel en file (elle émet l'événement de la transition).
    const aBlancQuiEmet = (moteur) => {
      if (moteur.fausse) return;
      moteur.fausse = true;
      const original = moteur.verifierTransition;
      moteur.verifierTransition = function (session, ref, id, transition, corps) {
        const r = original.call(this, session, ref, id, transition, corps);
        const t = this.modele.workflows.find((w) => w.entity === ref)?.transitions.find((x) => x.id === transition);
        const enr = this.magasin.lire(ref, id);
        if (t && enr) {
          this.magasin.transaction(() => { for (const a of t.onComplete ?? []) if (a.emit) faits.emettreDepuis(this, a.emit, ref, enr, { profondeur: 0 }); });
          faits.livrer(this);
        }
        return r;
      };
    };
    const ko = echecs(await jouer(aBlancQuiEmet));
    assert.deepEqual(ko, ['ibrahima : la validation à blanc de « valider » (émet conges:DemandeValidee) répond et ne met aucun appel en file']);
  });

  test('mutation : un appel mis en file avant la validation de la transition est pris en défaut (refus et validation à blanc)', async () => {
    const avantValidation = (moteur) => {
      if (moteur.fausse) return;
      moteur.fausse = true;
      for (const nom of ['transition', 'verifierTransition']) {
        const original = moteur[nom];
        // La cible émet les événements de la transition, donc met l'appel en file, avant de juger la demande.
        moteur[nom] = function (session, ref, id, transition, corps) {
          const t = this.modele.workflows.find((w) => w.entity === ref)?.transitions.find((x) => x.id === transition);
          const enr = this.magasin.lire(ref, id);
          if (t && enr) {
            this.magasin.transaction(() => { for (const a of t.onComplete ?? []) if (a.emit) faits.emettreDepuis(this, a.emit, ref, enr, { profondeur: 0 }); });
            faits.livrer(this);
          }
          return original.call(this, session, ref, id, transition, corps);
        };
      }
    };
    const bilan = await controler(['appels'], avantValidation);
    const ko = echecs(bilan);
    assert.ok(ko.includes('awa : « commander » (émet fournitures:DemandeCommandee) lui est refusée et ne met aucun appel en file'), rapportControles(bilan));
    assert.ok(ko.includes('fatou : la validation à blanc de « commander » (émet fournitures:DemandeCommandee) répond et ne met aucun appel en file'));
    assert.equal(ko.length, 2, 'seuls le refus et la validation à blanc sont touchés');
  });

  test('mutation : une clé d\'idempotence qui change d\'une tentative à l\'autre est prise en défaut', async () => {
    const bilan = await controler(['appels'], (m) => fausserEcriture(m, '_calls', (ligne) => (ligne.state === 'a_reprendre' ? { ...ligne, key: `${ligne.key.split('#')[0]}#${ligne.attempt}` } : ligne)));
    const ko = echecs(bilan);
    assert.ok(ko.includes(`${APPEL} : la seconde tentative part 1 min exactement après la première, même clé, succeeded`), rapportControles(bilan));
    assert.ok(ko.some((d) => d.startsWith(`${APPEL} : 503 répété`)));
    assert.ok(!ko.includes(`${APPEL} : la clé d'idempotence est « <identifiant de l'événement>:<identifiant de l'abonnement> »`), 'la première tentative reste juste');
  });

  test('mutation : un délai de reprise faux est pris en défaut (dès la première reprise, ou plus loin dans la table)', async () => {
    const decaler = (n, plus) => (m) => fausserEcriture(m, '_calls', (ligne) => (ligne.state === 'a_reprendre' && ligne.attempt === n ? { ...ligne, nextAt: ligne.nextAt + plus } : ligne));
    // Première reprise après 2 min au lieu de 1.
    const premiere = echecs(await controler(['appels'], decaler(1, 60_000)));
    assert.ok(premiere.includes(`${APPEL} : la seconde tentative part 1 min exactement après la première, même clé, succeeded`), premiere.join('\n'));
    assert.ok(premiere.some((d) => d.startsWith(`${APPEL} : 503 répété`)));
    // Troisième reprise après 10 min au lieu de 15 : seule la table complète le voit.
    const troisieme = await controler(['appels'], decaler(3, -5 * 60_000));
    const ko = echecs(troisieme);
    assert.equal(ko.length, 1, rapportControles(troisieme));
    assert.ok(ko[0].startsWith(`${APPEL} : 503 répété`), ko[0]);
    assert.match(troisieme.controles.find((c) => !c.ok).detail, /tentative 4 partie avant le délai de 15 min/);
  });

  test('mutation : un appel réussi repris une seconde fois (onSuccess émis deux fois) est pris en défaut', async () => {
    const bilan = await controler(['appels'], (m) => fausserEcriture(m, '_calls', (ligne, avant) => (ligne.state === 'succeeded' && !avant?.repris ? { ...ligne, state: 'a_reprendre', repris: true } : ligne)));
    const ko = echecs(bilan);
    assert.ok(ko.includes(`${APPEL} : « fournitures:CommandeConfirmee » (onSuccess) est émis une seule fois`), rapportControles(bilan));
    // La reprise à tort part dans la même requête que le succès : la seconde tentative n'est plus seule.
    assert.ok(ko.includes(`${APPEL} : la seconde tentative part 1 min exactement après la première, même clé, succeeded`));
  });

  test('mutation : une cible qui n\'envoie pas le corps de la référence est vue par la comparaison des tentatives', async () => {
    const bilan = await controler(['reference'], (m) => fausserEcriture(m, '_calls', (ligne) => ({ ...ligne, body: { ...ligne.body, service: null } }), 'inserer'), { avecOracle: true });
    const ko = echecs(bilan).filter((d) => d.startsWith('scénario '));
    assert.ok(ko.includes('scénario fournitures:commande-acceptee : mêmes tentatives d\'appel que l\'exécution de référence'), rapportControles(bilan));
    assert.ok(!ko.includes('scénario fournitures:classement-brouillons-perimes : mêmes tentatives d\'appel que l\'exécution de référence'), 'un scénario sans appel n\'est pas touché');
  });
});

describe('fabrication d\'une application à primitives', () => {
  test('sur la référence : conforme avec réserves, section « Services et traitements planifiés », réserves et hors du champ des primitives', async () => {
    const sortie = join(temporaire, 'epreuve');
    const bon = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, sortie });
    assert.deepEqual(bon.rangs.map((r) => r.statut), RANGS.map(() => 'réussi'), JSON.stringify(bon.rangs.filter((r) => r.echecs)));
    assert.equal(bon.verdict, 'conforme avec réserves');
    assert.deepEqual(bon.modele.capacites, ['services/1', 'systemTransitions/1', 'timers/1']);
    assert.deepEqual(bon.cible.capacites, ['actions/1', 'changes/1', 'dataScope/1', 'delegation/1', 'documentRows/1', 'documents/1', 'excludedApprovers/1', 'exports/1', 'expressions/2', 'import/1', 'maxItems/1', 'organization/1', 'sequences/1', 'services/1', 'settings/1', 'stepDurations/1', 'systemTransitions/1', 'timers/1']);
    assert.deepEqual(bon.rangs[2].details.refusAvecAdresse, ['environnement']);
    assert.match(bon.rangs[2].resume, /refuse de démarrer avec l'adresse d'un service \(voie environnement\)/);
    assert.deepEqual(Object.keys(bon.rangs[4].details.familles).sort(), ['anonyme', 'appels', 'droits', 'exports', 'historique', 'minuteurs', 'personnel', 'transitions', 'validation', 'voies']);

    const [service] = bon.primitives.services;
    assert.equal(service.contrat, 'modules/fournitures/contracts/fournisseur.openapi.json');
    assert.match(service.empreinte, /^sha256:[0-9a-f]{64}$/);
    assert.deepEqual(service.operations.map((o) => [o.operation, o.methode, o.chemin, o.abonnements.map((a) => a.id)]), [['passerCommande', 'POST', '/commandes', ['fournitures:passer-commande']]]);
    assert.deepEqual(service.variables.filter((v) => v.obligatoire).map((v) => v.nom), [URL_FOURNISSEUR, 'DEFAR_SERVICE__FOURNITURES__FOURNISSEUR__JETON']);
    // Même phrase que le studio (section 9.4 ; relecture de l'étape 8) : celle du type, réactions recomposées.
    assert.equal(bon.primitives.minuteurs.find((t) => t.id === CLASSEMENT).phrase,
      'Chaque nuit à 02:00 (heure de Paris), pour chaque demande de fournitures parmi les brouillons dont la date de besoin est passée : classer sans suite une demande périmée.');

    for (const debut of ['Garantie « au moins une fois »', 'Appels en échec conservés', 'Changement de périodicité d\'un minuteur', 'Identité tirée du nom de fichier']) {
      assert.ok(bon.reserves.some((r) => r.startsWith(debut)), debut);
    }
    assert.ok(!bon.reserves.some((r) => r.startsWith('Appel sans onFailure') || r.startsWith('Opération qu\'aucun scénario ne constate')));
    assert.ok(bon.horsChamp.some((h) => h.startsWith('Comportement du vrai service appelé')));
    assert.ok(bon.horsChamp.some((h) => h.startsWith('Ponctualité des minuteurs')));
    // Rien n'est dit vérifié qui ne l'est pas : la chaîne ne joue qu'une application, en mode essai.
    assert.ok(bon.horsChamp.some((h) => h.startsWith('Fonctionnement à plusieurs instances') && /non vérifié par cette chaîne/.test(h)), bon.horsChamp.join('\n'));
    assert.ok(bon.horsChamp.some((h) => h.startsWith('Livraison bornée en production')), bon.horsChamp.join('\n'));
    assert.ok(!bon.horsChamp.some((h) => /: vérifiée? par les tests du socle/.test(h)), bon.horsChamp.join('\n'));

    const markdown = readFileSync(join(sortie, 'bon-de-livraison.md'), 'utf8');
    assert.equal(markdown, bonEnMarkdown(bon));
    for (const attendu of ['| Format du modèle | defar-modele/2 — capacités requises : `services/1`, `systemTransitions/1`, `timers/1`', '## Services et traitements planifiés', '### Traitements planifiés', '### Services appelés', `\`${URL_FOURNISSEUR}\` : adresse de base — obligatoire`, '- minuteurs : 20 sur 20', '- appels : 18 sur 18']) {
      assert.ok(markdown.includes(attendu), attendu);
    }
    assert.ok(markdown.indexOf('## Services et traitements planifiés') < markdown.indexOf('## Réserves'));
  });

  test('une cible qui ne déclare pas les capacités requises est refusée au rang 2, avant d\'assembler', async () => {
    let assemble = false;
    const { capacites, ...sansCapacites } = cibleDeReference;
    const cible = { ...sansCapacites, nom: 'sans-capacites', async assembler(o) { assemble = true; return cibleDeReference.assembler(o); } };
    const bon = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible, sortie: join(temporaire, 'sans-capacites') });
    assert.deepEqual(bon.rangs.map((r) => r.statut), ['réussi', 'réussi', 'échoué', 'non exécuté', 'non exécuté', 'non exécuté']);
    assert.equal(bon.rangs[2].resume, 'la cible sans-capacites ne sait pas exécuter services/1, systemTransitions/1, timers/1 : capacités requises par le modèle (defar-modele/2) ; rien n\'est assemblé');
    assert.equal(bon.verdict, 'non conforme');
    assert.equal(assemble, false);
    assert.deepEqual(capacites, ['actions/1', 'changes/1', 'dataScope/1', 'delegation/1', 'documentRows/1', 'documents/1', 'excludedApprovers/1', 'exports/1', 'expressions/2', 'import/1', 'maxItems/1', 'organization/1', 'sequences/1', 'services/1', 'settings/1', 'stepDurations/1', 'systemTransitions/1', 'timers/1']);
  });

  test('spring-react déclare les capacités des primitives (étape 6), des paramètres applicatifs, de l\'organisation, du cloisonnement, des documents et la voie « environnement »', async () => {
    // La fabrication complète de l'application d'épreuve sur spring-react (Maven, PostgreSQL) est jouée par
    // l'intégration continue (job spring-react) ; ici, seulement ce que la chaîne lit de la cible.
    const { default: springReact } = await import('../cibles/spring-react/cible.js');
    assert.deepEqual(springReact.capacites, ['actions/1', 'changes/1', 'dataScope/1', 'delegation/1', 'documentRows/1', 'documents/1', 'excludedApprovers/1', 'exports/1', 'expressions/2', 'formerCircuits/1', 'import/1', 'maxItems/1', 'organization/1', 'sequences/1', 'services/1', 'settings/1', 'stepDurations/1', 'systemTransitions/1', 'timers/1']);
    assert.deepEqual(springReact.voiesDeConfiguration, ['environnement']);
  });

  test('une application qui démarre à l\'essai avec l\'adresse d\'un service est refusée au rang 2 ; une cible à services sans voie de configuration aussi', async () => {
    const ignore = { ...cibleDeReference, nom: 'ignore-adresse', demarrer: (o) => cibleDeReference.demarrer({ ...o, configuration: {} }) };
    const bon = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible: ignore, sortie: join(temporaire, 'ignore'), jusquA: 2 });
    assert.equal(bon.rangs[2].statut, 'échoué');
    assert.match(bon.rangs[2].resume, /a démarré en mode essai avec l'adresse d'un service fournie par la voie « environnement » \(DEFAR_SERVICE__FOURNITURES__FOURNISSEUR__URL\)/);

    const autreRefus = { ...cibleDeReference, nom: 'autre-refus', demarrer: async (o) => { if (o.configuration?.environnement?.[URL_FOURNISSEUR]) throw new Error('port occupé'); return cibleDeReference.demarrer(o); } };
    const bon2 = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible: autreRefus, sortie: join(temporaire, 'autre-refus'), jusquA: 2 });
    assert.match(bon2.rangs[2].resume, /n'a pas démarré, mais sans nommer la variable/);

    const { voiesDeConfiguration, ...sansVoie } = cibleDeReference;
    assert.deepEqual(voiesDeConfiguration, ['environnement']);
    const bon3 = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible: { ...sansVoie, nom: 'sans-voie' }, sortie: join(temporaire, 'sans-voie'), jusquA: 2 });
    assert.match(bon3.rangs[2].resume, /ne déclare aucune voie de configuration/);
  });

  test('rang 2 : un refus dû à une configuration incomplète ne prouve rien ; l\'application doit démarrer avec les secrets seuls, puis refuser l\'adresse', async () => {
    // Cible qui n'a pas la règle de l'essai : elle applique seulement le contrôle de complétude de la
    // production (le jeton est obligatoire quand l'adresse est donnée). Avec une configuration complète,
    // elle démarrerait à l'essai avec l'adresse d'un vrai service.
    const JETON = 'DEFAR_SERVICE__FOURNITURES__FOURNISSEUR__JETON';
    const vus = [];
    const complete = {
      ...cibleDeReference,
      nom: 'controle-de-completude',
      async demarrer(o) {
        const env = o.configuration?.environnement ?? {};
        vus.push(Object.keys(env).sort());
        if (env[URL_FOURNISSEUR] && !env[JETON]) throw new Error(`configuration incomplète : ${JETON} est obligatoire quand ${URL_FOURNISSEUR} est donnée`);
        return cibleDeReference.demarrer({ ...o, configuration: {} });
      },
    };
    const bon = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible: complete, sortie: join(temporaire, 'completude'), jusquA: 2 });
    assert.equal(bon.rangs[2].statut, 'échoué', bon.rangs[2].resume);
    assert.match(bon.rangs[2].resume, /a démarré en mode essai avec l'adresse d'un service fournie par la voie « environnement »/);
    // Les secrets factices sont fournis dans les deux démarrages, l'adresse dans le second seulement.
    assert.deepEqual(vus.slice(0, 2), [[JETON], [JETON, URL_FOURNISSEUR].sort()]);

    // Une cible qui refuse toute configuration de service, même sans adresse, ne prouve rien non plus.
    const refuseTout = { ...cibleDeReference, nom: 'refuse-tout', async demarrer(o) { if (Object.keys(o.configuration?.environnement ?? {}).length) throw new Error(`variable refusée : ${URL_FOURNISSEUR}`); return cibleDeReference.demarrer(o); } };
    const bon2 = await fabriquer({ dossierProjet: PROJET, catalogue: CATALOGUE, cible: refuseTout, sortie: join(temporaire, 'refuse-tout'), jusquA: 2 });
    assert.equal(bon2.rangs[2].statut, 'échoué');
    assert.match(bon2.rangs[2].resume, /sans adresse de service, avec les seuls secrets factices \(DEFAR_SERVICE__FOURNITURES__FOURNISSEUR__JETON\) fournis par la voie « environnement », l'application n'a pas démarré/);
  });

  test('le moteur de référence refuse de démarrer à l\'essai avec l\'adresse d\'un service, pas hors de l\'essai ni sans adresse', async () => {
    await assert.rejects(demarrer(PROJET, { catalogue: CATALOGUE, environnement: { [URL_FOURNISSEUR]: 'https://exemple.invalid' } }), new RegExp(URL_FOURNISSEUR));
    await demarrer(PROJET, { catalogue: CATALOGUE, environnement: { [URL_FOURNISSEUR]: '' } });
    await demarrer(PROJET, { catalogue: CATALOGUE, essai: false, environnement: { [URL_FOURNISSEUR]: 'https://exemple.invalid' } });
  });

  test('bon de conges : la chaîne minuteur → événement → abonnements → réactions dite comme dans le studio (9.4)', async () => {
    const bon = await fabriquer({ dossierProjet: join(racine, 'examples/conges'), catalogue: CATALOGUE, jusquA: 0 });
    const [minuteur] = bon.primitives.minuteurs;
    assert.equal(minuteur.phrase, 'Chaque nuit à 02:00 (heure de Dakar), pour chaque demande de congé parmi les brouillons dont la date de début est passée : classer sans suite un brouillon périmé.');
    const [service] = bon.primitives.services;
    assert.equal(service.phrase, 'Service externe « SIRH de la direction » : l\'application lui demande de déclarer une absence ; un appel qui échoue est retenté 5 fois, environ cinq heures, avant l\'échec définitif.');
    assert.deepEqual(service.appels, ['Quand « Demande validée » survient : déclarer l\'absence au SIRH ; si l\'appel réussit : ranger la référence du SIRH sur la demande ; si « SIRH de la direction » refuse ou reste indisponible environ cinq heures : prévenir la DRH d\'une déclaration échouée.']);
    const markdown = bonEnMarkdown(bon);
    for (const attendu of [`- **Classer les brouillons périmés** (\`conges:saisir-demandes/classement\`) — ${minuteur.phrase}`, service.phrase, `- ${service.appels[0]}`]) assert.ok(markdown.includes(attendu), attendu);
  });

  test('bon d\'une application sans primitive : aucun service, aucun minuteur, ni hors du champ des primitives ; les options d\'événement sans effet sont une réserve par lieu', async () => {
    const bon = await fabriquer({ dossierProjet: join(racine, 'examples/gestion-salles'), catalogue: CATALOGUE, jusquA: 1 });
    assert.deepEqual([bon.modele.format, bon.modele.capacites], ['defar-modele/2', ['changes/1']], 'rh-socle suit ses objets');
    assert.deepEqual([bon.primitives.services, bon.primitives.minuteurs], [[], []]);
    // Six lignes fixes, puis designSystem et delivery du manifeste (capacités activables, section 8) ; aucune des primitives.
    assert.equal(bon.horsChamp.length, 8);
    assert.ok(!bon.horsChamp.some((h) => /minuteurs|service appelé|plusieurs instances|Livraison bornée/.test(h)));
    // Depuis l'étape 4 des capacités activables, la réserve vient des notions différées (src/capacites.js), une par lieu.
    assert.ok(!bon.reserves.some((r) => r.startsWith('Options d\'événement sans effet')));
    assert.deepEqual(bon.reserves.filter((r) => r.startsWith('Notion sans effet')).map((r) => r.split(' — ')[1].split(' : ')[0]), [
      'modules/reservations/events.json /events/ReservationValidee/delivery/retries',
      'modules/reservations/events.json /events/ReservationValidee/delivery/deadLetter',
    ]);
  });

  test('réserves calculées du modèle : appel sans onFailure, opération jamais constatée, ordre par enregistrement, extension de socle', async () => {
    const { modele, essai } = await preparer();
    const m = structuredClone(modele);
    const appel = m.subscriptions.find((a) => a.reaction.callService).reaction.callService;
    delete appel.onFailure;
    m.events['fournitures:DemandeCommandee'].delivery = { orderedByEntity: true };
    m.capabilities = [...m.capabilities, 'element:catalogue-x:tableau/1'];
    const sansConstat = { ...essai, scenarios: essai.scenarios.map((sc) => ({ ...sc, steps: sc.steps.map((e) => (e.expect?.called ? { ...e, expect: { ...e.expect, called: [{ operation: 'autreOperation' }] } } : e)) })) };
    const { reserves, section } = decrirePrimitives({ modele: m, essai: sansConstat, projet: null });
    const debuts = reserves.map((r) => r.split(' : ')[0]);
    for (const attendu of ['Appel sans onFailure', 'Opération qu\'aucun scénario ne constate', 'Ordre non garanti', 'Extension de socle (element:catalogue-x:tableau/1)']) assert.ok(debuts.includes(attendu), `${attendu}\n${reserves.join('\n')}`);
    assert.equal(section.services[0].contrat, null, 'sans projet, le fichier du contrat est inconnu');
    // Avec les constats du jeu d'essai, l'opération est constatée.
    assert.ok(!decrirePrimitives({ modele: m, essai, projet: null }).reserves.some((r) => r.startsWith('Opération qu\'aucun scénario ne constate')));
  });

  test('phrases et variables : périodicités et authentifications', () => {
    const modele = { app: { locale: { timezone: 'Europe/Paris' } }, events: { 'm:E': { label: 'Évé' } }, entities: {}, rules: {}, subscriptions: [] };
    const phrase = (schedule) => minuteurEnPhrase(modele, { schedule, emit: 'm:E' });
    assert.equal(phrase({ frequency: 'monthly', day: -1, at: '23:00' }), 'Le dernier jour de chaque mois à 23:00 (heure de Europe/Paris), l\'événement « Évé » est émis, sans enregistrement ; aucun abonnement ne l\'écoute.');
    assert.match(phrase({ frequency: 'monthly', day: 1, at: '06:00' }), /^Le 1er de chaque mois à 06:00/);
    assert.match(phrase({ frequency: 'weekly', day: 5, at: '18:30' }), /^Chaque vendredi à 18:30/);
    assert.match(phrase({ frequency: 'interval', every: 'PT15M' }), /^Toutes les 15 minutes \(comptées depuis minuit UTC\)/);
    assert.match(phrase({ frequency: 'interval', every: 'PT1H' }), /^Toutes les heures/);
    const noms = (auth) => variablesDuService({ config: 'C', auth }).map((v) => `${v.nom}${v.obligatoire ? '!' : ''}`);
    assert.deepEqual(noms({ kind: 'none' }), ['C__URL!', 'C__HTTP_ADMIS']);
    assert.deepEqual(noms({ kind: 'basic' }), ['C__URL!', 'C__UTILISATEUR!', 'C__MOT_DE_PASSE!', 'C__HTTP_ADMIS']);
    assert.deepEqual(noms({ kind: 'apiKey', header: 'X-Cle' }), ['C__URL!', 'C__CLE!', 'C__HTTP_ADMIS']);
    assert.deepEqual(noms({ kind: 'oauth2ClientCredentials', tokenUrl: 'https://j' }), ['C__URL!', 'C__CLIENT_ID!', 'C__CLIENT_SECRET!', 'C__JETON_URL', 'C__PORTEE', 'C__METHODE', 'C__HTTP_ADMIS']);
    assert.deepEqual(noms({ kind: 'oauth2ClientCredentials' }).slice(3, 4), ['C__JETON_URL!']);
  });
});
