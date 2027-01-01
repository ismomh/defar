// Panneau « Pourquoi ? » de l'essai (maquette UX-AN) : la réponse du moteur, ce qui a été contrôlé, un geste. Une
// correction est demandée par son nom : le studio refait le calcul, l'écrit au brouillon, et l'essai la suit.
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { App, Button, Spin } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, CloseOutlined, MinusCircleOutlined } from '@ant-design/icons';
import { estErreurApi } from '../api/client';
import { useApplication, useSocle } from '../contexte';
import { allerAuChamp } from '../ecrans/ResumeDesErreurs';
import { saisieEnCours } from '../outils';
import { ecranCourant, enquete, useEnquete, type Geste, type Question } from './pourquoi';
import { aCoteDuStudio, montrer, studioAPortee, versLeStudio } from './studio';

interface Faite { libelle: string; raison?: string; annuler: { numero: number; brouillon: string } | null }
const dire = (e: unknown) => (estErreurApi(e) ? e.detail : 'Le studio ne répond pas');
const phrase = (t: string) => { const m = t.charAt(0).toUpperCase() + t.slice(1); return /[.!?…]$/.test(m) ? m : `${m}.`; };

/** Page du studio : dans sa fenêtre quand l'application est à côté, sinon dans un autre onglet. */
function LienStudio({ adresse, children }: { adresse: string; children: string }) {
  const { publique } = useSocle();
  const { message } = App.useApp();
  if (studioAPortee(publique)) {
    const ouvrir = async () => {
      const ouvert = await versLeStudio(publique, { defar: 'ouvrir', adresse });
      if (!ouvert) message.warning('Le studio ne répond pas : son onglet est fermé ou a été rechargé. Relancez l\'essai depuis le studio.');
      else if (!aCoteDuStudio(publique)) message.success('La page est ouverte dans l\'onglet du studio');
    };
    return <Button type="link" className="df-pourquoi-lien" onClick={() => void ouvrir()}>{children}</Button>;
  }
  return <Button type="link" className="df-pourquoi-lien" href={`${publique.studio!.origine}${publique.studio!.base ?? '/'}${adresse}`} target="_blank" rel="noopener">{children}</Button>;
}

export function PanneauPourquoi() {
  const { ouvert, question } = useEnquete();
  return ouvert ? <Panneau question={question} /> : null;
}

