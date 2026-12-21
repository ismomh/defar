// Trois composants de suivi, chacun avec une seule responsabilité (docs/design/ux-rt/conception-suivi-approbations.md) :
//   SituationDuDossier   (WorkflowSummary)  : où en est le dossier, qui doit agir, depuis quand, pour la personne connectée ;
//   CircuitDApprobation  (ApprovalFlow)     : progression logique du circuit, étapes passées, présentes et à venir ;
//   JournalDActivite     (ActivityTimeline) : événements réellement survenus, du plus récent au plus ancien.
// Aucun ne déclenche d'action : les décisions passent par les actions de la fiche (mécanisme existant, `_allowed`).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Segmented, Select, Tooltip } from 'antd';
import {
  CheckCircleFilled, ClockCircleOutlined, CloseCircleFilled, RollbackOutlined, MinusCircleOutlined, StopOutlined,
  WarningFilled, RobotOutlined, QuestionCircleOutlined, DownOutlined, RightOutlined, FlagFilled, EditOutlined,
  CheckCircleOutlined, CloseCircleOutlined, PlusCircleOutlined, SendOutlined, SwapOutlined, UserSwitchOutlined,
  ApartmentOutlined, BellOutlined, RiseOutlined, PaperClipOutlined, MessageOutlined, FileTextOutlined, UnorderedListOutlined,
  ArrowRightOutlined, HistoryOutlined, LockOutlined,
} from '@ant-design/icons';
import { AUJOURDHUI } from '../donnees';
import {
  dateCourte, duree, estGroupe, etapesDe,
  type Categorie, type CircuitSuivi, type EtapeSuivi, type EvenementSuivi, type Situation, type StatutEtape, type TypeEvenement,
} from '../suivi';
import { Nouveau, Personne } from './petits';
import * as f from '../format';

// ---------------------------------------------------------------- statuts d'étape : icône ET texte, jamais la couleur seule

export const STATUTS: Record<StatutEtape, { libelle: string; Icone: any; ton: string }> = {
  approuvee: { libelle: 'Approuvée', Icone: CheckCircleFilled, ton: 'succes' },
  attente: { libelle: 'En attente', Icone: ClockCircleOutlined, ton: 'attente' },
  avenir: { libelle: 'À venir', Icone: null, ton: 'avenir' },
  refusee: { libelle: 'Refusée', Icone: CloseCircleFilled, ton: 'erreur' },
  retour: { libelle: 'Retournée pour correction', Icone: RollbackOutlined, ton: 'retour' },
  ignoree: { libelle: 'Non requise', Icone: MinusCircleOutlined, ton: 'neutre' },
  annulee: { libelle: 'Annulée', Icone: StopOutlined, ton: 'neutre' },
  bloquee: { libelle: 'Bloquée', Icone: WarningFilled, ton: 'bloque' },
  auto: { libelle: 'Approuvée automatiquement', Icone: RobotOutlined, ton: 'succes' },
  conditionnelle: { libelle: 'Selon condition', Icone: QuestionCircleOutlined, ton: 'avenir' },
};

function Marque({ statut, taille = 'normale' }: { statut: StatutEtape; taille?: 'normale' | 'mini' }) {
  const s = STATUTS[statut];
  return (
    <span className={`df-puce df-puce-${s.ton} df-puce-${statut} ${taille === 'mini' ? 'df-puce-mini' : ''}`} aria-hidden>
      {s.Icone ? <s.Icone /> : null}
    </span>
  );
}

const heure = (d: Date) => `${d.getHours()} h ${String(d.getMinutes()).padStart(2, '0')}`;
const leA = (d: Date) => `${dateCourte(d)} à ${heure(d)}`;

// ---------------------------------------------------------------- SituationDuDossier

const TONS: Record<string, any> = {
  attendu: FlagFilled, info: ClockCircleOutlined, succes: CheckCircleOutlined, erreur: CloseCircleOutlined,
  retour: RollbackOutlined, bloque: WarningFilled, neutre: StopOutlined, brouillon: EditOutlined,
};

