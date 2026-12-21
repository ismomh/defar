// RecordDetail : UNE fiche métier, quatre conteneurs (Side Peek, Split View, Center Peek, pleine page).
// La mise en page suit la largeur du conteneur (requêtes de conteneur CSS), pas l'écran.
import { useMemo, useState } from 'react';
import { Button, Dropdown, Tabs, Tooltip } from 'antd';
import { MoreOutlined, PaperClipOutlined, DownloadOutlined, CheckOutlined, CloseOutlined, MinusOutlined, LinkOutlined, CopyOutlined, PrinterOutlined, HistoryOutlined, EditOutlined, ApartmentOutlined } from '@ant-design/icons';
import type { Entite } from '../modele';
import { actionsPermises, type Persona } from '../donnees';
import { projeterDemande, projeterSimple } from '../suivi';
import { CircuitDApprobation, JournalDActivite, SituationDuDossier } from './Suivi';
import { Personne, StatusBadge, Valeur } from './petits';
import { FormulaireCourt, FormulaireLong, commencer, valeursDe, type Conflit } from './Formulaires';
import * as f from '../format';

interface Props {
  entite: Entite;
  r: any;
  moi: Persona;
  agir: (action: string) => void;
  enCours?: string;                 // action en attente de la réponse du serveur
  saisie?: Record<string, any> | null;
  setSaisie: (s: Record<string, any> | null) => void;
  enregistrer: () => void;
  annuler: () => void;                // abandonner la saisie (avec la garde)
  pleinePage: () => void;             // poursuivre la saisie en pleine page
  conflit?: Conflit; resoudre?: (choix: any) => void; abandonner?: () => void;
  conteneur: 'peek' | 'split' | 'centre' | 'page';
}

