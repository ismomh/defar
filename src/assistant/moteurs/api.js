// Moteur « api » : appelle directement l'API Messages d'Anthropic (fetch, sans dépendance) avec les outils
// de l'assistant déclarés en tool use, et exécute les appels d'outils dans le processus du studio (boucle
// d'outils écrite à la main : chaque résultat retourne au modèle jusqu'à sa réponse finale).
//
// Réglages par variables d'environnement :
//   ANTHROPIC_API_KEY   clé de l'API (obligatoire : sans elle, le moteur se déclare indisponible)
//   DEFAR_API_MODELE    modèle (défaut claude-opus-5-5)
//   DEFAR_API_EFFORT    effort (low, medium, high, xhigh, max ; défaut high)
//   DEFAR_API_URL       adresse de base (défaut https://api.anthropic.com), pour un relais ou les tests
// Le coût est calculé à partir de l'usage rendu par l'API et d'un tarif par modèle (USD par million de
// jetons) ; un modèle absent du tarif n'a pas de coût connu.
import { consigneSysteme, messageAnalyste } from './consigne.js';
import { boiteAOutils } from './en-processus.js';

export const MODELE_PAR_DEFAUT = 'claude-opus-5-5';

/** Tarifs (USD par million de jetons : entrée, sortie), relevés en novembre 2026. */
export const TARIFS = {
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
  'claude-sonnet-5-5': [2, 10],
  'claude-sonnet-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-fable-5-2': [8, 40],
};

/** Coût d'un usage : entrée, écriture en cache (×1,25), lecture du cache (×0,1), sortie. */
export function coutUsage(modele, usage = {}) {
  const tarif = TARIFS[modele];
  if (!tarif) return null;
  const [entree, sortie] = tarif.map((x) => x / 1e6);
  return (usage.input_tokens ?? 0) * entree
    + (usage.cache_creation_input_tokens ?? 0) * entree * 1.25
    + (usage.cache_read_input_tokens ?? 0) * entree * 0.1
    + (usage.output_tokens ?? 0) * sortie;
}

/**
 * Messages envoyés à un tour, avec un point de cache sur le dernier résultat d'outil (docs/conception-studio-echelle.md,
 * décision 13) : le préfixe déjà lu (consigne, outils, demande et tours précédents) est relu du cache au tour suivant
 * au lieu d'être refacturé en entier. Un seul point mobile, posé sur le dernier bloc du dernier message s'il porte des
 * résultats d'outils : avec celui de la consigne, deux points sur les quatre permis. L'historique gardé n'est pas
 * modifié (copie des seuls messages touchés) ; déplacer le point d'un tour à l'autre ne change pas le préfixe, le
 * marqueur n'en faisant pas partie.
 */
export function messagesAvecPointDeCache(messages) {
  const dernier = messages.at(-1);
  if (!dernier || dernier.role !== 'user' || !Array.isArray(dernier.content) || !dernier.content.length) return messages;
  const blocs = dernier.content;
  if (blocs.at(-1)?.type !== 'tool_result') return messages;
  return [...messages.slice(0, -1), { ...dernier, content: [...blocs.slice(0, -1), { ...blocs.at(-1), cache_control: { type: 'ephemeral' } }] }];
}

export function moteurApi({
  cle = process.env.ANTHROPIC_API_KEY,
  modele = process.env.DEFAR_API_MODELE ?? MODELE_PAR_DEFAUT,
  effort = process.env.DEFAR_API_EFFORT ?? 'high',
  base = process.env.DEFAR_API_URL ?? 'https://api.anthropic.com',
  toursMax = 40,
} = {}) {
  return {
    nom: 'api',
    libelle: `API Messages d'Anthropic (${modele})`,
    async disponibilite() {
      if (!cle) return { disponible: false, raison: 'aucune clé : définissez ANTHROPIC_API_KEY' };
      return { disponible: true, modele };
    },
    async lancer({ demande, suite, brouillon, element = null, mode = 'proposer', saisies = null, conversation = null, dossier, catalogue, signal, evenement = () => {}, limites = {} }) {
      if (!cle) throw new Error('moteur « api » indisponible : définissez ANTHROPIC_API_KEY');
      // En mode Discuter, la boîte ne sert pas les outils qui écrivent et refuse leur appel : un modèle qui
      // en appellerait un quand même (nom inventé ou repris de l'historique) reçoit un résultat en erreur.
      const boite = boiteAOutils({ dossier, catalogue, evenement, mode, conversation });
      // Liste d'outils stable d'un appel à l'autre, et consigne fixe par mode : le préfixe se met en cache.
      await boite.types();
      const tools = boite.outils.map(({ name, description, inputSchema }) => ({ name, description, input_schema: inputSchema }));
      const systeme = consigneSysteme(boite.mode);
      const messages = [{ role: 'user', content: messageAnalyste({ demande, suite, brouillon, element, mode: boite.mode, saisies }) }];
      let cout = 0;
      let coutConnu = true;
      for (let tour = 1; tour <= toursMax; tour += 1) {
        const r = await fetch(`${base.replace(/\/$/, '')}/v1/messages`, {
          method: 'POST',
          signal,
          headers: {
            'content-type': 'application/json',
            'x-api-key': cle,
            'anthropic-version': '2023-06-01',
            // Repli côté serveur si le modèle décline la demande (catégorie de refus) : la réponse vient d'un autre modèle.
            'anthropic-beta': 'server-side-fallback-2026-07-01',
          },
          body: JSON.stringify({
            model: modele,
            max_tokens: 16000,
            system: [{ type: 'text', text: systeme, cache_control: { type: 'ephemeral' } }],
            tools,
            messages: messagesAvecPointDeCache(messages),
            output_config: { effort },
            fallbacks: 'default',
          }),
        });
        const corps = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(`API ${r.status} : ${corps?.error?.message ?? r.statusText}`), { cout: coutConnu ? cout : null });
        const c = coutUsage(corps.model ?? modele, corps.usage);
        if (c === null) coutConnu = false; else cout += c;
        if (coutConnu) evenement({ type: 'cout', cout });
        if (coutConnu && limites.coutMax && cout >= limites.coutMax) throw Object.assign(new Error(`coût maximal atteint (${cout.toFixed(2)} USD)`), { cout });
        // Le contenu entier (blocs de réflexion compris) repart tel quel dans l'historique.
        messages.push({ role: 'assistant', content: corps.content });
        for (const b of corps.content ?? []) if (b.type === 'text' && b.text?.trim()) evenement({ type: 'texte', texte: b.text.trim() });
        if (corps.stop_reason === 'refusal') throw Object.assign(new Error('le modèle a décliné la demande'), { cout: coutConnu ? cout : null });
        const appels = (corps.content ?? []).filter((b) => b.type === 'tool_use');
        if (corps.stop_reason !== 'tool_use' || !appels.length) {
          const reponse = (corps.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
          return { reponse, cout: coutConnu ? cout : null, tours: tour, ...(corps.stop_reason === 'max_tokens' ? { avertissement: 'réponse tronquée (max_tokens)' } : {}) };
        }
        const resultats = [];
        for (const a of appels) {
          const res = await boite.appeler(a.name, a.input);
          resultats.push({ type: 'tool_result', tool_use_id: a.id, content: res.texte, ...(res.erreur ? { is_error: true } : {}) });
        }
        // Tous les résultats d'un tour dans un seul message.
        messages.push({ role: 'user', content: resultats });
      }
      throw Object.assign(new Error(`nombre maximal de tours atteint (${toursMax})`), { cout: coutConnu ? cout : null });
    },
  };
}