export function SituationDuDossier({ s, circuit, compacte, deplie, setDeplie, children, seulementEtroit }: {
  s: Situation; circuit?: CircuitSuivi | null; compacte?: boolean; seulementEtroit?: boolean;
  deplie?: boolean; setDeplie?: (v: boolean) => void; children?: any;
}) {
  const Icone = TONS[s.ton];
  const etapes = circuit ? etapesDe(circuit) : [];
  const idCircuit = useMemo(() => 'circuit-' + Math.random().toString(36).slice(2, 8), []);
  const attente = s.attente;
  const details = [...s.details];
  if (attente) {
    details.push(`depuis ${duree(attente.depuis)}`);
  }
  return (
    <section className={`df-situation df-situation-${s.ton} ${compacte ? 'df-situation-compacte' : ''}`} aria-label="Situation du dossier">
      <div className="df-situation-ligne">
        <Icone className="df-situation-icone" aria-hidden />
        <div className="df-situation-texte">
          <div className="df-situation-titre" role={s.ton === 'attendu' ? 'status' : undefined}>{s.titre}</div>
          {details.length > 0 && <div className="df-situation-details">{details.join(' · ')}</div>}
          {attente?.echeance && (
            <div className={`df-situation-echeance ${attente.enRetard ? 'df-retard' : ''}`}>
              {attente.enRetard ? <><WarningFilled aria-hidden /> En retard : échéance dépassée le {dateCourte(attente.echeance)}</> : <>Échéance : {dateCourte(attente.echeance)}</>}
            </div>
          )}
        </div>
        {circuit && etapes.length > 0 && (
          <div className="df-situation-fin">
            {!circuit.prevu && <Progression circuit={circuit} />}
            {setDeplie && (
               <Button size="small" type="text" className={`df-situation-bouton ${seulementEtroit ? 'df-seulement-etroit' : ''}`} aria-expanded={!!deplie} aria-controls={idCircuit} onClick={() => setDeplie(!deplie)}>
                {circuit.prevu ? 'Circuit prévu' : 'Circuit'} {deplie ? <DownOutlined /> : <RightOutlined />}
              </Button>
            )}
          </div>
        )}
      </div>
      {s.motif && (
        <blockquote className="df-situation-motif">
          <span className="df-situation-motif-libelle">{s.motif.libelle}{s.motif.par ? `, par ${s.motif.par}` : ''}</span>
          « {s.motif.texte} »
        </blockquote>
      )}
      {s.aFaire && <ul className="df-situation-afaire">{s.aFaire.map((a) => <li key={a}>{a}</li>)}</ul>}
      {s.actionsAutorisees && <div className="df-situation-actions-autorisees"><LockOutlined aria-hidden /> {s.actionsAutorisees}</div>}
      {setDeplie && (
        <div id={idCircuit} className={`df-depliable ${deplie ? 'df-deplie' : ''} ${seulementEtroit ? 'df-seulement-etroit' : ''}`} hidden={!deplie}>
          <div className="df-depliable-interieur">{deplie && children}</div>
        </div>
      )}
    </section>
  );
}

// Progression compacte : une puce par étape (icône dans la puce), et « n sur N » seulement si le circuit est une séquence fiable.
function Progression({ circuit }: { circuit: CircuitSuivi }) {
  const etapes = etapesDe(circuit);
  const faites = etapes.filter((e) => ['approuvee', 'auto', 'ignoree'].includes(e.statut) && !e.invalidee).length;
  const texte = circuit.lineaire ? `${faites} sur ${etapes.length}` : faites ? f.pluriel(faites, ['étape franchie', 'étapes franchies']) : '';
  return (
    <Tooltip title={etapes.map((e) => `${e.libelle} : ${STATUTS[e.statut].libelle}`).join(' · ')}>
      <span className="df-progression" aria-label={`Circuit : ${etapes.map((e) => `${e.libelle}, ${STATUTS[e.statut].libelle}`).join(' ; ')}`}>
        <span className="df-progression-puces" aria-hidden>
          {circuit.elements.map((el) => estGroupe(el)
            ? <span key={el.cle} className="df-progression-groupe">{el.etapes.map((e) => <Marque key={e.cle} statut={e.statut} taille="mini" />)}</span>
            : <Marque key={el.cle} statut={el.invalidee ? 'annulee' : el.statut} taille="mini" />)}
        </span>
        <span className="df-progression-texte">{texte}</span>
      </span>
    </Tooltip>
  );
}

