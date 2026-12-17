// Besoin et traçabilité (requirements.json, facultatif, à la racine du projet) : chaque exigence du
// besoin est reliée aux éléments du modèle qui la réalisent et aux scénarios qui la vérifient ; les
// hypothèses du cadrage disent qui les a prises, si elles sont confirmées ou rejetées et quel scénario les tient.
// Le validateur relève les références mortes, les scénarios cités qui n'existent pas, et les exigences
// que rien ne vérifie : des scénarios verts ne prouvent que ce qu'ils testent.
import { pointeur } from './anomalies.js';
import { elementInconnu } from './validateur-execution.js';

/** Problème d'une référence « module:chemin d'élément », ou null si elle désigne un élément existant. */
function referenceMorte(v, reference) {
  const i = reference.indexOf(':');
  const nomModule = reference.slice(0, i);
  const element = reference.slice(i + 1);
  if (!v.modules.has(nomModule)) return `le module « ${nomModule} » n'est pas un module du projet`;
  const m = v.examinable(nomModule);
  if (!m) return null; // module du catalogue non fourni : vérifié en partie seulement (avertissement du manifeste)
  const [categorie, nom, ...reste] = element.split('.');
  if (categorie === 'enums') return m.domain?.enums?.[nom] ? null : `l'énumération « ${nom} » n'existe pas dans le module « ${nomModule} »`;
  if (categorie === 'entities' && reste[0] === 'relations' && reste.length === 2) {
    const entite = m.domain?.entities?.[nom];
    if (entite && !entite.relations?.[reste[1]]) return `« ${reste[1]} » n'est pas une relation de « ${nom} »`;
  }
  const probleme = elementInconnu(v, m, element);
  return probleme ? `${probleme} (module « ${nomModule} »)` : null;
}

/** Scénarios de chaque module : « module:id ». */
function scenariosConnus(v) {
  const connus = new Set();
  for (const m of v.modules.values()) {
    for (const f of m.features?.values() ?? []) {
      for (const s of f.scenarios?.document?.scenarios ?? []) connus.add(`${m.nom}:${s.id}`);
    }
  }
  return connus;
}

/** Vérifie requirements.json. */
export function verifierBesoin(v) {
  const besoin = v.projet.requirements;
  const doc = besoin?.document;
  if (!doc) return;
  const { fichier } = besoin;
  const scenarios = scenariosConnus(v);
  const ids = new Map();
  const noterId = (id, chemin) => {
    if (ids.has(id)) v.erreur('id-en-double', fichier, chemin, `« ${id} » numérote déjà ${ids.get(id)}`);
    else ids.set(id, chemin.startsWith('/requirements') ? 'une exigence' : 'une hypothèse');
  };
  const verifierLiens = (entree, base) => {
    (entree.realizedBy ?? []).forEach((reference, j) => {
      const probleme = referenceMorte(v, reference);
      if (probleme) v.erreur('reference-inconnue', fichier, pointeur(...base, 'realizedBy', j), probleme);
    });
    (entree.verifiedBy ?? []).forEach((reference, j) => {
      if (!scenarios.has(reference)) {
        v.erreur('scenario-inconnu', fichier, pointeur(...base, 'verifiedBy', j), `aucun scénario « ${reference.split(':')[1]} » dans le module « ${reference.split(':')[0]} »`);
      }
    });
  };

  (doc.requirements ?? []).forEach((exigence, i) => {
    const base = ['requirements', i];
    noterId(exigence.id, pointeur(...base, 'id'));
    verifierLiens(exigence, base);
    if (!(exigence.realizedBy ?? []).length) {
      v.avertissement('exigence-non-realisee', fichier, pointeur(...base), `l'exigence ${exigence.id} n'est reliée à aucun élément du modèle (realizedBy)`);
    }
    if (!(exigence.verifiedBy ?? []).length) {
      v.avertissement('exigence-sans-scenario', fichier, pointeur(...base), `l'exigence ${exigence.id} n'est vérifiée par aucun scénario (verifiedBy) : rien ne montre que l'application la tient`);
    }
  });
  const exigences = new Set((doc.requirements ?? []).map((e) => e.id));
  (doc.assumptions ?? []).forEach((hypothese, i) => {
    const base = ['assumptions', i];
    noterId(hypothese.id, pointeur(...base, 'id'));
    verifierLiens(hypothese, base);
    (hypothese.requirements ?? []).forEach((id, j) => {
      if (!exigences.has(id)) v.erreur('exigence-inconnue', fichier, pointeur(...base, 'requirements', j), `aucune exigence ne porte le numéro « ${id} »`);
    });
    // Une hypothèse rejetée ne doit plus être mise en œuvre ni tenue par un scénario : soit le modèle
    // n'a pas encore été corrigé, soit les liens sont restés.
    if (hypothese.status === 'rejected' && ((hypothese.realizedBy ?? []).length || (hypothese.verifiedBy ?? []).length)) {
      const liens = [...(hypothese.realizedBy ?? []), ...(hypothese.verifiedBy ?? [])];
      v.avertissement('hypothese-rejetee-en-oeuvre', fichier, pointeur(...base), `l'hypothèse ${hypothese.id} est rejetée mais reste reliée à ${liens.join(', ')} : corrigez le modèle et les scénarios qui la mettent en œuvre, puis retirez ces liens`);
    }
  });
}
