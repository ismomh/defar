// Journal des modifications d'un enregistrement suivi (docs/client-web.md, « Modifications » ; maquette UX-J) :
// qui a changé quoi, quand et en quelle qualité, avec les valeurs d'avant et d'après. Servi aux seuls rôles qui
// ont le droit history ; les autres ne voient pas l'onglet.
import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Alert, Button, Pagination, Select, Skeleton } from 'antd';
import { estErreurApi } from '../api/client';
import type { Acteur, EntreeDeModification, MetaApplication, Reference, ValeurModifiee } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { formaterInstant } from '../formats/dates';
import { estVide, texteDeValeur, type Regionalisation } from '../modele/valeurs';
import { cles } from '../outils';

export const TAILLE_DU_JOURNAL = 20;

/** « en qualité de … » : les rôles au titre desquels la personne a agi, tels que l'entrée les a figés. */
export function enQualiteDe(roles: { label: string }[] | undefined): string {
  if (!roles?.length) return '';
  const noms = roles.map((r) => r.label);
  return `en qualité de ${noms.length > 1 ? `${noms.slice(0, -1).join(', ')} et de ${noms.at(-1)}` : noms[0]}`;
}

/** La personne, celle qu'elle remplaçait, et sa qualité : « Zoé, en remplacement de Yann, en qualité de Gestionnaire ». */
export const personneEtQualite = (e: { by: Acteur; onBehalfOf?: Acteur; roles?: { label: string }[] }): string =>
  [e.by.label, e.onBehalfOf ? `en remplacement de ${e.onBehalfOf.label}` : '', enQualiteDe(e.roles)].filter(Boolean).join(', ');

/** Phrase d'une entrée : ce qui est mis en avant (la personne, ou la reprise), puis la suite. entite : celle de la fiche. */
export function phraseDeModification(e: EntreeDeModification, entite: Reference): { qui: string; suite: string } {
  const ligne = e.entity !== entite;
  const nom = e.record?.label ? ` « ${e.record.label} »` : '';
  const acte = e.kind === 'created' ? (ligne ? `a ajouté la ligne${nom}` : 'a créé la fiche')
    : e.kind === 'deleted' ? (ligne ? `a retiré la ligne${nom}` : 'a supprimé la fiche')
      : `a modifié ${e.values?.length ? `${e.values.length} valeur${e.values.length > 1 ? 's' : ''}` : 'des valeurs que vous ne pouvez pas lire'}${ligne ? ` de la ligne${nom}` : ''}`;
  if (e.source === 'import') {
    return { qui: `Reprise « ${e.importLabel ?? e.import ?? ''} »`, suite: `, lancée par ${e.by.label}${e.kind === 'updated' && !ligne ? '' : ` : ${acte.replace(/^a /, 'elle a ')}`}` };
  }
  const pour = e.onBehalfOf ? `, en remplacement de ${e.onBehalfOf.label}` : '';
  if (e.source === 'reaction') return { qui: e.by.label, suite: `${pour} ${acte}, en réaction automatique à un événement` };
  if (e.transition) return { qui: e.by.label, suite: `${pour}, par « ${e.transitionLabel ?? e.transition} »${e.kind === 'updated' && !ligne ? '' : ` : ${acte}`}` };
  return { qui: e.by.label, suite: `${pour}${pour ? ',' : ''} ${acte}` };
}

/** Valeur telle que le journal l'a figée : un lien par son libellé, un fichier par son nom, un code par son libellé actuel. */
export function texteDuJournal(meta: MetaApplication, entite: Reference, nom: string, valeur: unknown, region: Regionalisation): string {
  if (estVide(valeur)) return 'Non renseigné';
  const lisible = (v: unknown): string => {
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
      const { label, name } = v as { label?: unknown; name?: unknown };
      return String(label ?? name ?? 'Élément sans nom');
    }
    return texteDeValeur(meta, meta.entities[entite]?.members[nom] ?? null, v, region);
  };
  return Array.isArray(valeur) ? valeur.map(lisible).join(', ') : lisible(valeur);
}

