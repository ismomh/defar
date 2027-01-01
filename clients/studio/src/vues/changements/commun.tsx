// Ce que partagent les pages de « Changer » : lectures, choix faits dans une revue, détail d'un changement, relecture
// demandée à quelqu'un. Les choix vivent le temps de la page ouverte : rien n'est écrit avant « Ajouter au brouillon ».
import { useQuery, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';
import { adresseApi, appeler, telecharger } from '../../api/client';
import { message, useWeb } from '../../api/etat';
import type { Anomalie } from '../../api/types';
import { Bouton, date, Marque, pluriel } from '../../atelier/base';
import { ChampEtiquettes } from '../../atelier/champs';
import { Fenetre, phraseDeLecture } from '../../atelier/saisie';
import { creerMagasin, useMagasin } from '../../magasin';
import { apresRecalcul, apresRetouche, enClair, type Decisions } from '../../metier/revue';
import { Une } from '../anomalies/index';

/** Une page de décision montre l'état du moment : elle relit à l'ouverture et n'affiche rien avant la réponse. */
export function useFraiche<T>(cle: readonly unknown[], chemin: string): UseQueryResult<T> {
  const r = useQuery({ queryKey: cle, queryFn: () => appeler<T>('GET', chemin), refetchOnMount: 'always' });
  return r.isFetchedAfterMount ? r : ({ ...r, data: undefined, error: null, isPending: true } as unknown as UseQueryResult<T>);
}
export const useBrouillon = () => useQuery({ queryKey: ['brouillon'], queryFn: () => appeler<any>('GET', '/api/brouillon') });

/** Pourquoi cette personne ne décide pas ici, ou null. L'assistant au travail n'empêche pas de décider. */
export const useFermee = () => phraseDeLecture(useWeb());

/** Valeur suivie avec un court retard : plusieurs choix de suite ne demandent qu'un calcul. */
export function useRetardee<T>(valeur: T, ms = 300): T {
  const [v, setV] = useState(valeur);
  useEffect(() => { const h = window.setTimeout(() => setV(valeur), ms); return () => window.clearTimeout(h); }, [valeur, ms]);
  return v;
}

// ---- Choix de la revue -------------------------------------------------------------------------------------------

interface Choix { decisions: Decisions; /** Date du dernier recalcul dont les lignes changées ont perdu leur choix. */ recalcul: string | null; /** Rang de la version relue : une retouche le fait avancer. */ revision: number }
const rienDe = (p: any): Choix => ({ decisions: {}, recalcul: null, revision: p?.revisions?.length ?? 0 });
const choix = creerMagasin<Record<string, Choix>>({});
export const poserDecisions = (p: any, decisions: Decisions) => choix.poser((c) => ({ ...c, [p.id]: { ...(c[p.id] ?? rienDe(p)), decisions } }));
export const oublierDecisions = (id: string) => choix.poser(({ [id]: _, ...reste }) => reste);
/** Choix faits sur cette proposition. Un recalcul ou une retouche, d'ici ou d'ailleurs, retire ceux des lignes changées. */
export function useDecisions(p: any | undefined): Decisions {
  const c = useMagasin(choix)[p?.id ?? ''] ?? rienDe(p);
  const revision = p?.revisions?.length ?? 0;
  // Les rangs d'avant ne valent que d'une version à la suivante : au-delà, on relit tout.
  const retouchee = revision !== c.revision;
  const gardes = !retouchee ? c.decisions : revision === c.revision + 1 ? apresRetouche(c.decisions, p.lignes) : {};
  const dernier = p?.recalculs?.at(-1);
  const aRevoir = dernier && dernier.date !== c.recalcul;
  const decisions = aRevoir ? apresRecalcul(gardes, dernier.lignes.map((l: any) => l.indice ?? l)) : gardes;
  useEffect(() => { if (aRevoir || retouchee) choix.poser((tous) => ({ ...tous, [p.id]: { decisions, recalcul: dernier?.date ?? null, revision } })); });
  return decisions;
}

/** Proposition qu'on vient d'ajouter au brouillon : la page « Changements » dit quoi en faire ensuite. */
export const derniereAjoutee = creerMagasin<{ id: string; demande: string; brouillon: boolean; valide: boolean } | null>(null);

// ---- Un changement ------------------------------------------------------------------------------------------------

const NATURES: Record<string, ['ajoute' | 'modifie' | 'retire' | 'neutre', string]> = { ajout: ['ajoute', 'Ajouté'], modification: ['modifie', 'Modifié'], suppression: ['retire', 'Retiré'], deplacement: ['neutre', 'Déplacé'], renommage: ['neutre', 'Renommé'] };
export const MarqueNature = ({ nature }: { nature?: string | null }) => { const n = nature ? NATURES[nature] : null; return n ? <Marque ton={n[0]}>{n[1]}</Marque> : null; };

/** Ce que la plateforme calcule d'un changement, au-delà de son titre ; les chemins techniques restent repliés. */
export function DetailChangements({ changements, pourquoi, premier }: { changements: any[]; pourquoi?: string | null; /** Redit le premier résumé, quand le titre de la ligne en dit un autre. */ premier?: boolean }) {
  const [un, ...autres] = changements;
  const technique = [...new Set(changements.flatMap((c) => (c.technique?.length ? c.technique : [c.chemin || '/']).map((t: string) => (c.fichier ? `${c.fichier} ${t}` : t))))];
  const details = (d?: string[]) => d && d.length > 0 && <ul className="details-changement">{d.map((x) => <li key={x}>{x}</li>)}</ul>;
  return (
    <div className="detail-changement">
      {premier && un && <p>{enClair(un.resume)}</p>}
      {details(un?.details)}
      {autres.length > 0 && <ul className="lignes">{autres.map((c, i) => <li key={i}>{enClair(c.resume)}{details(c.details)}</li>)}</ul>}
      {!changements.length && <p className="aide">Aucun changement visible : cette ligne ne modifie rien.</p>}
      {pourquoi && <p><strong>Pourquoi.</strong> {pourquoi}</p>}
      {technique.length > 0 && <details className="technique"><summary>Détail technique</summary>{technique.map((t) => <p key={t}><code>{t}</code></p>)}</details>}
    </div>
  );
}

/** Contrôle du modèle après le changement : les erreurs qu'il introduit, ce qu'il laisse à regarder sans rien bloquer, ce qu'il corrige. */
export function Controle({ introduites, corrigees, bon, dit }: { introduites: Anomalie[]; corrigees: Anomalie[]; bon: string; dit: (n: string) => string }) {
  const erreurs = introduites.filter((a) => a.gravite === 'erreur');
  const points = introduites.filter((a) => a.gravite !== 'erreur');
  return (
    <div className="controle">
      {erreurs.length ? <details><summary className="est-faute">{dit(pluriel(erreurs.length, 'erreur'))}</summary><ul className="anomalies">{erreurs.map((a, i) => <Une key={i} a={a} />)}</ul></details> : <p>{bon}</p>}
      {points.length > 0 && <details><summary>{pluriel(points.length, 'point à regarder', 'points à regarder')}, rien de bloquant</summary><ul className="anomalies">{points.map((a, i) => <Une key={i} a={a} />)}</ul></details>}
      {corrigees.length > 0 && <details><summary>{pluriel(corrigees.length, 'point réglé', 'points réglés')}</summary><ul className="lignes">{corrigees.map((a, i) => <li key={i}>{a.message} <small>{a.lieu ?? a.fichier}</small></li>)}</ul></details>}
    </div>
  );
}

// ---- Relecture demandée ------------------------------------------------------------------------------------------

export const telechargerRevue = (fichier: string) => telecharger(adresseApi(`/api/revues/${encodeURIComponent(fichier)}`), fichier);

/** Prépare la page à transmettre à un relecteur ; elle montre chaque écran touché une fois, et ce que voient les personnes ajoutées. */
export function DemanderRelecture({ personnes, envoyer, fermer, quoi }: { personnes: { id: string; label: string }[]; envoyer: (personas: string[]) => Promise<{ fichier: string; chemin: string }>; fermer: () => void; quoi: string }) {
  const [ajoutees, setAjoutees] = useState<string[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const faire = async () => {
    setOccupe(true);
    setRefus(null);
    try {
      const r = await envoyer(ajoutees);
      message.poser({ ton: 'succes', titre: 'Relecture demandée', texte: `La page est enregistrée sous ${r.chemin} et téléchargée. Transmettez-la au relecteur : ${quoi}` });
      fermer();
      await telechargerRevue(r.fichier);
    } catch (e) { setRefus((e as Error).message); setOccupe(false); }
  };
  return (
    <Fenetre titre="Demander une relecture" fermer={fermer}>
      <p>Le studio prépare une page à lire sans compte, sans rien pouvoir y modifier. Elle montre chaque écran touché une fois, tel que le voit une personne qui y a accès.</p>
      {personnes.length > 0 && <ChampEtiquettes label="Montrer aussi ce que voit" valeurs={ajoutees} options={personnes.map((p) => ({ valeur: p.id, libelle: p.label }))} changer={setAjoutees} ajouter="Ajouter une personne…" vide="Personne en plus" />}
      {refus && <p className="formulaire-refus est-faute" role="alert">{refus}</p>}
      <div className="gestes est-fin"><Bouton onPress={fermer}>Annuler</Bouton><Bouton variante="principal" isPending={occupe} onPress={() => void faire()}>Préparer et télécharger la page</Bouton></div>
    </Fenetre>
  );
}

/** Encart d'une relecture demandée : sa date, sa page, et ce que la vue y ajoute (retours du relecteur). */
export function RelectureDemandee({ demandes, recalcul, children }: { demandes: { date: string; fichier: string }[]; recalcul?: string | null; children?: ReactNode }) {
  const derniere = demandes.at(-1);
  if (!derniere) return null;
  return (
    <section className="extrait relecture-demandee" aria-label="Relecture demandée">
      <div className="ligne-regle"><p><strong>Relecture demandée le {date(derniere.date)}{recalcul && derniere.date < recalcul ? ', sur une version antérieure' : ''}</strong>{demandes.length > 1 && <small>{pluriel(demandes.length, 'demande')} en tout</small>}</p>
        <Bouton petit variante="nu" onPress={() => void telechargerRevue(derniere.fichier).catch((e) => message.poser({ ton: 'erreur', titre: 'La page ne se télécharge pas', texte: (e as Error).message }))}>Télécharger la page</Bouton></div>
      {children}
    </section>
  );
}
