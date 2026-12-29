// L'assistant : la conversation, puis ce qu'on lui écrit. Le même contenu remplit la page et le panneau à côté d'une page.
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { saisieAssistant } from '../../../../../src/studio/interface.js';
import { appeler } from '../../api/client';
import { clientRequetes, CLES, useConversation, useProjet, usePropositions } from '../../api/requetes';
import type { Element } from '../../api/types';
import { Alerte, Bouton, date, Marque, pluriel, Replie, Segmente, Silhouette, Vide } from '../../atelier/base';
import { Case, ChampTexte } from '../../atelier/champs';
import { Icone } from '../../atelier/Icone';
import { useMagasin } from '../../magasin';
import { AUTREMENT, autoriserDOffice, compositeur, messageDesReponses, type Mode } from '../../metier/assistant';
import { attendUneDecision, chronologie, dollars, morceauxDeReponse, secondes, statutDe } from '../../metier/revue';
import { useFermee } from '../changements/commun';
import { Questions } from './Questions';

const useMoteur = () => useQuery({ queryKey: ['moteur'], queryFn: () => appeler<any>('GET', '/api/moteur') });
/** Seuls champs de la cible que lit le serveur. */
const cibleEnvoyee = (e: Element) => Object.fromEntries((['sorte', 'module', 'fonctionnalite', 'cycle', 'nom'] as const).filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));

function CarteProposition({ id }: { id: string }) {
  const { data } = usePropositions();
  const x = data?.find((p) => p.id === id);
  const attente = !x || attendUneDecision(x);
  return (
    <a className="carte-proposition" href={`#/propositions/${id}`}>
      <span><strong>{x?.demande ?? `Proposition ${id}`}</strong><small>{x ? [pluriel(x.lignes, 'ligne'), x.introduites ? pluriel(x.introduites, 'anomalie introduite', 'anomalies introduites') : x.valide ? 'le modèle reste valide' : 'aucune anomalie introduite', x.retenue ? `à relire : ${x.retenue.join(' ; ')}` : x.aTrancher ? `${pluriel(x.aTrancher, 'point')} à regarder de près` : 'aucun point signalé'].join(', ') : 'Prête à relire'}</small></span>
      {attente ? <span className="carte-geste">Relire <Icone nom="droite" taille={14} /></span> : <Marque>{x.decision?.office && x.statut === 'acceptée' ? 'appliquée au brouillon' : statutDe(x).texte.toLowerCase()}</Marque>}
    </a>
  );
}

const Reponse = ({ texte }: { texte: string }) => <p className="reponse">{morceauxDeReponse(texte).map((m, i) => (m.sorte === 'gras' ? <strong key={i}>{m.texte}</strong> : m.sorte === 'code' ? <code key={i}>{m.texte}</code> : m.texte))}</p>;

/** Temps passé sur la limite, tant que l'assistant travaille. */
function Avancee({ debut, max }: { debut: string; max: number }) {
  const [, setTour] = useState(0);
  useEffect(() => { const h = window.setInterval(() => setTour((t) => t + 1), 1000); return () => window.clearInterval(h); }, []);
  const s = Math.max(0, Math.round((Date.now() - Date.parse(debut)) / 1000));
  return <div className="avancee"><progress value={Math.min(s, max)} max={max} aria-label={`Temps écoulé sur ${max} s`} /><span className="aide">{s} s sur {max} s</span></div>;
}

