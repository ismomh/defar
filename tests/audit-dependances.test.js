// Audit des composants tiers (cibles/spring-react/outils/audit-dependances.mjs), contre une base de failles simulée :
// ce qui arrête, ce qui est signalé, les exceptions datées, et une base muette qui n'est jamais un succès.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { auditer, interrogerOsv, rapport } from '../cibles/spring-react/outils/audit-dependances.mjs';

const A = 'pkg:maven/org.exemple/lecteur@1.0.0';
const B = 'pkg:npm/%40exemple/grille@2.0.0';
const composants = [{ purl: `${A}?type=jar` }, { purl: B }, { purl: `${A}?type=jar` }, { name: 'sans adresse' }];
const avisDe = (id, gravite, plus = {}) => ({ id, summary: `défaut ${id}`, ...(gravite ? { database_specific: { severity: gravite } } : {}), ...plus });

/** Base simulée : `failles` adresse → identifiants, `avis` identifiant → avis ; garde ce qu'on lui demande. */
function base(failles, avis) {
  const demandes = [];
  return {
    demandes,
    interroger: async (chemin, corps) => {
      demandes.push([chemin, corps]);
      if (chemin === '/querybatch') return { results: corps.queries.map((q) => (failles[q.package.purl]?.length ? { vulns: failles[q.package.purl].map((id) => ({ id })) } : {})) };
      return avis[decodeURIComponent(chemin.replace('/vulns/', ''))];
    },
  };
}

test('sans faille : réussi, et seules des adresses de paquets publics sont envoyées, une fois chacune', async () => {
  const b = base({}, {});
  const bilan = await auditer({ composants, interroger: b.interroger });
  assert.equal(bilan.ok, true);
  assert.equal(bilan.examines, 2);
  assert.deepEqual(b.demandes, [['/querybatch', { queries: [{ package: { purl: A } }, { package: { purl: B } }] }]]);
});

for (const [gravite, ok] of [['CRITICAL', false], ['HIGH', false], [null, false], ['MODERATE', true], ['LOW', true]]) {
  test(`gravité ${gravite ?? 'absente'} : ${ok ? 'signalée' : 'refusée'}`, async () => {
    const plus = { affected: [{ package: { purl: 'pkg:maven/org.exemple/lecteur' }, ranges: [{ events: [{ introduced: '0' }, { fixed: '1.0.1' }] }] }, { package: { purl: 'pkg:maven/org.exemple/autre' }, ranges: [{ events: [{ fixed: '9' }] }] }] };
    const bilan = await auditer({ composants, interroger: base({ [A]: ['GHSA-1'] }, { 'GHSA-1': avisDe('GHSA-1', gravite, plus) }).interroger });
    assert.equal(bilan.ok, ok);
    assert.deepEqual(bilan.failles[0].corrigeeEn, ['1.0.1']);
    assert.match(rapport(bilan), /lecteur@1\.0\.0 : GHSA-1.*corrigée en 1\.0\.1/);
  });
}

test('une exception vaut par n\'importe quel nom de la faille, jusqu\'à sa date incluse', async () => {
  const b = base({ [A]: ['GHSA-1'] }, { 'GHSA-1': avisDe('GHSA-1', 'HIGH', { aliases: ['CVE-2026-1'] }) });
  const exceptions = [{ id: 'CVE-2026-1', raison: 'fonction jamais appelée', jusqua: '2026-12-31' }];
  assert.equal((await auditer({ composants, exceptions, interroger: b.interroger, aujourdhui: '2026-12-31' })).ok, true);
  const apres = await auditer({ composants, exceptions, interroger: b.interroger, aujourdhui: '2027-01-01' });
  assert.equal(apres.ok, false);
  assert.match(rapport(apres), /exception expirée/);
  assert.equal((await auditer({ composants, exceptions: [{ id: 'CVE-2026-1' }], interroger: b.interroger })).ok, false, 'sans raison ni date');
});

test('un avis retiré ne compte pas ; les pages suivantes sont lues', async () => {
  const pages = [];
  const interroger = async (chemin, corps) => {
    if (chemin !== '/querybatch') return avisDe(chemin.slice(7), chemin.endsWith('GHSA-2') ? 'CRITICAL' : 'HIGH', chemin.endsWith('GHSA-1') ? { withdrawn: '2026-01-01T00:00:00Z' } : {});
    pages.push(corps.queries);
    return corps.queries[0].page_token ? { results: [{ vulns: [{ id: 'GHSA-2' }] }] } : { results: [{ vulns: [{ id: 'GHSA-1' }], next_page_token: 'suite' }, {}] };
  };
  const bilan = await auditer({ composants, interroger });
  assert.deepEqual(pages[1], [{ package: { purl: A }, page_token: 'suite' }]);
  assert.deepEqual(bilan.failles.map((f) => [f.id, f.bloquante]), [['GHSA-2', true]]);
});

test('une liste vide, une réponse incomplète ou une base muette ne sont jamais un succès', async () => {
  assert.equal((await auditer({ composants: [], interroger: base({}, {}).interroger })).ok, false);
  await assert.rejects(auditer({ composants, interroger: async () => ({ results: [] }) }), /incomplète/);
  let appels = 0;
  const muette = () => interrogerOsv('/querybatch', {}, { appeler: async () => { appels += 1; return { ok: false, status: 503 }; }, attendre: async () => {} });
  await assert.rejects(muette(), /ne répond pas.*503/);
  assert.equal(appels, 3);
});
