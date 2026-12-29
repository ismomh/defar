// Moteur « simulé » : réponses scriptées, pour les tests et les démonstrations sans modèle d'IA. Il passe
// par les mêmes outils que les vrais moteurs (propositions enregistrées, scénarios joués…).
//
// Un script est une liste d'étapes, ou une fonction (demande, contexte) → étapes :
//   { outil: 'proposer', entree: { … } }    appel d'un outil de l'assistant
//   { texte: '…' }                          texte intermédiaire du modèle
//   { questions: [{ question, exemple, choix }] }  questions à l'analyste (outil questions_poser)
//   { cout: 0.01 }                          coût simulé (cumulé, USD)
//   { attente: 50 }                         pause (ms), pour éprouver l'arrêt et les limites
//   { reponse: '…' }                        réponse finale (dernière étape) ; ou une fonction (résultats) → texte
// Une entrée d'outil peut être une fonction (résultats précédents) → entrée, pour réutiliser un identifiant.
// Le mode de la conversation (« discuter » ou « proposer ») est imposé comme pour les autres moteurs : en
// mode Discuter, un appel scripté à proposer ou refuser est refusé (résultat en erreur, rien n'est écrit).
import { readFileSync } from 'node:fs';
import { attendre, boiteAOutils } from './en-processus.js';
import { messageAnalyste } from './consigne.js';

/**
 * Script par défaut : lit le projet, propose un attribut « observations » sur la première entité qui a des
 * attributs (comme l'exemple de la saisie d'une proposition), pose une question par un cas concret.
 */
export function scriptParDefaut(demande, { mode = 'proposer' } = {}) {
  // Mode Discuter : lit le projet et répond par ce qu'il y trouve, sans rien proposer.
  if (mode === 'discuter') {
    return [
      { outil: 'projet_resume', entree: {} },
      {
        reponse: (resultats) => {
          const modules = Object.entries(resultats.projet_resume?.modules ?? {});
          const entites = modules.flatMap(([, m]) => Object.values(m.entites ?? {}).map((e) => e.label ?? '')).filter(Boolean);
          return `Moteur simulé, mode Discuter : le projet compte ${modules.length} module(s) et ${entites.length} entité(s)${entites.length ? ` (${entites.join(', ')})` : ''}. Rien n'a été proposé ni modifié.`;
        },
      },
    ];
  }
  return [
    { outil: 'projet_resume', entree: {} },
    {
      outil: 'proposer',
      entree: (resultats) => {
        const resume = resultats.projet_resume;
        const [module, m] = Object.entries(resume?.modules ?? {}).find(([, x]) => Object.keys(x.entites).length) ?? [];
        if (!module) return null;
        const [entite, e] = Object.entries(m.entites).find(([, x]) => Object.keys(x.attributs).length) ?? Object.entries(m.entites)[0];
        // Un nom libre : une seconde demande ne bute pas sur l'attribut ajouté par la première.
        const pris = new Set([...Object.keys(e.attributs ?? {}), ...Object.keys(e.relations ?? {})]);
        let attribut = 'observations';
        for (let i = 2; pris.has(attribut); i += 1) attribut = `observations${i}`;
        return {
          demande,
          perimetre: [{ module, entite }],
          operations: [
            { op: 'ajouterAttribut', module, entite, attribut, definition: { type: 'text', label: 'Observations', maxLength: 500 }, pourquoi: 'noter des observations, comme le demande l\'analyste' },
            { op: 'modifierAttribut', module, entite, attribut, changements: { help: 'Visible de tous les utilisateurs' }, pourquoi: 'préciser qui lit les observations', hypothese: true },
          ],
        };
      },
    },
    { questions: [{ question: 'Donnez un exemple d\'observation que vous noteriez, et qui doit pouvoir la lire.', exemple: '« Projecteur en panne », lu par les gestionnaires', choix: [{ libelle: 'Une panne, lue par les gestionnaires' }, { libelle: 'Une consigne, lue par tous' }] }] },
    { reponse: 'Moteur simulé : une proposition ajoute l\'attribut « observations » (la seconde ligne, sur sa visibilité, est une hypothèse à confirmer).' },
  ];
}

function chargerScript(script) {
  if (script) return script;
  const chemin = process.env.DEFAR_MOTEUR_SCRIPT;
  if (chemin) return JSON.parse(readFileSync(chemin, 'utf8'));
  return scriptParDefaut;
}

export function moteurSimule({ script = null } = {}) {
  return {
    nom: 'simule',
    libelle: 'Simulé (réponses scriptées)',
    async disponibilite() { return { disponible: true }; },
    async lancer({ demande, suite = null, brouillon = null, element = null, mode = 'proposer', saisies = null, conversation = null, office = false, dossier, catalogue, signal, evenement = () => {} }) {
      const source = chargerScript(script);
      const boite = boiteAOutils({ dossier, catalogue, evenement, mode, conversation, office });
      await boite.types();
      // Le script voit aussi le message complet que recevrait un vrai moteur (élément visé et mode compris).
      const contexte = { dossier, element, mode: boite.mode, suite, message: messageAnalyste({ demande, suite, brouillon, element, mode: boite.mode, saisies }) };
      const etapes = typeof source === 'function' ? source(demande, contexte) : source;
      const resultats = {};
      let cout = 0;
      let tours = 0;
      let reponse = '';
      for (const etape of etapes) {
        if (signal?.aborted) throw signal.reason ?? new Error('arrêté');
        tours += 1;
        if (etape.attente) await attendre(etape.attente, signal);
        if (etape.cout !== undefined) { cout += etape.cout; evenement({ type: 'cout', cout }); }
        if (etape.texte) evenement({ type: 'texte', texte: etape.texte });
        if (etape.questions) await boite.appeler('questions_poser', { questions: etape.questions });
        if (etape.outil) {
          const entree = typeof etape.entree === 'function' ? etape.entree(resultats) : etape.entree ?? {};
          if (entree === null) continue;
          const r = await boite.appeler(etape.outil, entree);
          resultats[etape.outil] = r.resultat ?? null;
        }
        if (etape.reponse) reponse = typeof etape.reponse === 'function' ? etape.reponse(resultats) : etape.reponse;
      }
      return { reponse, cout, tours };
    },
  };
}