function Fil({ c, moteur, lecture, reponses, repondre }: { c: any; moteur: any; lecture: boolean; reponses: Record<number, string>; repondre: (rang: number, libelle: string) => void }) {
  const etapes = chronologie(c);
  const enCours = c.statut === 'en cours';
  const discuter = c.mode === 'discuter';
  const meta = [`Le ${date(c.debut)}`, moteur?.nom === c.moteur && moteur?.libelle ? moteur.libelle : c.moteur, typeof c.duree === 'number' && `${c.duree} s`, dollars(c.cout) && `coût ${dollars(c.cout)}`, c.tours && pluriel(c.tours, 'tour'), `sur le ${c.cible === 'brouillon' ? 'brouillon' : 'projet'}`, c.suite && 'suite de la conversation précédente'].filter(Boolean).join(', ');
  return (
    <section className="fil" aria-label="Conversation">
      <div className="fil-demande"><p>{c.demande}</p><p className="etiquettes"><Marque ton="accent">{discuter ? 'Discuter' : 'Proposer'}</Marque>{c.office && <Marque ton="hypothese">Appliquer d'office</Marque>}{c.element && <Marque>Ciblé sur {c.element.libelle}</Marque>}</p></div>
      <p className="aide" role="status"><strong>{enCours ? 'L\'assistant travaille' : { terminée: 'Terminé', arrêtée: 'Arrêté', échouée: 'Échec' }[c.statut as string] ?? c.statut}</strong>. {meta}.</p>
      {enCours && c.limites && <Avancee debut={c.debut} max={c.limites.dureeMax} />}
      {c.erreur && <Alerte ton={c.statut === 'arrêtée' ? 'attention' : 'erreur'} titre={c.statut === 'arrêtée' ? 'Conversation arrêtée' : 'L\'assistant n\'a pas pu finir'}><p>{c.erreur}</p></Alerte>}
      <Replie key={`${c.id}:${enCours}`} titre="Ce qu'a fait l'assistant" niveau={3} ouvert={enCours} resume={pluriel(etapes.length, 'étape')}>
        {etapes.length ? <ol className="lignes activite">{etapes.map((e, i) => <li key={i} className={`est-${e.etat}`}><span className="aide">{secondes(e.t)}</span><div>{e.titre}{e.etat === 'refus' ? ' (refusé)' : e.etat === 'encours' ? '…' : ''}{e.detail && <small className="sous-ligne">{e.detail}</small>}</div></li>)}</ol> : <p className="aide">L'assistant démarre…</p>}
      </Replie>
      {c.reponse && <Reponse texte={c.reponse} />}
      {c.questions?.length > 0 && <Questions questions={c.questions} enCours={enCours} lecture={lecture} reponses={reponses} repondre={repondre} />}
      {c.propositions?.length > 0 ? c.propositions.map((id: string) => <CarteProposition key={id} id={id} />) : <p className="aide">{discuter ? 'Mode Discuter : aucune proposition, rien n\'a été modifié.' : enCours ? 'Pas encore de proposition.' : 'Aucune proposition préparée.'}</p>}
    </section>
  );
}


export function Conversation({ focus }: { focus?: boolean }) {
  const { data, error } = useConversation();
  const { data: moteur } = useMoteur();
  const { data: projet } = useProjet();
  const comp = useMagasin(compositeur);
  const fermee = useFermee();
  const [refus, setRefus] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fin = useRef<HTMLDivElement>(null);
  const c = data?.conversation;
  const nombre = (c?.evenements?.length ?? 0) + (c?.propositions?.length ?? 0) + (c?.reponse ? 1 : 0);
  // Suit le travail tant qu'on regarde la fin du fil ; qui remonte lire n'est pas ramené en bas.
  useEffect(() => { const z = fin.current; if (c?.statut === 'en cours' && z && z.getBoundingClientRect().top < innerHeight + 200) z.scrollIntoView({ block: 'end' }); }, [nombre, c?.statut]);
  if (error && !data) return <Alerte ton="erreur" titre="La conversation ne se lit pas"><p>{(error as Error).message}</p></Alerte>;
  if (!data || !moteur || !projet) return <Silhouette annonce="Lecture de la conversation…" />;
  const enCours = c?.statut === 'en cours';
  const b = projet.brouillon;
  const s = saisieAssistant({ modes: moteur.modes, choisi: comp.mode as any, conversation: c, brouillon: b as any }) as { mode: Mode; aide: string; indication: string; explication: string; vide: string };
  const suite = !comp.cible && Boolean(c) && (comp.suite ?? Boolean(c?.questions?.length));
  const reponses = comp.reponses && comp.reponses.conversation === c?.id ? comp.reponses.choix : {};
  const poser = (partie: Partial<typeof comp>) => compositeur.poser((x) => ({ ...x, ...partie }));
  const raison = fermee ?? (!moteur.disponible ? 'L\'assistant n\'est pas disponible.' : enCours ? 'Une conversation à la fois : attendez la fin, ou arrêtez-la.' : null);
  const envoyer = async () => {
    const demande = messageDesReponses(suite ? c.questions ?? [] : [], reponses, comp.demande);
    if (raison || occupe) return;
    if (!demande) { setRefus(suite && Object.values(reponses).includes(AUTREMENT) ? 'Écrivez d\'abord votre réponse.' : 'Écrivez d\'abord votre demande.'); return; }
    setRefus(null);
    setOccupe(true);
    try {
      const r = await appeler('POST', '/api/conversation', { demande, suite, mode: s.mode, ...(s.mode === 'proposer' && comp.office ? { office: true } : {}), ...(comp.cible ? { element: cibleEnvoyee(comp.cible.element) } : {}) });
      clientRequetes.setQueryData(CLES.conversation, (avant: any) => ({ ...avant, conversation: r.conversation }));
      compositeur.poser((x) => ({ office: x.office, demande: '', suite: null, cible: null, mode: null, reponses: null }));
    } catch (e) { setRefus((e as Error).message); } finally { setOccupe(false); }
  };
  const arreter = async () => { try { const r = await appeler('POST', '/api/conversation/arreter', {}); clientRequetes.setQueryData(CLES.conversation, (avant: any) => ({ ...avant, conversation: r.conversation })); } catch (e) { setRefus((e as Error).message); } };
  return (
    <div className="assistant">
      {!moteur.disponible && <Alerte ton="attention" titre="L'assistant n'est pas disponible"><p>{moteur.raison ?? `${moteur.libelle ?? moteur.nom} ne répond pas.`}</p></Alerte>}
      {c ? <Fil c={c} moteur={moteur} lecture={Boolean(fermee)} reponses={suite || !comp.reponses ? reponses : {}} repondre={(rang, libelle) => { poser({ reponses: { conversation: c.id, choix: { ...reponses, [rang]: libelle } }, suite: true, cible: null }); setRefus(null); }} /> : <Vide titre="Aucune conversation"><p>{(comp.office && s.mode === 'proposer' ? 'Écrivez une demande : l\'assistant lit le projet et applique ses changements au brouillon.' : s.vide)}</p></Vide>}
      <div ref={fin} />
      <form className="compositeur" noValidate aria-label="Écrire à l'assistant" onSubmit={(e) => { e.preventDefault(); void envoyer(); }} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void envoyer(); } }}>
        <div className="gestes">
          <Segmente<Mode> label="Mode de l'assistant" valeur={s.mode} changer={(mode) => poser({ mode })} options={(moteur.modes ?? []).map((m: any) => ({ valeur: m.mode, libelle: m.libelle }))} />
          {c && !comp.cible && <Segmente label="Type de message" valeur={suite ? 'suite' : 'neuve'} changer={(v) => poser({ suite: v === 'suite' })} options={[{ valeur: 'neuve', libelle: 'Nouvelle demande' }, { valeur: 'suite', libelle: 'Suite de la conversation' }]} />}
        </div>
        {comp.cible && <p className="etiquettes"><span className="etiquette">Ciblé sur {comp.cible.libelle}<button type="button" aria-label="Retirer la cible" onClick={() => poser({ cible: null })}><Icone nom="fermer" taille={12} /></button></span></p>}
        <ChampTexte key={focus ? 'panneau' : 'page'} label={comp.office && s.mode === 'proposer' ? 'Proposer : l\'assistant change le brouillon, vous relisez ce qui engage' : s.aide} type="zone" valeur={comp.demande} changer={(demande) => { poser({ demande }); if (refus) setRefus(null); }} invite={s.indication} focus={focus} lecture={Boolean(fermee)} />
        {s.mode === 'proposer' && !fermee && <><Case label="Appliquer d'office au brouillon" valeur={comp.office} changer={autoriserDOffice} />{comp.office && <p className="aide">Ses propositions s'appliquent sans votre relecture, sauf ce qui touche un droit, une règle ou un circuit, supprime, ou fait échouer un scénario. Vous pouvez annuler chacune, et rien n'est publié sans vous.</p>}</>}
        {refus && <p className="est-faute" role="alert">{refus}</p>}
        <div className="gestes est-fin">{enCours && !fermee && <Bouton variante="danger" onPress={() => void arreter()}>Arrêter</Bouton>}<Bouton type="submit" variante="principal" isPending={occupe} empeche={raison}>Envoyer</Bouton></div>
        <p className="aide">{comp.office && s.mode === 'proposer' ? '' : s.explication} {moteur.limites && `Au plus ${moteur.limites.dureeMax} s et ${moteur.limites.coutMax} USD par conversation. `}{comp.office && s.mode === 'proposer' ? 'L\'assistant ne peut ni publier, ni confirmer une hypothèse.' : 'L\'assistant ne peut ni accepter ses propositions, ni confirmer une hypothèse : c\'est vous qui décidez.'}</p>
      </form>
    </div>
  );
}