export function RecordDetail({ entite, r, moi, agir, enCours, saisie, setSaisie, enregistrer, annuler, pleinePage, conflit, resoudre, abandonner, conteneur }: Props) {
  const modifier = () => setSaisie(commencer(valeursDe(r)));
  const [onglet, setOnglet] = useState('details');
  const actions = entite.etats ? actionsPermises(r, moi) : [];
  const principale = actions.find((a) => a.principale);
  const secondaires = actions.filter((a) => !a.principale && a.cle !== 'modifier');
  const peutModifier = actions.some((a) => a.cle === 'modifier') || (!entite.etats && moi.cle === 'oumar');
  const attribut = (cle: string) => entite.attributs.find((a) => a.cle === cle);
  const dansLEntete = (cles?: string[]) => (cles ?? []).map(attribut).filter((a): a is NonNullable<typeof a> => !!a && r[a.cle] !== undefined && r[a.cle] !== null && r[a.cle] !== '');
  const sousTitre = dansLEntete(entite.entete?.sousTitre);
  const valeursPrioritaires = dansLEntete(entite.entete?.valeurs);
  // Les valeurs déjà dans l'en-tête ne se répètent pas dans les propriétés.
  const enTeteCles = new Set([...(entite.entete?.sousTitre ?? []), ...(entite.entete?.valeurs ?? []), ...(entite.entete?.marques ?? [])]);
  const proprietes = entite.attributs.filter((a) => a.propriete && a.cle !== 'etat' && !enTeteCles.has(a.cle));
  const large = conteneur === 'page';
  // Une seule projection du dossier pour les trois composants de suivi : ils ne peuvent pas se contredire.
  const suivi = useMemo(() => (entite.etats ? projeterDemande(r, moi) : projeterSimple(r)), [r, moi, entite]);
  const [circuitDeplie, setCircuitDeplie] = useState(false);
  const [surligne, setSurligne] = useState<string | undefined>();
  const voirEvenement = (id: string) => { setSurligne(undefined); setTimeout(() => setSurligne(id), 0); if (!large) setOnglet('historique'); };

  const boutonAction = (a0: any, primaire: boolean) => {
    // Pendant une saisie, l'action du cycle de vie attend l'enregistrement : une seule action d'accent, celle du formulaire.
    const a = saisie ? { ...a0, refusee: a0.refusee ?? 'Enregistrez ou annulez d’abord vos modifications.' } : a0;
    primaire = primaire && !saisie;
    const b = (
      <Button key={a.cle} type={primaire ? 'primary' : 'default'} danger={a.danger && !primaire} disabled={!!a.refusee || (!!enCours && enCours !== a.cle)} loading={enCours === a.cle} onClick={() => agir(a.cle)}
        icon={a.cle === 'approuver' ? <CheckOutlined /> : a.cle === 'refuser' ? <CloseOutlined /> : undefined}>
        {a.libelle}{a.motifObligatoire ? '…' : ''}
      </Button>
    );
    return a.refusee ? <Tooltip key={a.cle} title={a.refusee}><span className="df-enveloppe-desactive">{b}</span></Tooltip> : b;
  };

  const menu = {
    items: [
      ...(peutModifier && !saisie ? [{ key: 'modifier', label: 'Modifier', icon: <EditOutlined /> }] : []),
      ...secondaires.filter((a) => !a.refusee).map((a) => ({ key: a.cle, label: a.libelle + (a.motifObligatoire ? '…' : ''), danger: a.danger })),
      { type: 'divider' as const },
      { key: 'lien', label: 'Copier le lien', icon: <LinkOutlined /> },
      { key: 'dupliquer', label: 'Dupliquer', icon: <CopyOutlined /> },
      { key: 'imprimer', label: 'Imprimer', icon: <PrinterOutlined /> },
    ],
    onClick: ({ key }: any) => (key === 'modifier' ? modifier() : ['lien', 'dupliquer', 'imprimer'].includes(key) ? null : agir(key)),
  };

  const enTete = (
    <header className="df-fiche-entete">
      <div className="df-fiche-surtitre">
        {entite.reference && <span className="df-reference">{r[entite.reference]}</span>}
        {entite.etats && <StatusBadge entite={entite} valeur={r.etat} />}
        {(entite.entete?.marques ?? []).filter((c) => r[c]).map((c) => <span key={c} className="df-etiquette-urgente">{attribut(c)?.libelle}</span>)}
      </div>
      <h2 className="df-fiche-titre">{r[entite.titre]}</h2>
      {sousTitre.length > 0 && <div className="df-fiche-sous-titre">{sousTitre.map((a) => <span key={a.cle}>{a.type === 'personne' || a.type === 'liste' || a.type === 'texte' ? String(r[a.cle]) : <Valeur attribut={a} valeur={r[a.cle]} entite={entite} />}</span>)}</div>}
      {valeursPrioritaires.length > 0 && (
        <dl className="df-valeurs-prioritaires">
          {valeursPrioritaires.map((a, i) => (
            <div key={a.cle} className={i === 0 ? 'df-valeur-premiere' : undefined}><dt>{a.libelle}</dt><dd><Valeur attribut={a} valeur={r[a.cle]} entite={entite} /></dd></div>
          ))}
        </dl>
      )}
      <div className="df-fiche-actions">
        {principale && boutonAction(principale, true)}
        {secondaires.filter((a) => a.cle === 'refuser').map((a) => boutonAction(a, false))}
        {peutModifier && !saisie && <Button icon={<EditOutlined />} onClick={modifier}>Modifier</Button>}
        <Dropdown trigger={['click']} menu={menu} placement="bottomRight"><Button icon={<MoreOutlined />} aria-label="Autres actions" /></Dropdown>
      </div>
      {principale?.refusee && !saisie && <div className="df-motif-refus" role="note"><MinusOutlined aria-hidden /> {principale.libelle} : {principale.refusee}</div>}
      {suivi.situation && (
        <SituationDuDossier s={suivi.situation} circuit={suivi.circuit} compacte={!large}
          deplie={circuitDeplie} setDeplie={setCircuitDeplie} seulementEtroit={large}>
          {suivi.circuit && <CircuitDApprobation circuit={suivi.circuit} precedents={suivi.precedents} voirEvenement={voirEvenement} pleinePage={pleinePage} />}
        </SituationDuDossier>
      )}
    </header>
  );

  const formulaire = saisie && (large
    ? <FormulaireLong mode="modification" s={saisie} setSaisie={setSaisie} enCours={enCours} enregistrer={() => enregistrer()} annuler={annuler} conflit={conflit} resoudre={resoudre} abandonner={abandonner} />
    : <FormulaireCourt mode="modification" s={saisie} setSaisie={setSaisie} enCours={enCours} valider={enregistrer} annuler={annuler} pleinePage={pleinePage} conflit={conflit} resoudre={resoudre} abandonner={abandonner} />);

  const props = (
    <dl className="df-proprietes">
      {proprietes.map((a) => (
        <div className="df-propriete" key={a.cle}>
          <dt>{a.libelle}</dt>
          <dd><Valeur attribut={a} valeur={r[a.cle]} entite={entite} /></dd>
        </div>
      ))}
    </dl>
  );

  const lignes = r.lignes && (
    <div className="df-bloc">
      <table className="df-table-lignes">
        <thead><tr><th>Désignation</th><th className="df-d">Quantité</th><th className="df-d">Prix unitaire</th><th className="df-d">Montant</th></tr></thead>
        <tbody>
          {r.lignes.map((l: any, i: number) => (
            <tr key={i}><td>{l.designation}</td><td className="df-d df-nombre">{f.nombre(l.quantite)}</td><td className="df-d df-nombre">{f.montant(l.prixUnitaire)}</td><td className="df-d df-nombre">{f.montant(l.quantite * l.prixUnitaire)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr><td colSpan={3}>Total</td><td className="df-d df-nombre">{f.montant(r.montant)}</td></tr></tfoot>
      </table>
    </div>
  );

  const pieces = r.pieces && (
    <div className="df-bloc">
      {r.pieces.length === 0 ? <div className="df-discret">Aucune pièce jointe.</div> : (
        <ul className="df-pieces">
          {r.pieces.map((p: any) => (
            <li key={p.nom}><PaperClipOutlined aria-hidden /><span className="df-piece-nom">{p.nom}</span><span className="df-discret">{f.taille(p.taille)}</span><Button type="text" size="small" icon={<DownloadOutlined />} aria-label={`Télécharger ${p.nom}`} /></li>
          ))}
        </ul>
      )}
    </div>
  );

  const circuit = suivi.circuit && <CircuitDApprobation circuit={suivi.circuit} precedents={suivi.precedents} voirEvenement={voirEvenement} />;
  const historique = suivi.journal.length > 0 && <JournalDActivite evenements={suivi.journal} surligne={surligne} versions />;

  const sections: Record<string, any> = {
    details: <>{props}{r.justification && <div className="df-bloc"><div className="df-libelle-bloc">Justification</div><p className="df-texte">{r.justification}</p></div>}</>,
    lignes, pieces, historique,
  };
  const cles: Record<string, string> = { 'Détails': 'details', 'Lignes': 'lignes', 'Pièces jointes': 'pieces', 'Historique': 'historique' };
  const compte: Record<string, number | undefined> = { lignes: r.lignes?.length, pieces: r.pieces?.length, historique: suivi.journal.length || undefined };

  if (large) {
    // Pleine page : deux colonnes, contenu principal et colonne de suivi.
    return (
      <article className="df-fiche df-fiche-page">
        {enTete}
        <div className="df-fiche-colonnes">
          <div className="df-fiche-principale">
            {formulaire}
            {!formulaire && sections.details}
            {!formulaire && lignes && <section><h3 className="df-h3">Lignes <span className="df-compte-vue">{compte.lignes}</span></h3>{lignes}</section>}
            {!formulaire && pieces && <section><h3 className="df-h3">Pièces jointes <span className="df-compte-vue">{compte.pieces}</span></h3>{pieces}</section>}
          </div>
          <aside className="df-fiche-suivi">
            {circuit && <section className="df-aside-circuit"><h3 className="df-h3"><ApartmentOutlined /> Circuit d’approbation</h3>{circuit}</section>}
            {historique && <section><h3 className="df-h3"><HistoryOutlined /> Historique <span className="df-compte-vue">{suivi.journal.length}</span></h3>{historique}</section>}
          </aside>
        </div>
      </article>
    );
  }

  return (
    <article className="df-fiche">
      {enTete}
      {formulaire || (
        <Tabs className="df-fiche-onglets" size="small" activeKey={onglet} onChange={setOnglet}
          items={entite.sections.filter((s) => cles[s] && sections[cles[s]]).map((s) => ({ key: cles[s], label: <span>{s}{compte[cles[s]] !== undefined && <span className="df-compte-vue">{compte[cles[s]]}</span>}</span>, children: sections[cles[s]] }))} />
      )}
    </article>
  );
}
