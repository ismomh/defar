// Galerie des cas de référence du suivi : la même fiche (en-tête, situation, circuit, historique) pour chaque cas limite,
// vue par la personne choisie, dans la largeur choisie (pleine page, panneau latéral, téléphone).
import { useMemo, useState } from 'react';
import { Button, Segmented } from 'antd';
import { EditOutlined, ClockCircleOutlined, CheckCircleOutlined, CloseCircleOutlined, InboxOutlined, ApartmentOutlined, HistoryOutlined, MoreOutlined } from '@ant-design/icons';
import { CAS } from './cas-suivi';
import { CircuitDApprobation, JournalDActivite, SituationDuDossier } from './composants/Suivi';

const ICONES: Record<string, any> = { brouillon: EditOutlined, attente: ClockCircleOutlined, validee: CheckCircleOutlined, refusee: CloseCircleOutlined, receptionnee: InboxOutlined };
type Largeur = 'page' | 'panneau' | 'telephone';

export function GalerieSuivi({ casInitial }: { casInitial?: string }) {
  const [cle, setCle] = useState(casInitial && CAS.some((c) => c.cle === casInitial) ? casInitial : CAS[0].cle);
  const cas = CAS.find((c) => c.cle === cle)!;
  const [qui, setQui] = useState(cas.personas[0].nom);
  const moi = cas.personas.find((p) => p.nom === qui) ?? cas.personas[0];
  const [largeur, setLargeur] = useState<Largeur>(() => (new URLSearchParams(location.search).get('largeur') as Largeur) || 'page');
  const [deplie, setDeplie] = useState(false);
  const [surligne, setSurligne] = useState<string | undefined>();
  const suivi = useMemo(() => cas.suivi(moi), [cas, moi]);
  const choisir = (c: string) => { const n = CAS.find((x) => x.cle === c)!; setCle(c); setQui(n.personas[0].nom); setDeplie(false); setSurligne(undefined); };
  const voir = (id: string) => { setSurligne(undefined); setTimeout(() => setSurligne(id), 0); };
  const groupes = [...new Set(CAS.map((c) => c.groupe))];
  const Icone = ICONES[cas.entete.icone] ?? ClockCircleOutlined;
  const large = largeur === 'page';
  const actions = cas.actions(moi);

  const circuit = suivi.circuit && <CircuitDApprobation key={cas.cle + moi.nom} circuit={suivi.circuit} precedents={suivi.precedents} voirEvenement={voir} />;
  const journal = <JournalDActivite key={cas.cle} evenements={suivi.journal} surligne={surligne} versions />;

  return (
    <div className="df-galerie">
      <nav className="df-galerie-cas" aria-label="Cas de référence">
        <div className="df-galerie-titre">Suivi des approbations</div>
        <p className="df-discret df-galerie-intro">Cas de référence : situation, circuit et historique d’un même dossier.</p>
        {groupes.map((g) => (
          <div key={g}>
            <div className="df-galerie-groupe">{g}</div>
            {CAS.filter((c) => c.groupe === g).map((c) => (
              <button key={c.cle} type="button" className={`df-galerie-lien ${c.cle === cle ? 'df-actif' : ''}`} aria-current={c.cle === cle ? 'true' : undefined} onClick={() => choisir(c.cle)}>{c.titre}</button>
            ))}
          </div>
        ))}
      </nav>
      <main className="df-galerie-scene">
        <div className="df-galerie-barre">
          <div className="df-galerie-illustre"><b>{cas.titre}.</b> {cas.illustre}</div>
          <div className="df-galerie-reglages">
            <label>Vu par <Segmented size="small" value={moi.nom} onChange={(v) => setQui(v as string)} options={cas.personas.map((p) => ({ value: p.nom, label: <span title={p.role}>{p.nom}</span> }))} /></label>
            <label>Largeur <Segmented size="small" value={largeur} onChange={(v) => setLargeur(v as Largeur)} options={[{ value: 'page', label: 'Pleine page' }, { value: 'panneau', label: 'Panneau 480 px' }, { value: 'telephone', label: 'Téléphone 390 px' }]} /></label>
          </div>
        </div>
        <article className={`df-fiche df-galerie-fiche df-galerie-${largeur}`}>
          <header className="df-fiche-entete">
            <div className="df-fiche-surtitre">
              <span className="df-reference">{cas.entete.reference}</span>
              <span className={`df-etat df-ton-${cas.entete.ton}`}><Icone aria-hidden />{cas.entete.etat}</span>
            </div>
            <h2 className="df-fiche-titre">{cas.entete.titre}</h2>
            {cas.entete.resume && <div className="df-fiche-resume">{cas.entete.resume.join(' · ')}</div>}
            {(actions.length > 0) && (
              <div className="df-fiche-actions">
                {actions.map((a) => <Button key={a.libelle} type={a.principale ? 'primary' : 'default'} danger={a.danger}>{a.libelle}</Button>)}
                <Button icon={<MoreOutlined />} aria-label="Autres actions" />
              </div>
            )}
            {suivi.situation && (
              <SituationDuDossier s={suivi.situation} circuit={suivi.circuit} compacte={!large} deplie={deplie} setDeplie={large ? undefined : setDeplie}>
                {circuit}
              </SituationDuDossier>
            )}
            {!suivi.situation && suivi.circuit && !large && (
              <details className="df-galerie-circuit-seul"><summary>Circuit précédent (annulé)</summary>{circuit}</details>
            )}
          </header>
          {large ? (
            <div className="df-galerie-colonnes">
              <section><h3 className="df-h3"><HistoryOutlined /> Historique <span className="df-compte-vue">{suivi.journal.length}</span></h3>{journal}</section>
              {suivi.circuit && <aside><h3 className="df-h3"><ApartmentOutlined /> Circuit d’approbation</h3>{circuit}</aside>}
            </div>
          ) : (
            <section className="df-galerie-section"><h3 className="df-h3"><HistoryOutlined /> Historique <span className="df-compte-vue">{suivi.journal.length}</span></h3>{journal}</section>
          )}
        </article>
      </main>
    </div>
  );
}
