// Famille de contrôles « journal » (docs/conception-journal-probant.md, section 7) : le moteur sain passe tous les
// contrôles, et chaque mutant, qui imite une cible fautive, en fait échouer au moins un : entrée oubliée, entrée laissée
// par une écriture refusée, valeur tue écrite, droit non vérifié, suppression ou export non inscrits. Section du bon.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles } from '../src/fabrication/controles.js';
import { decrireJournal, journalEnMarkdown } from '../src/fabrication/bon-journal.js';
import { sansSuivi } from './projets/sans-suivi.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const charger = (nom) => chargerProjet(join(racine, 'examples', nom), { catalogue: join(racine, 'examples/catalogue') });
const resoudre = async (nom) => resoudreProjet(await charger(nom));
const { modele, essai, ressources } = await resoudre('epreuve-cloisonnement');

/** Joue la famille ; muter(demande, reponse, traiter) remplace la réponse d'une route du journal ou de son observation. */
async function controler(muter = null) {
  const moteur = creerMoteur(modele, { essai, ressources });
  moteur.reinitialiser();
  const { traiter } = creerApi(moteur);
  const traiterMute = async (demande) => {
    const reponse = await traiter(demande);
    return muter && /\/_changes$|\/essai\/observer$/.test(demande.chemin) ? muter(demande, reponse, traiter) : reponse;
  };
  return jouerControles({ modele, essai, transport: transportLocal({ traiter: traiterMute }), familles: ['journal'] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok);
/** Réponse dont les entrées, observées ou lues, sont transformées. */
const surLesEntrees = (f) => (demande, r) => (r.status !== 200 ? r
  : { ...r, corps: Array.isArray(r.corps.changes) ? { ...r.corps, changes: f(r.corps.changes) } : { ...r.corps, items: f(r.corps.items) } });

/** Le mutant est vu, et par le contrôle attendu. */
async function vu(muter, motif) {
  const rates = echecs(await controler(muter));
  assert.ok(rates.length > 0, 'le mutant passe tous les contrôles');
  assert.ok(rates.some((c) => motif.test(c.description)), rates.slice(0, 5).map((c) => c.description).join('\n'));
}

describe('famille « journal »', () => {
  test('la référence passe tous les contrôles ; un modèle sans objet suivi n\'en a aucun', async () => {
    const bilan = await controler();
    assert.deepEqual(echecs(bilan), []);
    for (const motif of [/une entrée et une seule, à son nom/, /sans la garder/, /avant et après/, /une entrée de suppression/, /après l'export de/, /\(403\)/, /\(404\)/]) {
      assert.ok(bilan.controles.some((c) => motif.test(c.description)), String(motif));
    }
    const sans = resoudreProjet(sansSuivi(await charger('gestion-salles')));
    const moteur = creerMoteur(sans.modele, { essai: sans.essai, ressources: sans.ressources });
    moteur.reinitialiser();
    assert.equal((await jouerControles({ modele: sans.modele, essai: sans.essai, transport: transportLocal(creerApi(moteur)), familles: ['journal'] })).total, 0);
  });

  test('entrée oubliée : une modification acceptée ne laisse rien', () => vu(surLesEntrees((l) => l.filter((n) => n.kind !== 'updated')), /une entrée et une seule/));
  test('entrée en double', () => vu(surLesEntrees((l) => l.flatMap((n) => (n.kind === 'updated' ? [n, n] : [n]))), /une entrée et une seule/));
  test('valeur tue écrite au journal', () => vu(surLesEntrees((l) => l.map((n) => ({ ...n, values: n.values?.map((v) => (v.concealed ? { name: v.name, label: v.label, before: 'x', after: 'y' } : v)) }))), /sans la garder/));
  test('valeur d\'avant perdue', () => vu(surLesEntrees((l) => l.map((n) => ({ ...n, values: n.values?.map((v) => ('before' in v ? { ...v, before: null } : v)) }))), /avant et après/));
  test('rôle qui ne permettait pas l\'acte', () => vu(surLesEntrees((l) => l.map((n) => ({ ...n, roles: Object.keys(modele.moduleRoles).map((name) => ({ name, label: name })) }))), /des rôles qui le lui permettent/));
  test('suppression non inscrite', () => vu(surLesEntrees((l) => l.filter((n) => n.kind !== 'deleted')), /une entrée de suppression/));
  test('export non inscrit', () => vu(surLesEntrees((l) => l.filter((n) => n.kind !== 'exported')), /après l'export de .* la lit/));
  test('droit non vérifié : qui voit la fiche lit son journal', () => vu(async (demande, r, traiter) => {
    if (r.status !== 403) return r;
    for (const persona of Object.keys(essai.personas)) {
      const autre = await traiter({ ...demande, identifiant: persona });
      if (autre.status === 200) return autre;
    }
    return r;
  }, /403/));
  test('écriture refusée laissée au journal', async () => {
    // Imite une cible qui écrit l'entrée hors de la transaction : tout PATCH refusé ajoute une entrée.
    const moteur = creerMoteur(modele, { essai, ressources });
    moteur.reinitialiser();
    const { traiter } = creerApi(moteur);
    const enTrop = [];
    const bilan = await jouerControles({ modele, essai, familles: ['journal'], transport: transportLocal({ traiter: async (demande) => {
      const r = await traiter(demande);
      if (demande.methode === 'PATCH' && r.status >= 400) enTrop.push(demande.chemin.split('/').pop());
      if (/essai\/observer$/.test(demande.chemin) && r.corps?.changes && enTrop.includes(demande.corps.id)) return { ...r, corps: { ...r.corps, changes: [...r.corps.changes, { kind: 'updated', values: [] }] } };
      return r;
    } }) });
    assert.ok(echecs(bilan).length > 0);
  });
});

describe('bon de livraison : journal des modifications', () => {
  test('objets suivis, lecteurs, valeurs tues et lignes fixes', () => {
    const { section } = decrireJournal({ modele });
    assert.deepEqual(section.objets.map((o) => [o.entite, o.tus.map((t) => t.membre)]), [['acces:Equipement', []], ['acces:DemandeMateriel', ['objet']], ['acces:LigneMateriel', []], ['rh-socle:Structure', []], ['rh-socle:Agent', []]]);
    const texte = journalEnMarkdown(section).join('\n');
    assert.match(texte, /\| Demande de matériel \(`acces:DemandeMateriel`\) \| .*\| Objet \(`objet`\) \|/);
    assert.match(texte, /sa durée de conservation est à fixer avec l'organisation/);
    assert.match(texte, /une personne qui administre la base de données, elle, le peut/);
  });

  test('rien au bon d\'un modèle sans objet suivi', async () => {
    assert.equal(decrireJournal(resoudreProjet(sansSuivi(await charger('gestion-salles')))).section, null);
  });
});
