// Studio Web : page « Membres » (docs/design/maquettes/UX-E/). Côté serveur. Personnes et projets fictifs. Le parcours
// à deux : clients/studio/e2e/cadre-web.spec.ts et tests/studio-nouveau-web.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ouvrirBanc } from './studio-web/banc.js';

const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple', fatou: 'Fatou Exemple' };

test('membres : des noms seulement, un geste change une chose à la fois, une personne rétrogradée perd la main', async () => {
  const banc = await ouvrirBanc();
  try {
    for (const [n, nom] of Object.entries(NOMS)) banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom });
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable' });
    const [awa, moussa] = [await banc.connecter('awa'), await banc.connecter('moussa')];
    const S = '/studio/projets/gestion-salles';
    const M = `${S}/membres`;

    // Un responsable choisit parmi les personnes admises ; les autres membres ne voient que ceux du projet.
    const vu = (await moussa.appeler('GET', M)).corps;
    assert.deepEqual(vu.membres.map((m) => m.nom).sort(), ['Awa Exemple', 'Moussa Exemple']);
    assert.ok(vu.admissibles.some((p) => p.id === banc.idDe('fatou') && p.nom === 'Fatou Exemple'));
    assert.equal(vu.assistantActif, false);
    assert.ok(!JSON.stringify(vu).includes('fatou@exemple.test'), 'aucun identifiant tant que les noms suffisent');
    const parAwa = (await awa.appeler('GET', M)).corps;
    assert.deepEqual([parAwa.admissibles, parAwa.auteurs], [undefined, undefined]);

    // Deux personnes du même nom : l'identifiant les distingue, pour le responsable seulement.
    banc.registre.admettre({ identifiant: 'awa.bis@exemple.test', nom: 'Awa Exemple' });
    const homonymes = (await moussa.appeler('GET', M)).corps;
    assert.equal(homonymes.membres.find((m) => m.nom === 'Awa Exemple').identifiant, 'awa@exemple.test');
    assert.equal(homonymes.admissibles.find((m) => m.nom === 'Awa Exemple').identifiant, 'awa.bis@exemple.test');
    assert.ok(!(await awa.appeler('GET', M)).texte.includes('@exemple.test'));

    // Le droit et l'assistant se changent séparément ; l'autre garde sa valeur.
    const id = banc.idDe('awa');
    const lu = (r) => { const m = r.corps.membres.find((x) => x.id === id); return [m.droit, m.assistant]; };
    assert.deepEqual(lu(await moussa.appeler('POST', M, { personne: id, assistant: true })), ['concepteur', true]);
    assert.equal((await awa.appeler('POST', `${S}/main`, { action: 'prendre' })).status, 200);
    assert.deepEqual(lu(await moussa.appeler('POST', M, { personne: id, droit: 'lecteur' })), ['lecteur', true]);
    assert.equal((await moussa.appeler('GET', S)).corps.main, null);
    assert.equal((await moussa.appeler('POST', M, { personne: id })).status, 400);
    assert.equal((await moussa.appeler('POST', M, { personne: 'u000000000000', droit: 'lecteur' })).corps.code, 'personne-non-admise');
    assert.equal((await moussa.appeler('POST', M, { personne: banc.idDe('fatou'), assistant: true })).corps.code, 'membre-absent');
    assert.equal((await moussa.appeler('POST', M, { personne: banc.idDe('moussa'), droit: 'lecteur' })).corps.code, 'dernier-responsable');
    const journal = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.acte === 'membre-defini' && l.personne === id && l.par);
    assert.deepEqual(journal.map((l) => [l.droit, l.assistant]), [[undefined, true], ['lecteur', undefined]]);

    // Nom du projet : un responsable le change, l'adresse reste ; un autre membre ne le peut pas.
    assert.equal((await awa.appeler('POST', `${S}/nom`, { libelle: 'Autre nom' })).status, 403);
    assert.equal((await moussa.appeler('POST', `${S}/nom`, { libelle: '   ' })).status, 400);
    assert.deepEqual((await moussa.appeler('POST', `${S}/nom`, { libelle: 'Salles du site' })).corps, { id: 'gestion-salles', libelle: 'Salles du site' });
    assert.equal((await awa.appeler('GET', S)).corps.libelle, 'Salles du site');
    const renommes = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.acte === 'projet-renomme');
    assert.equal(renommes.length, 1);
    assert.ok(!JSON.stringify(renommes).includes('Salles du site'), 'le journal ne garde pas ce qui est saisi');
  } finally { await banc.fermer(); }
});

