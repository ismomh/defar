// Magasin en mémoire du moteur de référence : une table par entité (et quelques tables du système),
// avec un journal d'annulation pour que chaque opération soit tout ou rien.

/** UUID déterministe (forme v5) déduit d'un texte : les mêmes données d'essai ont les mêmes identifiants. */
export function identifiantDe(texte) {
  // Deux hachages FNV-1a 64 bits (graines différentes) : suffisant pour des identifiants de jeux d'essai.
  const hacher = (graine) => {
    let h = BigInt.asUintN(64, 0xcbf29ce484222325n ^ graine);
    for (const octet of new TextEncoder().encode(texte)) {
      h ^= BigInt(octet);
      h = BigInt.asUintN(64, h * 0x100000001b3n);
    }
    return h.toString(16).padStart(16, '0');
  };
  const hex = hacher(0n) + hacher(0x9e3779b97f4a7c15n);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export class Magasin {
  constructor() {
    this.tables = new Map();
    this.sequence = 0; // ordre d'insertion, tous enregistrements confondus : tri par défaut des listes
    this.compteur = 0; // identifiants des enregistrements créés en cours d'exécution
    this.journal = null; // annulations de la transaction en cours
    // Compteurs des références séquentielles (docs/execution.md, « Références séquentielles ») : clé
    // « module:Entité.attribut|période » → dernier rang attribué. Changés sous le journal : une transaction annulée
    // (refus, validation à blanc) les restaure, si bien qu'aucun numéro n'est perdu.
    this.compteurs = new Map();
  }

  /** Rang suivant d'un compteur, avancé dans la transaction en cours. */
  avancerCompteur(cle) {
    const avant = this.compteurs.get(cle);
    const n = (avant ?? 0) + 1;
    this.compteurs.set(cle, n);
    this.journal?.push(() => { if (avant === undefined) this.compteurs.delete(cle); else this.compteurs.set(cle, avant); });
    return n;
  }

  /** Porte un compteur au moins à n (chargement de données : valeur = max(valeur, n)). */
  porterCompteur(cle, n) {
    const avant = this.compteurs.get(cle);
    if (avant !== undefined && avant >= n) return;
    this.compteurs.set(cle, n);
    this.journal?.push(() => { if (avant === undefined) this.compteurs.delete(cle); else this.compteurs.set(cle, avant); });
  }

  table(nom) {
    let t = this.tables.get(nom);
    if (!t) { t = new Map(); this.tables.set(nom, t); }
    return t;
  }

  nouvelIdentifiant() {
    this.compteur += 1;
    return `00000000-0000-4000-8000-${this.compteur.toString(16).padStart(12, '0')}`;
  }

  lire(nom, id) { return this.table(nom).get(id) ?? null; }

  /**
   * Tous les enregistrements d'une table, dans l'ordre d'insertion (_seq). L'ordre de la Map ne suffit
   * pas : une annulation (validation à blanc, transaction refusée) remet un enregistrement retiré à la
   * fin de la Map, et les lignes d'une composition changeaient alors d'ordre.
   */
  tous(nom) { return [...this.table(nom).values()].sort((a, b) => (a._seq ?? 0) - (b._seq ?? 0)); }

  inserer(nom, enregistrement) {
    const t = this.table(nom);
    if (t.has(enregistrement.id)) throw new Error(`identifiant déjà utilisé dans ${nom} : ${enregistrement.id}`);
    this.sequence += 1;
    enregistrement._seq = this.sequence;
    t.set(enregistrement.id, enregistrement);
    this.journal?.push(() => t.delete(enregistrement.id));
    return enregistrement;
  }

  /** Remplace un enregistrement par une copie modifiée (l'ancien objet n'est jamais muté). */
  remplacer(nom, enregistrement) {
    const t = this.table(nom);
    const avant = t.get(enregistrement.id);
    if (!avant) throw new Error(`enregistrement absent de ${nom} : ${enregistrement.id}`);
    enregistrement._seq = avant._seq;
    t.set(enregistrement.id, enregistrement);
    this.journal?.push(() => t.set(avant.id, avant));
    return enregistrement;
  }

  retirer(nom, id) {
    const t = this.table(nom);
    const avant = t.get(id);
    if (!avant) return;
    t.delete(id);
    this.journal?.push(() => t.set(id, avant));
  }

  /** Exécute fn ; si elle échoue, toutes les modifications qu'elle a faites sont annulées. */
  transaction(fn) {
    if (this.journal) return fn(); // transaction imbriquée : celle du dessus décide
    this.journal = [];
    const compteur = this.compteur;
    const sequence = this.sequence;
    try {
      const resultat = fn();
      this.journal = null;
      return resultat;
    } catch (e) {
      const annulations = this.journal;
      this.journal = null;
      for (let i = annulations.length - 1; i >= 0; i--) annulations[i]();
      this.compteur = compteur;
      this.sequence = sequence;
      throw e;
    }
  }

  /** Point de reprise dans la transaction en cours (pour annuler une partie seulement). */
  pointDeReprise() {
    const journal = this.journal;
    const marque = journal ? journal.length : 0;
    return () => {
      if (!journal) return;
      while (journal.length > marque) journal.pop()();
    };
  }
}
