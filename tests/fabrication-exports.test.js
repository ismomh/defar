// Famille de contrôles « exports » (docs/conception-rapports.md, section 7) : le moteur sain passe tous les contrôles,
// et chaque mutant, qui imite une cible fautive, en fait échouer au moins un : portée oubliée, colonne illisible servie,
// troncature silencieuse, écran fermé exporté, classeur qui ne dit pas la même chose que les valeurs canoniques.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { transportLocal } from '../src/execution/scenarios.js';
import { jouerControles } from '../src/fabrication/controles.js';

const racine = fileURLToPath(new URL('..', import.meta.url));

async function charger(nom) {
  const projet = await chargerProjet(join(racine, 'examples', nom), { catalogue: join(racine, 'examples/catalogue') });
  const { modele, essai, ressources } = resoudreProjet(projet);
  const { implementations } = await chargerImplementations(projet, modele);
  const creer = () => {
    const moteur = creerMoteur(modele, { implementations, essai, ressources });
    moteur.reinitialiser();
    return creerApi(moteur);
  };
  return { modele, essai, creer };
}
const cloisonnement = await charger('epreuve-cloisonnement');
const conges = await charger('conges');

/** Joue la famille ; muter(demande, reponse, traiter) remplace la réponse d'un export. */
async function controler({ modele, essai, creer }, muter = null) {
  const { traiter } = creer();
  const traiterMute = async (demande) => {
    const reponse = await traiter(demande);
    return muter && /\/export$/.test(demande.chemin) ? muter(demande, reponse, traiter) : reponse;
  };
  return jouerControles({ modele, essai, transport: transportLocal({ traiter: traiterMute }), familles: ['exports'] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok);
const enValeurs = (demande, reponse) => reponse.status === 200 && demande.requete.format === 'values';

describe('famille « exports »', () => {
  test('la référence passe tous les contrôles, listes et synthèses', async () => {
    for (const projet of [cloisonnement, conges]) {
      const bilan = await controler(projet);
      assert.deepEqual(echecs(bilan), []);
      assert.ok(bilan.total > 50, `${bilan.total} contrôles`);
    }
    const { controles } = await controler(conges);
    assert.ok(controles.some((c) => /tableau-absences › absences-par-service a exactement les lignes/.test(c.description)));
    assert.ok(controles.some((c) => /qui ne lui est pas servi, ne s'exporte pas/.test(c.description)));
  });

  test('portée oubliée : l\'export rend les lignes de tous les sites', async () => {
    const largesse = new Map();
    const { traiter } = cloisonnement.creer();
    for (const persona of Object.keys(cloisonnement.essai.personas)) {
      for (const ref of Object.keys(cloisonnement.modele.screens)) {
        const chemin = `/api/screens/${ref.replace(':', '/')}/export`;
        const r = await traiter({ methode: 'GET', chemin, requete: { format: 'values' }, corps: null, identifiant: persona });
        if (r.status === 200 && (largesse.get(chemin)?.rows.length ?? -1) < r.corps.rows.length) largesse.set(chemin, r.corps);
      }
    }
    const bilan = await controler(cloisonnement, (demande, reponse) => (enValeurs(demande, reponse) && largesse.has(demande.chemin)
      ? { ...reponse, corps: { ...reponse.corps, rows: largesse.get(demande.chemin).rows } } : reponse));
    assert.ok(echecs(bilan).some((c) => /exactement les lignes/.test(c.description) && /ligne\(s\) attendue\(s\)/.test(c.detail)));
  });

  test('colonne illisible servie : la colonne en trop est nommée', async () => {
    const bilan = await controler(cloisonnement, (demande, reponse) => (enValeurs(demande, reponse)
      ? { ...reponse, corps: { ...reponse.corps, columns: [...reponse.corps.columns, { key: 'secret', label: 'Secret', type: 'text' }], rows: reponse.corps.rows.map((r) => [...r, 'x']) } } : reponse));
    assert.ok(echecs(bilan).some((c) => /a les colonnes que l'écran lui montre/.test(c.description)));
  });

  test('droit de lecture d\'une colonne ignoré par l\'export : vu par la matrice des rôles', async () => {
    // Le rôle perd la lecture d'une colonne du tableau ; l'export mutant garde celles du modèle d'origine.
    const ref = 'conges:solde-list';
    const modele = structuredClone(conges.modele);
    const { entity, content } = modele.screens[ref];
    const colonne = 'joursPris';
    assert.ok(JSON.stringify(content).includes(`"${colonne}"`));
    for (const role of Object.values(modele.moduleRoles)) {
      if (role.entities?.[entity]) role.entities[entity].attributes = { ...role.entities[entity].attributes, [colonne]: 'none' };
    }
    const moteur = creerMoteur(modele, { essai: conges.essai });
    moteur.reinitialiser();
    const prive = creerApi(moteur);
    const sain = conges.creer();
    const jouer = (exporter) => jouerControles({
      modele, essai: conges.essai, familles: ['exports'],
      transport: transportLocal({ traiter: (d) => (exporter && d.chemin === `/api/screens/${ref.replace(':', '/')}/export` ? sain.traiter(d) : prive.traiter(d)) }),
    });
    assert.deepEqual(echecs(await jouer(false)), []);
    const vus = echecs(await jouer(true));
    assert.ok(vus.some((c) => c.description.includes(ref) && /a les colonnes/.test(c.description)), JSON.stringify(vus.slice(0, 3)));
  });

  test('troncature silencieuse : les lignes manquantes sont comptées', async () => {
    const bilan = await controler(conges, (demande, reponse) => (enValeurs(demande, reponse)
      ? { ...reponse, corps: { ...reponse.corps, rows: reponse.corps.rows.slice(0, 2) } } : reponse));
    assert.ok(echecs(bilan).some((c) => /exactement les lignes/.test(c.description) && /2 exportée\(s\)/.test(c.detail)));
  });

  test('écran fermé exporté quand même, classeur d\'une autre personne : refusés', async () => {
    const ouvert = await controler(conges, async (demande, reponse, traiter) => (reponse.status === 403 ? traiter({ ...demande, identifiant: 'khady' }) : reponse));
    assert.ok(echecs(ouvert).some((c) => /ne s'exporte pas/.test(c.description)));
    const classeur = await controler(conges, async (demande, reponse, traiter) => (demande.requete.format === 'xlsx' && reponse.status === 200
      ? traiter({ ...demande, chemin: '/api/screens/conges/solde-list/export', requete: { format: 'xlsx' }, identifiant: 'khady' }) : reponse));
    assert.ok(echecs(classeur).some((c) => /en Excel se relit/.test(c.description)));
  });
});

test('screen désigne le premier tableau que la personne reçoit, pas celui d\'un onglet réservé à d\'autres', async () => {
  const guichet = await charger('guichet-epreuve');
  const { traiter } = guichet.creer();
  const lire = (chemin, requete) => traiter({ methode: 'GET', chemin, requete, corps: null, identifiant: 'agent-securite-1' });
  // L'onglet « Mes demandes », le premier de l'écran, est réservé aux demandeurs : cette personne ne reçoit que les suivants.
  const liste = await lire('/api/data/acces/NiveauAcces', { screen: 'acces:niveau-acces-list' });
  const fichier = await lire('/api/screens/acces/niveau-acces-list/export', { format: 'values' });
  assert.equal(liste.status, 200);
  assert.equal(liste.corps.total, 1);
  assert.equal(fichier.corps.rows.length, liste.corps.total);
});
