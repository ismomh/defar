// Erreurs du contrat d'API (docs/contrat-api.md) : forme RFC 9457, messages en français.

const TITRES = {
  'bad-request': 'Requête invalide',
  unauthenticated: 'Authentification requise',
  forbidden: 'Action non autorisée',
  'attribute-not-writable': 'Attribut non modifiable',
  'transition-forbidden': 'Transition non autorisée',
  'not-found': 'Introuvable',
  conflict: 'Enregistrement modifié entre-temps',
  'transition-not-available': 'Transition impossible dans cet état',
  'not-editable': 'Enregistrement non modifiable dans cet état',
  'in-use': 'Enregistrement utilisé ailleurs',
  validation: 'Données invalides',
  'not-implemented': 'Partie à implémenter absente',
  internal: 'Erreur inattendue',
};

export class Probleme extends Error {
  /** @param {number} status @param {string} code @param {string} detail @param {Array<{path, code, message, rule?}>} errors */
  constructor(status, code, detail, errors = [], plus = {}) {
    super(detail);
    this.plus = plus;
    this.name = 'Probleme';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }

  enJson() {
    return {
      type: `https://fabrique.local/problems/${this.code}`,
      title: TITRES[this.code] ?? 'Erreur',
      status: this.status,
      code: this.code,
      detail: this.message,
      errors: this.errors,
      ...this.plus,
    };
  }
}

export const refuser = (status, code, detail, errors) => { throw new Probleme(status, code, detail, errors); };
export const interdit = (detail, code = 'forbidden') => refuser(403, code, detail);
export const introuvable = (detail = "L'enregistrement n'existe pas ou ne vous est pas visible") => refuser(404, 'not-found', detail);
export const invalide = (errors) => refuser(422, 'validation', errors.length === 1 ? errors[0].message : `${errors.length} erreurs`, errors);
export const mauvaiseRequete = (detail) => refuser(400, 'bad-request', detail);