// ---------------------------------------------------------------- CircuitDApprobation

export function CircuitDApprobation({ circuit, precedents = [], voirEvenement, pleinePage }: {
  circuit: CircuitSuivi; precedents?: CircuitSuivi[];
  voirEvenement?: (id: string) => void; pleinePage?: () => void;
}) {
  const tours = [circuit, ...precedents];
  const [tour, setTour] = useState(circuit.tour);
  const c = tours.find((t) => t.tour === tour) ?? circuit;
  const issue: Record<string, string> = { approuve: 'approuvé', refuse: 'refusé', retour: 'retourné pour correction', annule: 'annulé' };
  const nbEtapes = etapesDe(c).length;
  const groupe = c.elements.some(estGroupe);
  return (
    <div className="df-circuit" aria-label={`Circuit d’approbation : ${c.libelle}`}>
      <div className="df-circuit-entete">
        <div className="df-circuit-titre">
          {c.libelle}
          {c.nouveau && <Nouveau titre={c.nouveau} />}
        </div>
        <div className="df-circuit-sous">
          {c.prevu ? 'Prévisionnel : démarre à la soumission' : <>Tour {c.tour} · ouvert le {leA(c.ouvertLe)}{c.ouvertPar ? ` par ${c.ouvertPar}` : ''}{c.issue ? ` · ${issue[c.issue]} le ${dateCourte(c.closLe!)}` : ' · en cours'}</>}
          {' · '}{groupe ? 'étapes en parallèle' : c.lineaire ? f.pluriel(nbEtapes, ['étape', 'étapes']) + ' en séquence' : 'circuit conditionnel'}
        </div>
        {tours.length > 1 && (
          <Segmented size="small" className="df-circuit-tours" value={tour} onChange={(v) => setTour(v as number)}
            options={tours.map((t) => ({ value: t.tour, label: `Tour ${t.tour}${t === circuit && !t.issue ? ' · en cours' : t.issue ? ' · ' + issue[t.issue] : ''}` }))} />
        )}
      </div>
      {c.note && <div className="df-circuit-note"><SwapOutlined aria-hidden /> {c.note}</div>}
      <ol className="df-circuit-etapes">
        {c.elements.map((el) => estGroupe(el) ? (
          <li key={el.cle} className="df-circuit-groupe">
            <div className="df-circuit-groupe-entete">
              <span className="df-circuit-groupe-icone" aria-hidden>⫴</span>
              <span><b>En parallèle</b> · {el.regle} · {f.pluriel(el.etapes.filter((e) => ['approuvee', 'auto'].includes(e.statut)).length, ['accord obtenu', 'accords obtenus'])} sur {el.etapes.length}</span>
            </div>
            <ul className="df-circuit-groupe-etapes">
              {el.etapes.map((e) => <Etape key={e.cle} e={e} voirEvenement={voirEvenement} />)}
            </ul>
            <div className="df-circuit-passage"><ArrowRightOutlined aria-hidden /> {el.passage}</div>
          </li>
        ) : <Etape key={el.cle} e={el} voirEvenement={voirEvenement} />)}
      </ol>
      {pleinePage && groupe && <Button type="link" size="small" className="df-circuit-complet" onClick={pleinePage}>Voir le circuit complet en pleine page</Button>}
    </div>
  );
}

