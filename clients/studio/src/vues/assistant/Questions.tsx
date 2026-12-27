// Les questions de l'assistant : des choix à retenir d'un clic, et des variantes d'écran côte à côte quand la question
// porte dessus. Rien ne part avant « Envoyer » : la réponse se complète ou se corrige dans le champ du message.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { appeler } from '../../api/client';
import { Alerte, pluriel, Silhouette } from '../../atelier/base';
import { ChampChoix, ChoixPhrases } from '../../atelier/champs';
import { AUTREMENT, type ChoixDeReponse, type QuestionPosee } from '../../metier/assistant';
import { Rendu } from '../../metier/Rendu';
import { libellePersonne } from '../ecrans/commun';

const useVariante = (id: string, persona: string | null, enabled = true) => useQuery({ queryKey: ['proposition', id, 'variante', persona], queryFn: () => appeler<any>('GET', `/api/propositions/${id}/apercu${persona ? `?${new URLSearchParams({ persona })}` : ''}`), enabled, placeholderData: (avant: any) => avant });

function Variante({ choix, a, erreur }: { choix: ChoixDeReponse; a: any; erreur: unknown }) {
  const montres: any[] = (a?.ecrans ?? []).filter((e: any) => e.rendu !== undefined);
  const e = montres[0];
  const qui = a?.personas?.find((p: any) => p.id === a.persona)?.label;
  return (
    <section className="variante" aria-label={`Variante « ${choix.libelle} »`}>
      <h3>{choix.libelle}</h3>
      {erreur ? <p className="aide">Cette variante ne peut pas être montrée : {(erreur as Error).message}</p>
        : !a ? <Silhouette annonce="L'écran se prépare avec le jeu d'essai…" lignes={3} />
          : e ? <><p className="aide">Écran « {e.titre} »{montres.length > 1 && ` et ${pluriel(montres.length - 1, 'autre écran', 'autres écrans')}`}</p><Rendu html={e.rendu} titre={`${e.titre} (${choix.libelle})`} /></>
            : <p className="aide">{a.indisponible ? 'Pas d\'aperçu pour cette variante.' : `${qui ?? 'Cette personne'} ne voit aucun écran changé par cette variante.`}</p>}
      <p><a href={`#/propositions/${choix.proposition}`}>Relire cette variante<span className="sr"> : {choix.libelle}</span></a></p>
    </section>
  );
}

/** Les écrans de chaque variante, vus par la même personne : sinon c'est la personne qu'on comparerait. */
function Variantes({ choix }: { choix: ChoixDeReponse[] }) {
  const [voulue, setVoulue] = useState<string | null>(null);
  const premiere = useVariante(choix[0]!.proposition!, voulue);
  const persona = voulue ?? premiere.data?.persona ?? null;
  const personas: any[] = premiere.data?.personas ?? [];
  return (
    <>
      {personas.length > 1 && <ChampChoix label="Écrans vus par" valeur={persona} options={personas.map((p) => ({ valeur: p.id, libelle: libellePersonne(p) }))} changer={setVoulue} />}
      <div className="variantes">
        <Variante choix={choix[0]!} a={premiere.data} erreur={premiere.error} />
        {choix.slice(1).map((c) => <AutreVariante key={c.proposition} choix={c} persona={persona} prete={!premiere.isPending} />)}
      </div>
    </>
  );
}
function AutreVariante({ choix, persona, prete }: { choix: ChoixDeReponse; persona: string | null; prete: boolean }) {
  const { data, error } = useVariante(choix.proposition!, persona, prete);
  return <Variante choix={choix} a={data} erreur={error} />;
}

interface Props { questions: QuestionPosee[]; enCours: boolean; /** On ne peut pas répondre : les choix se lisent seulement. */ lecture: boolean; reponses: Record<number, string>; repondre: (rang: number, libelle: string) => void }
export function Questions({ questions, enCours, lecture, reponses, repondre }: Props) {
  const aChoisir = questions.some((q) => q.choix);
  return (
    <Alerte titre={`L'assistant vous pose ${pluriel(questions.length, 'question')}`}>
      <ol className="questions-posees">{questions.map((q, i) => {
        const variantes = (q.choix ?? []).filter((c) => c.proposition);
        return (
          <li key={i}>
            {q.choix && !lecture
              ? <ChoixPhrases label={q.question} valeur={reponses[i] ?? ''} changer={(v) => repondre(i, v)} options={[...q.choix.map((c) => ({ valeur: c.libelle, phrase: c.libelle })), { valeur: AUTREMENT, phrase: 'Autre réponse', aide: 'Écrivez-la dans le message ci-dessous' }]} />
              : <>{q.question}{q.choix && <ul className="lignes">{q.choix.map((c) => <li key={c.libelle}>{c.libelle}</li>)}</ul>}</>}
            {q.exemple && !q.choix && <small className="sous-ligne">Par exemple : {q.exemple}</small>}
            {variantes.length > 1 && <Variantes choix={variantes} />}
          </li>
        );
      })}</ol>
      {!lecture && <p>{enCours ? 'Vous pourrez envoyer votre réponse quand l\'assistant aura fini.' : aChoisir ? 'Choisissez, complétez au besoin dans le message, puis envoyez.' : 'Répondez en choisissant « Suite de la conversation » ci-dessous.'}</p>}
    </Alerte>
  );
}
