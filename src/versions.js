// Versions sémantiques et contraintes de version (exacte, ^, ~, intervalle à la Maven).
// Une contrainte est ramenée à un intervalle { min, minInclus, max, maxInclus } ;
// une borne absente (null) signifie « sans limite ».

const RE_VERSION = /^(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\.(0|[1-9]\d*))?(?:-([0-9A-Za-z.-]+))?$/;

/** Analyse une version, éventuellement partielle (« 1.4 »). Renvoie null si invalide. */
export function lireVersion(texte) {
  const m = RE_VERSION.exec(texte.trim());
  if (!m) return null;
  return {
    majeure: Number(m[1]),
    mineure: m[2] === undefined ? null : Number(m[2]),
    correctif: m[3] === undefined ? null : Number(m[3]),
    prerelease: m[4] ?? null,
  };
}

const complete = (v) => ({ ...v, mineure: v.mineure ?? 0, correctif: v.correctif ?? 0 });
const version = (majeure, mineure = 0, correctif = 0) => ({ majeure, mineure, correctif, prerelease: null });

/** Compare deux versions complètes : négatif, 0 ou positif. Une préversion précède la version finale. */
export function comparer(a, b) {
  for (const k of ['majeure', 'mineure', 'correctif']) {
    if (a[k] !== b[k]) return a[k] - b[k];
  }
  if (a.prerelease === b.prerelease) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  return a.prerelease < b.prerelease ? -1 : 1;
}

/** Ramène une contrainte de version à un intervalle. Renvoie null si la contrainte est invalide. */
export function intervalle(contrainte) {
  const texte = contrainte.trim();

  const maven = /^([[(])\s*([^,]*?)\s*,\s*([^,]*?)\s*([\])])$/.exec(texte);
  if (maven) {
    const [, ouvrant, bas, haut, fermant] = maven;
    const min = bas ? lireVersion(bas) : null;
    const max = haut ? lireVersion(haut) : null;
    if ((bas && !min) || (haut && !max)) return null;
    return {
      min: min && complete(min), minInclus: ouvrant === '[',
      max: max && complete(max), maxInclus: fermant === ']',
    };
  }

  const operateur = texte[0] === '^' || texte[0] === '~' ? texte[0] : '';
  const v = lireVersion(texte.slice(operateur.length));
  if (!v) return null;
  const min = complete(v);
  let max;
  if (operateur === '^') {
    if (v.majeure > 0 || v.mineure === null) max = version(v.majeure + 1);
    else if (v.mineure > 0 || v.correctif === null) max = version(0, v.mineure + 1);
    else max = version(0, 0, v.correctif + 1);
  } else if (operateur === '~' || v.correctif === null) {
    // ~1.4.2 et « 1.4 » : même mineure ; ~1 et « 1 » : même majeure.
    max = v.mineure === null ? version(v.majeure + 1) : version(v.majeure, v.mineure + 1);
  } else {
    return { min, minInclus: true, max: min, maxInclus: true };
  }
  return { min, minInclus: true, max, maxInclus: false };
}

/**
 * La version respecte-t-elle la contrainte ?
 * Comme avec npm, une préversion (1.0.0-rc.1) n'est retenue que si la contrainte en cite une.
 */
export function respecte(texteVersion, contrainte) {
  const v = lireVersion(texteVersion);
  const i = intervalle(contrainte);
  if (!v || !i) return false;
  if (v.prerelease && !i.min?.prerelease && !i.max?.prerelease) return false;
  const c = complete(v);
  if (i.min) {
    const d = comparer(c, i.min);
    if (d < 0 || (d === 0 && !i.minInclus)) return false;
  }
  if (i.max) {
    const d = comparer(c, i.max);
    if (d > 0 || (d === 0 && !i.maxInclus)) return false;
  }
  return true;
}

/** Deux contraintes admettent-elles au moins une version commune ? */
export function compatibles(contrainteA, contrainteB) {
  const a = intervalle(contrainteA);
  const b = intervalle(contrainteB);
  if (!a || !b) return false;
  // Borne basse la plus haute et borne haute la plus basse.
  let min = a.min, minInclus = a.minInclus;
  if (b.min && (!min || comparer(b.min, min) > 0 || (comparer(b.min, min) === 0 && !b.minInclus))) {
    min = b.min; minInclus = b.minInclus;
  }
  let max = a.max, maxInclus = a.maxInclus;
  if (b.max && (!max || comparer(b.max, max) < 0 || (comparer(b.max, max) === 0 && !b.maxInclus))) {
    max = b.max; maxInclus = b.maxInclus;
  }
  if (!min || !max) return true;
  const d = comparer(min, max);
  return d < 0 || (d === 0 && minInclus && maxInclus);
}
