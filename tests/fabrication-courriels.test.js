// Courriels à la fabrication (docs/conception-courriels.md, sections 7 et 8) : la famille de contrôles « courriels »,
// que le moteur sain passe et que chaque mutant (cible fautive) fait échouer ; la section « Courriels » du bon.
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
import { courrielsEnMarkdown, decrireCourriels } from '../src/fabrication/bon-courriels.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const projet = await chargerProjet(join(racine, 'examples/gestion-salles'), { catalogue: join(racine, 'examples/catalogue') });
const { modele, essai } = resoudreProjet(projet);
const { implementations } = await chargerImplementations(projet, modele);
const discret = { ...modele, app: { ...modele.app, email: { content: 'notice' } } };

/** Joue la famille sur un modèle ; muter(demande, reponse) remplace une réponse de l'application. */
function controler(m, muter = null, servi = m) {
  const moteur = creerMoteur(servi, { implementations, essai });
  moteur.reinitialiser();
  const { traiter } = creerApi(moteur);
  const mute = async (demande) => {
    const reponse = await traiter(demande);
    return muter ? muter(demande, reponse, moteur) : reponse;
  };
  return jouerControles({ modele: m, essai, transport: transportLocal({ traiter: mute }), familles: ['courriels'] });
}
const echecs = (bilan) => bilan.controles.filter((c) => !c.ok);
const surLeJournal = (changer) => (demande, reponse) => (demande.chemin === '/api/essai/courriels'
  ? { ...reponse, corps: { ...reponse.corps, items: changer(reponse.corps.items) } } : reponse);

describe('famille « courriels »', () => {
  test('la référence passe tous les contrôles, contenu cité ou tu', async () => {
    for (const m of [modele, discret]) {
      const bilan = await controler(m);
      assert.deepEqual(echecs(bilan), []);
      assert.ok(bilan.total > 20, `${bilan.total} contrôles`);
    }
  });

  test('mutant « destinataire décalé » : le courriel part à l\'adresse de quelqu\'un d\'autre', async () => {
    const bilan = await controler(modele, surLeJournal((items) => items.map((c) => ({ ...c, address: 'ibrahima.sow@exemple.org' }))));
    assert.ok(echecs(bilan).some((c) => /l'adresse de la fiche/.test(c.description) && /address/.test(c.detail)));
  });

  test('mutant « contenu servi en notice » : le réglage est ignoré', async () => {
    const bilan = await controler(discret, null, modele);
    assert.ok(echecs(bilan).some((c) => /le seul texte que le modèle admet/.test(c.description)));
  });

  test('mutant « notification d\'autrui lisible » : le lien la sert à qui le suit', async () => {
    const bilan = await controler(modele, (demande, reponse, moteur) => {
      const m = /^\/api\/notifications\/([^/]+)$/.exec(demande.chemin);
      const n = m && moteur.magasin.tous('_notifications').find((x) => x.id === m[1]);
      return n ? { status: 200, corps: { id: n.id, subject: n.subject } } : reponse;
    });
    assert.ok(echecs(bilan).some((c) => /ne sert la notification qu'à cette personne/.test(c.description) && /404 attendu/.test(c.detail)));
  });

  test('mutant « courriel perdu » et mutant « courriel en double »', async () => {
    for (const changer of [(items) => items.slice(1), (items) => [...items, ...items.slice(0, 1)]]) {
      const bilan = await controler(modele, surLeJournal(changer));
      assert.ok(echecs(bilan).some((c) => /un courriel et un seul par notification/.test(c.description)));
    }
  });
});

describe('section « Courriels » du bon', () => {
  test('messages, contenu, variables et réserves', () => {
    const { section, reserves } = decrireCourriels({ modele, essai, envoie: true });
    assert.equal(section.contenu, 'full');
    assert.deepEqual(section.messages.map((m) => m.modele), ['approval-requested', 'approval-reminder', 'reservations:reservation-validee', 'reservations:reservation-rejetee']);
    assert.ok(section.messages.some((m) => m.constate) && section.messages.some((m) => !m.constate));
    assert.equal(reserves.length, 2);
    assert.match(reserves[0], /« Adresse électronique » .*est facultative/);
    assert.match(reserves[1], /aucun scénario ne constate/);
    const texte = courrielsEnMarkdown(section).join('\n');
    assert.match(texte, /`DEFAR_COURRIEL_SERVEUR`/);
    assert.match(courrielsEnMarkdown(decrireCourriels({ modele: discret, essai, envoie: false }).section).join('\n'), /sans rien citer[^]*n'envoie pas de courriel/);
  });

  test('sans adresse au modèle : aucun courriel ne partira ; sans message au canal email : pas de section', () => {
    const sans = { ...modele, app: { ...modele.app, auth: { ...modele.app.auth, user: { ...modele.app.auth.user, email: undefined } } } };
    assert.match(decrireCourriels({ modele: sans, essai, envoie: true }).reserves[0], /aucun courriel ne partira/);
    const interne = { ...modele, notifications: Object.fromEntries(Object.entries(modele.notifications).map(([id, n]) => [id, { ...n, channels: ['inApp'] }])) };
    assert.deepEqual(decrireCourriels({ modele: interne, essai, envoie: true }), { section: null, reserves: [] });
  });
});
