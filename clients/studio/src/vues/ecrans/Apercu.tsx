// L'écran tel que le verra une personne du jeu d'essai, avec ce qui le conditionne et l'historique d'un enregistrement.
// Le même dans la fiche, à côté du plan, et dans le panneau.
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { horlogeEnClair, majuscule, phraseMasques, phraseVoientAussi } from '../../../../../src/studio/interface.js';
import { appeler } from '../../api/client';
import type { Element } from '../../api/types';
import { Alerte, pluriel, Replie, Silhouette } from '../../atelier/base';
import { ChampChoix, Interrupteur } from '../../atelier/champs';
import { PlaceDuRendu, Rendu } from '../../metier/Rendu';
import { LienElement } from '../../metier/Liens';
import type { Apercu as Donnees, EcranApercu } from './commun';
import { DetailPersonne } from '../../metier/Personne';
import { ChoixPersonne } from './Personne';

const GESTES = { un: 'acte', plusieurs: 'actes' };

/** Ce qui réserve ou conditionne des composants, chacun mené à son rôle ou à sa règle. */
export function Conditions({ conditions = [] }: { conditions?: any[] }) {
  if (!conditions.length) return null;
  return (
    <ul className="lignes" aria-label="Conditions de l'écran">{conditions.map((c, i) => {
      if (c.sorte === 'roles') {
        const roles = c.roles.map((r: any, j: number) => <span key={r.nom}>{j > 0 && ', '}<LienElement element={{ sorte: 'role', module: r.module, nom: r.nom }}>{r.label}</LienElement></span>);
        return <li key={i}>{c.composant ? <>{c.composant} : réservé à {roles} <small>pas affiché ici</small></> : <>Réservé à {roles}</>}</li>;
      }
      return <li key={i}>Affiché si : <LienElement element={{ sorte: 'regle', module: c.regle.module, fonctionnalite: c.regle.fonctionnalite, nom: c.regle.nom }}>{c.regle.label}</LienElement>{c.masque && <small> faux ici : le composant est masqué</small>}</li>;
    })}</ul>
  );
}

function CorpsHistorique({ h, persona, qui, source }: { h: NonNullable<EcranApercu['historique']>; persona: string; qui: string; source: Record<string, string> }) {
  const [scenario, setScenario] = useState<string | null>(null);
  const { data, error, isPending } = useQuery({
    queryKey: ['historique', h.entite, persona, scenario, source],
    queryFn: () => appeler<any>('GET', `/api/apercu/historique?${new URLSearchParams({ ...source, entite: h.entite, persona, ...(scenario ? { scenario } : {}) })}`),
    placeholderData: (avant) => avant,
  });
  if (error) {
    // Le scénario choisi n'est plus proposé (retiré, renommé) : on revient à celui d'office.
    if ((error as any).code === 'scenario-non-propose' && scenario) return <p>Ce scénario n'est plus proposé. <button type="button" className="lien-bouton" onClick={() => setScenario(null)}>En prendre un autre</button></p>;
    return <p role="alert">{(error as Error).message}</p>;
  }
  if (isPending) return <Silhouette lignes={3} annonce="Le scénario est joué…" />;
  const { choix, choisi, historique } = data;
  if (!choisi) return <p>{historique.raison}</p>;
  const joue = choix.scenarios.find((s: any) => s.id === choisi.scenario);
  return (
    <>
      <ChampChoix label="À la fin du scénario" valeur={choisi.scenario} options={choix.scenarios.map((s: any) => ({ valeur: s.id, libelle: s.label }))} changer={setScenario} />
      {!historique.ok ? <p>{historique.raison}</p> : (
        <>
          <p className="aide">« {choisi.enregistrement} » du scénario « {joue?.label ?? choisi.scenario} », {pluriel(historique.total, GESTES.un, GESTES.plusieurs)}, tel que le lit {qui}.</p>
          {historique.entrees.length ? <ol className="lignes">{historique.entrees.map((e: any, i: number) => <li key={i}>{e.phrase} <small>{[e.par, e.qualite].filter(Boolean).join(', ')}, le {e.le}</small>{e.valeurs.length > 0 && <ul>{e.valeurs.map((v: string) => <li key={v}><small>{v}</small></li>)}</ul>}</li>)}</ol> : <p>Aucun acte consigné pour cet enregistrement.</p>}
          {historique.total > historique.entrees.length && <p className="aide">Les {historique.entrees.length} premiers actes sur {historique.total}.</p>}
        </>
      )}
    </>
  );
}
const MODELE: Record<string, string> = {};
/**
 * Historique d'un enregistrement : le jeu d'essai n'en a pas, il s'écrit aux actes ; un scénario est donc joué.
 * `source` : la proposition relue et ses lignes gardées, à la place du modèle ouvert.
 */
