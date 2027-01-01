// « Besoin » : ce que l'application doit permettre, ce qui le réalise et ce qui le vérifie, ce qui manque d'abord ; puis
// ce qui a été supposé, à trancher à la suite.
import { useEffect, useState } from 'react';
import { useWeb } from '../../api/etat';
import { useProjet } from '../../api/requetes';
import { Alerte, Bouton, date, LienBouton, Marque, pluriel, Segmente, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { ContexteElement, Fenetre, Formulaire, useLecture } from '../../atelier/saisie';
import { aller, useRoute } from '../../cadre/route';
import { Page, Partie } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { aTrancher, demandes, groupesDe, numeroSuivant, parUrgence, sansElement, VERDICTS, type Exigence, type Montre, type Ordre, type Verdict } from '../../metier/besoin';
import { useLibelleModule } from '../../metier/Liens';
import { jeu, jouer, TOUS, useBesoin } from '../scenarios/commun';
import { AlertesDuJeu, BoutonJouer } from '../scenarios/Jouer';
import { Couverture } from './Couverture';
import { BESOIN, lecture, useConfier } from './commun';
import { Decouper } from './Decouper';
import { CeQueLeBesoinNeDitPas } from './Ecarts';
import { LigneExigence } from './Exigence';
import { Hypotheses } from './Hypotheses';
import { Lire } from './Lire';
import { Matrice } from './Matrice';

type Vue = 'texte' | 'liste' | 'matrice' | 'schema';
const CLE_VUE = 'defar-vue:besoin';
/** Au-delà, rejouer prend trop longtemps pour se faire sans qu'on le demande. */
const REJOUES_D_OFFICE = 60;
const vueRetenue = (): Vue | null => { try { const v = localStorage.getItem(CLE_VUE); return v && ['texte', 'liste', 'matrice', 'schema'].includes(v) ? (v as Vue) : null; } catch { return null; } };
const retenirVue = (v: Vue) => { try { localStorage.setItem(CLE_VUE, v); } catch { /* choix de cette page seulement */ } };

export default function Besoin() {
  const { data: b, error } = useBesoin();
  const w = useWeb();
  const projet = useProjet().data;
  const [retenue, setRetenue] = useState(vueRetenue);
  const [ajout, setAjout] = useState<'exigence' | 'hypothese' | 'decouper' | 'enonce' | null>(null);
  const lu = useMagasin(lecture);
  const module = useLibelleModule();
  const fermee = useLecture();
  const confier = useConfier();
  const { requete } = useRoute();
  const visee = requete.get('exigence');
  // Déjà joués une fois, puis périmés par un changement : ils se rejouent seuls, sans rien écrire.
  const aRejouer = Boolean(b?.perimes) && b.scenarios.length <= REJOUES_D_OFFICE;
  const empreinte = b?.empreinteElement;
  const { enCours } = useMagasin(jeu);
  useEffect(() => { if (aRejouer && !jeu.lire().enCours && !jeu.lire().arret) void jouer(TOUS); }, [aRejouer, empreinte]);
  if (error) return <Page titre="Besoin"><Alerte ton="erreur" titre="Le besoin n'a pas pu être lu">{(error as Error).message}</Alerte></Page>;
  if (!b) return <div className="page"><Silhouette annonce="Lecture du besoin…" /></div>;
  // Le texte en face des exigences demande de la place : à défaut de choix, la liste sur un petit écran.
  const vue: Vue = retenue ?? (b.enonce && matchMedia('(min-width: 1100px)').matches ? 'texte' : 'liste');
  const choisirVue = (v: Vue) => { setRetenue(v); retenirVue(v); };
  const choix = <Segmente label="Présentation" valeur={vue} changer={choisirVue} options={[{ valeur: 'texte', libelle: 'Texte', icone: 'documents' }, { valeur: 'liste', libelle: 'Liste', icone: 'liste' }, { valeur: 'matrice', libelle: 'Matrice', icone: 'tableau' }, { valeur: 'schema', libelle: 'Schéma', icone: 'schema' }]} />;
  const exigences = parUrgence(b.exigences);
  const compte = (v: Verdict) => exigences.filter((e) => e.verdict === v).length;
  const j = b.joue;
  // Une exigence désignée par un lien se montre même si le filtre en cours la cachait.
  const groupes = groupesDe(b.exigences, exigences.some((e) => e.id === visee) && !groupesDe(b.exigences, lu).some((g) => g.exigences.some((e) => e.id === visee)) ? { ...lu, q: '', montre: 'toutes' } : lu);
  const montrees = groupes.flatMap((g) => g.exigences);
  const sans = exigences.filter(sansElement).length;
  const filtrer = (x: Partial<typeof lu>) => lecture.poser((l) => ({ ...l, ...x }));
  const montrer = (Object.keys(VERDICTS) as Verdict[]).filter((v) => compte(v) > 0 || lu.montre === v).map((v) => ({ valeur: v as Montre, libelle: `${VERDICTS[v].libelle} (${compte(v)})` }));
  const actions = fermee ? undefined : [{ libelle: b.enonce ? 'Modifier le texte du besoin…' : 'Écrire le texte du besoin…', icone: 'crayon' as const, faire: () => setAjout('enonce') }, { libelle: 'Découper un texte en exigences…', icone: 'copier' as const, faire: () => setAjout('decouper') }, { libelle: 'Ajouter une exigence', icone: 'plus' as const, faire: () => setAjout('exigence') }, { libelle: 'Ajouter une hypothèse', icone: 'plus' as const, faire: () => setAjout('hypothese') }, ...(exigences.length ? confier('Relire le besoin', demandes.relire, { sorte: 'besoin' }, 'discuter') : [])];
  return (
    <Page large={vue !== 'liste' && exigences.length > 0} titre="Besoin" phrase="Ce que l'application doit permettre, ce qui le réalise et ce qui le vérifie." principale={b.scenarios.length > 0 && <BoutonJouer id={TOUS} deja={Boolean(j)} />} actions={actions}>
      <div className="alertes-fiche"><AlertesDuJeu id={TOUS} />{j && (!j.valide || j.erreurs.length > 0) && <Alerte ton="erreur" titre="Les scénarios n'ont pas pu être joués">{j.erreurs.join(' ; ')}</Alerte>}</div>
      {b.enonce && (vue === 'liste' || !exigences.length) && <Enonce texte={b.enonce} modifier={fermee ? undefined : () => setAjout('enonce')} />}
      {exigences.length > 0 && (
        <p className="compte-etats" aria-live="polite">
          {(Object.keys(VERDICTS) as Verdict[]).map((v) => { const n = compte(v); return n > 0 && <Marque key={v} ton={VERDICTS[v].ton}>{n} {n > 1 && v !== 'en échec' ? v.replace(/(\S+)$/, '$1s') : v}</Marque>; })}
          <span className="aide">{j?.date ? <>Scénarios joués le {date(j.date)}{projet?.brouillon ? ', sur le brouillon' : ''}. </> : aRejouer && enCours ? 'Le modèle a changé : les scénarios se rejouent… ' : b.perimes ? 'Le modèle a changé depuis le dernier passage des scénarios. ' : 'Les scénarios n\'ont pas encore été joués. '}{b.scenarios.length > 0 && <a href="#/modele/scenarios">Voir {pluriel(b.scenarios.length, 'scénario')}</a>}</span>
        </p>
      )}
      <Partie id="exigences" titre="Exigences" compte={exigences.length} ajouter={{ libelle: 'Ajouter une exigence', faire: () => setAjout('exigence') }}>
        {exigences.length ? (
          <ContexteElement.Provider value={BESOIN}>
            <div className="besoin-choix">{choix}
              {vue !== 'schema' && exigences.length > 5 && (
                <div className="filtres">
                  <ChampTexte label="Chercher" valeur={lu.q} invite="Un mot, un numéro…" changer={(q) => filtrer({ q })} />
                  <ChampChoix label="Montrer" valeur={lu.montre} options={[{ valeur: 'toutes', libelle: `Toutes (${exigences.length})` }, ...montrer, ...(sans || lu.montre === 'sans-element' ? [{ valeur: 'sans-element', libelle: `Rien ne la réalise (${sans})` }] : [])]} changer={(montre: Montre) => filtrer({ montre })} />
                  <ChampChoix label="Ordre" valeur={lu.ordre} options={[{ valeur: 'urgence', libelle: 'Ce qui manque d\'abord' }, { valeur: 'besoin', libelle: 'Ordre du besoin' }, { valeur: 'module', libelle: 'Par module' }]} changer={(ordre: Ordre) => filtrer({ ordre })} />
                </div>
              )}
            </div>
            {vue === 'schema' ? <Couverture exigences={exigences} scenarios={b.scenarios} hypotheses={b.hypotheses} visee={visee} /> : vue === 'texte' ? <Lire besoin={b} groupes={groupes} visee={visee} modifier={fermee ? undefined : () => setAjout('enonce')} /> : vue === 'matrice' ? <Matrice exigences={montrees} ouvrir={(id) => { choisirVue('texte'); aller(`#/besoin?exigence=${encodeURIComponent(id)}`); }} /> : groupes.map((g) => {
              const lignes = <ul>{g.exigences.map((e: Exigence) => <LigneExigence key={e.id} e={e} scenarios={b.scenarios} hypotheses={b.hypotheses} visee={visee === e.id} rang={lu.ordre === 'besoin' && montrees.length === exigences.length ? { position: b.exigences.findIndex((x: Exigence) => x.id === e.id), total: exigences.length } : undefined} />)}</ul>;
              return lu.ordre === 'module' ? <section key={g.module ?? ''} className="besoin-groupe" aria-label={g.module ? module(g.module) : 'Reliées à rien'}><h4>{g.module ? module(g.module) : 'Reliées à rien'} <span className="partie-compte">{g.exigences.length}</span></h4>{lignes}</section> : <div key="toutes">{lignes}</div>;
            })}
            {vue !== 'schema' && <p className="aide" role="status">{!montrees.length ? <>Aucune exigence ne correspond. <button type="button" className="lien-bouton" onClick={() => filtrer({ q: '', montre: 'toutes' })}>Tout montrer</button></> : montrees.length < exigences.length ? <>{montrees.length} sur {exigences.length}. <button type="button" className="lien-bouton" onClick={() => filtrer({ q: '', montre: 'toutes' })}>Tout montrer</button></> : ''}</p>}
          </ContexteElement.Provider>
        ) : (
          <Vide titre="Aucune exigence" action={<><Bouton variante="principal" onPress={() => setAjout('decouper')}>Partir d'un texte</Bouton><Bouton onPress={() => setAjout('exigence')}>Ajouter une exigence</Bouton>{(!w || w.assistant) && <LienBouton href="#/assistant">Rédiger le besoin avec l'assistant</LienBouton>}</>}><p>Une exigence dit en une phrase ce que l'application doit permettre : « Un agent réserve une salle libre ». Vous la reliez ensuite à ce qui la réalise et à ce qui la vérifie.</p><p>Vous avez un compte rendu, un courriel ou un document Word ? Le studio en tire une exigence par phrase, que vous relisez.</p></Vide>
        )}
      </Partie>
      <Hypotheses toutes={b.hypotheses} exigences={b.exigences} scenarios={b.scenarios} visee={requete.get('hypothese')} attente={aTrancher(b.hypotheses).length} ajouter={() => setAjout('hypothese')} />
      <CeQueLeBesoinNeDitPas exigences={b.exigences} hypotheses={b.hypotheses} />
      {ajout === 'decouper' && <Decouper besoin={b} fermer={() => setAjout(null)} />}
      {ajout === 'enonce' && (
        <Fenetre titre="Texte du besoin" fermer={() => setAjout(null)} large>
          <Formulaire sujet="Texte du besoin" element={BESOIN} depart={{ texte: b.enonce ?? '' }} bouton="Enregistrer" fermer={() => setAjout(null)} op={(v) => ({ op: 'modifierEnonce', texte: v.texte.trim() || null })}>
            {({ v, poser }) => <div className="decouper"><ChampTexte label="Texte du besoin" type="zone" valeur={v.texte} aide="La demande telle qu'on vous l'a faite, avec ses mots. Les exigences la précisent point par point. Pas de nom ni de donnée de vraies personnes." changer={(texte) => poser({ texte })} /></div>}
          </Formulaire>
        </Fenetre>
      )}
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

const LONG = 320;
/** La demande d'origine. Longue, elle se lit d'abord en trois lignes. */
function Enonce({ texte, modifier }: { texte: string; modifier?: () => void }) {
  const [tout, setTout] = useState(false);
  const long = texte.length > LONG;
  return (
    <section className="enonce" aria-label="Texte du besoin">
      <p className={long && !tout ? 'est-court' : undefined}>{texte}</p>
      <div className="gestes">{long && <Bouton petit variante="nu" aria-expanded={tout} onPress={() => setTout(!tout)}>{tout ? 'Réduire' : 'Lire tout le texte'}</Bouton>}{modifier && <Bouton petit variante="nu" icone="crayon" onPress={modifier}>Modifier<span className="sr"> le texte du besoin</span></Bouton>}</div>
    </section>
  );
}
