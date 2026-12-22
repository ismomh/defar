// Dessin des composants du vocabulaire wf avec Ant Design. Les composants de pure maquette (notes de
// conception, cadres d'appareil, carte des écrans…) se réduisent à leur contenu utile ou disparaissent.
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';
import {
  Alert, Avatar, Badge, Breadcrumb, Button, Card, Checkbox, Collapse, DatePicker, Drawer, Dropdown, Empty, Form, Input, Modal, Popover, Progress, Radio,
  Segmented, Select, Skeleton, Statistic, Steps, Switch, Table, Tabs, Tag, Timeline, TimePicker,
} from 'antd';
import { DownOutlined, RightOutlined } from '@ant-design/icons';
import type { Reference } from '../api/types';
import { adresses, useApplication, useSocle } from '../contexte';
import { ReferenceEtMarques, ValeursEnAvant } from '../ecrans/EnTete';
import { membresLies, resoudreChemin, valeurAuChemin } from '../modele/modele';
import { estVide, texteDeValeur } from '../modele/valeurs';
import { ValeurLue } from './Champ';
import { ContexteEmplacement, useEcran } from './contexte';
import { Html, texteBrut } from './html';
import { icone } from './icones';
import { useLargeurDeFiche } from './largeurDeFiche';
import { booleen, decouperCellules, entree, lignes, liste, nombre, texte, type Composant, type Noeud } from './noeuds';
import { useMedia } from '../theme/apparence';
import { Contenu, RenduDeNoeud, texteDeContenu } from './Rendu';
import { Separateur } from './Separateur';
import { initiales, useDecompte } from './Tableau';

const estComposant = (n: Noeud, nom?: string): n is Composant => n.type === 'composant' && (nom === undefined || n.nom === nom);

/** Lien d'une entrée wf (« Libellé@lien ») : un écran de l'application, une adresse externe, sinon rien. */
function useLien(): (lien: string | null) => { interne?: string; externe?: string } {
  const { meta } = useApplication();
  const { ecran } = useEcran();
  return (lien) => {
    if (!lien) return {};
    if (/^(https?:|mailto:)/i.test(lien)) return { externe: lien };
    const nom = lien.replace(/\.html$/, '');
    const ref: Reference = nom.includes(':') ? nom : `${ecran.module}:${nom}`;
    return meta.screens[ref] ? { interne: adresses.ecran(ref) } : {};
  };
}

// ---------------------------------------------------------------- structure

export function Titre({ c }: { c: Composant }) {
  const { compte, ecran, entite, formulaire, panneau } = useEcran();
  const { meta } = useApplication();
  const niveau = Math.min(Math.max(nombre(c, 'level', 1) ?? 1, 1), 4);
  // Fiche à côté de sa liste : la page a déjà son titre de premier niveau.
  const Balise = `h${Math.min(niveau + (panneau ? 1 : 0), 4)}` as 'h1' | 'h2' | 'h3' | 'h4';
  const sousTitre = texte(c, 'subtitle');
  const deListe = ecran.template === 'list' || ecran.template === 'masterDetail';
  const noms = entite ? meta.entities[entite]?.label : undefined;
  // Liste : une seule action secondaire reste visible ; au-delà, elles se rangent dans un menu.
  const secondaires = ecran.template === 'list' ? c.contenu.filter((n) => estComposant(n, 'button') && !booleen(n, 'primary') && texte(n, 'operation') !== 'create') : [];
  const rangees = secondaires.length > 1 ? secondaires : [];
  // Fiche d'un enregistrement : elle porte son nom, sous sa nature et son état.
  const designation = niveau === 1 && ecran.template !== 'masterDetail' && ecran.template !== 'wizard' ? formulaire?.enregistrement?._display : undefined;
  const titre = texte(c, 'title') ?? '';
  const surtitre = designation && designation !== titre ? titre : null;
  // En-tête déclaré par l'écran : sous le titre principal de la fiche, seul endroit où le contenu s'en allège.
  const deFiche = niveau === 1 && ecran.template === 'form';
  const reperes: Noeud[] = surtitre !== null ? c.contenu.filter((n) => estComposant(n, 'field')) : [];
  const visibles = c.contenu.filter((n) => !(rangees as Noeud[]).includes(n) && !reperes.includes(n));
  return (
    <div className={`df-titre df-titre-${niveau}`}>
      <div className="df-titre-textes">
        {surtitre !== null || (deFiche && designation && ecran.header) ? (
          <div className="df-surtitre">
            <ReferenceEtMarques partie="reference" />
            {surtitre !== null ? <span>{surtitre}</span> : null}
            {reperes.length ? <ContexteEmplacement.Provider value="titre"><Contenu noeuds={reperes} /></ContexteEmplacement.Provider> : null}
            <ReferenceEtMarques partie="marques" />
          </div>
        ) : null}
        <div className="df-titre-ligne">
          <Balise>{surtitre !== null ? designation : titre}</Balise>
          {niveau === 1 && deListe && compte !== null && noms ? <span className="df-compte">{compte} {minuscule(compte > 1 ? noms.plural : noms.singular)}</span> : null}
        </div>
        {sousTitre ? <p className="df-sous-titre">{sousTitre}</p> : null}
        {deFiche ? <ValeursEnAvant /> : null}
      </div>
      {visibles.length || rangees.length ? (
        <div className="df-titre-actions">
          <ContexteEmplacement.Provider value="titre">
            {rangees.length ? (
              <Popover trigger="click" placement="bottomRight" arrow={false} content={<div className="df-autres-actions"><Contenu noeuds={rangees} /></div>}>
                <Button icon={<DownOutlined aria-hidden />} iconPlacement="end">Autres actions</Button>
              </Popover>
            ) : null}
            <Contenu noeuds={visibles} />
          </ContexteEmplacement.Provider>
        </div>
      ) : null}
    </div>
  );
}

