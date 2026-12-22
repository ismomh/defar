// Audit des composants tiers d'une application fabriquée (docs/modele-de-menace.md, « Dépendances ») :
// bibliothèques Java du socle et bibliothèques de l'interface web, confrontées aux failles publiées dans la base
// ouverte OSV (https://osv.dev, sans compte ; elle reprend les avis de GitHub). Seuls des noms et des versions
// de composants publics y sont envoyés. Une faille élevée ou critique, ou sans gravité connue, fait échouer.
//
//   node cibles/spring-react/outils/audit-dependances.mjs [<liste CycloneDX>.json …]
//
// Sans argument : le socle et le client du dépôt. Avec : les listes jointes à une livraison (docs/livraison.md).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { composantsDuVerrou } from '../cible.js';

const CIBLE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://api.osv.dev/v1';
const TAILLE_D_UN_LOT = 500;
/** Gravités des avis qui n'arrêtent pas : signalées seulement. */
const TOLEREES = new Set(['LOW', 'MODERATE', 'MEDIUM']);
const GRAVITES = { LOW: 'faible', MODERATE: 'modérée', MEDIUM: 'modérée', HIGH: 'élevée', CRITICAL: 'critique' };

/** Appel de la base OSV, repris deux fois : une base injoignable fait échouer l'audit, jamais passer. */
export async function interrogerOsv(chemin, corps = null, { appeler = fetch, attendre = (ms) => new Promise((r) => { setTimeout(r, ms); }) } = {}) {
  for (let essai = 1; ; essai++) {
    try {
      const reponse = await appeler(`${BASE}${chemin}`, {
        ...(corps ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corps) } : {}),
        signal: AbortSignal.timeout(30_000),
      });
      if (!reponse.ok) throw new Error(`réponse ${reponse.status}`);
      return await reponse.json();
    } catch (e) {
      if (essai === 3) throw new Error(`la base des failles ne répond pas (${BASE}${chemin}) : ${e.message}`, { cause: e });
      await attendre(essai * 2_000);
    }
  }
}

