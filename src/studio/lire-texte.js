// Texte d'un document Word (.docx) déposé sur la page « Besoin » : ses paragraphes, un par ligne, une puce devant ceux
// d'une liste. Lu en mémoire puis oublié : ni le fichier ni son texte ne sont gardés, seules les phrases que l'analyste
// retient entrent dans le projet. L'archive et le XML passent par les lecteurs bornés des classeurs (src/tableur/).
import { parcourirXml } from '../tableur/xlsx.js';
import { ouvrirZip } from '../tableur/zip.js';
import { DemandeInvalide } from './creation-ecran.js';

const FICHIER_MAX = 5 * 1024 * 1024;
const DECOMPRESSE_MAX = 30 * 1024 * 1024;
export const TEXTE_MAX = 100_000;

export function texteDuWord(octets) {
  let xml;
  try { xml = ouvrirZip(octets, { decompressionMax: DECOMPRESSE_MAX }).lire('word/document.xml')?.toString('utf8'); } catch { xml = null; }
  if (!xml) throw new DemandeInvalide('ce document Word ne se lit pas : enregistrez-le au format .docx, ou collez son texte', 422);
  const lignes = [];
  let courante = '';
  let puce = false;
  let dansTexte = false;
  let retire = 0; // texte supprimé en suivi des modifications, ou dit une seconde fois pour un vieux Word
  const finir = () => { const t = courante.replace(/[ \t\u00a0]+/g, ' ').trim(); if (t) lignes.push(`${puce ? '- ' : ''}${t}`); courante = ''; puce = false; };
  try {
    parcourirXml(xml, {
      surOuverture: (n) => {
        if (n === 't') dansTexte = true;
        else if (n === 'numPr') puce = true;
        else if (n === 'del' || n === 'Fallback') retire += 1;
        else if (n === 'tab') courante += ' ';
        else if (n === 'br' || n === 'cr') { const p = puce; finir(); puce = p; }
      },
      surFermeture: (n) => { if (n === 't') dansTexte = false; else if (n === 'del' || n === 'Fallback') retire -= 1; else if (n === 'p') finir(); },
      surTexte: (t) => { if (dansTexte && !retire) courante += t; },
    });
  } catch { throw new DemandeInvalide('ce document Word est abîmé : enregistrez-le de nouveau, ou collez son texte', 422); }
  finir();
  return lignes.join('\n');
}

/** Corps { contenu } en base64 → { texte, coupe? }. */
export function lireLeDocument({ contenu } = {}) {
  if (typeof contenu !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(contenu)) throw new DemandeInvalide('un document est attendu');
  const octets = Buffer.from(contenu, 'base64');
  if (octets.length > FICHIER_MAX) throw new DemandeInvalide('ce document dépasse 5 Mio : collez plutôt son texte', 413);
  const texte = texteDuWord(octets);
  return { texte: texte.slice(0, TEXTE_MAX), ...(texte.length > TEXTE_MAX ? { coupe: true } : {}) };
}