/** Nom commun au milieu d'une phrase : première lettre en minuscule, sauf sigle. */
const minuscule = (nom: string): string => (/^\p{Lu}{2}/u.test(nom) ? nom : nom.charAt(0).toLocaleLowerCase('fr') + nom.slice(1));

const ALIGNEMENTS: Record<string, CSSProperties['justifyContent']> = { start: 'flex-start', left: 'flex-start', center: 'center', end: 'flex-end', right: 'flex-end', between: 'space-between', 'space-between': 'space-between' };

export function Ligne({ c }: { c: Composant }) {
  const serree = texte(c, 'align') && texte(c, 'align') !== 'start';
  // Rangée de boutons au bas d'une fiche : elle reste en vue (styles.css, « barre d'actions »).
  const actions = serree && c.contenu.length > 0 && c.contenu.every((n) => estComposant(n, 'button') || estComposant(n, 'dropdown'));
  return <div className={`df-ligne${serree ? ' df-ligne-serree' : ''}${actions ? ' df-barre-d-actions' : ''}`} style={{ justifyContent: ALIGNEMENTS[texte(c, 'align') ?? 'start'] ?? 'flex-start' }}><Contenu noeuds={c.contenu} /></div>;
}

export function Colonnes({ c }: { c: Composant }) {
  const enfants = c.contenu;
  const nb = Math.min(Math.max(nombre(c, 'cols', enfants.length || 1) ?? 1, 1), 6);
  const enCartes = booleen(c, 'card');
  const { partage } = useEcran();
  const reglage = useLargeurDeFiche('largeurPartagee');
  const large = useMedia('(min-width: 1025px)');
  if (partage?.colonnes === c) {
    // La fiche garde son rang dans l'arbre d'une largeur d'écran à l'autre : sa saisie aussi.
    return (
      <div className={large ? 'df-partage' : 'df-colonnes'} style={{ '--df-cols': 1, '--df-largeur-du-panneau': `${reglage.largeur}px` } as CSSProperties}>
        {enfants.map((n, i) => (
          <div key={i} className={i === partage.fiche ? 'df-colonne df-partage-fiche' : 'df-colonne df-partage-liste'}>
            {i === partage.fiche && large ? <Separateur nom="Largeur de la fiche" aGauche={partage.fiche === 0} {...reglage} /> : null}
            <div key="corps" className="df-partage-corps">
              {i === partage.fiche ? partage.complements : null}
              {enCartes ? <Card size="small"><RenduDeNoeud noeud={n} bloc /></Card> : <RenduDeNoeud noeud={n} bloc />}
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="df-colonnes" style={{ '--df-cols': nb } as CSSProperties}>
      {enfants.map((n, i) => {
        const etendue = estComposant(n, 'col') ? Math.min(nombre(n, 'span', 1) ?? 1, nb) : 1;
        const corps = <RenduDeNoeud noeud={n} bloc />;
        return <div key={i} className="df-colonne" style={etendue > 1 ? { gridColumn: `span ${etendue}` } : undefined}>{enCartes ? <Card size="small">{corps}</Card> : corps}</div>;
      })}
    </div>
  );
}

export function Colonne({ c }: { c: Composant }) {
  const titre = texte(c, 'title');
  return <div className="df-col" style={{ flex: nombre(c, 'span', 1) }}>{titre ? <h3 className="df-col-titre">{titre}</h3> : null}<Contenu noeuds={c.contenu} bloc /></div>;
}

export function Carte({ c }: { c: Composant }) {
  const sousTitre = texte(c, 'subtitle');
  const titre = texte(c, 'title');
  return (
    <Card
      className="df-carte"
      title={titre ? <span className="df-carte-titre">{titre}{sousTitre ? <span className="df-carte-sous-titre">{sousTitre}</span> : null}</span> : undefined}
      extra={c.slots.actions?.length ? <div className="df-actions"><Contenu noeuds={c.slots.actions} /></div> : undefined}
    >
      <Contenu noeuds={c.contenu} bloc />
      {c.slots.footer?.length ? <div className="df-carte-pied"><Contenu noeuds={c.slots.footer} /></div> : null}
    </Card>
  );
}

export function Onglets({ c }: { c: Composant }) {
  const { formulaire } = useEcran();
  const onglets = c.contenu.filter((n): n is Composant => estComposant(n, 'tab'));
  const simples = liste(c, 'items');
  const [choisi, setChoisi] = useState<string | null>(null);
  if (onglets.length === 0) {
    if (simples.length === 0) return null;
    const options = simples.map((s) => entree(s));
    return <Segmented className="df-selecteur" options={options.map((o) => o.libelle)} defaultValue={(options.find((o) => o.actif) ?? options[0])?.libelle} />;
  }
  const actif = Math.max(onglets.findIndex((o) => booleen(o, 'active')), 0);
  // Une erreur de saisie dans un onglet fermé se voit sur son titre.
  const enErreur = (o: Composant) => formulaire !== null && [...membresLies(o.contenu)].some((m) => Object.keys(formulaire.erreurs).some((chemin) => chemin === m || chemin.startsWith(`${m}.`)));
  return (
    <Tabs
      className="df-onglets"
      activeKey={choisi ?? String(actif)}
      onChange={setChoisi}
      items={onglets.map((o, i) => ({
        key: String(i),
        label: enErreur(o) ? <Badge dot status="error" title="Cet onglet contient des erreurs">{texte(o, 'label') ?? `Onglet ${i + 1}`}</Badge> : texte(o, 'label') ?? `Onglet ${i + 1}`,
        children: <Contenu noeuds={o.contenu} bloc />,
        forceRender: true,
      }))}
    />
  );
}

export function Accordeon({ c }: { c: Composant }) {
  const sousTitre = texte(c, 'subtitle');
  return (
    <Collapse
      className="df-accordeon"
      defaultActiveKey={booleen(c, 'open') ? ['1'] : []}
      items={[{ key: '1', label: <>{texte(c, 'title') ?? ''}{sousTitre ? <span className="df-carte-sous-titre">{sousTitre}</span> : null}</>, children: <Contenu noeuds={c.contenu} bloc /> }]}
    />
  );
}

/** Fenêtre ou panneau : dessinés dans la page, ou cachés (closed) jusqu'à un clic sur un élément « opens ». */
export function Fenetre({ c }: { c: Composant }) {
  const ecran = useEcran();
  const id = texte(c, 'id') ?? '';
  const titre = texte(c, 'title');
  const actions = c.slots.actions?.length ? <div className="df-actions"><Contenu noeuds={c.slots.actions} /></div> : null;
  if (!booleen(c, 'closed')) {
    return <Card className="df-carte df-fenetre" title={titre}><Contenu noeuds={c.contenu} bloc />{actions ? <div className="df-carte-pied">{actions}</div> : null}</Card>;
  }
  const ouverte = ecran.ouverts.has(id);
  if (c.nom === 'drawer') {
    return (
      <Drawer open={ouverte} title={titre} placement={texte(c, 'side') === 'left' ? 'left' : 'right'} size={nombre(c, 'width') ?? 420} onClose={() => ecran.fermer(id)} footer={actions} destroyOnHidden>
        <Contenu noeuds={c.contenu} bloc />
      </Drawer>
    );
  }
  return <Modal open={ouverte} title={titre} onCancel={() => ecran.fermer(id)} footer={actions} destroyOnHidden><Contenu noeuds={c.contenu} bloc /></Modal>;
}

// ---------------------------------------------------------------- données de maquette

/** Tableau sans bind : colonnes et rangées écrites dans l'écran. */
export function TableauStatique({ c }: { c: Composant }) {
  const colonnes = liste(c, 'columns');
  const rangees = lignes(c.contenu);
  const largeur = Math.max(colonnes.length, ...rangees.map((r) => r.length), 1);
  return (
    <Table
      className="df-tableau-statique"
      size="middle"
      pagination={false}
      showHeader={colonnes.length > 0}
      scroll={{ x: 'max-content' }}
      rowKey="_rang"
      dataSource={rangees.map((r, i) => ({ _rang: i, cellules: r }))}
      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={texte(c, 'empty') ?? 'Aucun élément'} /> }}
      columns={Array.from({ length: largeur }, (_, k) => ({ key: k, title: colonnes[k] ?? '', render: (_v: unknown, r: { cellules: string[] }) => <Html html={r.cellules[k] ?? ''} /> }))}
    />
  );
}

/** Liste sans bind : « Titre | Sous-titre | À droite », Titre@lien pour un lien. */
/**
 * Rangées d'une liste écrite dans l'écran : son contenu (« Titre | Sous-titre | À droite », une ligne par
 * élément) ; à défaut, rows écrites dans une chaîne (« Simple|Liste » : un élément par segment) ou une liste
 * de lignes. Un rows numérique (lignes fictives de la maquette wf) ne dessine rien.
 */
export function rangeesDeListe(c: Composant): string[][] {
  const rangees = lignes(c.contenu);
  if (rangees.length) return rangees;
  const rows = c.attributs.rows;
  if (typeof rows === 'string' && rows.trim() !== '' && !/^\s*\d+\s*$/.test(rows)) return rows.split('|').map((r) => r.trim()).filter(Boolean).map((r) => [r]);
  if (Array.isArray(rows)) return rows.filter((r): r is string => typeof r === 'string' && r.trim() !== '').map((r) => decouperCellules(r.trim()));
  return [];
}

export function ListeStatique({ c }: { c: Composant }) {
  const lienDe = useLien();
  const rangees = rangeesDeListe(c);
  const nomDIcone = texte(c, 'icon');
  if (rangees.length === 0) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={texte(c, 'empty') ?? 'Aucun élément'} />;
  return (
    <ul className="df-liste-d-elements">
      {rangees.map((r, i) => {
        const e = entree(r[0] ?? '');
        const { interne, externe } = lienDe(e.lien);
        const corps = (
          <>
            {booleen(c, 'avatar') ? <Avatar className="df-liste-avatar">{initiales(texteBrut(e.libelle))}</Avatar> : nomDIcone ? <span className="df-liste-icone">{icone(nomDIcone)}</span> : null}
            <span className="df-liste-texte"><span className="df-liste-titre"><Html html={e.libelle} /></span>{r[1] ? <span className="df-liste-sous-titre"><Html html={r[1]} /></span> : null}</span>
            {r[2] ? <span className="df-liste-droite"><Html html={r[2]} /></span> : null}
            {booleen(c, 'chevron') ? <RightOutlined className="df-discret" /> : null}
          </>
        );
        return (
          <li key={i}>
            {interne ? <Link className="df-liste-element df-liste-lien" to={interne}>{corps}</Link>
              : externe ? <a className="df-liste-element df-liste-lien" href={externe} target="_blank" rel="noopener noreferrer">{corps}</a>
                : <div className="df-liste-element">{corps}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export function Chronologie({ c }: { c: Composant }) {
  const rangees = lignes(c.contenu);
  if (rangees.length === 0) return null;
  return (
    <Timeline
      className="df-chronologie"
      items={rangees.map((r) => {
        const enCours = (r[0] ?? '').startsWith('*');
        const date = (r[0] ?? '').replace(/^\*\s*/, '');
        return {
          color: enCours ? 'blue' : 'gray',
          content: <><span className="df-discret"><Html html={date} /></span>{r[1] ? <div className="df-chronologie-titre"><Html html={r[1]} /></div> : null}{r[2] ? <div><Html html={r[2]} /></div> : null}</>,
        };
      })}
    />
  );
}

// ---------------------------------------------------------------- saisie de maquette (sans bind)

function ElementDeFormulaire({ c, id, children }: { c: Composant; id: string; children: ReactNode }) {
  const erreur = texte(c, 'error');
  return (
    <div className="df-champ">
      <Form.Item label={texte(c, 'label')} htmlFor={id} required={booleen(c, 'required')} validateStatus={erreur ? 'error' : undefined} help={erreur} extra={texte(c, 'hint')}>
        {children}
      </Form.Item>
    </div>
  );
}

export function SaisieLibre({ c }: { c: Composant }) {
  const id = useId();
  const communs = { id, disabled: booleen(c, 'disabled'), placeholder: texte(c, 'placeholder'), defaultValue: texte(c, 'value') };
  const rangs = nombre(c, 'rows');
  const sorte = texte(c, 'type');
  return (
    <ElementDeFormulaire c={c} id={id}>
      {rangs ? <Input.TextArea {...communs} rows={rangs} />
        : sorte === 'search' ? <Input.Search {...communs} allowClear />
          : sorte === 'password' ? <Input.Password {...communs} autoComplete="off" />
            // Dates et heures : le même sélecteur que les champs du modèle (jj/mm/aaaa), pas celui du navigateur.
            : sorte === 'date' || sorte === 'datetime' || sorte === 'datetime-local' ? <DatePicker id={id} disabled={communs.disabled} placeholder={communs.placeholder ?? (sorte === 'date' ? 'jj/mm/aaaa' : 'jj/mm/aaaa hh:mm')} format={sorte === 'date' ? 'DD/MM/YYYY' : 'DD/MM/YYYY HH:mm'} showTime={sorte === 'date' ? false : { format: 'HH:mm' }} className="df-date" />
              : sorte === 'time' ? <TimePicker id={id} disabled={communs.disabled} placeholder={communs.placeholder ?? 'hh:mm'} format="HH:mm" className="df-date" />
                : <Input {...communs} type={sorte === 'email' || sorte === 'number' || sorte === 'tel' || sorte === 'url' ? sorte : 'text'} />}
    </ElementDeFormulaire>
  );
}

function optionsDe(c: Composant): { options: { value: string; label: string }[]; choisie: string | undefined } {
  const entrees = liste(c, 'options').map((o) => entree(o));
  return { options: entrees.map((e) => ({ value: e.libelle, label: e.libelle })), choisie: entrees.find((e) => e.actif)?.libelle };
}

export function ListeLibre({ c }: { c: Composant }) {
  const id = useId();
  const { options, choisie } = optionsDe(c);
  return <ElementDeFormulaire c={c} id={id}><Select id={id} className="df-liste" options={options} defaultValue={choisie} disabled={booleen(c, 'disabled')} placeholder={texte(c, 'placeholder') ?? 'Choisir…'} allowClear /></ElementDeFormulaire>;
}

export function CaseLibre({ c }: { c: Composant }) {
  return <div className="df-case"><Checkbox defaultChecked={booleen(c, 'checked')} disabled={booleen(c, 'disabled')}>{texte(c, 'label') ?? <Contenu noeuds={c.contenu} />}</Checkbox></div>;
}

export function RadioLibre({ c }: { c: Composant }) {
  const id = useId();
  const { options, choisie } = optionsDe(c);
  return <ElementDeFormulaire c={c} id={id}><Radio.Group id={id} options={options} defaultValue={choisie} className={booleen(c, 'inline') ? undefined : 'df-radio-vertical'} /></ElementDeFormulaire>;
}

/** Contrôle segmenté de wf : choix exclusif en boutons accolés ; sans option marquée (« * » ou value), rien n'est choisi. */
export function SegmenteLibre({ c }: { c: Composant }) {
  const id = useId();
  const entrees = liste(c, 'items').map((o) => entree(o));
  const valeur = texte(c, 'value');
  const choisie = valeur !== undefined ? entrees.find((e) => e.libelle === valeur)?.libelle : entrees.find((e) => e.actif)?.libelle;
  const groupe = (
    <Radio.Group
      id={id}
      aria-label={texte(c, 'label')}
      className={booleen(c, 'block') ? 'df-segmente df-segmente-plein' : 'df-segmente'}
      optionType="button"
      options={entrees.map((e) => ({ value: e.libelle, label: e.libelle }))}
      defaultValue={choisie}
      disabled={booleen(c, 'disabled')}
    />
  );
  return texte(c, 'label') ? <ElementDeFormulaire c={c} id={id}>{groupe}</ElementDeFormulaire> : groupe;
}

export function InterrupteurLibre({ c }: { c: Composant }) {
  const id = useId();
  return <div className="df-case"><Switch id={id} defaultChecked={booleen(c, 'checked')} disabled={booleen(c, 'disabled')} /> <label htmlFor={id}>{texte(c, 'label') ?? <Contenu noeuds={c.contenu} />}</label></div>;
}

// ---------------------------------------------------------------- information

const COULEURS: Record<string, string | undefined> = { success: 'green', ok: 'green', warning: 'gold', danger: 'red', error: 'red', info: 'blue', primary: 'blue', neutral: undefined, default: undefined };
const TYPES_D_ALERTE: Record<string, 'info' | 'success' | 'warning' | 'error'> = { info: 'info', success: 'success', warning: 'warning', danger: 'error', error: 'error' };

/** Valeur liée d'un composant d'information : attribut de l'enregistrement courant (bind), sinon son contenu. */
function useValeurDeBind(c: Composant): { liee: boolean; noeud: ReactNode; brute: unknown } {
  const { meta } = useApplication();
  const { entite, formulaire } = useEcran();
  const chemin = texte(c, 'bind');
  if (!chemin || Array.isArray(c.attributs.bind)) return { liee: false, noeud: null, brute: undefined };
  const resolu = resoudreChemin(meta, entite, chemin);
  const brute = valeurAuChemin(formulaire?.valeurs, chemin);
  return { liee: true, brute, noeud: <ValeurLue membre={resolu.membre} entite={resolu.entite} valeur={brute} /> };
}

export function Pastille({ c }: { c: Composant }) {
  const { entite } = useEcran();
  const lie = useValeurDeBind(c);
  const regle = texte(c, 'filter');
  const compte = useDecompte(regle || Object.hasOwn(c.attributs, 'entity') ? texte(c, 'entity') ?? entite : null, regle);
  if (lie.liee) return <span className="df-pastille">{lie.noeud}</span>;
  return <Tag className="df-pastille" color={COULEURS[texte(c, 'variant') ?? 'neutral']}>{compte.total !== null ? compte.total : <Contenu noeuds={c.contenu} />}</Tag>;
}

export function Alerte({ c }: { c: Composant }) {
  const titre = texte(c, 'title');
  const corps = c.contenu.length ? <Contenu noeuds={c.contenu} /> : null;
  return <Alert className="df-alerte" type={TYPES_D_ALERTE[texte(c, 'variant') ?? 'info'] ?? 'info'} showIcon title={titre ?? corps} description={titre ? corps : undefined} closable={booleen(c, 'closable') ? true : undefined} />;
}

/** Note : une précision pour le lecteur de l'écran, discrète. */
export function Note({ c }: { c: Composant }) {
  const libelle = texte(c, 'label');
  return <aside className="df-note">{libelle ? <strong className="df-note-libelle">{libelle}</strong> : null}<span><Contenu noeuds={c.contenu} /></span></aside>;
}

/** Indicateur : valeur écrite dans l'écran, attribut de l'enregistrement (bind), ou nombre d'enregistrements (entity, filter). */
export function Indicateur({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const { entite, formulaire } = useEcran();
  const regle = texte(c, 'filter');
  const chemin = !Array.isArray(c.attributs.bind) ? texte(c, 'bind') : undefined;
  const compter = !chemin && (Boolean(regle) || Object.hasOwn(c.attributs, 'entity'));
  const compte = useDecompte(compter ? texte(c, 'entity') ?? entite : null, regle);
  const tendance = texte(c, 'trend');
  let valeur: ReactNode = texte(c, 'value') ?? '—';
  if (chemin) valeur = texteDeValeur(meta, resoudreChemin(meta, entite, chemin).membre, valeurAuChemin(formulaire?.valeurs, chemin), region) || '—';
  else if (compter) valeur = compte.total ?? '—';
  const sens = tendance?.trim().startsWith('-') || tendance?.includes('↓') ? 'baisse' : tendance ? 'hausse' : null;
  return (
    <Card className="df-indicateur" size="small">
      <Statistic
        title={texte(c, 'label')}
        value={typeof valeur === 'number' ? valeur : undefined}
        valueRender={typeof valeur === 'number' ? undefined : () => valeur}
        loading={compter && compte.chargement}
        prefix={icone(texte(c, 'icon'), false)}
        formatter={(v) => (typeof v === 'number' ? new Intl.NumberFormat(region.langue).format(v) : v)}
      />
      {tendance ? <div className={`df-tendance df-tendance-${sens}`}>{tendance}</div> : null}
    </Card>
  );
}

export function Vide({ c }: { c: Composant }) {
  const titre = texte(c, 'title');
  return (
    <Empty className="df-vide-bloc" image={Empty.PRESENTED_IMAGE_SIMPLE} description={<>{titre ? <strong>{titre}</strong> : null}{c.contenu.length ? <div><Contenu noeuds={c.contenu} /></div> : null}</>}>
      {c.slots.actions?.length ? <div className="df-actions df-actions-centre"><Contenu noeuds={c.slots.actions} /></div> : null}
    </Empty>
  );
}

/**
 * Étapes. Quand leurs libellés sont ceux des états du workflow de l'entité, l'étape courante suit
 * l'état de l'enregistrement affiché (aucune si l'état est hors du parcours : refus, annulation).
 */
export function Etapes({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const { entite, formulaire, panneau } = useEcran();
  const etapes = liste(c, 'steps');
  // « current » compte à partir de 1, comme dans wf.
  let courante = Math.min(Math.max((nombre(c, 'current', 1) ?? 1) - 1, 0), Math.max(etapes.length - 1, 0));
  const membres = entite ? Object.values(meta.entities[entite]?.members ?? {}).filter((m) => m.state) : [];
  const simple = (t: string) => t.trim().toLocaleLowerCase('fr');
  for (const membre of membres) {
    const libelles = (membre.enum ? meta.enums[membre.enum]?.values : undefined) ?? [];
    const reconnues = etapes.filter((e) => libelles.some((v) => simple(v.label) === simple(e))).length;
    const code = formulaire?.valeurs[membre.name];
    if (reconnues < 2 || reconnues < etapes.length || typeof code !== 'string') continue;
    const libelle = libelles.find((v) => v.code === code)?.label;
    courante = libelle === undefined ? -1 : etapes.findIndex((e) => simple(e) === simple(libelle));
  }
  // Dans un panneau, le libellé passe sous son étape : six étapes y tiennent sans couper les mots.
  return <Steps className="df-etapes" size="small" titlePlacement={panneau ? 'vertical' : 'horizontal'} orientation={booleen(c, 'vertical') ? 'vertical' : 'horizontal'} current={courante} items={etapes.map((e) => ({ title: e }))} />;
}

export function Progression({ c }: { c: Composant }) {
  const lie = useValeurDeBind(c);
  const maximum = nombre(c, 'max', 100) ?? 100;
  const valeur = lie.liee ? (typeof lie.brute === 'number' ? lie.brute : 0) : nombre(c, 'value', 0) ?? 0;
  const pourcent = maximum > 0 ? Math.round(Math.min(Math.max(valeur / maximum, 0), 1) * 100) : 0;
  const variante = texte(c, 'variant');
  const libelle = texte(c, 'label');
  return (
    <div className="df-progression">
      {libelle ? <div className="df-progression-libelle">{libelle}</div> : null}
      <Progress
        type={booleen(c, 'circle') ? 'circle' : 'line'}
        percent={pourcent}
        status={variante === 'danger' || variante === 'error' ? 'exception' : variante === 'success' ? 'success' : 'normal'}
        showInfo={booleen(c, 'show-value') || booleen(c, 'circle')}
        aria-label={libelle ?? 'Progression'}
      />
    </div>
  );
}

export function Menu({ c }: { c: Composant }) {
  const lienDe = useLien();
  const entrees = liste(c, 'items').map((e) => entree(e));
  return (
    <Dropdown
      trigger={['click']}
      placement={texte(c, 'align') === 'end' || texte(c, 'align') === 'right' ? 'bottomRight' : 'bottomLeft'}
      menu={{
        items: entrees.map((e, i) => {
          if (e.separateur) return { type: 'divider' as const, key: `s${i}` };
          if (e.groupe) return { type: 'group' as const, key: `g${i}`, label: e.libelle };
          const { interne, externe } = lienDe(e.lien);
          const libelle = interne ? <Link to={interne}>{e.libelle}</Link> : externe ? <a href={externe} target="_blank" rel="noopener noreferrer">{e.libelle}</a> : e.libelle;
          return { key: `e${i}`, label: libelle, icon: icone(e.icone, false), danger: e.danger };
        }),
      }}
    >
      <Button type={booleen(c, 'primary') ? 'primary' : booleen(c, 'ghost') ? 'text' : 'default'} icon={icone(texte(c, 'icon'), false)} aria-label={texte(c, 'label') ?? 'Plus d\'actions'}>
        {texte(c, 'label')}{texte(c, 'label') ? <DownOutlined /> : null}
      </Button>
    </Dropdown>
  );
}

/** Fil d'Ariane écrit dans l'écran : il prend la place de celui de la coquille ; sans place (écran étroit, fiche en panneau), il ne se dessine pas. */
export function FilDAriane({ c }: { c: Composant }) {
  const lienDe = useLien();
  const { panneau } = useEcran();
  const etroit = useMedia('(max-width: 991px)');
  const [place, setPlace] = useState<HTMLElement | null>(null);
  useEffect(() => setPlace(document.getElementById('df-entete-fil')), []);
  const entrees = liste(c, 'items').map((e) => entree(e));
  if (panneau || etroit) return null;
  const fil = (
    <Breadcrumb
      className="df-fil"
      items={entrees.map((e, i) => {
        const { interne } = lienDe(e.lien);
        return { key: i, title: interne && i < entrees.length - 1 ? <Link to={interne}>{e.libelle}</Link> : e.libelle };
      })}
    />
  );
  return place ? createPortal(fil, place) : fil;
}

const TAILLES_DE_PORTRAIT: Record<string, number> = { xs: 20, sm: 24, md: 32, lg: 40, xl: 56 };

/** Portrait : initiales du nom écrit dans l'écran, ou de la personne liée par bind. */
export function Portrait({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  const lie = useValeurDeBind(c);
  const nom = lie.liee ? (estVide(lie.brute) ? '' : texteDeValeur(meta, null, lie.brute, region)) : texte(c, 'name') ?? '';
  const taille = nombre(c, 'size') ?? TAILLES_DE_PORTRAIT[texte(c, 'size') ?? ''];
  const statut = texte(c, 'status');
  if (lie.liee && !nom) return null;
  const avatar = <Avatar size={taille} alt={nom}>{initiales(nom)}</Avatar>;
  return statut ? <Badge dot status={statut === 'online' || statut === 'success' ? 'success' : statut === 'busy' || statut === 'danger' ? 'error' : 'default'}>{avatar}</Badge> : avatar;
}

/** Zone réservée : le modèle annonce un contenu qui n'est pas encore décrit (graphique, carte…). */
export function ZoneReservee({ c }: { c: Composant }) {
  const rangs = nombre(c, 'lines');
  if (rangs) return <Skeleton className="df-zone-lignes" paragraph={{ rows: rangs }} title={false} active={false} />;
  const sorte = texte(c, 'kind') ?? 'image';
  const icones: Record<string, string> = { chart: 'chart', image: 'image', map: 'map', video: 'video', avatar: 'user' };
  return (
    <div className="df-zone" style={{ minHeight: nombre(c, 'height', sorte === 'avatar' ? 64 : 160) }} role="img" aria-label={texte(c, 'label') ?? 'Zone réservée'}>
      <span className="df-zone-icone">{icone(icones[sorte] ?? 'image')}</span>
      {texte(c, 'label') ? <span>{texte(c, 'label')}</span> : null}
    </div>
  );
}

export function Icone({ c }: { c: Composant }) {
  return <span className="df-icone" style={{ fontSize: nombre(c, 'size') }}>{icone(texte(c, 'name'))}</span>;
}

/** Notification dessinée dans la page. */
export function Message({ c }: { c: Composant }) {
  const titre = texte(c, 'title');
  const corps = c.contenu.length ? <Contenu noeuds={c.contenu} /> : null;
  // Un message flottant de la maquette (« Commande passée ») annonce un acte : sans condition, il serait toujours là, et faux.
  if (booleen(c, 'floating') && texte(c, 'when') === undefined) return null;
  return <Alert className="df-alerte" type={TYPES_D_ALERTE[texte(c, 'variant') ?? 'info'] ?? 'info'} showIcon title={titre ?? corps} description={titre ? corps : undefined} action={c.slots.actions?.length ? <Contenu noeuds={c.slots.actions} /> : undefined} />;
}

// ---------------------------------------------------------------- maquette pure

/** Le composant ne garde que son contenu (cadre d'appareil, annotation autour d'un bloc, squelette d'écran). */
export function ContenuSeul({ c }: { c: Composant }) {
  return <Contenu noeuds={c.contenu} bloc />;
}

/** Variantes d'un bloc : l'application affiche la variante active (à défaut la première). */
export function Variantes({ c }: { c: Composant }) {
  const variantes = c.contenu.filter((n): n is Composant => estComposant(n, 'state'));
  const active = variantes.find((v) => booleen(v, 'active')) ?? variantes[0];
  return active ? <Contenu noeuds={active.contenu} bloc /> : null;
}

/** Rien à l'écran : notes de spécification, barre d'outils du lecteur de maquettes, navigation de maquette. */
export function Rien(): null {
  return null;
}

/** Texte de contenu d'un composant, pour un libellé accessible. */
export const libelleDe = (c: Composant): string => texteDeContenu(c.contenu);
