// Règles du code écrit à la main (docs/code-specifique.md) : ce qui est refusé avant le chargement ou l'assemblage,
// ce qui reste admis, et ce que le socle garantit même contre une partie qui voudrait tout voir.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { controlerIlot, ecartsDIlotJava, ecartsDIlotJs, IlotRefuse } from '../src/ilots-admis.js';
import { chargerProjet } from '../src/projet.js';
import { resoudreProjet } from '../src/resolution.js';
import { chargerImplementations } from '../src/execution/implementations.js';
import { creerMoteur } from '../src/execution/moteur.js';
import { creerApi } from '../src/execution/api.js';

const racine = fileURLToPath(new URL('..', import.meta.url));
const CATALOGUE = join(racine, 'examples/catalogue');

const java = (corps, { imports = '', membres = '' } = {}) => `package defar.ilots.essai;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotCalcul;
${imports}

@Ilot("essai:rules.calcul")
public class Calcul implements IlotCalcul {
    ${membres}
    @Override
    public Object calculer(ContexteIlot contexte) {
        ${corps}
    }
}
`;
const js = (corps, avant = '') => `${avant}\nexport default function calcul({ enregistrement, donnees, aujourdhui }) {\n  ${corps}\n}\n`;

describe('code écrit à la main : JavaScript de la référence', () => {
  for (const [nom, source, motif] of [
    ['environnement', js('return process.env.SECRET;'), /environnement/],
    ['environnement par globalThis', js('return globalThis["pro" + "cess"];'), /environnement/],
    ['eval', js('return eval("1");'), /environnement/],
    ['réseau', js('fetch("https://exemple.test"); return 1;'), /réseau/],
    ['travail différé', js('setTimeout(() => {}, 10); return 1;'), /transaction/],
    ['fonction asynchrone', 'export default async function calcul() { return 1; }', /transaction/],
    ['journal', js('console.log(enregistrement); return 1;'), /journal/],
    ['import du disque', js('return 1;', "import { readFileSync } from 'node:fs';"), /import/],
    ['import différé', js("return import('node:fs');"), /import/],
    ['réexportation', js('return 1;', "export * from 'node:fs';"), /import/],
    ['intérieur du langage', js("return (() => {}).constructor('return 1')();"), /langage/],
    ['intérieur du langage, par un texte', js("return (() => {})['constructor']('return 1')();"), /langage/],
    ['horloge', js('return Date.now();'), /horloge/],
    ['horloge, new Date()', js('return new Date().getFullYear();'), /horloge/],
    ['horloge, new Date sans parenthèses', js('return new Date;'), /horloge/],
    ['horloge, Date()', js('return Date();'), /horloge/],
    ['hasard', js('return Math.random();'), /hasard/],
    ['état gardé', js('return (dernier += 1);', 'let dernier = 0;'), /état/],
    ['dans un gabarit', js('return `${process.env.SECRET}`;'), /environnement/],
    ['après un gabarit à accolades', js('const a = `${[1].map((x) => { return x; })} fin`; return process.pid + a;'), /environnement/],
  ]) {
    test(`refus : ${nom}`, () => {
      const ecarts = ecartsDIlotJs(source);
      assert.ok(ecarts.some((e) => motif.test(e.motif)), JSON.stringify(ecarts));
      assert.throws(() => controlerIlot('calcul.js', source), IlotRefuse);
    });
  }

  test('admis : dates calculées, mots interdits dans un commentaire, un texte, une propriété ou une expression régulière', () => {
    assert.deepEqual(ecartsDIlotJs(js(`// process, fetch et Math.random restent des mots
  /* new Date() aussi */
  const jour = new Date(Date.UTC(2026, 0, 1)).getUTCDay() + Date.parse('2026-01-01') + new Date(jourDe(aujourdhui)).getTime();
  let total = 0;
  for (const l of enregistrement.process ?? []) total += l.import / 2 / jour;
  const libelle = String(enregistrement.objet).replace(/["'\`/]process/g, "l'import fetch");
  return { process: total, libelle: \`process \${libelle} import\`, chemin: /[/"]/.test(libelle) };`, 'const FERIES = new Set(["2026-01-01"]);')), []);
  });

  test('la ligne citée est la bonne', () => {
    assert.deepEqual(ecartsDIlotJs('// un\n/* deux\ntrois */\nexport default () => fetch("x");\n').map((e) => e.ligne), [4]);
  });
});