function Etape({ e, voirEvenement }: { e: EtapeSuivi; voirEvenement?: (id: string) => void }) {
  const [ouverte, setOuverte] = useState(e.statut === 'attente' || e.statut === 'bloquee');
  const s = STATUTS[e.statut];
  const resume = (() => {
    switch (e.statut) {
      case 'approuvee': case 'refusee': case 'retour':
        return <>{e.decideur}{e.parDelegationDe ? <span className="df-discret"> par délégation de {e.parDelegationDe}</span> : null} · {dateCourte(e.le!)}</>;
      case 'auto': return <>Système · {dateCourte(e.le!)}</>;
      case 'attente': return <>{e.designes?.length ? (e.designes.length > 2 ? `${e.designes.length} personnes` : e.designes.join(', ')) : e.responsable}{e.depuis ? ` · depuis ${duree(e.depuis)}` : ''}</>;
      case 'bloquee': return <>{e.raison ?? 'Aucun responsable disponible'}</>;
      case 'ignoree': case 'annulee': return <>{e.raison ?? s.libelle}</>;
      case 'conditionnelle': return <>{e.condition}</>;
      default: return <>{e.responsable}</>;
    }
  })();
  const id = useMemo(() => 'etape-' + Math.random().toString(36).slice(2, 8), []);
  return (
    <li className={`df-etape-circuit df-etape-${e.statut} ${e.invalidee ? 'df-etape-invalidee' : ''}`}>
      <Marque statut={e.statut} />
      <div className="df-etape-corps">
        <button type="button" className="df-etape-tete" aria-expanded={ouverte} aria-controls={id} onClick={() => setOuverte(!ouverte)}>
          <span className="df-etape-libelle">{e.libelle}</span>
          <span className="df-etape-statut">{s.libelle}{e.enRetard ? ' · en retard' : ''}</span>
          {e.nouveau && <Nouveau titre={e.nouveau} />}
          <span className="df-etape-chevron" aria-hidden>{ouverte ? <DownOutlined /> : <RightOutlined />}</span>
        </button>
        <div className="df-etape-resume">{resume}</div>
        {ouverte && (
          <dl className="df-etape-details" id={id}>
            <div><dt>Responsable</dt><dd>{e.responsable}{e.reaffecteeDe ? <span className="df-discret"> (réaffectée ; initialement {e.reaffecteeDe})</span> : null}</dd></div>
            {e.regle && <div><dt>Règle</dt><dd>{e.regle}</dd></div>}
            {e.condition && <div><dt>Condition</dt><dd>{e.condition}{e.statut === 'conditionnelle' ? ' : évaluée à l’ouverture de l’étape' : ''}</dd></div>}
            {e.statut === 'attente' && e.designes && <div><dt>{e.designes.length > 1 ? 'Désignés' : 'Désigné'}</dt><dd className="df-etape-personnes">{e.designes.map((n) => <Personne key={n} nom={n} taille={18} />)}</dd></div>}
            {e.decideur && <div><dt>Décision</dt><dd>{e.decideur}{e.parDelegationDe ? `, par délégation de ${e.parDelegationDe}` : ''}, le {leA(e.le!)}</dd></div>}
            {e.surVersion && <div><dt>Version</dt><dd>Décision portant sur la version {e.surVersion} du dossier, modifié depuis</dd></div>}
            {e.commentaire && <div><dt>{e.statut === 'retour' ? 'Corrections' : e.statut === 'refusee' ? 'Motif' : 'Commentaire'}</dt><dd>« {e.commentaire} »</dd></div>}
            {e.depuis && e.statut === 'attente' && <div><dt>Attendue depuis</dt><dd>{leA(e.depuis)}</dd></div>}
            {e.echeance && <div><dt>Échéance</dt><dd className={e.enRetard ? 'df-retard' : undefined}>{leA(e.echeance)}{e.enRetard ? ' · dépassée' : ''}</dd></div>}
            {e.raison && ['ignoree', 'annulee', 'bloquee', 'auto'].includes(e.statut) && <div><dt>Pourquoi</dt><dd>{e.raison}</dd></div>}
            {e.ajoutee && <div><dt>Ajout</dt><dd>{e.ajoutee}</dd></div>}
            {e.invalidee && <div><dt>Invalidée</dt><dd>{e.invalidee}</dd></div>}
            {e.evenement && voirEvenement && <div className="df-etape-lien"><Button type="link" size="small" icon={<HistoryOutlined />} onClick={() => voirEvenement(e.evenement!)}>Voir dans l’historique</Button></div>}
          </dl>
        )}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- JournalDActivite

const ICONES_EVENEMENT: Record<TypeEvenement, any> = {
  creation: PlusCircleOutlined, soumission: SendOutlined, approbation: CheckCircleOutlined, refus: CloseCircleOutlined,
  retour: RollbackOutlined, transition: ArrowRightOutlined, modification: EditOutlined, lignes: UnorderedListOutlined,
  annulation: StopOutlined, delegation: UserSwitchOutlined, reaffectation: SwapOutlined, circuit: ApartmentOutlined,
  auto: RobotOutlined, relance: BellOutlined, escalade: RiseOutlined, piece: PaperClipOutlined, commentaire: MessageOutlined, document: FileTextOutlined,
};
const FILTRES: { cle: 'tout' | Categorie; libelle: string }[] = [
  { cle: 'tout', libelle: 'Tout' }, { cle: 'approbation', libelle: 'Approbations' }, { cle: 'modification', libelle: 'Modifications' },
  { cle: 'cycle', libelle: 'Cycle de vie' }, { cle: 'delegation', libelle: 'Délégations' }, { cle: 'commentaire', libelle: 'Commentaires' }, { cle: 'systeme', libelle: 'Système' },
];
const PAS = 20;

function libelleJour(d: Date) {
  const j = new Date(d); j.setHours(0, 0, 0, 0);
  const a = new Date(AUJOURDHUI); a.setHours(0, 0, 0, 0);
  const ecart = Math.round((+a - +j) / 86400000);
  if (ecart === 0) return 'Aujourd’hui';
  if (ecart === 1) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== 2026 ? { year: 'numeric' } : {}) }).replace(/^./, (c) => c.toUpperCase());
}

