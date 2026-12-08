// Lecteur YAML restreint de l'outillage (docs/conception-primitives.md, section 8.2 : un contrat de fournisseur
// est souvent en YAML ; l'opération importerContrat du type « service » le reçoit converti en JSON). Il couvre
// ce qu'écrivent les contrats OpenAPI : correspondances et listes en blocs indentés par des espaces, scalaires
// simples ou entre guillemets (sur une ou plusieurs lignes), blocs littéraux « | » et repliés « > », listes et
// correspondances en ligne ([…], {…}), commentaires, marqueur de début « --- ». Il refuse, en le disant, ce qu'il
// ne couvre pas (ancres, alias, étiquettes, plusieurs documents, tabulations d'indentation) : jamais une lecture
// approximative. Sémantique des scalaires : schéma « core » de YAML 1.2 (yes et no restent des textes).
//
// Écart de réalisation (étape 8) : la conception prévoyait une bibliothèque YAML dans l'outillage ; l'ajout d'une
// dépendance n'a pas été possible ici, d'où ce lecteur, qu'une bibliothèque complète pourra remplacer sans
// changer l'interface (lireYaml(texte) → valeur JSON).

/** Pose une clé comme propriété propre, « __proto__ » compris (une affectation changerait le prototype). */
const poser = (objet, cle, valeur) => Object.defineProperty(objet, cle, { value: valeur, enumerable: true, writable: true, configurable: true });

export class ErreurYaml extends Error {
  constructor(message, ligne) {
    super(ligne ? `ligne ${ligne} : ${message}` : message);
    this.name = 'ErreurYaml';
  }
}

/** Fin de ligne sans commentaire (« # » en tête ou précédé d'un blanc, hors guillemets). */
function sansCommentaire(ligne) {
  let guillemet = null;
  for (let i = 0; i < ligne.length; i += 1) {
    const c = ligne[i];
    if (guillemet) {
      if (c === guillemet) {
        if (guillemet === "'" && ligne[i + 1] === "'") { i += 1; continue; }
        guillemet = null;
      } else if (c === '\\' && guillemet === '"') i += 1;
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s[{,:-]/.test(ligne[i - 1])) guillemet = c;
    } else if (c === '#' && (i === 0 || /\s/.test(ligne[i - 1]))) return ligne.slice(0, i);
  }
  return ligne;
}