export function Historique({ h, persona, qui, source = MODELE }: { h: NonNullable<EcranApercu['historique']>; persona: string; qui: string; source?: Record<string, string> }) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <div onToggle={(e) => setOuvert((e.target as HTMLDetailsElement).open)}>
      <Replie titre="Historique d'un enregistrement" niveau={4} resume="À la fin d'un scénario">
        {ouvert && <>{h.creation && <p className="aide">Dans l'application, il paraît sur la page d'un enregistrement existant, pas sur la page de création montrée ici.</p>}<CorpsHistorique h={h} persona={persona} qui={qui} source={source} /></>}
      </Replie>
    </div>
  );
}

interface Props { ecran: Element; titre: string; requete: { data?: Donnees; error: unknown; isPending: boolean; isFetching?: boolean }; choisirPersonne: (id: string) => void; choisi?: string | null; choisissables?: Set<string>; choisir?: (p: string) => void; pied?: ReactNode; bref?: boolean; choisirDossier?: (page: string) => void }
export function Apercu({ titre, requete, choisirPersonne, choisi, choisissables, choisir, bref, choisirDossier }: Props) {
  const [telephone, setTelephone] = useState(false);
  const { data: a, error, isPending } = requete;
  if (error && !a) return <Alerte ton="erreur" titre="L'écran ne peut pas être montré"><p>{(error as Error).message}</p></Alerte>;
  if (isPending || !a) return <div className="apercu" data-attente=""><Silhouette annonce="L'écran se prépare avec le jeu d'essai…" /><PlaceDuRendu titre={titre} /></div>;
  const rendre = (html: string) => <Rendu html={html} titre={titre} telephone={telephone} {...(choisir ? { choisi, choisissables, choisir } : {})} />;
  const brut = a.sansDonnees?.rendu ? <>{rendre(a.sansDonnees.rendu)}<p className="aide">Montré sans données, tel qu'il est écrit.</p><Conditions conditions={a.sansDonnees.conditions} /></> : null;
  if (a.indisponible) return <><Alerte ton="attention" titre="Pas d'aperçu avec le jeu d'essai"><p>{majuscule(a.indisponible)}.</p></Alerte>{brut}</>;
  const personnes = a.personas ?? [];
  const personne = personnes.find((p) => p.id === a.persona);
  const qui = personne?.label ?? a.persona ?? '';
  const e = a.ecrans?.[0];
  const absent = a.nonMontres?.[0];
  const masques = e ? phraseMasques(e.masques) : '';
  return (
    <div className="apercu" aria-busy={requete.isFetching || undefined}>
      <div className="apercu-choix">
        <ChoixPersonne personnes={personnes} valeur={a.persona} changer={choisirPersonne} />
        {choisirDossier && e?.dossiers && e.dossiers.length > 1 && <ChampChoix label="Dossier montré" valeur={e.fichier ?? null} options={e.dossiers.map((d) => ({ valeur: d.page, libelle: d.label }))} changer={choisirDossier} />}
        {!bref && e && <Interrupteur label="Sur un téléphone" valeur={telephone} changer={setTelephone} />}
      </div>
      {!bref && <DetailPersonne p={a.personne} />}
      {e ? (
        <>
          {rendre(e.rendu ?? '')}
          {!bref && <Conditions conditions={e.conditions} />}
          {!bref && masques && <p className="aide">{masques}.</p>}
          {e.sansEnregistrement && <p className="aide">Pour {qui}, le jeu d'essai n'a aucune ligne ici : la fiche n'apparaît pas. Essayez une autre personne.</p>}
          {!bref && e.historique && <Historique h={e.historique} persona={a.persona!} qui={qui} />}
        </>
      ) : absent ? <><Alerte titre={`${qui} a accès à cet écran, sans page à lui montrer`}><p>{majuscule(absent.raison)}.{absent.autres?.length ? ` ${phraseVoientAussi(absent)}` : ''}</p></Alerte>{brut}</>
        : <><Alerte titre={`${qui} n'a pas accès à cet écran`}><p>Ses rôles n'ouvrent pas sa fonctionnalité. Choisissez une autre personne.</p></Alerte>{brut}</>}
      <p className="aide">Rempli avec le jeu d'essai{a.horloge ? `, au ${horlogeEnClair(a.horloge)}` : ''}. L'application aura son propre habillage.</p>
    </div>
  );
}
