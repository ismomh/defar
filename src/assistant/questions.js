// Questions de l'assistant à l'analyste (outil questions_poser), telles que la conversation les garde. Un moteur transmet
// ce que le modèle d'IA a écrit : seul ce qui se lit est gardé, et un choix unique n'en est pas un.

const CHOIX_AU_PLUS = 4;
const texte = (v) => (typeof v === 'string' ? v.trim() : '');

/** Questions lisibles : { question, exemple?, choix?: [{ libelle, proposition? }] }. */
export function questionsLues(questions) {
  return (Array.isArray(questions) ? questions : []).filter((q) => texte(q?.question)).map((q) => {
    const vus = new Set();
    const choix = (Array.isArray(q.choix) ? q.choix : [])
      .map((c) => ({ libelle: texte(c?.libelle), ...(texte(c?.proposition) ? { proposition: texte(c.proposition) } : {}) }))
      .filter((c) => c.libelle && !vus.has(c.libelle) && vus.add(c.libelle)).slice(0, CHOIX_AU_PLUS);
    return { question: texte(q.question), ...(texte(q.exemple) ? { exemple: texte(q.exemple) } : {}), ...(choix.length > 1 ? { choix } : {}) };
  });
}

/** Questions déjà posées, puis les nouvelles : une question reposée (l'outil avait refusé un choix) remplace la première. */
export function ajouterQuestions(posees, nouvelles) {
  const lues = questionsLues(nouvelles);
  return [...posees.filter((q) => !lues.some((n) => n.question === q.question)), ...lues];
}