function Valeurs({ entree }: { entree: EntreeDeModification }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  if (!entree.values?.length) return null;
  const texte = (v: ValeurModifiee, valeur: unknown) => texteDuJournal(meta, entree.entity, v.name, valeur, region);
  return (
    <dl className="df-changements">
      {entree.values.map((v) => (
        <div key={v.name}>
          <dt>{v.label}</dt>
          {v.concealed ? <dd className="df-changement-tu">{entree.kind === 'deleted' ? "La valeur n'est pas gardée" : "A changé ; la valeur n'est pas gardée"}</dd>
            : !Object.hasOwn(v, 'after') ? <dd>{texte(v, v.before)}</dd>
              : <dd><span className="df-changement-avant"><span className="df-masque">Avant : </span>{texte(v, v.before)}</span> <span aria-hidden className="df-changement-fleche">→</span> <span><span className="df-masque">Après : </span>{texte(v, v.after)}</span></dd>}
        </div>
      ))}
    </dl>
  );
}

/** Présentation commune d'une entrée d'un journal : ce qui s'est passé, quand, puis en quelle qualité. */
export function CorpsDEntree({ quoi, quand, qualite, children }: { quoi: ReactNode; quand: string; qualite?: string; children?: ReactNode }) {
  const { region } = useSocle();
  return (
    <>
      <div className="df-entree-tete"><span className="df-historique-phrase">{quoi}</span><time dateTime={quand}>{formaterInstant(quand, region.fuseau)}</time></div>
      {qualite ? <div className="df-entree-qualite">{qualite}</div> : null}
      {children}
    </>
  );
}

const SORTES = [
  { value: '', label: 'Tout' },
  { value: 'created', label: 'Les créations' },
  { value: 'updated', label: 'Les modifications' },
  { value: 'deleted', label: 'Les suppressions' },
];

export function JournalDesModifications({ entite, id, version }: { entite: Reference; id: string; version?: number }) {
  const { api } = useSocle();
  const { cle } = useApplication();
  const [{ page, order, kind }, setLecture] = useState<{ page: number; order: 'asc' | 'desc'; kind: string }>({ page: 1, order: 'desc', kind: '' });
  const lecture = useQuery({
    queryKey: [...cles.modifications(cle, entite, id, { page, order, kind }), version ?? null],
    queryFn: ({ signal }) => api.modifications(entite, id, { page, size: TAILLE_DU_JOURNAL, order, ...(kind ? { kind } : {}) }, signal),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const total = lecture.data?.total;
  return (
    <>
      <div className="df-journal-outils">
        <label><span>Montrer</span><Select aria-label="Montrer" value={kind} options={SORTES} popupMatchSelectWidth={false} onChange={(v: string) => setLecture((l) => ({ ...l, kind: v, page: 1 }))} /></label>
        <label><span>Ordre</span><Select aria-label="Ordre" value={order} options={[{ value: 'desc', label: "Plus récentes d'abord" }, { value: 'asc', label: "Plus anciennes d'abord" }]} popupMatchSelectWidth={false} onChange={(v: 'asc' | 'desc') => setLecture((l) => ({ ...l, order: v, page: 1 }))} /></label>
        <span className="df-journal-compte" role="status">{total === undefined ? '' : `${total} entrée${total > 1 ? 's' : ''}`}</span>
      </div>
      {lecture.isError ? <Alert type="error" showIcon title="Les modifications n'ont pas pu être lues" description={estErreurApi(lecture.error) ? lecture.error.detail : undefined} action={<Button size="small" onClick={() => void lecture.refetch()}>Réessayer</Button>} />
        : lecture.isPending ? <Skeleton active paragraph={{ rows: 3 }} title={false} />
          : lecture.data.items.length === 0 ? <p className="df-journal-vide">{kind ? 'Aucune modification de cette sorte.' : "Aucune modification consignée depuis que le suivi est en place."}</p>
            : (
              <ol className="df-journal" aria-busy={lecture.isFetching || undefined}>
                {lecture.data.items.map((e, i) => {
                  const { qui, suite } = phraseDeModification(e, entite);
                  return (
                    <li key={`${page}-${i}`} className={`df-modification${e.entity === entite ? '' : ' is-ligne'}`} data-kind={e.kind} data-entite={e.entity}>
                      <CorpsDEntree quoi={<><strong>{qui}</strong>{suite}</>} quand={e.at} qualite={enQualiteDe(e.roles)}><Valeurs entree={e} /></CorpsDEntree>
                    </li>
                  );
                })}
              </ol>
            )}
      <Pagination className="df-journal-pages" size="small" current={page} pageSize={TAILLE_DU_JOURNAL} total={total ?? 0} hideOnSinglePage showSizeChanger={false} onChange={(p) => setLecture((l) => ({ ...l, page: p }))} />
    </>
  );
}
