// « Pourquoi ? » dans le Studio Web (docs/conception-aider-l-analyste.md, section 4) : la correction part de l'adresse
// d'essai, qui n'a pas la session du studio. Elle s'écrit avec le droit et la main de la personne, et de nulle part ailleurs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ouvrirBanc } from './studio-web/banc.js';

test('corriger depuis l\'essai en ligne : le droit, l\'origine, la main, puis l\'annulation', async () => {
  const banc = await ouvrirBanc();
  try {
    banc.admettre('awa', 'moussa', 'fatou');
    const P = `/p/${await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable', fatou: 'lecteur' }, 'Salles')}`;
    const [awa, moussa, fatou] = [await banc.connecter('awa'), await banc.connecter('moussa'), await banc.connecter('fatou')];
    const role = { sorte: 'role', module: 'reservations', nom: 'demandeur' };
    const ROLE = `${P}/api/modele/element?${new URLSearchParams(role)}`;
    const salle = async () => (await awa.appeler('GET', ROLE)).corps.definition.entities.Salle;
    const { empreinteElement } = (await awa.appeler('GET', ROLE)).corps;
    const retrait = await awa.appeler('POST', `${P}/api/saisies`, { element: role, empreinteElement, operation: { op: 'retirerDroits', module: 'reservations', role: 'demandeur', entite: 'Salle' } });
    assert.equal(retrait.status, 200, retrait.texte);

    const E = banc.config.adresseEssai;
    const ouvrir = async (n) => { const r = await n.appeler('POST', `${P}/api/essayer`, { base: `${P}/` }); assert.equal(r.status, 200, r.texte); await n.aller(r.corps.url, { suivre: true }); };
    const demander = (n, chemin, corps, origin = E) => n.aller(`${E}/api/essai/${chemin}`, { methode: 'POST', corps, entetes: { origin, authorization: `Basic ${btoa('awa:essai')}` } });
    for (const n of [awa, moussa, fatou]) await ouvrir(n);
    assert.deepEqual((await awa.aller(`${E}/api/meta/public`)).corps.studio, { origine: banc.config.adresse, base: `${P}/` });
    const question = { sujet: 'champ', ecran: 'reservations:reservation-detail', champ: 'salle' };
    // Tout le monde peut demander pourquoi ; un lecteur ne corrige pas.
    const r = await demander(fatou, 'pourquoi', question);
    assert.equal(r.corps.geste?.cle, 'lire-objet', r.texte);
    const correction = { ...question, cle: 'lire-objet' };
    const refus = await demander(fatou, 'corriger', correction);
    assert.deepEqual([refus.status, refus.corps.code], [403, 'droit-insuffisant']);
    assert.equal((await demander(awa, 'corriger', correction, 'https://ailleurs.exemple')).status, 403);
    // Awa a la main : Moussa ne l'a pas.
    const sans = await demander(moussa, 'corriger', correction);
    assert.ok(sans.status >= 400 && sans.corps.detail.length > 10, sans.texte);
    assert.equal(await salle(), undefined);
    const fait = await demander(awa, 'corriger', correction);
    assert.equal(fait.status, 200, fait.texte);
    assert.equal(fait.corps.etat, 'suivi');
    assert.equal(await salle(), 'read');
    const annule = await demander(awa, 'annuler', fait.corps.annuler);
    assert.equal(annule.status, 200, annule.texte);
    assert.equal(await salle(), undefined);
  } finally { await banc.fermer(); }
});
