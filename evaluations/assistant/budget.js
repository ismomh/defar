// Plafond de dépense du banc d'essai : toutes les requêtes du moteur passent par fetch, le banc les observe là, de la même
// façon pour l'état d'avant et celui d'après. Avant chaque requête, son coût est majoré ; si le plafond pouvait être
// dépassé, elle ne part pas. Rien n'est lu des réponses que leur usage, leur modèle et leur raison d'arrêt.
import { coutUsage, TARIFS } from '../../src/assistant/moteurs/api.js';

export class PlafondAtteint extends Error {
  constructor(depense, max) { super(`plafond du banc atteint (${depense.toFixed(2)} USD dépensés sur ${max})`); this.name = 'PlafondAtteint'; }
}

/** Le plus que peut coûter une requête : deux octets par jeton d'entrée, tout écrit en cache, et la sortie entière. */
export function majorant(corps, octets) {
  return coutUsage(corps.model, { cache_creation_input_tokens: octets / 2, output_tokens: corps.max_tokens ?? 0 });
}

/**
 * Budget commun à tous les essais d'une mesure. `installer()` remplace fetch et rend la fonction qui le remet ;
 * `releve()` ouvre le compte d'un essai : { requetes, tronquees, cout, incertain, jetons }.
 */
export function creerBudget({ coutMax }) {
  if (!(coutMax > 0)) throw new Error('le plafond de dépense est obligatoire et positif');
  let depense = 0;
  let atteint = false;
  let compte = null;
  const nouveau = () => ({ requetes: 0, tronquees: 0, cout: 0, incertain: false, jetons: { entree: 0, cacheEcrit: 0, cacheLu: 0, sortie: 0 } });
  const compter = (cout) => { depense += cout; if (compte) compte.cout += cout; };
  return {
    get depense() { return depense; },
    get atteint() { return atteint; },
    coutMax,
    releve() { compte = nouveau(); return compte; },
    installer() {
      const original = globalThis.fetch;
      globalThis.fetch = async (adresse, options = {}) => {
        if (!String(adresse).endsWith('/v1/messages')) throw new Error(`requête inattendue pendant le banc d'essai : ${adresse}`);
        const corps = JSON.parse(options.body);
        const auPire = majorant(corps, Buffer.byteLength(options.body));
        if (auPire === null) throw new Error(`le modèle « ${corps.model} » n'a pas de tarif connu (${Object.keys(TARIFS).join(', ')}) : le plafond ne pourrait pas être tenu`);
        if (depense + auPire > coutMax) { atteint = true; throw new PlafondAtteint(depense, coutMax); }
        const mien = compte;
        if (mien) mien.requetes += 1;
        // Une requête interrompue ou illisible peut avoir été facturée : elle compte pour son majorant.
        const auPlusCher = () => { compter(auPire); if (mien) mien.incertain = true; };
        let reponse;
        try { reponse = await original(adresse, options); } catch (e) { auPlusCher(); throw e; }
        // Un refus de l'API (4xx, 5xx) n'est pas facturé.
        if (!reponse.ok) return reponse;
        let lu;
        try { lu = await reponse.clone().json(); } catch (e) { auPlusCher(); throw e; }
        const cout = coutUsage(lu.model ?? corps.model, lu.usage);
        if (cout === null || !lu.usage) auPlusCher(); else compter(cout);
        if (mien) {
          if (lu.stop_reason === 'max_tokens') mien.tronquees += 1;
          mien.jetons.entree += lu.usage?.input_tokens ?? 0;
          mien.jetons.cacheEcrit += lu.usage?.cache_creation_input_tokens ?? 0;
          mien.jetons.cacheLu += lu.usage?.cache_read_input_tokens ?? 0;
          mien.jetons.sortie += lu.usage?.output_tokens ?? 0;
        }
        return reponse;
      };
      return () => { globalThis.fetch = original; };
    },
  };
}