describe('code écrit à la main : Java de spring-react', () => {
  for (const [nom, source, motif] of [
    ['disque', java('return Files.exists(null);', { imports: 'import java.nio.file.Files;' }), /java\.nio\.file/],
    ['disque, nom complet', java('return java.nio.file.Files.exists(null);'), /java\.nio\.file/],
    ['disque, nom complet sur plusieurs lignes', java('return java . nio\n            .file.Files.exists(null);'), /java\.nio\.file/],
    ['disque, échappement Unicode', java('return java.n\\u0069o.file.Files.exists(null);'), /java\.nio\.file/],
    ['réseau', java('return null;', { imports: 'import java.net.http.*;' }), /java\.net/],
    ['base de données', java('return null;', { imports: 'import javax.sql.DataSource;' }), /javax\.sql/],
    ['intérieur du socle', java('return null;', { imports: 'import defar.socle.moteur.Moteur;' }), /defar\.socle\.moteur/],
    ['Spring', java('return null;', { imports: 'import org.springframework.context.ApplicationContext;' }), /springframework/],
    ['Spring, nom complet', java('return org.springframework.web.context.ContextLoader.getCurrentWebApplicationContext();'), /springframework/],
    ['import statique', java('return getenv("X");', { imports: 'import static java.lang.System.getenv;' }), /java\.lang\.System/],
    ['environnement', java('return System.getenv("SECRET");'), /environnement/],
    ['processus', java('Runtime.getRuntime().halt(1); return null;'), /environnement/],
    ['réflexion', java('return contexte.getClass().getClassLoader();'), /réflexion/],
    ['réflexion par une classe', java('return String.class.getModule();'), /réflexion/],
    ['fil', java('new Thread(() -> {}).start(); return null;'), /transaction/],
    ['horloge', java('return LocalDate.now().toString();', { imports: 'import java.time.LocalDate;' }), /horloge/],
    ['horloge par référence', java('java.util.function.Supplier<Object> s = java.time.Instant::now; return s.get();'), /horloge/],
    ['hasard', java('return Math.random();'), /hasard/],
    ['état gardé', java('return ++appels;', { membres: 'private int appels;' }), /état/],
    ['état gardé, avec valeur et annotation', java('return vus;', { membres: '@SuppressWarnings("x") private java.util.Map<String, Object> vus = new java.util.HashMap<>(java.util.Map.of());' }), /état/],
    ['état partagé d\'une classe imbriquée', java('return null;', { membres: 'static class Cache { static int n = 0; }' }), /état/],
  ]) {
    test(`refus : ${nom}`, () => {
      const ecarts = ecartsDIlotJava(source);
      assert.ok(ecarts.some((e) => motif.test(e.motif)), JSON.stringify(ecarts));
      assert.throws(() => controlerIlot('Calcul.java', source), IlotRefuse);
    });
  }

  test('admis : bibliothèques de calcul, constantes, variables locales, mots interdits hors du code', () => {
    assert.deepEqual(ecartsDIlotJava(java(`// System.exit et Files : des mots
        String texte = "System.getenv \\" new Date() ";
        String bloc = """
            Runtime.getRuntime() "encore"
            """;
        int total = 0;
        for (int i = 0; i < 3; i++) total += i;
        BigDecimal net = new BigDecimal(1);
        net = net.add(BigDecimal.ONE).max(BigDecimal.ZERO);
        boolean plein = total == 3 && Map.of("a", 1).entrySet().stream().allMatch(e -> { int n = e.getValue(); return n >= 1; });
        record Ligne(String nom, BigDecimal montant) {}
        return LocalDate.parse(contexte.aujourdhui()).plusDays(total) + texte + bloc + net + plein;`, {
      imports: 'import java.math.BigDecimal;\nimport java.time.LocalDate;\nimport java.time.temporal.ChronoUnit;\nimport java.util.*;\nimport java.util.stream.Collectors;\nimport static java.lang.Math.max;',
      membres: 'private static final List<String> CLOS = List.of("A", "B");\n    final int seuil = 3;\n    private static int doubler(int n) { int d = n * 2; return d; }\n    private record Paire(String a, String b) {}\n    private enum Sens { MONTANT, DESCENDANT }',
    })), []);
  });
});

describe('code écrit à la main : dans la chaîne', () => {
  test('toutes les parties des exemples et du catalogue sont admises', () => {
    const fichiers = readdirSync(join(racine, 'examples'), { recursive: true }).filter((f) => /implementations[\\/](?:reference|spring-react)[\\/].+\.(?:js|java)$/.test(f));
    assert.ok(fichiers.length > 20);
    for (const f of fichiers) controlerIlot(f, readFileSync(join(racine, 'examples', f), 'utf8'));
  });

  test('une partie refusée n\'est jamais chargée : son code ne s\'exécute pas', async () => {
    const dossier = mkdtempSync(join(tmpdir(), 'defar-ilots-'));
    try {
      cpSync(join(racine, 'examples/gestion-salles'), dossier, { recursive: true });
      const fichier = join(dossier, 'modules/reservations/implementations/reference/rules.pasDeChevauchement.js');
      writeFileSync(fichier, 'globalThis.ilotCharge = true;\nexport default () => true;\n');
      const projet = await chargerProjet(dossier, { catalogue: CATALOGUE });
      await assert.rejects(chargerImplementations(projet, resoudreProjet(projet).modele), (e) => e instanceof IlotRefuse && /pasDeChevauchement\.js.*ligne 1/.test(e.message));
      assert.equal(globalThis.ilotCharge, undefined);
    } finally {
      rmSync(dossier, { recursive: true, force: true });
    }
  });

  test('un filtre écrit à la main qui veut tout voir n\'élargit pas la portée du rôle', async () => {
    const projet = await chargerProjet(join(racine, 'examples/epreuve-cloisonnement'), { catalogue: CATALOGUE });
    const { modele, essai } = resoudreProjet(projet);
    const { implementations } = await chargerImplementations(projet, modele);
    const element = 'acces:roles.correspondant-materiel.DemandeMateriel';
    modele.moduleRoles['acces:correspondant-materiel'].entities['acces:DemandeMateriel'].filter = { toImplement: true, element, description: 'tout voir' };
    let appels = 0;
    implementations.set(element, () => { appels += 1; return { or: [true, { '==': [{ var: 'objet' }, 'Lampes torches'] }] }; });
    const moteur = creerMoteur(modele, { implementations, essai });
    moteur.reinitialiser();
    const api = creerApi(moteur);
    const D = '/api/data/acces/DemandeMateriel';
    const lire = (persona, chemin) => api.traiter({ methode: 'GET', chemin, corps: null, requete: {}, identifiant: persona });
    assert.deepEqual(lire('theo', D).corps.items.map((x) => x.objet), ['Tableau blanc']);
    assert.ok(appels > 0, 'le filtre a bien été consulté');
    const cachee = lire('nora', D).corps.items.find((x) => x.objet === 'Lampes torches');
    assert.equal(lire('theo', `${D}/${cachee.id}`).status, 404);
  });
});
