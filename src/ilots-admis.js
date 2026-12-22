// Règles du code écrit à la main (docs/code-specifique.md) : ce qu'une partie à implémenter n'a pas le droit
// d'employer. Une lecture du texte, sans l'exécuter, qui attrape l'erreur et l'imprudence. Ce n'est PAS un
// bac à sable : le code d'une partie s'exécute dans l'application et reste du code de confiance.

/** Une partie écrite à la main emploie ce que son contrat interdit. */
export class IlotRefuse extends Error {
  constructor(fichier, ecarts) {
    super(`${fichier} : cette partie écrite à la main sort de son contrat (docs/code-specifique.md) : ${ecarts.map((e) => `ligne ${e.ligne}, ${e.motif}`).join(' ; ')}`);
    this.name = 'IlotRefuse';
    this.ecarts = ecarts;
  }
}

/**
 * Code sans ses commentaires, le contenu de ses textes remplacé par des blancs : les positions et les lignes restent
 * justes. Les textes sont rendus à part. Dans un gabarit JavaScript, le code de « ${…} » est gardé.
 */
function separer(source, langage) {
  let code = '';
  const textes = [];
  const blanchir = (s) => s.replace(/[^\n]/g, ' ');
  const gabarits = []; // profondeur d'accolades de chaque « ${ » ouvert
  let i = 0;
  const texteJusqua = (fin, debut) => {
    let j = i + debut;
    while (j < source.length && !source.startsWith(fin, j)) j += source[j] === '\\' ? 2 : 1;
    textes.push({ position: i, valeur: source.slice(i + debut, j) });
    const suivant = Math.min(j + fin.length, source.length);
    code += `"${blanchir(source.slice(i + 1, suivant - 1))}"`;
    i = suivant;
  };
  const morceauDeGabarit = () => {
    const depart = i;
    i += 1;
    while (i < source.length && source[i] !== '`' && !source.startsWith('${', i)) i += source[i] === '\\' ? 2 : 1;
    textes.push({ position: depart, valeur: source.slice(depart + 1, i) });
    const ouvre = source.startsWith('${', i);
    i = Math.min(i + (ouvre ? 2 : 1), source.length);
    code += `"${blanchir(source.slice(depart + 1, i - 1))}${ouvre ? '+' : '"'}`;
    if (ouvre) gabarits.push(0);
  };
  while (i < source.length) {
    const c = source[i];
    if (source.startsWith('//', i)) {
      const fin = source.indexOf('\n', i);
      const j = fin < 0 ? source.length : fin;
      code += blanchir(source.slice(i, j));
      i = j;
    } else if (source.startsWith('/*', i)) {
      const fin = source.indexOf('*/', i + 2);
      const j = fin < 0 ? source.length : fin + 2;
      code += blanchir(source.slice(i, j));
      i = j;
    } else if (langage === 'java' && source.startsWith('"""', i)) texteJusqua('"""', 3);
    else if (c === '"' || c === "'") texteJusqua(c, 1);
    else if (langage === 'js' && c === '`') morceauDeGabarit();
    else if (langage === 'js' && c === '/' && /(?:^|[=(,;:!&|?{}[\]+\-*%<>~]|\breturn|\btypeof|\bcase)\s*$/.test(code.slice(-40)) && !/[\])]\s*$/.test(code.slice(-40))) {
      let j = i + 1;
      let classe = false;
      while (j < source.length && source[j] !== '\n' && (classe || source[j] !== '/')) {
        if (source[j] === '[') classe = true;
        else if (source[j] === ']') classe = false;
        j += source[j] === '\\' ? 2 : 1;
      }
      code += `"${blanchir(source.slice(i + 1, j))}"`;
      i = j + 1;
    } else {
      if (gabarits.length) {
        if (c === '{') gabarits[gabarits.length - 1] += 1;
        else if (c === '}') {
          if (gabarits.at(-1) === 0) {
            gabarits.pop();
            morceauDeGabarit();
            continue;
          }
          gabarits[gabarits.length - 1] -= 1;
        }
      }
      code += c;
      i += 1;
    }
  }
  return { code, textes };
}

/** Relève les écarts d'un code selon des couples [expression, motif]. */
function relever(source, code, regles, admis = () => false) {
  const ecarts = [];
  const ligne = (position) => source.slice(0, position).split('\n').length;
  for (const [expression, motif] of regles) {
    for (const m of code.matchAll(expression)) {
      if (!admis(m)) ecarts.push({ ligne: ligne(m.index + m[0].search(/\S/)), motif: motif.replace('$1', m[1] ?? m[0].trim()) });
    }
  }
  return { ecarts, ligne };
}

