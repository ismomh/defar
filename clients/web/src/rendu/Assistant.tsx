// Assistant (wf-wizard et ses wf-step) : une étape à la fois, « Suivant » valide l'étape auprès du serveur
// (POST /api/screens/{module}/{écran}/validate?step=n), les boutons de fin (slot actions) n'écrivent qu'à
// la dernière étape visible. Rien n'est enregistré avant eux. L'étape affichée est dans l'adresse
// (?etape=2) : le bouton Précédent du navigateur revient à l'étape précédente.
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { App, Button, Progress } from 'antd';
import { CheckOutlined, LeftOutlined, LoadingOutlined, RightOutlined } from '@ant-design/icons';
import { estErreurApi } from '../api/client';
import { useApplication, useSocle } from '../contexte';
import { ecritAlaFin, etapeAffichee, etapeEnErreur, etapesDe, visibles, voisine, type Etape } from '../ecrans/assistant';
import { membresLies } from '../modele/modele';
import { ContexteAssistant, useEcran, type ContexteDAssistant } from './contexte';
import { texte, type Composant } from './noeuds';
import { Contenu } from './Rendu';
import './Assistant.css';

export default function Assistant({ c }: { c: Composant }) {
  const ecran = useEcran();
  const { api } = useSocle();
  const { meta } = useApplication();
  const { notification } = App.useApp();
  const f = ecran.formulaire;
  const etapes = useMemo(() => etapesDe(c), [c]);
  const numeros = visibles(etapes, ecran.conditions);
  const [parametres, setParametres] = useSearchParams();
  const demandee = Number(parametres.get('etape')) || 1;
  // Plus grande étape validée : en création, on n'avance qu'étape par étape ; en modification, librement.
  const [validee, setValidee] = useState(0);
  const libre = f !== null && !f.creation;
  const atteignables = libre ? numeros : numeros.filter((n) => n <= (voisine(numeros, validee, 1) ?? validee));
  const courante = etapeAffichee(atteignables.length ? atteignables : numeros, demandee);
  const etape = etapes.find((e) => e.numero === courante) ?? null;
  const derniere = numeros.at(-1) ?? etapes.length;
  const estDerniere = courante === derniere;
  const [verification, setVerification] = useState(false);
  // Verrou synchrone : un second clic arrivé avant le nouveau rendu ne relance pas de vérification.
  const enVerification = useRef(false);
  const focaliser = useRef<'titre' | 'erreur' | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const panneau = useRef<HTMLDivElement>(null);
  const idTitre = useId();

  const aller = useCallback((numero: number, remplacer = false) => {
    setParametres((avant) => {
      const apres = new URLSearchParams(avant);
      apres.set('etape', String(numero));
      return apres;
    }, { replace: remplacer });
  }, [setParametres]);

  // Membres montrés sur place : ceux des étapes visibles, et ceux liés hors de l'assistant. Les erreurs
  // des autres (étape masquée, membre sans champ) vont dans l'alerte de tête.
  const surPlace = useMemo(() => {
    const membres = new Set(etapes.filter((e) => numeros.includes(e.numero)).flatMap((e) => e.membres));
    const horsAssistant = membresLies(ecran.contenu.filter((n) => !(n.type === 'composant' && n.nom === 'wizard')));
    horsAssistant.forEach((m) => membres.add(m));
    return membres;
  }, [ecran.contenu, etapes, numeros]);

  /** Valide l'étape n ; rend true si elle est sans erreur. Une erreur ramène à la première étape en cause. */
  const valider = useCallback(async (n: number): Promise<boolean> => {
    if (!f || enVerification.current) return false;
    enVerification.current = true;
    setVerification(true);
    try {
      const erreurs = await api.validerEtape(ecran.ref, n, f.corps());
      f.afficherErreurs(erreurs, surPlace);
      if (!erreurs.length) return true;
      const enCause = etapeEnErreur(erreurs.filter((e) => numeros.includes(e.step ?? -1)));
      if (enCause !== null && enCause !== courante) aller(enCause);
      focaliser.current = 'erreur';
      return false;
    } catch (e) {
      notification.error({ title: 'Vérification de l\'étape', description: estErreurApi(e) ? e.detail : "Une erreur inattendue s'est produite." });
      return false;
    } finally {
      enVerification.current = false;
      setVerification(false);
    }
  }, [aller, api, courante, ecran.ref, f, notification, numeros, surPlace]);

  const suivant = async () => {
    if (!(await valider(courante))) return;
    setValidee((v) => Math.max(v, courante));
    const prochaine = voisine(numeros, courante, 1);
    if (prochaine !== null) {
      focaliser.current = 'titre';
      aller(prochaine);
    }
  };
  const precedente = voisine(numeros, courante, -1);

  const contexte = useMemo<ContexteDAssistant>(() => ({
    courante,
    etapeDe: (membre) => etapes.find((e) => e.membres.includes(membre))?.numero ?? null,
    modifier: (n) => { focaliser.current = 'titre'; aller(n); },
    verifierLaFin: () => valider(etapes.length),
    occupe: verification,
  }), [aller, courante, etapes, valider, verification]);

  // Titre de la page et focus : sur le titre de l'étape après un changement d'étape, sur le premier
  // champ en erreur après une vérification refusée.
  const nomDeLApplication = meta.app.label ?? meta.app.name;
  useEffect(() => {
    if (!etape) return;
    document.title = `Étape ${etape.numero} sur ${etapes.length} — ${etape.libelle} — ${ecran.ecran.title} — ${nomDeLApplication}`;
  }, [ecran.ecran.title, etape, etapes.length, nomDeLApplication]);
  useEffect(() => {
    const quoi = focaliser.current;
    if (!quoi) return;
    const minuterie = window.setTimeout(() => {
      if (quoi === 'erreur') {
        const champ = panneau.current?.querySelector<HTMLElement>('.ant-form-item-has-error input, .ant-form-item-has-error textarea, .ant-form-item-has-error [tabindex], .df-cellule:has(.df-erreur) input');
        if (champ) { champ.focus(); focaliser.current = null; return; }
      }
      titre.current?.focus();
      focaliser.current = null;
    }, 0);
    return () => window.clearTimeout(minuterie);
  }, [courante, f?.erreurs]);

  const actions = c.slots.actions ?? [];
  const fin = actions.filter(ecritAlaFin);
  const toujours = actions.filter((n) => !ecritAlaFin(n));
  const occupe = verification || (f?.occupation ?? null) !== null;
  const rang = Math.max(numeros.indexOf(courante), 0);
  const enErreur = (e: Etape) => f !== null && e.membres.some((m) => Object.keys(f.erreurs).some((chemin) => chemin === m || chemin.startsWith(`${m}.`)));

  return (
    <ContexteAssistant.Provider value={contexte}>
      <section className="df-assistant" aria-label={texte(c, 'label') ?? ecran.ecran.title} data-etape={courante}>
        <nav className="df-assistant-etapes" aria-label="Étapes">
          <ol>
            {etapes.map((e) => {
              const visible = numeros.includes(e.numero);
              const atteignable = visible && atteignables.includes(e.numero) && e.numero !== courante;
              const faite = !libre && visible && e.numero <= validee && e.numero !== courante;
              const classe = ['df-assistant-etape', e.numero === courante ? 'est-courante' : '', faite ? 'est-faite' : '', !visible ? 'est-sautee' : '', enErreur(e) ? 'est-en-erreur' : ''].filter(Boolean).join(' ');
              return (
                <li key={e.numero} className={classe}>
                  <button
                    type="button"
                    disabled={!atteignable || occupe}
                    aria-current={e.numero === courante ? 'step' : undefined}
                    onClick={() => { focaliser.current = 'titre'; aller(e.numero); }}
                  >
                    <span className="df-assistant-numero" aria-hidden="true">{faite ? <CheckOutlined /> : e.numero}</span>
                    <span className="df-assistant-libelle">
                      <span className="df-assistant-nom">{e.libelle}</span>
                      {!visible ? <span className="df-assistant-mention"> (non nécessaire)</span> : null}
                      {faite ? <span className="df-masque"> (faite)</span> : null}
                      {enErreur(e) ? <span className="df-masque"> (contient des erreurs)</span> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <div className="df-assistant-compact" aria-hidden="true">
          <span>Étape {courante} sur {etapes.length} : {etape?.libelle}</span>
          <Progress percent={Math.round(((rang + 1) / Math.max(numeros.length, 1)) * 100)} showInfo={false} size="small" />
        </div>
        {etape ? (
          <div className="df-assistant-panneau" role="group" aria-labelledby={idTitre} ref={panneau}>
            <h2 className="df-assistant-titre" id={idTitre} ref={titre} tabIndex={-1}>
              <span className="df-masque">Étape {etape.numero} sur {etapes.length} : </span>{etape.libelle}
            </h2>
            {etape.description ? <p className="df-sous-titre">{etape.description}</p> : null}
            <div className="df-assistant-corps" key={etape.numero}>
              <Contenu noeuds={etape.composant.contenu} bloc />
            </div>
          </div>
        ) : null}
        <div className="df-assistant-pied">
          <div className="df-assistant-pied-gauche">
            {precedente !== null ? (
              <Button icon={<LeftOutlined aria-hidden />} disabled={occupe} onClick={() => { focaliser.current = 'titre'; aller(precedente); }}>
                {texte(c, 'previous') ?? 'Précédent'}
              </Button>
            ) : null}
            <Contenu noeuds={toujours} />
          </div>
          <div className="df-assistant-pied-droite">
            {estDerniere ? <Contenu noeuds={fin} /> : (
              <Button type="primary" disabled={occupe} aria-busy={verification || undefined} icon={verification ? <LoadingOutlined aria-hidden /> : <RightOutlined />} iconPlacement="end" onClick={() => void suivant()} data-assistant="suivant">
                {texte(c, 'next') ?? 'Suivant'}
              </Button>
            )}
          </div>
        </div>
      </section>
    </ContexteAssistant.Provider>
  );
}