/** Position du « : » qui sépare une clé de sa valeur (suivi d'un blanc ou en fin de ligne), hors guillemets et crochets. */
function separateurCle(texte) {
  let guillemet = null;
  let profondeur = 0;
  for (let i = 0; i < texte.length; i += 1) {
    const c = texte[i];
    if (guillemet) {
      if (c === guillemet) {
        if (guillemet === "'" && texte[i + 1] === "'") { i += 1; continue; }
        guillemet = null;
      } else if (c === '\\' && guillemet === '"') i += 1;
      continue;
    }
    if ((c === '"' || c === "'") && (i === 0 || /[\s[{,]/.test(texte[i - 1]))) guillemet = c;
    else if (c === '[' || c === '{') profondeur += 1;
    else if (c === ']' || c === '}') profondeur -= 1;
    else if (c === ':' && profondeur === 0 && (i === texte.length - 1 || /\s/.test(texte[i + 1]))) return i;
  }
  return -1;
}

const ECHAPPEMENTS = { n: '\n', t: '\t', r: '\r', '"': '"', '\\': '\\', '/': '/', 0: '\0', b: '\b', f: '\f', e: '\x1b', ' ': ' ' };

function texteEntreGuillemets(t, ligne) {
  const g = t[0];
  if (t.length < 2 || t.at(-1) !== g) throw new ErreurYaml(`texte entre guillemets non fermé : ${t}`, ligne);
  const corps = t.slice(1, -1);
  if (g === "'") return corps.replace(/''/g, "'");
  return corps.replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/g, (_, e) => {
    if (e[0] === 'u' || e[0] === 'x') return String.fromCharCode(Number.parseInt(e.slice(1), 16));
    if (!Object.hasOwn(ECHAPPEMENTS, e)) throw new ErreurYaml(`échappement inconnu \\${e}`, ligne);
    return ECHAPPEMENTS[e];
  });
}

/** Scalaire simple ou entre guillemets (schéma core de YAML 1.2). */
function scalaire(brut, ligne) {
  const t = brut.trim();
  if (t === '') return null;
  if (t[0] === '"' || t[0] === "'") return texteEntreGuillemets(t, ligne);
  if (t[0] === '[' || t[0] === '{') return enLigne(t, ligne);
  if (/^[&*!]/.test(t)) throw new ErreurYaml(`ancres, alias et étiquettes ne sont pas pris en charge (${t})`, ligne);
  if (t[0] === '|' || t[0] === '>') throw new ErreurYaml(`bloc « ${t[0]} » mal placé`, ligne);
  if (/^(null|Null|NULL|~)$/.test(t)) return null;
  if (/^(true|True|TRUE)$/.test(t)) return true;
  if (/^(false|False|FALSE)$/.test(t)) return false;
  if (/^[-+]?(0|[1-9][0-9]*)$/.test(t)) return Number(t);
  // Entiers octaux et hexadécimaux du schéma core (sans signe) ; .inf et .nan n'ont pas d'équivalent JSON.
  if (/^0o[0-7]+$/.test(t)) return Number.parseInt(t.slice(2), 8);
  if (/^0x[0-9a-fA-F]+$/.test(t)) return Number.parseInt(t.slice(2), 16);
  if (/^[-+]?\.(inf|Inf|INF)$|^\.(nan|NaN|NAN)$/.test(t)) throw new ErreurYaml(`« ${t} » (infini ou non-nombre) n'a pas d'équivalent en JSON`, ligne);
  if (/^[-+]?(\.[0-9]+|[0-9]+(\.[0-9]*)?)([eE][-+]?[0-9]+)?$/.test(t)) return Number(t);
  return t;
}

/** Collection en ligne : [a, b], {a: 1, b: [c]}. */
function enLigne(texte, ligne) {
  let i = 0;
  const blancs = () => { while (i < texte.length && /\s/.test(texte[i])) i += 1; };
  const atome = (fins) => {
    blancs();
    const c = texte[i];
    if (c === '[' || c === '{') return valeur();
    if (c === '"' || c === "'") {
      const debut = i;
      i += 1;
      while (i < texte.length) {
        if (texte[i] === '\\' && c === '"') { i += 2; continue; }
        if (texte[i] === c) {
          if (c === "'" && texte[i + 1] === "'") { i += 2; continue; }
          break;
        }
        i += 1;
      }
      i += 1;
      return texteEntreGuillemets(texte.slice(debut, i), ligne);
    }
    const debut = i;
    while (i < texte.length && !fins.includes(texte[i]) && !(texte[i] === ':' && /[\s,\]}]/.test(texte[i + 1] ?? ' '))) i += 1;
    return scalaire(texte.slice(debut, i), ligne);
  };
  function valeur() {
    blancs();
    const ouvrant = texte[i];
    const fermant = ouvrant === '[' ? ']' : '}';
    i += 1;
    const resultat = ouvrant === '[' ? [] : {};
    blancs();
    if (texte[i] === fermant) { i += 1; return resultat; }
    for (;;) {
      if (ouvrant === '[') resultat.push(atome([',', ']']));
      else {
        const cle = atome([',', '}', ':']);
        blancs();
        if (texte[i] !== ':') throw new ErreurYaml(`« : » attendu dans ${texte}`, ligne);
        i += 1;
        if (Object.hasOwn(resultat, String(cle))) throw new ErreurYaml(`clé « ${cle} » en double dans ${texte}`, ligne);
        poser(resultat, String(cle), atome([',', '}']));
      }
      blancs();
      if (texte[i] === ',') { i += 1; continue; }
      if (texte[i] === fermant) { i += 1; return resultat; }
      throw new ErreurYaml(`collection en ligne mal formée : ${texte}`, ligne);
    }
  }
  const v = valeur();
  blancs();
  if (i !== texte.length) throw new ErreurYaml(`texte après la collection en ligne : ${texte}`, ligne);
  return v;
}

/**
 * Lit un texte YAML ; rend la valeur JSON correspondante. Lève une ErreurYaml (message avec le numéro de ligne)
 * pour un texte illisible ou une construction non prise en charge.
 */