export function JournalDActivite({ evenements, surligne, versions }: { evenements: EvenementSuivi[]; surligne?: string; versions?: boolean }) {
  const [filtre, setFiltre] = useState<'tout' | Categorie>('tout');
  const [auteur, setAuteur] = useState<string | undefined>();
  const [tour, setTour] = useState<number | undefined>();
  const [nombre, setNombre] = useState(PAS);
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  const racine = useRef<HTMLDivElement>(null);
  const recents = useMemo(() => [...evenements].reverse(), [evenements]);   // tri stable : ordre d'écriture inversé
  const presentes = new Set(evenements.map((e) => e.categorie));
  const auteurs = [...new Set(evenements.map((e) => e.qui))].sort();
  const tours = [...new Set(evenements.map((e) => e.tour).filter(Boolean))] as number[];
  const filtres = recents.filter((e) => (filtre === 'tout' || e.categorie === filtre) && (!auteur || e.qui === auteur) && (!tour || e.tour === tour));
  const visibles = filtres.slice(0, nombre);

  // « Voir dans l'historique » : lever les filtres qui cacheraient l'événement, charger jusqu'à lui, le montrer.
  useEffect(() => {
    if (!surligne) return;
    const rang = recents.findIndex((e) => e.id === surligne);
    if (rang < 0) return;
    setFiltre('tout'); setAuteur(undefined); setTour(undefined);
    setNombre((n) => Math.max(n, rang + 1));
    setOuverts((o) => new Set(o).add(surligne));
    setTimeout(() => {
      const el = racine.current?.querySelector(`[data-evenement="${surligne}"]`) as HTMLElement | null;
      el?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      el?.focus({ preventScroll: true });
    }, 60);
  }, [surligne, recents]);

  const groupes: { jour: string; items: EvenementSuivi[] }[] = [];
  for (const e of visibles) {
    const j = libelleJour(e.quand);
    if (groupes[groupes.length - 1]?.jour !== j) groupes.push({ jour: j, items: [] });
    groupes[groupes.length - 1].items.push(e);
  }
  const basculer = (id: string) => setOuverts((o) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });

  return (
    <div className="df-journal" ref={racine}>
      <div className="df-journal-filtres">
        <Segmented size="small" value={filtre} onChange={(v) => { setFiltre(v as any); setNombre(PAS); }}
          options={FILTRES.filter((x) => x.cle === 'tout' || presentes.has(x.cle)).map((x) => ({ value: x.cle, label: x.libelle }))} />
        {auteurs.length > 1 && (
          <Select size="small" allowClear placeholder="Auteur" value={auteur} onChange={setAuteur} style={{ minWidth: 130 }} aria-label="Filtrer par auteur"
            options={auteurs.map((a) => ({ value: a, label: a }))} popupMatchSelectWidth={false} />
        )}
        {tours.length > 1 && (
          <Select size="small" allowClear placeholder="Tour" value={tour} onChange={setTour} style={{ minWidth: 96 }} aria-label="Filtrer par tour du circuit"
            options={tours.map((t) => ({ value: t, label: `Tour ${t}` }))} />
        )}
      </div>
      {filtres.length === 0 ? (
        <div className="df-journal-vide df-discret">Aucun événement pour ces filtres. <Button type="link" size="small" onClick={() => { setFiltre('tout'); setAuteur(undefined); setTour(undefined); }}>Tout afficher</Button></div>
      ) : (
        <>
          {groupes.map((g) => (
            <section key={g.jour} className="df-journal-jour" aria-label={g.jour}>
              <h4 className="df-journal-date">{g.jour}</h4>
              <ol className="df-journal-liste">
                {g.items.map((e) => {
                  const Icone = ICONES_EVENEMENT[e.type] ?? ArrowRightOutlined;
                  const aDetails = !!(e.champs?.length || e.lignes?.length || e.masques);
                  const ouvert = ouverts.has(e.id);
                  return (
                    <li key={e.id} className={`df-evenement df-evenement-${e.type} ${surligne === e.id ? 'df-evenement-surligne' : ''}`} data-evenement={e.id} tabIndex={-1}>
                      <span className={`df-evenement-icone df-categorie-${e.categorie}`} aria-hidden><Icone /></span>
                      <div className="df-evenement-corps">
                        <div className="df-evenement-ligne">
                          <span className="df-evenement-phrase">
                            <b>{e.qui}</b>{e.parDelegationDe ? <span className="df-discret"> (par délégation de {e.parDelegationDe})</span> : null} {e.titre}
                          </span>
                          {e.tour && tours.length > 1 && <span className="df-evenement-tour">Tour {e.tour}</span>}
                          {e.reconstitue && <Tooltip title="Entrée reconstituée lors d’une mise à jour, à partir des décisions conservées"><span className="df-evenement-tour">reconstituée</span></Tooltip>}
                          {e.nouveau && <Nouveau titre={e.nouveau} />}
                          <time className="df-evenement-heure" dateTime={e.quand.toISOString()}>{heure(e.quand)}</time>
                        </div>
                        {e.resume && <div className="df-evenement-resume">{e.resume}</div>}
                        {aDetails && (
                          <button type="button" className="df-evenement-deplier" aria-expanded={ouvert} onClick={() => basculer(e.id)}>
                            {ouvert ? <DownOutlined /> : <RightOutlined />} {ouvert ? 'Masquer le détail' : e.champs?.length ? `Voir ${e.champs.length > 1 ? `les ${e.champs.length} changements` : 'le changement'}` : e.lignes?.length ? `Voir ${f.pluriel(e.lignes.length, ['ligne', 'lignes'])}` : 'Voir le détail'}
                          </button>
                        )}
                        {aDetails && ouvert && (
                          <div className="df-evenement-details">
                            {e.champs && e.champs.length > 0 && (
                              <table className="df-table-changements">
                                <thead><tr><th>Champ</th><th>Avant</th><th>Après</th></tr></thead>
                                <tbody>{e.champs.map(([c, a, b]) => <tr key={c}><th scope="row">{c}</th><td className="df-avant">{a || '—'}</td><td>{b || '—'}</td></tr>)}</tbody>
                              </table>
                            )}
                            {e.lignes && <ul className="df-changements-lignes">{e.lignes.map((l, i) => <li key={i} className={`df-ligne-${l.op}`}><span className="df-ligne-op">{l.op === 'ajout' ? 'Ajoutée' : l.op === 'retrait' ? 'Retirée' : 'Modifiée'}</span> {l.texte}</li>)}</ul>}
                            {e.masques ? <div className="df-discret df-masques"><LockOutlined aria-hidden /> {f.pluriel(e.masques, ['autre champ modifié', 'autres champs modifiés'])}, que vous ne pouvez pas consulter</div> : null}
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          {filtres.length > nombre && (
            <Button className="df-journal-plus" size="small" onClick={() => setNombre((n) => n + PAS)}>
              Afficher les {Math.min(PAS, filtres.length - nombre)} précédents <span className="df-discret">({f.nombre(filtres.length - nombre)} restants)</span>
            </Button>
          )}
          {versions && <div className="df-journal-fin df-discret">Début de l’historique</div>}
        </>
      )}
    </div>
  );
}
