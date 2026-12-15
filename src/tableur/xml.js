// Lecture minimale d'un XML (parties d'un classeur xlsx), faite maison, au fil du texte : on reçoit les ouvertures,
// fermetures et textes, sans arbre en mémoire (une feuille décompressée peut atteindre 100 Mio).
//
// Admis : déclaration et instructions de traitement (sautées), commentaires (sautés), sections CDATA, les cinq entités
// prédéfinies et les références numériques de caractère. Refusés (ErreurDeLot « fichier-illisible ») : une déclaration
// de type de document (<!DOCTYPE …>, qui ouvrirait la porte aux entités en chaîne et aux entités externes), une entité
// inconnue, une balise mal fermée, un encodage déclaré autre qu'UTF-8, des octets qui ne sont pas de l'UTF-8.
// Les préfixes d'espaces de noms sont retirés des noms d'éléments et d'attributs (« x:c » se lit « c », « r:id » se lit
// « id ») : les parties d'un classeur n'emploient pas deux fois le même nom local avec deux sens.
import { ErreurDeLot } from './erreurs.js';

const illisible = (partie, detail) => new ErreurDeLot('fichier-illisible', `le classeur est illisible : ${partie}, ${detail}`);
const ENTITES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: '\'' };
const local = (nom) => nom.slice(nom.indexOf(':') + 1);

/** Texte UTF-8 d'une partie (marque d'ordre des octets retirée), ou erreur. */
export function texteDePartie(octets, partie) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    throw illisible(partie, 'ce n\'est pas de l\'UTF-8');
  }
}

/** Remplace les entités d'un texte XML. */
function decoderEntites(texte, partie) {
  if (!texte.includes('&')) return texte;
  return texte.replace(/&([^;&]*);?/g, (tout, nom) => {
    if (!tout.endsWith(';')) throw illisible(partie, `« & » isolé`);
    if (ENTITES[nom] !== undefined) return ENTITES[nom];
    const num = /^#(?:x([0-9A-Fa-f]{1,6})|([0-9]{1,7}))$/.exec(nom);
    if (num) {
      const code = num[1] !== undefined ? parseInt(num[1], 16) : Number(num[2]);
      if (code === 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) throw illisible(partie, `caractère invalide &${nom};`);
      return String.fromCodePoint(code);
    }
    throw illisible(partie, `entité inconnue &${nom};`);
  });
}

