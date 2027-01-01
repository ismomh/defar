// « Anomalies » : ce que le contrôle du modèle signale, les erreurs d'abord ; chacune mène à l'élément concerné, ou se
// corrige d'un clic quand la réponse est sûre. Les filtres sont dans l'adresse, qui se partage.
import { useAnomalies, useIndex } from '../../api/requetes';
import type { Anomalie } from '../../api/types';
import { Bouton, Marque, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { confirmer, useLecture } from '../../atelier/saisie';
import { aller, useRoute } from '../../cadre/route';
import { Page } from '../../gabarits';
import { LienElement } from '../../metier/Liens';

type Filtres = Partial<Record<'gravite' | 'module' | 'fonctionnalite', string | null>>;
const adresse = (f: Filtres) => { const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]).toString(); return `#/anomalies${q ? `?${q}` : ''}`; };

export default function Anomalies() {
  const { requete } = useRoute();
  const f: Filtres = { gravite: requete.get('gravite'), module: requete.get('module'), fonctionnalite: requete.get('fonctionnalite') };
  const { data: index } = useIndex();
  const { data, error } = useAnomalies(adresse(f).slice('#/anomalies'.length));
  const filtre = Object.values(f).some(Boolean);
  const poser = (partie: Filtres) => aller(adresse({ ...f, ...partie }), { remplacer: true });
  const fonctionnalites = index?.modules.find((m) => m.nom === f.module)?.fonctionnalites ?? [];
  const phrase = data && (data.erreurs || data.avertissements ? `${pluriel(data.erreurs, 'erreur')} et ${pluriel(data.avertissements, 'point')} d'attention.` : 'Le contrôle passe après chaque changement.');
  const anomalies = [...(data?.anomalies ?? [])].sort((a, b) => Number(b.gravite === 'erreur') - Number(a.gravite === 'erreur'));
  return (
    <Page titre="Anomalies" phrase={phrase}>
      {(filtre || Boolean(data?.total)) && (
        <div className="filtres" role="group" aria-label="Filtrer les anomalies">
          <ChampChoix label="Gravité" valeur={f.gravite ?? null} vide="Toutes" options={[{ valeur: 'erreur', libelle: 'Erreurs' }, { valeur: 'avertissement', libelle: 'Points d\'attention' }]} changer={(gravite) => poser({ gravite })} />
          <ChampChoix label="Module" valeur={f.module ?? null} vide="Tous les modules" options={(index?.modules ?? []).map((m) => ({ valeur: m.nom, libelle: m.label }))} changer={(module) => poser({ module, fonctionnalite: null })} />
          {fonctionnalites.length > 0 && <ChampChoix label="Fonctionnalité" valeur={f.fonctionnalite ?? null} vide="Toutes les fonctionnalités" options={fonctionnalites.map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(fonctionnalite) => poser({ fonctionnalite })} />}
          {filtre && <a href="#/anomalies">Retirer les filtres</a>}
        </div>
      )}
      <p className={filtre && data ? 'aide' : 'sr'} role="status">{error ? (error as Error).message : data ? pluriel(data.total, 'anomalie') : 'Lecture des anomalies…'}</p>
      {!data && !error && <Silhouette annonce="Lecture des anomalies…" />}
      {data && !data.total && (filtre ? <Vide titre="Aucune anomalie ne correspond"><p>D'autres peuvent rester ailleurs dans le modèle.</p></Vide> : <Vide titre="Aucune anomalie : le modèle est valide"><p>Une erreur empêcherait de publier et d'essayer l'application ; un point d'attention se corrige quand vous voulez.</p></Vide>)}
      {anomalies.length > 0 && <ul className="anomalies">{anomalies.map((a, i) => <Une key={`${a.code}:${a.fichier}:${a.chemin}:${i}`} a={a} />)}</ul>}
    </Page>
  );
}

/** Correction sûre : son effet est montré, calculé à blanc, avant d'être écrit dans le brouillon. */
function Corriger({ phrase, element, operations }: NonNullable<Anomalie['correction']>) {
  const fermee = useLecture();
  return <Bouton empeche={fermee} onPress={() => void confirmer({ titre: 'Corriger cette anomalie', note: phrase, verbe: 'Corriger', danger: false, sansUtilise: true, element, op: { operations } })}>Corriger…</Bouton>;
}

export const Une = ({ a }: { a: Anomalie }) => (
  <li>
    <Marque ton={a.gravite === 'erreur' ? 'retire' : 'modifie'}>{a.gravite === 'erreur' ? 'Erreur' : 'À regarder'}</Marque>
    <div>
      <p>{a.message}</p>
      <p className="aide">{a.element ? <LienElement element={a.element}>{a.lieu ?? 'Ouvrir l\'élément'}</LienElement> : a.lieu}</p>
      <details className="technique"><summary>Détail technique</summary>{a.technique && <p>{a.technique}</p>}<p><code>{[a.fichier, a.chemin].filter(Boolean).join(' ')}</code></p><p>Code : <code>{a.code}</code></p></details>
    </div>
    {a.correction && <Corriger {...a.correction} />}
  </li>
);