function Panneau({ question }: { question: Question | null }) {
  const { api, fournisseur, publique } = useSocle();
  const { cle } = useApplication();
  const { modal } = App.useApp();
  const memoire = useQueryClient();
  const { pathname, search } = useLocation();
  const [faite, setFaite] = useState<Faite | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  // La page a changé : la réponse ne parle plus de ce qu'on voit. On continue de viser.
  const lieu = useRef(pathname + search);
  useEffect(() => { if (lieu.current !== pathname + search) { lieu.current = pathname + search; setFaite(null); enquete.changer({ question: null, vise: true }); } }, [pathname, search]);
  useEffect(() => { if (question) { setFaite(null); titre.current?.focus(); } }, [question]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') enquete.fermer(); };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);

  const reponse = useQuery({ queryKey: ['pourquoi', cle, question], queryFn: ({ signal }) => api.pourquoi(question!, signal), enabled: question !== null && !faite, staleTime: 0, gcTime: 0, retry: false });
  const ecran = ecranCourant();
  const absents = useQuery({ queryKey: ['pourquoi', cle, 'absents', ecran?.ecran, ecran?.enregistrement], queryFn: ({ signal }) => api.absentsDeLEcran({ sujet: 'ecran', ecran: ecran!.ecran, enregistrement: ecran!.enregistrement }, signal), enabled: question === null && ecran !== null, staleTime: 0, gcTime: 0, retry: false });
  const relire = async () => { await memoire.invalidateQueries(); void versLeStudio(publique, { defar: 'change' }); };
  const correction = useMutation({
    mutationFn: (g: Geste) => api.corriger({ ...question!, cle: g.cle! }),
    onSuccess: async (r) => {
      setFaite(r);
      enquete.changer({ vise: false });
      await relire();
      window.requestAnimationFrame(() => montrer(question?.transition ? { transition: question.transition } : { champ: question?.champ }));
    },
  });
  const annulation = useMutation({ mutationFn: () => api.annulerLaCorrection(faite!.annuler!), onSuccess: async () => { enquete.changer({ vise: true, question: null }); setFaite(null); await relire(); } });
  const faire = (g: Geste) => {
    if (g.type === 'corriger') { correction.mutate(g); return; }
    if (g.type === 'champ') { enquete.fermer(); window.requestAnimationFrame(() => allerAuChamp(document.querySelector(`.df-ecran[data-ecran="${CSS.escape(question!.ecran)}"]`), g.champ!)); return; }
    const jouer = () => { enquete.fermer(); void fournisseur.connecter({ persona: g.personne! }); };
    if (!saisieEnCours.existe()) { jouer(); return; }
    modal.confirm({ title: `${g.libelle} ?`, content: 'Votre saisie en cours n\'est pas enregistrée : elle sera perdue.', okText: 'Continuer', cancelText: 'Rester sur la page', onOk: jouer });
  };
  const r = reponse.data;
  const echec = correction.error ?? annulation.error;
  const choisir = (q: Partial<Question>) => enquete.changer({ question: { ...ecranCourant()!, ...q } as Question });

  return (
    <aside className="df-pourquoi" aria-label="Pourquoi ?">
      <div className="df-pourquoi-tete">
        <h2 ref={titre} tabIndex={-1}>{faite ? 'C\'est réglé' : question ? r?.question ?? 'Pourquoi ?' : 'Pourquoi ?'}</h2>
        <Button type="text" icon={<CloseOutlined />} aria-label="Fermer « Pourquoi ? »" onClick={() => enquete.fermer()} />
      </div>
      <div role="status" className="df-pourquoi-corps">
        {faite ? (
          <>
            <p>{`Dans le brouillon : ${faite.libelle.charAt(0).toLowerCase()}${faite.libelle.slice(1)}. ${faite.raison ? `${faite.raison} L'essai est reparti des données de départ.` : 'L\'application l\'applique déjà, et votre saisie est gardée.'}`}</p>
            <div className="df-pourquoi-gestes">
              {faite.annuler ? <Button loading={annulation.isPending} onClick={() => annulation.mutate()}>Annuler ce changement</Button> : null}
              <LienStudio adresse="#/brouillon">Voir le changement dans le brouillon</LienStudio>
            </div>
          </>
        ) : !question ? (
          <>
            <p>Touchez ce qui vous étonne : un champ, un bouton, même un bouton absent.</p>
            {absents.data?.length ? (
              <section aria-label="Absents de cet écran">
                <h3>Absents de cet écran</h3>
                <ul className="df-pourquoi-absents">
                  {absents.data.map((a) => <li key={a.champ ?? a.transition ?? a.operation}><Button size="small" onClick={() => choisir({ sujet: a.sujet, champ: a.champ, transition: a.transition, operation: a.operation })}>{a.libelle}</Button></li>)}
                </ul>
              </section>
            ) : null}
          </>
        ) : reponse.isPending ? <Spin size="small" description="Recherche de la raison…"><div className="df-attente-zone" /></Spin>
          : reponse.error ? <p role="alert">{phrase(dire(reponse.error))}</p>
            : r ? (
              <>
                <p className="df-pourquoi-reponse">{r.reponse}</p>
                <ul className="df-pourquoi-controles">
                  {r.controles.map((c, i) => (
                    <li key={i} data-ok={String(c.ok)}>
                      {c.ok === true ? <CheckCircleOutlined aria-label="Oui" /> : c.ok === false ? <CloseCircleOutlined aria-label="Non" /> : <MinusCircleOutlined aria-hidden />}
                      <span><b>{c.phrase}</b>{c.detail ? <small>{c.detail}</small> : null}</span>
                    </li>
                  ))}
                </ul>
                <div className="df-pourquoi-gestes">
                  {r.geste ? <Button type="primary" loading={correction.isPending} onClick={() => faire(r.geste!)}>{r.geste.libelle}</Button> : null}
                  {r.ou ? <LienStudio adresse={r.ou.adresse}>{r.ou.libelle}</LienStudio> : null}
                </div>
              </>
            ) : null}
        {echec ? <p role="alert" className="df-pourquoi-echec">{phrase(dire(echec))}</p> : null}
      </div>
    </aside>
  );
}