/** Adresse de paquet sans ses précisions (« ?type=jar »), que la base ne connaît pas. */
const adresse = (purl) => purl.replace(/[?#].*$/, '');

/** Identifiants des failles de chaque composant : adresse → [identifiants]. */
async function identifiants(purls, interroger) {
  const trouves = new Map();
  for (let i = 0; i < purls.length; i += TAILLE_D_UN_LOT) {
    let requetes = purls.slice(i, i + TAILLE_D_UN_LOT).map((purl) => ({ package: { purl } }));
    while (requetes.length) {
      const { results } = await interroger('/querybatch', { queries: requetes });
      if (!Array.isArray(results) || results.length !== requetes.length) throw new Error('la base des failles a rendu une réponse incomplète');
      const suite = [];
      results.forEach((resultat, n) => {
        const purl = requetes[n].package.purl;
        for (const { id } of resultat?.vulns ?? []) trouves.set(purl, [...(trouves.get(purl) ?? []), id]);
        if (resultat?.next_page_token) suite.push({ package: { purl }, page_token: resultat.next_page_token });
      });
      requetes = suite;
    }
  }
  return trouves;
}

/**
 * @param {{ composants: { purl?: string }[], exceptions?: { id: string, raison: string, jusqua: string }[],
 *   interroger?: typeof interrogerOsv, aujourdhui?: string }} options `exceptions` : failles examinées et admises
 *   jusqu'à une date incluse
 * @returns {Promise<{ ok: boolean, examines: number, failles: object[], erreurs: string[] }>}
 */
export async function auditer({ composants, exceptions = [], interroger = interrogerOsv, aujourdhui = new Date().toISOString().slice(0, 10) }) {
  const erreurs = [];
  const purls = [...new Set(composants.map((c) => c.purl).filter(Boolean).map(adresse))].sort();
  if (!purls.length) erreurs.push('aucun composant à examiner : la liste est vide');
  for (const e of exceptions) {
    if (!e.id || !e.raison || !/^\d{4}-\d{2}-\d{2}$/.test(e.jusqua ?? '')) erreurs.push(`exception ${e.id ?? 'sans identifiant'} : il faut « id », « raison » et « jusqua » (AAAA-MM-JJ)`);
  }
  const trouves = purls.length ? await identifiants(purls, interroger) : new Map();
  const avis = new Map();
  for (const id of new Set([...trouves.values()].flat())) avis.set(id, await interroger(`/vulns/${encodeURIComponent(id)}`));
  const failles = [];
  for (const [purl, ids] of trouves) {
    for (const id of ids) {
      const a = avis.get(id);
      if (a.withdrawn) continue;
      const noms = [id, ...(a.aliases ?? [])];
      const gravite = String(a.database_specific?.severity ?? '').toUpperCase();
      const exception = exceptions.find((e) => noms.includes(e.id));
      const admise = Boolean(exception && exception.jusqua >= aujourdhui);
      const corrigeeEn = [...new Set((a.affected ?? []).filter((x) => !x.package?.purl || adresse(purl).startsWith(`${adresse(x.package.purl)}@`))
        .flatMap((x) => x.ranges ?? []).flatMap((r) => r.events ?? []).map((e) => e.fixed).filter(Boolean))];
      failles.push({
        composant: purl, id, autresNoms: a.aliases ?? [], resume: a.summary ?? '', gravite: GRAVITES[gravite] ?? 'inconnue', corrigeeEn,
        bloquante: !TOLEREES.has(gravite) && !admise, ...(exception ? { exception: { ...exception, expiree: !admise } } : {}),
      });
    }
  }
  return { ok: !erreurs.length && !failles.some((f) => f.bloquante), examines: purls.length, failles, erreurs };
}

export function rapport({ ok, examines, failles, erreurs }) {
  const lignes = [`${examines} composant(s) examiné(s), ${failles.length} faille(s) connue(s), ${failles.filter((f) => f.bloquante).length} bloquante(s)`];
  for (const e of erreurs) lignes.push(`✗ ${e}`);
  for (const f of [...failles].sort((a, b) => Number(b.bloquante) - Number(a.bloquante))) {
    const motif = f.exception ? (f.exception.expiree ? ` ; exception expirée le ${f.exception.jusqua}` : ` ; admise jusqu'au ${f.exception.jusqua} : ${f.exception.raison}`) : '';
    lignes.push(`${f.bloquante ? '✗' : '·'} ${f.composant} : ${f.id}, gravité ${f.gravite}, ${f.resume}${f.corrigeeEn.length ? ` ; corrigée en ${f.corrigeeEn.join(', ')}` : ''}${motif}`);
  }
  lignes.push(ok ? 'Audit réussi : aucune faille élevée ou critique connue.' : 'Audit refusé : monter la version du composant, ou consigner une exception datée dans cibles/spring-react/audit-exceptions.json.');
  return lignes.join('\n');
}

/** Composants du dépôt : dépendances du socle à l'exécution (hors tests), et celles du client web. */
function composantsDuDepot() {
  const sortie = mkdtempSync(join(tmpdir(), 'defar-audit-'));
  try {
    execFileSync('mvn', ['-B', '-q', '-f', join(CIBLE, 'pom.xml'), '-pl', 'socle', 'org.cyclonedx:cyclonedx-maven-plugin:makeBom',
      '-DoutputFormat=json', `-DoutputDirectory=${sortie}`, '-DoutputName=socle'], { stdio: ['ignore', 'inherit', 'inherit'] });
    return [
      ...JSON.parse(readFileSync(join(sortie, 'socle.json'), 'utf8')).components,
      ...composantsDuVerrou(JSON.parse(readFileSync(join(CIBLE, '../../clients/web/package-lock.json'), 'utf8'))).components,
    ];
  } finally {
    rmSync(sortie, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const listes = process.argv.slice(2);
    const composants = listes.length ? listes.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')).components ?? []) : composantsDuDepot();
    const bilan = await auditer({ composants, exceptions: JSON.parse(readFileSync(join(CIBLE, 'audit-exceptions.json'), 'utf8')) });
    console.log(rapport(bilan));
    process.exitCode = bilan.ok ? 0 : 1;
  } catch (e) {
    console.error(`Audit impossible : ${e.message}`);
    process.exitCode = 2;
  }
}