/** Attributs d'une balise ouvrante (texte entre le nom et « > »), noms locaux. */
function attributsDe(texte, partie) {
  const attributs = {};
  const motif = /\s*([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy;
  let i = 0;
  while (i < texte.length) {
    motif.lastIndex = i;
    const m = motif.exec(texte);
    if (!m) {
      if (/^\s*$/.test(texte.slice(i))) break;
      throw illisible(partie, 'attribut mal formé');
    }
    attributs[local(m[1])] = decoderEntites(m[2] ?? m[3], partie);
    i = motif.lastIndex;
  }
  return attributs;
}

const SANS_ATTRIBUT = Object.freeze({});
const estBlanc = (c) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;

/**
 * Parcourt un texte XML. `rappels` : { ouvrir(nom, attributs, vide), fermer(nom), texte(chaine) } (tous facultatifs).
 * `vide` est vrai pour une balise auto-fermante (fermer est alors appelé juste après). Les noms sont locaux. Une
 * balise sans attribut reçoit un objet d'attributs vide et gelé, partagé (une feuille dense en compte des millions).
 */
export function parcourirXml(texte, partie, rappels = {}) {
  const { ouvrir = () => {}, fermer = () => {}, texte: surTexte = null } = rappels;
  const pile = [];
  let racineVue = false;
  let i = texte.charCodeAt(0) === 0xfeff ? 1 : 0;
  const n = texte.length;
  while (i < n) {
    const lt = texte.indexOf('<', i);
    const finTexte = lt < 0 ? n : lt;
    if (finTexte > i) {
      const brut = texte.slice(i, finTexte);
      if (pile.length === 0) {
        if (brut.trim() !== '') throw illisible(partie, 'texte hors de l\'élément racine');
      } else if (surTexte) surTexte(decoderEntites(brut, partie));
    }
    if (lt < 0) break;
    const suivant = texte.charCodeAt(lt + 1);
    if (suivant === 0x3f) { // <?
      const fin = texte.indexOf('?>', lt + 2);
      if (fin < 0) throw illisible(partie, 'instruction de traitement non fermée');
      const decl = texte.slice(lt + 2, fin);
      if (/^xml\s/.test(decl)) {
        const enc = /encoding\s*=\s*["']([^"']+)["']/.exec(decl)?.[1];
        if (enc && !/^utf-?8$/i.test(enc)) throw illisible(partie, `encodage déclaré ${enc}, seul UTF-8 est admis`);
      }
      i = fin + 2;
    } else if (suivant === 0x21) { // <!
      if (texte.startsWith('<!--', lt)) {
        const fin = texte.indexOf('-->', lt + 4);
        if (fin < 0) throw illisible(partie, 'commentaire non fermé');
        i = fin + 3;
      } else if (texte.startsWith('<![CDATA[', lt)) {
        const fin = texte.indexOf(']]>', lt + 9);
        if (fin < 0) throw illisible(partie, 'section CDATA non fermée');
        if (pile.length === 0) throw illisible(partie, 'texte hors de l\'élément racine');
        if (surTexte) surTexte(texte.slice(lt + 9, fin));
        i = fin + 3;
      } else throw illisible(partie, 'déclaration de type de document (<!DOCTYPE …>) refusée');
    } else if (suivant === 0x2f) { // </
      const fin = texte.indexOf('>', lt + 2);
      if (fin < 0) throw illisible(partie, 'balise fermante non fermée');
      const nom = local(texte.slice(lt + 2, fin).trim());
      if (pile.pop() !== nom) throw illisible(partie, `balise </${nom}> sans ouverture`);
      fermer(nom);
      i = fin + 1;
    } else {
      // Balise ouvrante : nom, puis attributs ; « > » peut figurer dans une valeur d'attribut entre guillemets.
      let j = lt + 1;
      while (j < n) {
        const c = texte.charCodeAt(j);
        if (estBlanc(c) || c === 0x2f || c === 0x3e) break; // blanc, « / », « > »
        j += 1;
      }
      if (j === lt + 1) throw illisible(partie, j >= n ? 'balise non fermée' : 'balise sans nom');
      const nomBrut = texte.slice(lt + 1, j);
      const debutAttributs = j;
      let guillemet = 0;
      while (j < n) {
        const c = texte.charCodeAt(j);
        if (guillemet) { if (c === guillemet) guillemet = 0; } else if (c === 0x22 || c === 0x27) guillemet = c;
        else if (c === 0x3e) break;
        j += 1;
      }
      if (j >= n) throw illisible(partie, 'balise non fermée');
      const vide = texte.charCodeAt(j - 1) === 0x2f && j - 1 >= debutAttributs;
      const finAttributs = vide ? j - 1 : j;
      if (pile.length === 0 && racineVue) throw illisible(partie, 'deux éléments racines');
      const nom = local(nomBrut);
      const attributs = finAttributs > debutAttributs ? attributsDe(texte.slice(debutAttributs, finAttributs), partie) : SANS_ATTRIBUT;
      if (pile.length === 0) racineVue = true;
      ouvrir(nom, attributs, vide);
      if (vide) fermer(nom);
      else pile.push(nom);
      i = j + 1;
    }
  }
  if (pile.length) throw illisible(partie, `élément <${pile.at(-1)}> non fermé`);
  if (!racineVue) throw illisible(partie, 'aucun élément');
}
