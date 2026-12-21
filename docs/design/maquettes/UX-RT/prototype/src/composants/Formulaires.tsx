// Formulaires : création et modification d'un enregistrement.
// - formulaire court (Center Peek, panneau, Split View) : les seuls champs qu'il faut pour commencer ;
// - formulaire long (pleine page) : tout l'écran « form » du modèle, lignes et pièces jointes comprises.
// La validation est celle du serveur, rejouée dans le navigateur pour répondre tout de suite ;
// une erreur que seul le serveur connaît (règle du modèle) se place sur le champ concerné de la même façon.
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Checkbox, DatePicker, Input, InputNumber, Progress, Radio, Select, Upload } from 'antd';
import { DeleteOutlined, ExpandOutlined, PaperClipOutlined, PlusOutlined, CloudUploadOutlined, ExclamationCircleOutlined, CheckOutlined, WarningOutlined, CloseOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { CATEGORIES, SITES } from '../modele';
import { AUJOURDHUI, FOURNISSEURS, type Persona } from '../donnees';
import * as f from '../format';

// ---------------------------------------------------------------- Saisie

export const SEUIL_JUSTIFICATION = 1000000;
const TAILLE_MAX_KO = 10000;
const CHAMPS = ['objet', 'categorie', 'site', 'dateBesoin', 'urgente', 'fournisseur', 'justification', 'lignes', 'pieces'];

export function valeursDe(r: any) {
  return {
    objet: r.objet, categorie: r.categorie, site: r.site, dateBesoin: r.dateBesoin, urgente: r.urgente, fournisseur: r.fournisseur,
    justification: r.justification, lignes: r.lignes.map((l: any, i: number) => ({ ...l, _cle: i + 1 })), pieces: r.pieces.map((p: any) => ({ ...p, uid: p.nom, etat: 'fait', envoye: p.taille })),
  };
}
export const SITE_DE: Record<string, string> = { fatou: 'Abidjan', moussa: 'Dakar', oumar: 'Dakar' };
export function saisieVide(moi: Persona) {
  return { objet: '', categorie: undefined, site: SITE_DE[moi.cle], dateBesoin: undefined, urgente: false, fournisseur: undefined, justification: '', lignes: [], pieces: [] };
}
// Une saisie garde ses valeurs de départ : la garde de sortie ne se déclenche que si quelque chose a changé.
export const commencer = (v: Record<string, any>, nouveau = false) => ({ ...v, _nouveau: nouveau, _initial: structuredClone(v) });
const cmp = (v: any) => JSON.stringify(v ?? null);
export const modifie = (s: any, cle: string) => cmp(s[cle]) !== cmp(s._initial?.[cle]);
export const sale = (s: any) => !!s && CHAMPS.some((c) => modifie(s, c));
export const total = (s: any) => (s.lignes ?? []).reduce((t: number, l: any) => t + (l.quantite || 0) * (l.prixUnitaire || 0), 0);

export type Erreurs = Record<string, string>;
// pourSoumettre : la soumission demande plus qu'un brouillon (date, lignes, justification selon le montant).
export function valider(s: any, pourSoumettre: boolean, champs = CHAMPS): Erreurs {
  const e: Erreurs = {};
  const dans = (c: string) => champs.includes(c);
  if (dans('objet') && !s.objet?.trim()) e.objet = 'Indiquez l’objet de la demande.';
  if (dans('categorie') && !s.categorie) e.categorie = 'Choisissez une catégorie.';
  if (dans('site') && !s.site) e.site = 'Choisissez le site.';
  if (dans('dateBesoin')) {
    if (s.dateBesoin && !dayjs(s.dateBesoin).isAfter(AUJOURDHUI, 'day')) e.dateBesoin = `La date du besoin doit être postérieure au ${f.date(AUJOURDHUI)}.`;
    else if (pourSoumettre && !s.dateBesoin) e.dateBesoin = 'Indiquez la date du besoin.';
  }
  if (dans('lignes')) {
    (s.lignes ?? []).forEach((l: any, i: number) => {
      if (!l.designation?.trim()) e[`ligne-${i}-designation`] = `Ligne ${i + 1} : indiquez la désignation.`;
      if (!(l.quantite >= 1)) e[`ligne-${i}-quantite`] = `Ligne ${i + 1} : la quantité doit être d’au moins 1.`;
      if (!(l.prixUnitaire > 0)) e[`ligne-${i}-prixUnitaire`] = `Ligne ${i + 1} : indiquez le prix unitaire.`;
    });
    if (pourSoumettre && !(s.lignes ?? []).length) e.lignes = 'Ajoutez au moins une ligne.';
  }
  if (dans('justification') && pourSoumettre && total(s) > SEUIL_JUSTIFICATION && !s.justification?.trim()) e.justification = `Justifiez la demande : son montant dépasse ${f.montant(SEUIL_JUSTIFICATION)}.`;
  if (dans('pieces') && (s.pieces ?? []).some((p: any) => p.etat === 'envoi')) e.pieces = 'Attendez la fin de l’envoi des pièces jointes.';
  return e;
}
const LIBELLES: Record<string, string> = { objet: 'Objet', categorie: 'Catégorie', site: 'Site', dateBesoin: 'Date du besoin', urgente: 'Urgente', fournisseur: 'Fournisseur pressenti', justification: 'Justification', lignes: 'Lignes', pieces: 'Pièces jointes' };

// ---------------------------------------------------------------- Petits éléments

type Niveau = 'obligatoire' | 'soumettre' | 'facultatif';
function Libelle({ pour, texte, niveau }: { pour: string; texte: string; niveau: Niveau }) {
  return (
    <label className="df-champ-libelle" htmlFor={`champ-${pour}`}>
      {texte}
      {niveau === 'obligatoire' && <span className="df-requis" aria-label="obligatoire"> *</span>}
      {niveau === 'soumettre' && <span className="df-discret df-niveau"> · requis pour soumettre</span>}
      {niveau === 'facultatif' && <span className="df-discret df-niveau"> · facultatif</span>}
    </label>
  );
}
function Erreur({ id, texte }: { id: string; texte?: string }) {
  return texte ? <div className="df-erreur-champ" id={`erreur-${id}`}><ExclamationCircleOutlined aria-hidden /> {texte}</div> : null;
}
const aria = (cle: string, err?: string) => ({ id: `champ-${cle}`, 'aria-invalid': !!err || undefined, 'aria-describedby': err ? `erreur-${cle}` : undefined, status: err ? ('error' as const) : undefined });

export function allerAuChamp(cle: string) {
  const el = document.getElementById(`champ-${cle}`) as HTMLElement | null;
  if (!el) return;
  el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  el.focus({ preventScroll: true });
}

// Résumé des erreurs en tête : annoncé aux lecteurs d'écran, chaque ligne mène au champ.
function Resume({ erreurs, titre }: { erreurs: Erreurs; titre: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const cles = Object.keys(erreurs);
  useEffect(() => { ref.current?.focus(); }, []);   // focus à chaque tentative (le composant est remonté), jamais pendant la saisie
  if (!cles.length) return null;
  return (
    <div ref={ref} tabIndex={-1} className="df-resume-erreurs" role="alert">
      <Alert type="error" showIcon title={<b>{titre}</b>} description={
        <ul>{cles.map((c) => <li key={c}><a href={`#champ-${c}`} onClick={(e) => { e.preventDefault(); allerAuChamp(c.startsWith('ligne-') ? c : c); }}>{erreurs[c]}</a></li>)}</ul>
      } />
    </div>
  );
}

// ---------------------------------------------------------------- Champs

interface ChampProps { cle: string; s: any; maj: (cle: string, v: any) => void; err?: string; toucher: (cle: string) => void; niveau: Niveau }
function Champ({ cle, s, maj, err, toucher, niveau }: ChampProps) {
  const commun = { ...aria(cle, err), onBlur: () => toucher(cle) };
  let controle: any;
  switch (cle) {
    case 'objet': controle = <Input {...commun} value={s.objet} maxLength={120} placeholder="Ex. : Ordinateurs portables pour le service courrier" onChange={(e) => maj('objet', e.target.value)} />; break;
    case 'categorie': controle = <Select {...commun} style={{ width: '100%' }} value={s.categorie} placeholder="Choisir" options={CATEGORIES.map((c) => ({ value: c, label: c }))} onChange={(v) => maj('categorie', v)} showSearch={{ optionFilterProp: 'label' }} />; break;
    case 'site': controle = <Select {...commun} style={{ width: '100%' }} value={s.site} placeholder="Choisir" options={SITES.map((c) => ({ value: c, label: c }))} onChange={(v) => maj('site', v)} showSearch={{ optionFilterProp: 'label' }} />; break;
    case 'dateBesoin': controle = <DatePicker {...commun} format="DD/MM/YYYY" placeholder="jj/mm/aaaa" style={{ width: '100%' }} value={s.dateBesoin ? dayjs(s.dateBesoin) : null} disabledDate={(d) => !d.isAfter(dayjs(AUJOURDHUI), 'day')} onChange={(v) => maj('dateBesoin', v ? v.toDate() : undefined)} />; break;
    case 'urgente': controle = <Checkbox id="champ-urgente" checked={!!s.urgente} onChange={(e) => maj('urgente', e.target.checked)}>Demande urgente <span className="df-discret">· traitée en priorité par les valideurs</span></Checkbox>; break;
    case 'fournisseur': {
      const actifs = FOURNISSEURS.filter((x) => x.actif);
      const groupe = (memes: boolean) => actifs.filter((x) => (x.categorie === s.categorie) === memes).map((x) => ({ value: x.raisonSociale, label: x.raisonSociale, ville: x.ville }));
      controle = <Select {...commun} style={{ width: '100%' }} allowClear value={s.fournisseur} placeholder="Rechercher un fournisseur" showSearch={{ optionFilterProp: 'label' }} onChange={(v) => maj('fournisseur', v)}
        options={(s.categorie ? [{ label: `Catégorie « ${s.categorie} »`, options: groupe(true) }, { label: 'Autres fournisseurs actifs', options: groupe(false) }] : groupe(false).concat(groupe(true))) as any}
        optionRender={(o: any) => <span className="df-option-relation">{o.data.label}<span className="df-discret">{o.data.ville}</span></span>} />;
      break;
    }
    case 'justification': {
      const t = total(s);
      controle = <><Input.TextArea {...commun} autoSize={{ minRows: 3, maxRows: 8 }} value={s.justification} onChange={(e) => maj('justification', e.target.value)} />
        <div className="df-aide">Obligatoire au-delà de {f.montant(SEUIL_JUSTIFICATION)}{t ? ` ; total actuel : ${f.montant(t)}` : ''}.</div></>;
      break;
    }
  }
  return (
    <div className={`df-champ df-champ-${cle}`}>
      {cle !== 'urgente' && <Libelle pour={cle} texte={LIBELLES[cle]} niveau={niveau} />}
      {controle}
      <Erreur id={cle} texte={err} />
    </div>
  );
}

// Lignes : composition éditable, montant calculé, total.
function EditeurLignes({ s, setSaisie, erreurs, toucher, compact = false }: { s: any; setSaisie: any; erreurs: Erreurs; toucher: (c: string) => void; compact?: boolean }) {
  const lignes = s.lignes ?? [];
  const majLigne = (i: number, cle: string, v: any) => setSaisie((x: any) => x && ({ ...x, lignes: x.lignes.map((l: any, j: number) => (j === i ? { ...l, [cle]: v } : l)) }));
  const ajouter = () => {
    const cle = Math.max(0, ...lignes.map((l: any) => l._cle)) + 1;
    setSaisie((x: any) => x && ({ ...x, lignes: [...x.lignes, { _cle: cle, designation: '', quantite: 1, prixUnitaire: undefined }] }));
    setTimeout(() => { const el = document.getElementById(`champ-ligne-${lignes.length}-designation`); el?.focus(); el?.scrollIntoView({ block: 'nearest' }); }, 30);
  };
  const retirer = (i: number) => setSaisie((x: any) => x && ({ ...x, lignes: x.lignes.filter((_: any, j: number) => j !== i) }));
  const nombre = { formatter: (v: any) => (v === undefined || v === null || v === '' ? '' : f.nombre(Number(v))), parser: (v: any) => (v ? Number(String(v).replace(/[^\d]/g, '')) : undefined) as any };
  if (compact) return (
    // Panneau étroit : une carte par ligne (désignation, puis quantité, prix et montant), même saisie qu'en pleine page.
    <div className="df-bloc df-lignes-compactes">
      {lignes.map((l: any, i: number) => {
        const e = (c: string) => erreurs[`ligne-${i}-${c}`];
        const errs = ['designation', 'quantite', 'prixUnitaire'].map(e).filter(Boolean);
        return (
          <fieldset key={l._cle} className={'df-ligne-carte' + (errs.length ? ' df-ligne-en-erreur' : '')}>
            <legend className="df-visuel-cache">Ligne {i + 1}</legend>
            <div className="df-ligne-carte-haut">
              <span className="df-ligne-num" aria-hidden>{i + 1}</span>
              <Input {...aria(`ligne-${i}-designation`, e('designation'))} aria-label={`Désignation, ligne ${i + 1}`} placeholder="Désignation" value={l.designation} onBlur={() => toucher(`ligne-${i}-designation`)} onChange={(ev) => majLigne(i, 'designation', ev.target.value)} />
              <Button type="text" size="small" icon={<DeleteOutlined />} aria-label={`Retirer la ligne ${i + 1}`} onClick={() => retirer(i)} />
            </div>
            <div className="df-ligne-carte-bas">
              <label>Quantité<InputNumber {...aria(`ligne-${i}-quantite`, e('quantite'))} aria-label={`Quantité, ligne ${i + 1}`} min={0} value={l.quantite} {...nombre} onBlur={() => toucher(`ligne-${i}-quantite`)} onChange={(v) => majLigne(i, 'quantite', v)} /></label>
              <label>Prix unitaire (FCFA)<InputNumber {...aria(`ligne-${i}-prixUnitaire`, e('prixUnitaire'))} aria-label={`Prix unitaire, ligne ${i + 1}`} min={0} value={l.prixUnitaire} {...nombre} onBlur={() => toucher(`ligne-${i}-prixUnitaire`)} onChange={(v) => majLigne(i, 'prixUnitaire', v)} /></label>
              <span className="df-ligne-montant"><span className="df-discret">Montant</span><span className="df-nombre">{l.quantite && l.prixUnitaire ? f.montant(l.quantite * l.prixUnitaire) : '—'}</span></span>
            </div>
            {errs.map((t) => <div key={t} className="df-erreur-champ"><ExclamationCircleOutlined aria-hidden /> {t}</div>)}
          </fieldset>
        );
      })}
      {!lignes.length && <div className="df-discret df-lignes-vide">Aucune ligne pour l’instant.</div>}
      <div className="df-lignes-pied">
        <Button id="champ-lignes" className="df-ajouter-ligne" icon={<PlusOutlined />} onClick={ajouter}>Ajouter une ligne</Button>
        <span>Total <strong className="df-nombre" aria-live="polite">{f.montant(total(s))}</strong></span>
      </div>
      <Erreur id="lignes" texte={erreurs.lignes} />
    </div>
  );
  return (
    <div className="df-bloc">
      <table className="df-table-lignes df-table-saisie">
        <thead><tr><th>Désignation</th><th className="df-d" style={{ width: 96 }}>Quantité</th><th className="df-d" style={{ width: 168 }}>Prix unitaire (FCFA)</th><th className="df-d" style={{ width: 150 }}>Montant</th><th style={{ width: 40 }}><span className="df-visuel-cache">Retirer</span></th></tr></thead>
        <tbody>
          {lignes.map((l: any, i: number) => {
            const e = (c: string) => erreurs[`ligne-${i}-${c}`];
            const errs = ['designation', 'quantite', 'prixUnitaire'].map(e).filter(Boolean);
            return [
              <tr key={l._cle} className={errs.length ? 'df-ligne-en-erreur' : undefined}>
                <td><Input {...aria(`ligne-${i}-designation`, e('designation'))} aria-label={`Désignation, ligne ${i + 1}`} value={l.designation} onBlur={() => toucher(`ligne-${i}-designation`)} onChange={(ev) => majLigne(i, 'designation', ev.target.value)} /></td>
                <td><InputNumber {...aria(`ligne-${i}-quantite`, e('quantite'))} aria-label={`Quantité, ligne ${i + 1}`} min={0} style={{ width: '100%' }} value={l.quantite} {...nombre} onBlur={() => toucher(`ligne-${i}-quantite`)} onChange={(v) => majLigne(i, 'quantite', v)} /></td>
                <td><InputNumber {...aria(`ligne-${i}-prixUnitaire`, e('prixUnitaire'))} aria-label={`Prix unitaire, ligne ${i + 1}`} min={0} style={{ width: '100%' }} value={l.prixUnitaire} {...nombre} onBlur={() => toucher(`ligne-${i}-prixUnitaire`)} onChange={(v) => majLigne(i, 'prixUnitaire', v)} /></td>
                <td className="df-d df-nombre">{l.quantite && l.prixUnitaire ? f.montant(l.quantite * l.prixUnitaire) : <span className="df-vide">—</span>}</td>
                <td><Button type="text" size="small" icon={<DeleteOutlined />} aria-label={`Retirer la ligne ${i + 1}`} onClick={() => retirer(i)} /></td>
              </tr>,
              errs.length ? <tr key={l._cle + '-e'} className="df-ligne-erreurs"><td colSpan={5}>{errs.map((t) => <div key={t} className="df-erreur-champ"><ExclamationCircleOutlined aria-hidden /> {t}</div>)}</td></tr> : null,
            ];
          })}
          {!lignes.length && <tr><td colSpan={5} className="df-discret df-lignes-vide">Aucune ligne pour l’instant.</td></tr>}
        </tbody>
        <tfoot><tr><td colSpan={3}>Total</td><td className="df-d df-nombre" aria-live="polite">{f.montant(total(s))}</td><td /></tr></tfoot>
      </table>
      <Button id="champ-lignes" className="df-ajouter-ligne" icon={<PlusOutlined />} onClick={ajouter}>Ajouter une ligne</Button>
      <Erreur id="lignes" texte={erreurs.lignes} />
    </div>
  );
}

// Pièces jointes : progression réelle en octets, envoi annulable, refus explicite (taille, type).
const envois = new Map<string, any>();
const TYPES = ['pdf', 'jpg', 'jpeg', 'png', 'xlsx', 'xls', 'docx', 'doc', 'csv', 'odt', 'ods'];
function PiecesJointes({ s, setSaisie, err }: { s: any; setSaisie: any; err?: string }) {
  const pieces = s.pieces ?? [];
  const majPiece = (uid: string, m: (p: any) => any) => setSaisie((x: any) => x && ({ ...x, pieces: x.pieces.map((p: any) => (p.uid === uid ? m(p) : p)) }));
  const retirer = (uid: string) => { clearInterval(envois.get(uid)); envois.delete(uid); setSaisie((x: any) => x && ({ ...x, pieces: x.pieces.filter((p: any) => p.uid !== uid) })); };
  const recevoir = (fichier: File) => {
    const uid = `${fichier.name}-${Date.now()}`;
    const taille = Math.max(1, Math.round(fichier.size / 1000));
    const ext = fichier.name.split('.').pop()?.toLowerCase() ?? '';
    const refus = !TYPES.includes(ext) ? 'Type de fichier non accepté : PDF, image, tableur ou document seulement.' : taille > TAILLE_MAX_KO ? `Fichier trop lourd : ${f.taille(taille)}, la limite est de ${f.taille(TAILLE_MAX_KO)}.` : undefined;
    setSaisie((x: any) => x && ({ ...x, pieces: [...x.pieces, { uid, nom: fichier.name, taille, envoye: 0, etat: refus ? 'erreur' : 'envoi', erreur: refus }] }));
    if (refus) return false;
    // Envoi simulé : environ 150 Ko par quart de seconde, la barre suit les octets reçus par le serveur.
    const t = setInterval(() => {
      majPiece(uid, (p) => { const envoye = Math.min(p.taille, p.envoye + 150); if (envoye >= p.taille) { clearInterval(t); envois.delete(uid); } return { ...p, envoye, etat: envoye >= p.taille ? 'fait' : 'envoi' }; });
    }, 250);
    envois.set(uid, t);
    return false;
  };
  return (
    <div className="df-bloc">
      <Upload.Dragger multiple showUploadList={false} beforeUpload={(fi) => recevoir(fi as any)} className="df-depot" id="champ-pieces">
        <p className="df-depot-texte"><CloudUploadOutlined aria-hidden /> Déposez des fichiers ici ou <span className="df-lien">parcourez</span></p>
        <p className="df-discret">PDF, image, tableur ou document · {f.taille(TAILLE_MAX_KO)} au plus par fichier</p>
      </Upload.Dragger>
      {pieces.length > 0 && (
        <ul className="df-pieces df-pieces-saisie" aria-live="polite">
          {pieces.map((p: any) => (
            <li key={p.uid} className={p.etat === 'erreur' ? 'df-piece-erreur' : undefined}>
              {p.etat === 'erreur' ? <WarningOutlined aria-hidden className="df-texte-erreur" /> : p.etat === 'fait' ? <CheckOutlined aria-hidden className="df-texte-succes" /> : <PaperClipOutlined aria-hidden />}
              <div className="df-piece-corps">
                <span className="df-piece-nom">{p.nom}</span>
                {p.etat === 'envoi' && <div className="df-piece-progres"><Progress percent={Math.round((100 * p.envoye) / p.taille)} size="small" showInfo={false} aria-label={`Envoi de ${p.nom}`} /><span className="df-discret df-nombre">{f.taille(p.envoye)} sur {f.taille(p.taille)}</span></div>}
                {p.etat === 'erreur' && <div className="df-erreur-champ">{p.erreur}</div>}
              </div>
              {p.etat === 'fait' && <span className="df-discret">{f.taille(p.taille)}</span>}
              {p.etat === 'envoi'
                ? <Button size="small" onClick={() => retirer(p.uid)}>Annuler l’envoi</Button>
                : <Button type="text" size="small" icon={<CloseOutlined />} aria-label={`Retirer ${p.nom}`} onClick={() => retirer(p.uid)} />}
            </li>
          ))}
        </ul>
      )}
      <Erreur id="pieces" texte={err} />
    </div>
  );
}

// ---------------------------------------------------------------- Conflit

export interface Conflit { qui: string; quand: Date; valeurs: Record<string, any>; repris: string[] }   // qui : « Vous l’avez enregistrée depuis l’application mobile »
const rendu = (cle: string, v: any) => (v === undefined || v === null || v === '' ? <span className="df-vide">Non renseigné</span> : cle === 'dateBesoin' ? f.date(v) : cle === 'lignes' ? `${f.pluriel(v.length, ['ligne', 'lignes'])}, ${f.montant(v.reduce((t: number, l: any) => t + l.quantite * l.prixUnitaire, 0))}` : typeof v === 'boolean' ? (v ? 'Oui' : 'Non') : String(v));

// Le serveur a refusé l'enregistrement (409) : rien n'est perdu, on choisit champ par champ.
export function ConflictNotice({ s, conflit, resoudre, abandonner, enCours }: { s: any; conflit: Conflit; resoudre: (choix: Record<string, 'moi' | 'eux'>) => void; abandonner: () => void; enCours?: string }) {
  const divergents = Object.keys(conflit.valeurs).filter((c) => !conflit.repris.includes(c));
  const [choix, setChoix] = useState<Record<string, 'moi' | 'eux'>>(() => Object.fromEntries(divergents.map((c) => [c, 'moi'])));
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  return (
    <div className="df-conflit" role="alert" tabIndex={-1} ref={ref}>
      <div className="df-conflit-titre"><WarningOutlined aria-hidden /> Cette demande a changé pendant votre saisie</div>
      <p>{conflit.qui} le {f.dateLongue(conflit.quand)}. Vos modifications <b>n’ont pas été enregistrées</b> ; elles sont toujours là.
        {conflit.repris.length > 0 && <> {conflit.repris.map((c) => `« ${LIBELLES[c]} »`).join(', ')}, modifié{conflit.repris.length > 1 ? 's' : ''} seulement de leur côté, {conflit.repris.length > 1 ? 'ont été repris' : 'a été repris'} dans votre saisie.</>}
      </p>
      {divergents.length > 0 && (
        <table className="df-table-conflit">
          <caption className="df-visuel-cache">Champs modifiés des deux côtés</caption>
          <thead><tr><th>Champ</th><th>Votre saisie</th><th>Version enregistrée</th></tr></thead>
          <tbody>
            {divergents.map((c) => (
              <tr key={c}>
                <th scope="row">{LIBELLES[c]}</th>
                <td><Radio checked={choix[c] === 'moi'} onChange={() => setChoix({ ...choix, [c]: 'moi' })} name={`conflit-${c}`}>{rendu(c, s[c])}</Radio></td>
                <td><Radio checked={choix[c] === 'eux'} onChange={() => setChoix({ ...choix, [c]: 'eux' })} name={`conflit-${c}`}>{rendu(c, conflit.valeurs[c])}</Radio></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="df-conflit-actions">
        <Button type="primary" loading={enCours === 'enregistrer'} onClick={() => resoudre(choix)}>{divergents.length ? 'Enregistrer avec ces choix' : 'Enregistrer'}</Button>
        <Button onClick={abandonner}>Abandonner ma saisie</Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Formulaire court

interface CourtProps {
  mode: 'creation' | 'modification';
  s: any; setSaisie: any;
  enCours?: string;
  valider: () => void;           // Créer le brouillon ou Enregistrer
  annuler: () => void;
  pleinePage: () => void;        // poursuivre la même saisie en pleine page
  conflit?: Conflit; resoudre?: any; abandonner?: () => void;
}
export function FormulaireCourt({ mode, s, setSaisie, enCours, valider: envoyer, annuler, pleinePage, conflit, resoudre, abandonner }: CourtProps) {
  const champs = mode === 'creation' ? ['objet', 'categorie', 'site', 'dateBesoin', 'urgente'] : ['objet', 'dateBesoin', 'lignes', 'justification'];
  const [tente, setTente] = useState(0);
  const [touches, setTouches] = useState<Set<string>>(new Set());
  const erreurs = valider(s, false, champs);
  const vues = Object.fromEntries(Object.entries(erreurs).filter(([c]) => tente || touches.has(c)));
  const maj = (cle: string, v: any) => setSaisie((x: any) => x && ({ ...x, [cle]: v }));
  const toucher = (c: string) => setTouches((t) => new Set(t).add(c));
  const soumettre = () => { if (Object.keys(erreurs).length) { setTente((n) => n + 1); allerAuChamp(Object.keys(erreurs)[0]); return; } envoyer(); };
  return (
    <form className="df-form df-form-court" noValidate onSubmit={(e) => { e.preventDefault(); soumettre(); }}>
      {conflit && <ConflictNotice s={s} conflit={conflit} resoudre={resoudre} abandonner={abandonner!} enCours={enCours} />}
      {champs.map((c) => c === 'lignes' ? (
        <div key={c} className="df-champ">
          <div className="df-champ-libelle" id="lib-lignes">Lignes <span className="df-discret">· {f.pluriel((s.lignes ?? []).length, ['ligne', 'lignes'])}</span></div>
          <EditeurLignes compact s={s} setSaisie={setSaisie} erreurs={vues} toucher={toucher} />
        </div>
      ) : <Champ key={c} cle={c} s={s} maj={maj} err={vues[c]} toucher={toucher} niveau={c === 'objet' || (mode === 'creation' && (c === 'categorie' || c === 'site')) ? 'obligatoire' : c === 'dateBesoin' ? 'soumettre' : 'facultatif'} />)}
      <div className="df-aide df-aide-suite">
        {mode === 'creation' ? 'Vous ajouterez les lignes et les pièces jointes une fois le brouillon créé, ou ' : 'Fournisseur et pièces jointes : '}
        <a href="#" onClick={(e) => { e.preventDefault(); pleinePage(); }}><ExpandOutlined aria-hidden /> {mode === 'creation' ? 'continuez en pleine page' : 'continuer en pleine page'}</a>{mode === 'creation' ? ' sans rien perdre.' : ', votre saisie vous suit.'}
      </div>
      <div className="df-form-pied">
        <span className="df-discret">{conflit ? 'Choisissez ci-dessus quoi garder.' : sale(s) ? 'Modifications non enregistrées' : mode === 'creation' ? 'Rien n’est enregistré pour l’instant.' : 'Aucune modification'}</span>
        <Button onClick={annuler}>Annuler</Button>
        <Button type="primary" htmlType="submit" disabled={!!conflit || (mode === 'modification' && !sale(s))} loading={enCours === 'enregistrer' && !conflit}>{mode === 'creation' ? 'Créer le brouillon' : 'Enregistrer'}</Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- Formulaire long

interface LongProps {
  mode: 'creation' | 'modification';
  s: any; setSaisie: any;
  enCours?: string;
  enregistrer: (soumettre: boolean) => void;
  annuler: () => void;
  erreursServeur?: Erreurs; effacerServeur?: () => void;
  conflit?: Conflit; resoudre?: any; abandonner?: () => void;
}
export function FormulaireLong({ mode, s, setSaisie, enCours, enregistrer, annuler, erreursServeur = {}, effacerServeur, conflit, resoudre, abandonner }: LongProps) {
  const [tente, setTente] = useState<null | 'brouillon' | 'soumettre'>(null);
  const [essai, setEssai] = useState(0);
  const [touches, setTouches] = useState<Set<string>>(new Set());
  const erreurs = valider(s, tente === 'soumettre');
  const vues: Erreurs = { ...Object.fromEntries(Object.entries(erreurs).filter(([c]) => tente || touches.has(c))), ...erreursServeur };
  const maj = (cle: string, v: any) => { effacerServeur?.(); setSaisie((x: any) => x && ({ ...x, [cle]: v })); };
  const setLignes = (fn: any) => { effacerServeur?.(); setSaisie(fn); };
  const toucher = (c: string) => setTouches((t) => new Set(t).add(c));
  const lancer = (soumettre: boolean) => {
    const e = valider(s, soumettre);
    setTente(soumettre ? 'soumettre' : 'brouillon');
    if (Object.keys(e).length) { setEssai((n) => n + 1); return; }
    enregistrer(soumettre);
  };
  const nbErreurs = Object.keys(vues).length;
  const titreResume = Object.keys(erreursServeur).length ? 'Le serveur a refusé la soumission' : `${f.pluriel(nbErreurs, ['point', 'points'])} à corriger avant ${tente === 'soumettre' ? 'de soumettre' : 'd’enregistrer'}`;
  const niveau = (c: string): Niveau => (['objet', 'categorie', 'site'].includes(c) ? 'obligatoire' : c === 'dateBesoin' ? 'soumettre' : 'facultatif');
  return (
    <form className="df-form df-form-long" noValidate onSubmit={(e) => { e.preventDefault(); lancer(mode === 'creation'); }}>
      {(essai > 0 || Object.keys(erreursServeur).length > 0) && nbErreurs > 0 && <Resume key={essai + (Object.keys(erreursServeur).length ? 's' : '')} erreurs={vues} titre={titreResume} />}
      {conflit && <ConflictNotice s={s} conflit={conflit} resoudre={resoudre} abandonner={abandonner!} enCours={enCours} />}
      <section className="df-form-section" aria-labelledby="sec-besoin">
        <h3 className="df-h3" id="sec-besoin">Besoin</h3>
        <div className="df-grille-champs">
          {['objet', 'categorie', 'site', 'dateBesoin', 'fournisseur', 'urgente'].map((c) => <Champ key={c} cle={c} s={s} maj={maj} err={vues[c]} toucher={toucher} niveau={niveau(c)} />)}
        </div>
      </section>
      <section className="df-form-section" aria-labelledby="sec-lignes">
        <h3 className="df-h3" id="sec-lignes">Lignes <span className="df-compte-vue">{s.lignes.length}</span><span className="df-discret df-niveau"> · au moins une pour soumettre</span></h3>
        <EditeurLignes s={s} setSaisie={setLignes} erreurs={vues} toucher={toucher} />
      </section>
      <section className="df-form-section" aria-labelledby="sec-justification">
        <h3 className="df-h3" id="sec-justification">Justification</h3>
        <Champ cle="justification" s={s} maj={maj} err={vues.justification} toucher={toucher} niveau={total(s) > SEUIL_JUSTIFICATION ? 'soumettre' : 'facultatif'} />
      </section>
      <section className="df-form-section" aria-labelledby="sec-pieces">
        <h3 className="df-h3" id="sec-pieces">Pièces jointes <span className="df-compte-vue">{s.pieces.filter((p: any) => p.etat !== 'erreur').length}</span></h3>
        <PiecesJointes s={s} setSaisie={setSaisie} err={vues.pieces} />
      </section>
      <div className="df-form-pied df-form-pied-long">
        <span className="df-discret">{nbErreurs && tente ? <span className="df-texte-erreur"><ExclamationCircleOutlined aria-hidden /> {f.pluriel(nbErreurs, ['point', 'points'])} à corriger</span> : conflit ? 'Choisissez ci-dessus quoi garder.' : sale(s) ? 'Modifications non enregistrées' : mode === 'creation' ? 'Rien n’est enregistré pour l’instant.' : 'Aucune modification'}</span>
        <Button onClick={annuler} disabled={!!enCours}>Annuler</Button>
        {mode === 'creation' ? (
          <>
            <Button onClick={() => lancer(false)} loading={enCours === 'brouillon'} disabled={!!enCours && enCours !== 'brouillon'}>Enregistrer le brouillon</Button>
            <Button type="primary" htmlType="submit" loading={enCours === 'soumettre'} disabled={!!enCours && enCours !== 'soumettre'}>Soumettre</Button>
          </>
        ) : (
          <Button type="primary" htmlType="submit" onClick={(e) => { e.preventDefault(); lancer(false); }} disabled={!!conflit || !sale(s)} loading={enCours === 'enregistrer' && !conflit}>Enregistrer</Button>
        )}
      </div>
    </form>
  );
}
