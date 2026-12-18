// RecordDetail : UNE fiche métier, quatre conteneurs (Side Peek, Split View, Center Peek, pleine page).
// La mise en page suit la largeur du conteneur (requêtes de conteneur CSS), pas l'écran.
import { useState } from 'react';
import { Alert, Button, Dropdown, Steps, Tabs, Timeline, Tooltip } from 'antd';
import { MoreOutlined, PaperClipOutlined, DownloadOutlined, CheckOutlined, CloseOutlined, ClockCircleOutlined, MinusOutlined, LinkOutlined, CopyOutlined, PrinterOutlined, HistoryOutlined, EditOutlined } from '@ant-design/icons';
import type { Entite } from '../modele';
import { actionsPermises, CIRCUIT, type Persona } from '../donnees';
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
  const proprietes = entite.attributs.filter((a) => a.propriete && a.cle !== 'etat');
  const large = conteneur === 'page';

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
        {r.urgente && <span className="df-etiquette-urgente">Urgente</span>}
      </div>
      <h2 className="df-fiche-titre">{r[entite.titre]}</h2>
      <div className="df-fiche-actions">
        {principale && boutonAction(principale, true)}
        {secondaires.filter((a) => a.cle === 'refuser').map((a) => boutonAction(a, false))}
        {peutModifier && !saisie && <Button icon={<EditOutlined />} onClick={modifier}>Modifier</Button>}
        <Dropdown trigger={['click']} menu={menu} placement="bottomRight"><Button icon={<MoreOutlined />} aria-label="Autres actions" /></Dropdown>
      </div>
      {principale?.refusee && !saisie && <div className="df-motif-refus" role="note"><MinusOutlined aria-hidden /> {principale.libelle} : {principale.refusee}</div>}
      {r.etat === 'refusee' && r.motif && <Alert type="error" showIcon style={{ marginTop: 12 }} title={<span><b>Refusée</b> · motif : {r.motif}</span>} />}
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

  const approbation = entite.etats && (
    <div className="df-bloc">
      <Steps orientation="vertical" size="small" current={r.etat === 'attente' ? r.etape : r.etat === 'brouillon' ? -1 : 3}
        items={CIRCUIT.map((c, i) => {
          const acte = r._historique.find((h: any) => h.action.endsWith(c.etape));
          const refus = acte?.action.startsWith('Refuser');
          const status = refus ? 'error' : acte ? 'finish' : r.etat === 'attente' && r.etape === i ? 'process' : 'wait';
          return {
            status,
            icon: refus ? <CloseOutlined /> : acte ? <CheckOutlined /> : status === 'process' ? <ClockCircleOutlined /> : undefined,
            title: c.etape,
            content: (
              <div className="df-etape">
                <Personne nom={c.qui} taille={18} discret={!acte} />
                <div className="df-discret">
                  {acte ? `${refus ? 'Refusée' : 'Approuvée'} le ${f.dateLongue(acte.quand)}` : status === 'process' ? 'En attente de sa décision' : r.etat === 'refusee' ? 'Non sollicité' : 'À venir'}
                </div>
                {acte?.motif && <div className="df-motif">« {acte.motif} »</div>}
              </div>
            ),
          };
        })} />
    </div>
  );

  const historique = (
    <div className="df-bloc">
      <Timeline items={[...r._historique].reverse().map((h: any) => ({
        color: h.action.startsWith('Refuser') ? 'red' : h.vers ? 'blue' : 'gray',
        title: <span className="df-discret">{f.dateLongue(h.quand)}</span>,
        content: (
          <div className="df-acte">
            <b>{h.action.split(' · ')[0]}</b>
            {h.de && <> : {h.de} → {h.vers}</>}
            {!h.de && h.action.includes(' · ') && <> · {h.action.split(' · ')[1]}</>}
            <span className="df-discret">, par {h.qui}</span>
            {h.motif && <div className="df-motif">Motif : {h.motif}</div>}
          </div>
        ),
      }))} />
    </div>
  );

  const sections: Record<string, any> = {
    details: <>{props}{r.justification && <div className="df-bloc"><div className="df-libelle-bloc">Justification</div><p className="df-texte">{r.justification}</p></div>}</>,
    lignes, pieces, approbation, historique,
  };
  const cles: Record<string, string> = { 'Détails': 'details', 'Lignes': 'lignes', 'Pièces jointes': 'pieces', 'Approbation': 'approbation', 'Historique': 'historique' };
  const compte: Record<string, number | undefined> = { lignes: r.lignes?.length, pieces: r.pieces?.length };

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
            {approbation && <section><h3 className="df-h3">Approbation</h3>{approbation}</section>}
            <section><h3 className="df-h3"><HistoryOutlined /> Historique</h3>{historique}</section>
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
          items={entite.sections.map((s) => ({ key: cles[s], label: <span>{s}{compte[cles[s]] !== undefined && <span className="df-compte-vue">{compte[cles[s]]}</span>}</span>, children: sections[cles[s]] }))} />
      )}
    </article>
  );
}
