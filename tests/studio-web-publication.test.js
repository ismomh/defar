// Studio Web : demander la publication, publier, versions (docs/design/maquettes/UX-E/). Côté serveur. Personnes et
// projets fictifs. Le parcours à deux : clients/studio/e2e/cadre-web.spec.ts et tests/studio-nouveau-web.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renommagesRepris } from '../src/assistant/brouillon.js';
import { auteursDuBrouillon } from '../src/studio-web/publications.js';
import { ouvrirBanc } from './studio-web/banc.js';

const NOMS = { awa: 'Awa Exemple', moussa: 'Moussa Exemple', khady: 'Khady Exemple', fatou: 'Fatou Exemple' };

test('repartir d\'une version ne perd aucun renommage : ceux qu\'elle ignore sont défaits, du dernier au premier', () => {
  const membre = { kind: 'member', module: 'm', entity: 'Salle', from: 'note', to: 'remarque' };
  const entite = { kind: 'entity', module: 'm', from: 'Salle', to: 'Piece' };
  assert.deepEqual(renommagesRepris([membre, entite], [membre]), [membre, entite, { kind: 'entity', module: 'm', from: 'Piece', to: 'Salle' }]);
  assert.deepEqual(renommagesRepris([membre, entite], []).slice(2).map((r) => [r.from, r.to]), [['Piece', 'Salle'], ['remarque', 'note']]);
  assert.deepEqual(renommagesRepris([], [membre]), [membre], 'une archive importée garde les siens');
});

test('auteurs du brouillon : étapes et saisies gardées, retours en arrière, jamais ce qui est annulé', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
  assert.deepEqual([...auteursDuBrouillon({
    ouvert: { acteur: d, retours: [{ acteur: c }] },
    etapes: [{ numero: 1, statut: 'active', acteur: a }, { numero: 2, statut: 'annulée', acteur: d }],
    saisies: { lignes: [{ etape: 1, statut: 'faite', acteur: b }, { etape: 1, statut: 'annulée', acteur: d }, { etape: 2, statut: 'faite', acteur: d }] },
  })].sort(), ['a', 'b', 'c']);
});

