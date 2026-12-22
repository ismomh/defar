// Limites d'un attribut file ou image (domain.schema.json : accept, maxSize), partagées par le validateur et le
// moteur de référence ; la cible spring-react les applique à l'identique (Ecriture.refusDeFichier).

const UNITES = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };

/**
 * Le fichier est-il d'un type admis ? Une entrée d'accept est un type MIME, comparé tel quel (casse et paramètres
 * compris), une famille (« image/* ») ou une extension (« .docx »), comparée au nom du fichier sans tenir compte de
 * la casse. Sans accept, tout est admis.
 */
export function typeAdmis(accept, { name = '', contentType = '' }) {
  if (!Array.isArray(accept) || !accept.length) return true;
  return accept.some((a) => {
    if (a.startsWith('.')) return name.toLowerCase().endsWith(a.toLowerCase());
    if (a.endsWith('/*')) return contentType.startsWith(a.slice(0, -1));
    return a === contentType;
  });
}

/** Taille maximale en octets (« 5MB »), Infinity sans limite. */
export function tailleMaximale(maxSize) {
  const lu = /^(\d+(?:\.\d+)?)\s*(B|KB|MB|GB)?$/i.exec(maxSize ?? '');
  return lu ? Number(lu[1]) * UNITES[(lu[2] ?? 'B').toUpperCase()] : Infinity;
}

/** Erreurs de validation d'un fichier { name, contentType, size } pour l'attribut nom (m) : codes format et max. */
export function refusDeFichier(nom, m, fichier) {
  const erreurs = [];
  if (!typeAdmis(m.accept, fichier)) erreurs.push({ path: nom, code: 'format', message: `« ${m.label} » : type de fichier non admis (${m.accept.join(', ')})` });
  if (fichier.size > tailleMaximale(m.maxSize)) erreurs.push({ path: nom, code: 'max', message: `« ${m.label} » : le fichier dépasse ${m.maxSize}` });
  return erreurs;
}
