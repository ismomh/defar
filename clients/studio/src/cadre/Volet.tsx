// L'application à côté (docs/conception-aider-l-analyste.md, section 3) : l'essai, vu par une personne, à droite de la page
// qu'on modifie. Après chaque saisie, le serveur porte l'essai sur le nouveau modèle et l'application relit sa
// description ; son adresse, son dossier ouvert et ce qui y est tapé ne bougent pas.
import { useEffect, useRef, useState } from 'react';
import { appeler } from '../api/client';
import { useProjet } from '../api/requetes';
import { apresLesSaisies, dernierGeste } from '../api/saisies';
import { Bouton, BoutonIcone } from '../atelier/base';
import { ChampChoix } from '../atelier/champs';
import { repondreALEssai } from './demandesEssai';
import { creerMagasin } from '../magasin';

const CLE = 'defar.volet';
const CLE_PERSONNE = 'defar.volet.personne';
const lire = (cle: string) => { try { return sessionStorage.getItem(cle); } catch { return null; } };
const garder = (cle: string, v: string | null) => { try { if (v === null) sessionStorage.removeItem(cle); else sessionStorage.setItem(cle, v); } catch { /* sans mémoire d'onglet, le volet vaut pour cette page */ } };
export const voletOuvert = creerMagasin(lire(CLE) === '1');
export const basculerVolet = (oui = !voletOuvert.lire()) => { voletOuvert.poser(oui); garder(CLE, oui ? '1' : null); };

interface Reponse { url?: string; etat?: 'suivi' | 'reparti' | 'garde'; raison?: string; erreurs?: number; interface?: boolean; ecrans?: number }

export function Volet() {
  const empreinte = useProjet().data?.empreinte as string | undefined;
  const [url, setUrl] = useState<string | null>(null);
  const [note, setNote] = useState<{ ton: 'info' | 'erreur'; texte: string } | null>(null);
  const [vide, setVide] = useState<string | null>(null);
  const [personnes, setPersonnes] = useState<{ id: string; label: string }[]>([]);
  const [personne, setPersonne] = useState<string | null>(lire(CLE_PERSONNE));
  const cadre = useRef<HTMLIFrameElement>(null);
  const origine = url ? new URL(url).origin : null;
  // Ce que l'application montre : l'empreinte du modèle qu'elle suit. Une saisie pendant un suivi en demande un autre.
  const suivie = useRef<string | null>(null);
  const occupe = useRef(false);
  const courante = useRef(empreinte);
  courante.current = empreinte;
  const envoyer = (m: object) => { if (origine) cadre.current?.contentWindow?.postMessage({ defar: 'relire', ...m }, origine); };

  const suivre = async (neuf = false) => {
    if (occupe.current) return;
    occupe.current = true;
    try {
      do {
        await apresLesSaisies();
        const visee = courante.current ?? null;
        const r = await appeler<Reponse>('POST', '/api/essayer', neuf ? { garder: true, cote: true, base: location.pathname } : { suivre: true });
        suivie.current = visee;
        setVide(r.ecrans === 0 ? 'L\'application n\'a pas encore d\'écran. Le premier que vous créez s\'affichera ici.' : r.interface === false ? 'L\'interface des applications n\'est pas installée sur ce poste.' : null);
        if (r.url) setUrl(r.url);
        setNote(r.etat === 'garde' ? { ton: 'erreur', texte: `Le modèle a ${r.erreurs! > 1 ? `${r.erreurs} erreurs` : 'une erreur'} : l'application montre l'état d'avant.` } : r.etat === 'reparti' ? { ton: 'info', texte: `${r.raison} L'essai repart des données de départ.` } : null);
        if (!r.url && r.etat !== 'garde') envoyer({ relire: true, vise: dernierGeste.lire() });
        neuf = false;
      } while (courante.current && suivie.current !== courante.current);
    } catch (e) { setNote({ ton: 'erreur', texte: `L'application ne répond pas : ${(e as Error).message}` }); } finally { occupe.current = false; }
  };
  useEffect(() => { void suivre(true); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (url && empreinte && suivie.current !== empreinte) void suivre(); }, [empreinte, url]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!origine) return undefined;
    const f = (m: MessageEvent) => {
      if (m.source !== cadre.current?.contentWindow || m.origin !== origine) return;
      if (repondreALEssai(m) || m.data?.defar !== 'pret') return;
      const liste = Array.isArray(m.data.personnes) ? m.data.personnes.filter((p: any) => typeof p?.id === 'string' && typeof p?.label === 'string') : [];
      setPersonnes(liste);
      if (liste.length) setNote((n) => (n?.texte.startsWith('L\'application tarde') ? null : n));
      const voulue = lire(CLE_PERSONNE);
      const choisie = m.data.personne ?? (liste.some((p: any) => p.id === voulue) ? voulue : liste[0]?.id) ?? null;
      if (!m.data.personne && choisie) envoyer({ personne: choisie });
      setPersonne(choisie);
      if (choisie) garder(CLE_PERSONNE, choisie);
    };
    addEventListener('message', f);
    return () => removeEventListener('message', f);
  }, [origine]); // eslint-disable-line react-hooks/exhaustive-deps

  // Une adresse d'essai d'un autre site n'a pas sa session dans un cadre : le volet le dit au lieu de rester vide.
  useEffect(() => {
    if (!url || personnes.length || vide) return undefined;
    const t = window.setTimeout(() => setNote({ ton: 'info', texte: 'L\'application tarde à s\'afficher ici. Le bouton « Essayer » l\'ouvre en grand.' }), 15_000);
    return () => window.clearTimeout(t);
  }, [url, personnes.length, vide]);

  return (
    <aside className="volet" aria-label="L'application">
      <div className="volet-tete">
        <ChampChoix label="Vu par" valeur={personne} options={personnes.map((p) => ({ valeur: p.id, libelle: p.label }))} changer={(p) => { setPersonne(p); garder(CLE_PERSONNE, p); envoyer({ personne: p }); }} vide={personnes.length ? undefined : 'Personne'} />
        <BoutonIcone nom="Cacher l'application" icone="fermer" onPress={() => basculerVolet(false)} />
      </div>
      <div role="status">{note && <p className={`volet-note est-${note.ton}`}>{note.texte}{note.ton === 'erreur' && <> <a href="#/anomalies">Voir les anomalies</a></>}</p>}</div>
      {vide ? <p className="volet-vide">{vide}</p> : url ? <iframe ref={cadre} src={url} title="L'application à l'essai" /> : note ? <p className="volet-vide"><Bouton onPress={() => void suivre(true)}>Réessayer</Bouton></p> : <p className="volet-vide aide">Démarrage de l'application…</p>}
    </aside>
  );
}