test('demander, publier, règle « une autre personne », mention d\'échec et comparaison au brouillon', async () => {
  const banc = await ouvrirBanc();
  try {
    const qui = {};
    for (const [n, nom] of Object.entries(NOMS)) { banc.registre.admettre({ identifiant: `${n}@exemple.test`, nom }); }
    await banc.installer('gestion-salles', { awa: 'concepteur', moussa: 'responsable', khady: 'lecteur', fatou: 'responsable' });
    for (const n of Object.keys(NOMS)) qui[n] = await banc.connecter(n);
    const P = '/p/gestion-salles';
    const S = '/studio/projets/gestion-salles';
    const saisir = async (p, texte) => {
      const element = { sorte: 'entite', module: 'reservations', nom: 'Salle' };
      const { corps: f } = await qui[p].appeler('GET', `${P}/api/modele/element?sorte=entite&module=reservations&nom=Salle`);
      return qui[p].appeler('POST', `${P}/api/saisies`, { element, empreinteElement: f.empreinteElement ?? f.empreinte, operation: { op: 'modifierEntite', module: 'reservations', entite: 'Salle', changements: { description: texte } } });
    };
    const contexte = async (p) => (await qui[p].appeler('GET', S)).corps;
    const publier = (p, phrase) => qui[p].appeler('POST', `${P}/api/brouillon/publier`, phrase === undefined ? {} : { phrase });

    assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: 'Rien' })).corps.code, 'sans-brouillon');
    const r = await saisir('awa', 'Salle du siège.');
    assert.equal(r.status, 200, r.texte);

    // Demander : une phrase, la main rendue, visible des autres ; un lecteur ne demande pas.
    assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: ' ' })).corps.code, 'phrase-attendue');
    assert.equal((await qui.khady.appeler('POST', `${S}/demande`, { phrase: 'Moi' })).status, 403);
    assert.equal((await qui.moussa.appeler('POST', `${S}/demande`, { phrase: 'Moi' })).corps.code, 'main-prise');
    assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: 'Décrit la salle' })).status, 201);
    const vu = await contexte('moussa');
    assert.deepEqual([vu.main, vu.demande.par.nom, vu.demande.phrase], [null, 'Awa Exemple', 'Décrit la salle']);
    assert.equal((await qui.khady.appeler('DELETE', `${S}/demande`)).status, 403);
    assert.equal((await qui.awa.appeler('DELETE', `${S}/demande`)).status, 200);
    assert.equal((await contexte('moussa')).demande, null);

    // Une nouvelle saisie l'annule ; prendre la main aussi.
    for (const annuler of [() => saisir('awa', 'Salle du siège, avec écran.'), () => qui.moussa.appeler('POST', `${S}/main`, { action: 'prendre' })]) {
      assert.equal((await qui.awa.appeler('POST', `${S}/demande`, { phrase: 'Décrit la salle' })).status, 201);
      assert.equal((await annuler()).status, 200);
      assert.equal((await contexte('moussa')).demande, null);
    }
    await qui.moussa.appeler('POST', `${S}/main`, { action: 'rendre' });

    // La règle : seul un responsable la change ; qui a modifié ne publie pas, même responsable.
    assert.equal((await qui.awa.appeler('POST', `${S}/reglages`, { autrePersonne: true })).status, 403);
    assert.equal((await saisir('moussa', 'Salle du siège, avec un écran.')).status, 200);
    assert.deepEqual((await qui.moussa.appeler('POST', `${S}/reglages`, { autrePersonne: true })).corps, { autrePersonne: true });
    assert.equal((await qui.moussa.appeler('GET', `${S}/publication`)).corps.autrePersonne, true);
    assert.equal((await qui.fatou.appeler('GET', `${S}/publication`)).corps.autrePersonne, false);
    assert.equal((await publier('moussa', 'Ma version')).corps.code, 'autre-personne-attendue');
    assert.equal((await qui.moussa.appeler('POST', `${S}/demande`, { phrase: 'Décrit la salle' })).status, 201);

    // Publier : phrase obligatoire, et refusée elle n'annule pas la demande ; la main est rendue, la demande est close.
    assert.equal((await publier('fatou')).corps.code, 'phrase-attendue');
    assert.ok((await contexte('fatou')).demande);
    const publiee = await publier('fatou', 'Décrit la salle du siège');
    assert.equal(publiee.status, 200, publiee.texte);
    assert.equal('echecs' in publiee.corps.version, false);
    const apres = await contexte('fatou');
    assert.deepEqual([apres.main, apres.demande, apres.version.phrase], [null, null, 'Décrit la salle du siège']);

    // Un scénario en échec n'empêche pas de publier : la version le porte. Une erreur du modèle, si.
    assert.equal((await saisir('fatou', 'Salle.')).status, 200);
    const brouillon = join(banc.donnees, 'projets/gestion-salles/.defar/brouillon/projet');
    const fichier = join(brouillon, 'modules/reservations/features/reserver-salle/scenarios.json');
    writeFileSync(fichier, readFileSync(fichier, 'utf8').replace('"duree": 1.5,', '"duree": 9,'));
    const etat = (await qui.khady.appeler('GET', `${S}/publication`)).corps;
    assert.equal(etat.erreurs, 0, 'le scénario changé reste valide');
    assert.equal(etat.scenarios.echecs.length, 1);
    assert.match(JSON.stringify((await qui.khady.appeler('GET', `${S}/versions/${apres.version.id}/changements?depuis=brouillon`)).corps.changements), /description/i);
    await qui.moussa.appeler('POST', `${S}/reglages`, { autrePersonne: false });
    assert.equal((await publier('fatou', 'Raccourcit la description')).corps.version.echecs, 1);
    const { versions } = (await qui.khady.appeler('GET', `${S}/versions`)).corps;
    assert.deepEqual(versions.map((v) => [v.phrase, v.echecs ?? 0]), [['Raccourcit la description', 1], ['Décrit la salle du siège', 0], ['Version de départ', 0]]);
    assert.equal((await qui.khady.appeler('GET', `${S}/versions/${versions[0].id}/changements?depuis=brouillon`)).status, 409);

    const journal = readFileSync(banc.registre.journalFichier, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
    for (const [acte, n] of [['publication-demandee', 4], ['demande-retiree', 1], ['regle-de-publication', 2], ['publication', 2]]) assert.equal(journal.filter((x) => x.acte === acte).length, n, acte);
    assert.ok(!JSON.stringify(journal).includes('Décrit la salle'), 'le journal ne porte jamais la phrase');
  } finally { await banc.fermer(); }
});