const trier = (ecarts) => [...new Map(ecarts.map((e) => [`${e.ligne}|${e.motif}`, e])).values()].sort((a, b) => a.ligne - b.ligne);

const HORLOGE = 'l\'horloge du système : employer « maintenant » ou « aujourdhui », fournis à la partie';
const HASARD = 'le hasard : la même demande doit toujours donner le même résultat';
const ETAT = 'un état gardé entre deux appels';

const REGLES_JS = [
  [/(?<![.\w$])(process|globalThis|global|require|eval|Function|Buffer|WebAssembly|Worker|SharedArrayBuffer|Atomics)(?![\w$]|\s*:)/g, '« $1 » : l\'environnement de l\'application'],
  [/(?<![.\w$])(fetch|XMLHttpRequest|WebSocket|EventSource)(?![\w$]|\s*:)/g, '« $1 » : le réseau, réservé aux services déclarés dans le modèle'],
  [/(?<![.\w$])(setTimeout|setInterval|setImmediate|queueMicrotask|Promise|async|await)(?![\w$]|\s*:)/g, '« $1 » : un travail qui se poursuit hors de la transaction'],
  [/(?<![.\w$])(console)(?![\w$]|\s*:)/g, '« $1 » : le journal, où une donnée personnelle ne doit pas entrer'],
  [/(?<![.\w$])(import|export\s*(?:\*|\{[^}]*\}\s*from))(?![\w$]|\s*:)/g, 'un import : une partie tient dans un seul fichier, sans dépendance'],
  [/(?<![\w$])(constructor|__proto__|prototype)(?![\w$])/g, '« $1 » : l\'intérieur du langage'],
  [/\bDate\s*\.\s*now\b|\bnew\s+Date\s*(?:\(\s*\)|(?![\s(\w]))|(?<!new\s+)(?<![.\w$])Date\s*\(|\bperformance\s*\.\s*now\b/g, HORLOGE],
  [/\bMath\s*\.\s*random\b|(?<![.\w$])crypto(?![\w$]|\s*:)/g, HASARD],
];

/** Écarts d'une partie JavaScript de l'exécution de référence. */
export function ecartsDIlotJs(source) {
  const { code, textes } = separer(source, 'js');
  const { ecarts, ligne } = relever(source, code, REGLES_JS);
  for (const { position, valeur } of textes) {
    if (['constructor', '__proto__', 'prototype'].includes(valeur)) ecarts.push({ ligne: ligne(position), motif: `« ${valeur} » : l'intérieur du langage` });
  }
  let profondeur = 0;
  for (const m of code.matchAll(/[{}()[\]]|\b(?:let|var)\b/g)) {
    if ('{(['.includes(m[0])) profondeur += 1;
    else if ('})]'.includes(m[0])) profondeur -= 1;
    else if (profondeur === 0) ecarts.push({ ligne: ligne(m.index), motif: ETAT });
  }
  return trier(ecarts);
}

const PAQUETAGES_ADMIS = /^(?:java\.util(?:\.function|\.stream|\.regex)?|java\.math|java\.text|java\.time(?:\.\w+)?|defar\.socle\.ilots|defar\.ilots(?:\.\w+)*)$/;

const REGLES_JAVA = [
  [/(?<![.\w])(System|Runtime|Process|ProcessBuilder|ClassLoader|ModuleLayer|StackWalker|ServiceLoader|SecurityManager)(?!\w)/g, '« $1 » : l\'environnement de l\'application'],
  [/(?<![.\w])(Thread|ThreadLocal|InheritableThreadLocal|ThreadGroup|Timer|TimerTask)(?!\w)|\.(parallelStream|parallel)\b/g, 'un travail hors de la transaction'],
  [/\.(getClass|forName|getClassLoader)\b|(?<![.\w])(?:getClass)\s*\(|\.class\./g, 'la réflexion : l\'intérieur de l\'application'],
  [/(?<![.\w])Class(?!\w)/g, 'la réflexion : l\'intérieur de l\'application'],
  [/\bnative\b/g, 'du code natif'],
  [/(?:\.|::)(?:now|systemUTC|systemDefaultZone|tickSeconds|tickMinutes|tickMillis)\b|\bnew (?:Date|GregorianCalendar) ?\( ?\)|\bCalendar\.getInstance\b/g, HORLOGE],
  [/\bMath(?:\.|::)random\b|\bUUID(?:\.|::)randomUUID\b|(?<![.\w])(?:Random|SplittableRandom)(?!\w)|\.shuffle\b/g, HASARD],
  [/\.printStackTrace\b/g, 'le journal, où une donnée personnelle ne doit pas entrer'],
  [/\bstatic\s*\{/g, ETAT],
];

/** Écarts d'une partie Java de la cible spring-react. */
export function ecartsDIlotJava(source) {
  // Java lit les échappements \uXXXX avant tout le reste, commentaires et textes compris.
  const lisible = source.replace(/\\u+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  // Un nom peut s'écrire avec des blancs autour de ses points : ils passent après le point, sans déplacer les lignes.
  const code = separer(lisible, 'java').code.replace(/\s+(?=\.)/g, (b) => b.replace(/[^\n]/g, '')).replace(/\.[^\S\n]+/g, '.');
  const plat = code.replace(/\n(?=\s*\.)|(?<=\.)\n\s*/g, '');
  const ecarts = [];
  const lignes = (texte, position) => texte.slice(0, position).split('\n').length;
  for (const m of plat.matchAll(/^\s*import\s+(static\s+)?([\w.]+(?:\.\*)?)\s*;/gm)) {
    const noms = m[2].split('.');
    // Paquetage : les segments qui précèdent la première majuscule (ou le « * »).
    const coupe = noms.findIndex((n) => /^[A-Z*]/.test(n));
    const paquetage = noms.slice(0, coupe < 0 ? -1 : coupe).join('.');
    if (!PAQUETAGES_ADMIS.test(paquetage) && !/^java\.lang\.Math\./.test(m[2])) ecarts.push({ ligne: lignes(plat, m.index + m[0].search(/\S/)), motif: `l'import de ${m[2]} : seuls le contrat du socle et les bibliothèques de calcul du langage sont admis` });
  }
  const { ecarts: autres } = relever(plat, plat, REGLES_JAVA);
  ecarts.push(...autres);
  // Nom complet employé sans import : « java.nio.file.Files.readString(…) ».
  for (const m of plat.matchAll(/(?<![.\w])((?:[a-z_]\w*\.)+)([A-Z]\w*)/g)) {
    const paquetage = m[1].slice(0, -1);
    const racine = paquetage.split('.')[0];
    const avant = plat.slice(plat.lastIndexOf('\n', m.index) + 1, m.index);
    if (/^\s*(?:import|package)\b/.test(avant)) continue;
    if (/^(?:java|javax|jakarta|defar|org|com|net|io|sun|jdk|ch|eu|tools)$/.test(racine) && !PAQUETAGES_ADMIS.test(paquetage)) {
      ecarts.push({ ligne: lignes(plat, m.index), motif: `« ${m[0]} » : seuls le contrat du socle et les bibliothèques de calcul du langage sont admis` });
    }
  }
  for (const position of champsModifiables(plat)) ecarts.push({ ligne: lignes(plat, position), motif: ETAT });
  return trier(ecarts);
}

/** Positions des champs non « final » d'une classe : ceux de la classe du fichier, et tout champ « static ». */
function champsModifiables(code) {
  const positions = [];
  const sansAnnotations = code.replace(/@\w+(?:\.\w+)*(?:\s*\([^()]*\))?/g, (a) => a.replace(/[^\n]/g, ' '));
  let profondeur = 0;
  let debut = 0;
  let dansValeur = false;
  for (let i = 0; i < sansAnnotations.length; i++) {
    const c = sansAnnotations[i];
    if (c === '=' && !dansValeur && !/[=!<>]/.test(sansAnnotations[i - 1]) && sansAnnotations[i + 1] !== '=') {
      juger(sansAnnotations.slice(debut, i), debut);
      if (profondeur === 1) dansValeur = true;
    }
    if (c === '{') profondeur += 1;
    if (c === '}') profondeur -= 1;
    if (c === ';' || c === '{' || c === '}') {
      if (c === ';' && !dansValeur) juger(sansAnnotations.slice(debut, i), debut);
      if (c === ';' && profondeur === 1) dansValeur = false;
      debut = i + 1;
    }
  }
  return positions;

  function juger(texte, depart) {
    if (dansValeur || texte.includes('(') || !texte.trim() || /\bfinal\b/.test(texte)) return;
    if (/^\s*(?:import|package|return|throw)\b/.test(texte)) return;
    if (/\bstatic\b/.test(texte) || (profondeur === 1 && /[\w>\]]\s+\w+(?:\s*,\s*\w+)*\s*$/.test(texte))) positions.push(depart + texte.search(/\S/));
  }
}

/** Refuse une partie qui sort de son contrat. `fichier` : nom à citer ; son extension dit le langage. */
export function controlerIlot(fichier, source) {
  const ecarts = fichier.endsWith('.java') ? ecartsDIlotJava(source) : ecartsDIlotJs(source);
  if (ecarts.length) throw new IlotRefuse(fichier, ecarts);
}
