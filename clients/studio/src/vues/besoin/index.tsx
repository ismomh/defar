// « Besoin » : ce que l'application doit permettre, ce qui le réalise et ce qui le vérifie, ce qui manque d'abord ; puis
// ce qui a été supposé, à trancher à la suite.
import { useState } from 'react';
import { useWeb } from '../../api/etat';
import { useProjet } from '../../api/requetes';
import { Alerte, Bouton, date, LienBouton, Marque, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { ContexteElement, Fenetre, Formulaire } from '../../atelier/saisie';
import { Page, Partie } from '../../gabarits';
import { aTrancher, numeroSuivant, parUrgence, VERDICTS, type Exigence, type Verdict } from '../../metier/besoin';
import { TOUS, useBesoin } from '../scenarios/commun';
import { AlertesDuJeu, BoutonJouer } from '../scenarios/Jouer';
import { useVueSchema } from '../../schema';
import { Couverture } from './Couverture';
import { BESOIN, LigneExigence } from './Exigence';
import { Hypotheses } from './Hypotheses';

export default function Besoin() {
  const { data: b, error } = useBesoin();
  const w = useWeb();
  const projet = useProjet().data;
  const { vue, choix } = useVueSchema('besoin', 'liste');
  const [ajout, setAjout] = useState<'exigence' | 'hypothese' | null>(null);
  if (error) return <Page titre="Besoin"><Alerte ton="erreur" titre="Le besoin n'a pas pu être lu">{(error as Error).message}</Alerte></Page>;
  if (!b) return <div className="page"><Silhouette annonce="Lecture du besoin…" /></div>;
  const exigences = parUrgence(b.exigences);
  const compte = (v: Verdict) => exigences.filter((e) => e.verdict === v).length;
  const j = b.joue;
  const actions = [{ libelle: 'Ajouter une exigence', icone: 'plus' as const, faire: () => setAjout('exigence') }, { libelle: 'Ajouter une hypothèse', icone: 'plus' as const, faire: () => setAjout('hypothese') }];
  return (
    <Page large={vue === 'schema' && exigences.length > 0} titre="Besoin" phrase={b.enonce ?? 'Ce que l\'application doit permettre, et ce qui le vérifie.'} principale={b.scenarios.length > 0 && <BoutonJouer id={TOUS} deja={Boolean(j)} />} actions={actions}>
      <div className="alertes-fiche"><AlertesDuJeu id={TOUS} />{j && (!j.valide || j.erreurs.length > 0) && <Alerte ton="erreur" titre="Les scénarios n'ont pas pu être joués">{j.erreurs.join(' ; ')}</Alerte>}</div>
      {exigences.length > 0 && (
        <p className="compte-etats" aria-live="polite">
          {(Object.keys(VERDICTS) as Verdict[]).map((v) => { const n = compte(v); return n > 0 && <Marque key={v} ton={VERDICTS[v].ton}>{n} {n > 1 && v !== 'en échec' ? v.replace(/(\S+)$/, '$1s') : v}</Marque>; })}
          <span className="aide">{j?.date ? <>Scénarios joués le {date(j.date)}{projet?.brouillon ? ', sur le brouillon' : ''}. </> : 'Les scénarios n\'ont pas été joués sur ce modèle. '}{b.scenarios.length > 0 && <a href="#/modele/scenarios">Voir {pluriel(b.scenarios.length, 'scénario')}</a>}</span>
        </p>
      )}
      <Partie id="exigences" titre="Exigences" compte={exigences.length} ajouter={{ libelle: 'Ajouter une exigence', faire: () => setAjout('exigence') }}>
        {exigences.length ? <ContexteElement.Provider value={BESOIN}><div className="besoin-choix">{choix}</div>{vue === 'schema' ? <Couverture exigences={exigences} scenarios={b.scenarios} /> : <ul>{exigences.map((e: Exigence) => <LigneExigence key={e.id} e={e} scenarios={b.scenarios} />)}</ul>}</ContexteElement.Provider>
          : <Vide titre="Aucune exigence" action={<><Bouton variante="principal" onPress={() => setAjout('exigence')}>Ajouter une exigence</Bouton>{(!w || w.assistant) && <LienBouton href="#/assistant">Rédiger le besoin avec l'assistant</LienBouton>}</>}><p>Une exigence dit en une phrase ce que l'application doit permettre : « Un agent réserve une salle libre ». Vous la reliez ensuite à ce qui la réalise et à ce qui la vérifie.</p></Vide>}
      </Partie>
      <Hypotheses toutes={b.hypotheses} attente={aTrancher(b.hypotheses).length} ajouter={() => setAjout('hypothese')} />
      {ajout === 'exigence' && (
        <Fenetre titre="Ajouter une exigence" fermer={() => setAjout(null)}>
          <Formulaire sujet="Nouvelle exigence" element={BESOIN} depart={{ texte: '', note: '' }} bouton="Ajouter l'exigence" enchainer="Ajouter et continuer" fermer={() => setAjout(null)}
            controler={(v) => ({ texte: v.texte.trim() ? null : 'Dites en une phrase ce que l\'application doit permettre.' })} op={(v) => ({ op: 'ajouterExigence', identifiant: numeroSuivant(b, 'E'), texte: v.texte.trim(), ...(v.note.trim() ? { note: v.note.trim() } : {}) })}>
            {({ v, poser, erreurs }) => <><ChampTexte label="Exigence" type="zone" requis valeur={v.texte} erreur={erreurs.texte} invite="Un agent réserve une salle libre" changer={(texte) => poser({ texte })} /><ChampTexte label="Note" valeur={v.note} aide="Facultative : une précision, une source." changer={(note) => poser({ note })} /></>}
          </Formulaire>
        </Fenetre>
      )}
      {ajout === 'hypothese' && (
        <Fenetre titre="Ajouter une hypothèse" fermer={() => setAjout(null)}>
          <Formulaire sujet="Nouvelle hypothèse" element={BESOIN} depart={{ texte: '' }} bouton="Ajouter l'hypothèse" enchainer="Ajouter et continuer" fermer={() => setAjout(null)}
            controler={(v) => ({ texte: v.texte.trim() ? null : 'Dites ce que vous supposez.' })} op={(v) => ({ op: 'ajouterHypothese', identifiant: numeroSuivant(b, 'H'), texte: v.texte.trim(), origine: 'analyst' })}>
            {({ v, poser, erreurs }) => <ChampTexte label="Hypothèse" type="zone" requis valeur={v.texte} erreur={erreurs.texte} aide="Ce que vous supposez sans l'avoir vérifié. Elle reste à confirmer jusqu'à votre décision." changer={(texte) => poser({ texte })} />}
          </Formulaire>
        </Fenetre>
      )}
    </Page>
  );
}