export function lireYaml(texte) {
  if (typeof texte !== 'string') throw new ErreurYaml('le texte YAML doit être une chaîne');
  const brutes = texte.replace(/^﻿/, '').split(/\r?\n/);
  // Lignes utiles : { indent, contenu, numero, brute } ; les lignes vides sont gardées pour les blocs | et >.
  const lignes = [];
  let commence = false;
  brutes.forEach((brute, k) => {
    const numero = k + 1;
    if (/^\t/.test(brute) || /^ *\t/.test(brute.replace(/\S.*$/, ''))) {
      if (brute.trim()) throw new ErreurYaml('indentation par tabulation non admise', numero);
    }
    const t = brute.trimEnd();
    if (/^(---|\.\.\.)(\s|$)/.test(t)) {
      if (t.startsWith('...') || commence) throw new ErreurYaml('un seul document YAML est admis', numero);
      commence = true;
      if (t.slice(3).trim() && !t.slice(3).trim().startsWith('#')) throw new ErreurYaml('contenu sur la ligne « --- » non pris en charge', numero);
      return;
    }
    if (/^%/.test(t)) throw new ErreurYaml('directives YAML non prises en charge', numero);
    // Du contenu a commencé : un « --- » plus loin ouvrirait un second document.
    if (sansCommentaire(t.trimStart()).trim()) commence = true;
    lignes.push({ indent: brute.length - brute.trimStart().length, contenu: sansCommentaire(t.trimStart()).trimEnd(), brute, numero });
  });
  const utiles = (i) => { while (i < lignes.length && lignes[i].contenu === '') i += 1; return i; };
  let pos = utiles(0);
  if (pos >= lignes.length) return null;

  /** Bloc littéral ou replié après « clé: | » : lignes plus indentées que `parent`. */
  function blocTexte(indicateur, parent) {
    const replie = indicateur[0] === '>';
    const garder = indicateur.includes('+');
    const couper = indicateur.includes('-');
    const morceaux = [];
    let indent = null;
    while (pos < lignes.length) {
      const l = lignes[pos];
      if (l.brute.trim() === '') { morceaux.push(''); pos += 1; continue; }
      if (l.indent <= parent) break;
      indent ??= l.indent;
      if (l.indent < indent) break;
      morceaux.push(l.brute.slice(indent));
      pos += 1;
    }
    let fin = morceaux.length;
    while (fin > 0 && morceaux[fin - 1] === '') fin -= 1;
    const vides = morceaux.length - fin;
    const corps = morceaux.slice(0, fin);
    let t = replie
      ? corps.reduce((acc, m, k) => (k === 0 ? m : acc + (m === '' || corps[k - 1] === '' || /^\s/.test(m) ? '\n' : ' ') + m), '').replace(/\n\n/g, '\n')
      : corps.join('\n');
    if (!couper && corps.length) t += '\n';
    if (garder) t += '\n'.repeat(vides);
    return t;
  }

  /** Valeur en ligne d'une clé ou d'un élément, avec ses lignes de continuation (plus indentées que `parent`). */
  function valeurEnLigne(premiere, parent, numero) {
    const t = premiere.trim();
    if (t === '') return undefined;
    if (/^[|>][-+]?$/.test(t)) return blocTexte(t, parent);
    if (/^[&*!]/.test(t)) throw new ErreurYaml(`ancres, alias et étiquettes ne sont pas pris en charge (${t})`, numero);
    let total = t;
    for (pos = utiles(pos); pos < lignes.length && lignes[pos].indent > parent && !(/^- |^-$/.test(lignes[pos].contenu) && t[0] !== '"' && t[0] !== "'" && t[0] !== '[' && t[0] !== '{'); pos = utiles(pos + 1)) {
      if (separateurCle(lignes[pos].contenu) >= 0 && t[0] !== '"' && t[0] !== "'" && t[0] !== '[' && t[0] !== '{') throw new ErreurYaml(`clé inattendue sous une valeur en ligne`, lignes[pos].numero);
      total += ` ${lignes[pos].contenu.trim()}`;
    }
    // Un « : » suivi d'un blanc dans une valeur simple : YAML le refuse (« a: b: c »), le lecteur aussi.
    if (!/^["'[{]/.test(t) && separateurCle(total) >= 0) throw new ErreurYaml(`« : » suivi d'un blanc dans une valeur simple (${total}) : mettez la valeur entre guillemets`, numero);
    return scalaire(total, numero);
  }

  /** Bloc qui commence à la ligne courante, à l'indentation `indent`. */
  function bloc(indent) {
    pos = utiles(pos);
    const l = lignes[pos];
    if (/^-( |$)/.test(l.contenu)) return liste(indent);
    if (separateurCle(l.contenu) >= 0) return correspondance(indent);
    pos += 1;
    return valeurEnLigne(l.contenu, indent - 1, l.numero);
  }

  function liste(indent) {
    const resultat = [];
    for (pos = utiles(pos); pos < lignes.length && lignes[pos].indent === indent && /^-( |$)/.test(lignes[pos].contenu); pos = utiles(pos)) {
      const l = lignes[pos];
      const reste = l.contenu.slice(1);
      const decalage = reste.length - reste.trimStart().length + 1;
      if (reste.trim() === '') {
        pos = utiles(pos + 1);
        if (pos < lignes.length && lignes[pos].indent > indent) resultat.push(bloc(lignes[pos].indent));
        else resultat.push(null);
        continue;
      }
      // « - clé: valeur » : la suite de l'élément est une correspondance indentée comme la clé.
      const interieur = indent + decalage;
      lignes[pos] = { ...l, indent: interieur, contenu: reste.trimStart() };
      if (separateurCle(lignes[pos].contenu) >= 0 || /^-( |$)/.test(lignes[pos].contenu)) resultat.push(bloc(interieur));
      else {
        pos += 1;
        resultat.push(valeurEnLigne(reste, indent, l.numero));
      }
    }
    if (pos < lignes.length && lignes[pos].indent > indent) throw new ErreurYaml('indentation incohérente dans une liste', lignes[pos].numero);
    return resultat;
  }

  function correspondance(indent) {
    const resultat = {};
    for (pos = utiles(pos); pos < lignes.length && lignes[pos].indent === indent; pos = utiles(pos)) {
      const l = lignes[pos];
      const s = separateurCle(l.contenu);
      if (s < 0) throw new ErreurYaml(`« clé: valeur » attendu (${l.contenu})`, l.numero);
      const brute = l.contenu.slice(0, s).trim();
      if (brute === '' || brute === '?') throw new ErreurYaml('clé vide ou complexe non prise en charge', l.numero);
      if (brute === '<<') throw new ErreurYaml('fusion « << » non prise en charge', l.numero);
      const cle = brute[0] === '"' || brute[0] === "'" ? texteEntreGuillemets(brute, l.numero) : brute;
      if (Object.hasOwn(resultat, cle)) throw new ErreurYaml(`clé « ${cle} » en double`, l.numero);
      pos += 1;
      const enLigneV = valeurEnLigne(l.contenu.slice(s + 1), indent, l.numero);
      if (enLigneV !== undefined) { poser(resultat, cle, enLigneV); continue; }
      pos = utiles(pos);
      const suivante = lignes[pos];
      if (suivante && suivante.indent > indent) poser(resultat, cle, bloc(suivante.indent));
      else if (suivante && suivante.indent === indent && /^-( |$)/.test(suivante.contenu)) poser(resultat, cle, liste(indent));
      else poser(resultat, cle, null);
    }
    if (pos < lignes.length && lignes[pos].indent > indent) throw new ErreurYaml('indentation incohérente', lignes[pos].numero);
    return resultat;
  }

  const valeur = bloc(lignes[pos].indent);
  pos = utiles(pos);
  if (pos < lignes.length) throw new ErreurYaml('contenu inattendu après la fin du document (indentation ?)', lignes[pos].numero);
  return valeur;
}

/** Lit un document JSON ou YAML (le JSON d'abord : tout JSON est du YAML, mais le lecteur JSON est exact). */
export function lireDocument(texte) {
  if (typeof texte !== 'string') throw new ErreurYaml('le document doit être un texte (JSON ou YAML)');
  const t = texte.trim();
  if (t.startsWith('{') || t.startsWith('[')) {
    try { return JSON.parse(t); } catch { /* YAML en ligne ou JSON invalide : le lecteur YAML le dira */ }
  }
  return lireYaml(texte);
}
