// Composants de saisie, choisis d'après le type de l'attribut du modèle. Ils servent aux champs des
// écrans, aux lignes d'une composition, aux filtres d'un tableau et aux fenêtres de transition.
import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { App, Button, Checkbox, DatePicker, Input, InputNumber, Radio, Select, Space, Spin, Switch, TimePicker, Upload } from 'antd';
import { DeleteOutlined, PaperClipOutlined, UploadOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { estErreurApi } from '../api/client';
import type { Fichier, FichierRenduSeul, Lien, Membre, Reference } from '../api/types';
import { useApplication, useSocle } from '../contexte';
import { instantVersLocal, localVersInstant } from '../formats/dates';
import { decimalesDeDevise, formaterTaille, formaterTailleMaximale, lireTailleMaximale, symboleDeDevise } from '../formats/nombres';
import { saisieDe } from '../modele/champs';
import { cles, telecharger, useDiffere } from '../outils';

export interface ProprietesDeSaisie {
  membre: Membre;
  /** Entité qui porte le membre (contrôle des dépôts de fichier). */
  entite: Reference | null;
  valeur: unknown;
  onChange(valeur: unknown): void;
  id?: string;
  invalide?: boolean;
  /** Texte d'invite. */
  invite?: string;
  /** Nombre de lignes d'un texte long. */
  lignes?: number;
  /** Libellé accessible quand aucun libellé visible n'est relié au champ (cellule de tableau, filtre). */
  nomAccessible?: string;
  /** Saisie obligatoire : pas de bouton pour vider. */
  obligatoire?: boolean;
  /** Présentation demandée par l'écran (composant wf lié par bind) : boutons radio, case à cocher. */
  presentation?: 'radio' | 'radioEnLigne' | 'segmente' | 'case';
}

const estLien = (v: unknown): v is Lien => v !== null && typeof v === 'object' && typeof (v as Lien).id === 'string';

/** Arrondit à un nombre de décimales (sans arrondi si l'échelle n'est pas connue). */
export function arrondir(nombre: number, decimales: number | undefined): number {
  if (decimales === undefined) return nombre;
  const facteur = 10 ** decimales;
  return Math.round((nombre + Number.EPSILON) * facteur) / facteur;
}

export function Saisie(p: ProprietesDeSaisie) {
  const { membre, valeur, onChange, id, invalide, invite, nomAccessible } = p;
  const { meta } = useApplication();
  const { region } = useSocle();
  const etat = invalide ? 'error' as const : undefined;
  const communs = { id, status: etat, 'aria-label': nomAccessible };
  const texte = typeof valeur === 'string' ? valeur : valeur === null || valeur === undefined ? '' : String(valeur);
  const sorteDeSaisie = saisieDe(membre);
  // La valeur donnée au sélecteur de date garde son identité tant que la saisie ne change pas : un
  // nouveau dessin de la page pendant la frappe (réponse du serveur, compteur rafraîchi) ne l'efface pas.
  const moment = useMemo(() => {
    if (typeof valeur !== 'string' || valeur === '') return null;
    let lu: dayjs.Dayjs | null = null;
    if (sorteDeSaisie === 'date') lu = dayjs(valeur);
    else if (sorteDeSaisie === 'dateHeure') {
      // Le sélecteur manipule l'heure « du mur » dans le fuseau de l'application ; l'API reçoit un instant.
      const local = instantVersLocal(valeur, region.fuseau);
      lu = local ? dayjs(local) : null;
    } else if (sorteDeSaisie === 'heure') lu = dayjs(`2000-01-01T${valeur.length === 5 ? `${valeur}:00` : valeur}`);
    return lu?.isValid() ? lu : null;
  }, [valeur, sorteDeSaisie, region.fuseau]);

  switch (sorteDeSaisie) {
    case 'texteLong':
      return <Input.TextArea {...communs} value={texte} onChange={(e) => onChange(e.target.value)} placeholder={invite} maxLength={membre.maxLength} autoSize={{ minRows: p.lignes ?? 3, maxRows: 12 }} showCount={membre.maxLength !== undefined && membre.maxLength <= 2000} />;
    case 'email':
      return <Input {...communs} type="email" inputMode="email" autoComplete="off" value={texte} onChange={(e) => onChange(e.target.value)} placeholder={invite ?? 'nom@exemple.org'} maxLength={membre.maxLength} />;
    case 'telephone':
      return <Input {...communs} type="tel" inputMode="tel" autoComplete="off" value={texte} onChange={(e) => onChange(e.target.value)} placeholder={invite} maxLength={membre.maxLength} />;
    case 'url':
      return <Input {...communs} type="url" inputMode="url" autoComplete="off" value={texte} onChange={(e) => onChange(e.target.value)} placeholder={invite ?? 'https://'} maxLength={membre.maxLength} />;
    case 'entier':
    case 'decimal':
    case 'montant': {
      const sorte = sorteDeSaisie;
      const devise = membre.currency ?? region.devise;
      // Pas de bornes dans le composant : il ramènerait la saisie à la borne sans rien dire. Le serveur
      // valide et explique (« doit être au moins 1 »).
      const decimales = sorte === 'entier' ? 0 : membre.scale ?? (sorte === 'montant' ? decimalesDeDevise(devise) : undefined);
      // Les décimales sont un maximum, pas un affichage imposé : « 50 » et non « 50,000 », qu'un
      // lecteur pourrait prendre pour cinquante mille. La saisie est arrondie à l'échelle du modèle.
      return (
        <InputNumber
          {...communs}
          className="df-nombre"
          value={typeof valeur === 'number' ? valeur : null}
          onChange={(v) => onChange(typeof v === 'number' ? arrondir(v, decimales) : null)}
          precision={sorte === 'entier' ? 0 : undefined}
          decimalSeparator=","
          placeholder={invite}
          suffix={sorte === 'montant' && devise ? symboleDeDevise(devise, region.langue) : undefined}
          changeOnWheel={false}
        />
      );
    }
    case 'booleen':
      if (p.presentation === 'case') return <Checkbox id={id} aria-label={nomAccessible} checked={valeur === true} onChange={(e) => onChange(e.target.checked)} />;
      return <Switch id={id} aria-label={nomAccessible} checked={valeur === true} onChange={(v) => onChange(v)} checkedChildren="Oui" unCheckedChildren="Non" />;
    case 'date': {
      return <DatePicker {...communs} className="df-date" value={moment} onChange={(d) => onChange(d ? d.format('YYYY-MM-DD') : null)} format="DD/MM/YYYY" placeholder={invite ?? 'jj/mm/aaaa'} />;
    }
    case 'dateHeure': {
      return (
        <DatePicker
          {...communs}
          className="df-date"
          showTime={{ format: 'HH:mm', minuteStep: 5 }}
          needConfirm={false}
          value={moment}
          onChange={(d) => onChange(d ? localVersInstant(d.format('YYYY-MM-DDTHH:mm:00'), region.fuseau) : null)}
          format="DD/MM/YYYY HH:mm"
          placeholder={invite ?? 'jj/mm/aaaa hh:mm'}
        />
      );
    }
    case 'heure': {
      return <TimePicker {...communs} className="df-date" value={moment} onChange={(d) => onChange(d ? d.format('HH:mm') : null)} format="HH:mm" needConfirm={false} placeholder={invite ?? 'hh:mm'} />;
    }
    case 'enumeration': {
      const options = (membre.enum ? meta.enums[membre.enum]?.values : undefined)?.map((v) => ({ value: v.code, label: v.label })) ?? [];
      if (p.presentation === 'radio' || p.presentation === 'radioEnLigne' || p.presentation === 'segmente') {
        return <Radio.Group id={id} aria-label={nomAccessible} optionType={p.presentation === 'segmente' ? 'button' : 'default'} className={p.presentation === 'radio' ? 'df-radio-vertical' : p.presentation === 'segmente' ? 'df-segmente' : undefined} value={typeof valeur === 'string' ? valeur : undefined} onChange={(e) => onChange(e.target.value)} options={options} />;
      }
      return <Select {...communs} className="df-liste" value={typeof valeur === 'string' && valeur ? valeur : undefined} onChange={(v) => onChange(v ?? null)} options={options} allowClear={!p.obligatoire} placeholder={invite ?? 'Choisir…'} showSearch={options.length > 8 ? { optionFilterProp: 'label' } : false} />;
    }
    case 'lien':
      return <SelectLien {...communs} cible={membre.target ?? ''} valeur={estLien(valeur) ? valeur : null} onChange={onChange} invite={invite} videPermis={!p.obligatoire} />;
    case 'liens':
      return <SelectLien {...communs} multiple cible={membre.target ?? ''} valeur={Array.isArray(valeur) ? valeur.filter(estLien) : []} onChange={onChange} invite={invite} videPermis />;
    case 'fichier':
    case 'image':
      if (membre.renderOnly) {
        return <DepotRenduSeul membre={membre} entite={p.entite} valeur={presentationDeFichier(valeur)} onChange={onChange} id={id} invalide={invalide} nomAccessible={nomAccessible} />;
      }
      return <Depot membre={membre} entite={p.entite} valeur={estLien(valeur) ? (valeur as unknown as Fichier) : null} onChange={onChange} id={id} invalide={invalide} nomAccessible={nomAccessible} />;
    default:
      return <Input {...communs} value={texte} onChange={(e) => onChange(e.target.value)} placeholder={invite} maxLength={membre.maxLength} autoComplete="off" />;
  }
}

// ---------------------------------------------------------------- relation

interface ProprietesDeLien {
  cible: Reference;
  valeur: Lien | Lien[] | null;
  onChange(valeur: unknown): void;
  multiple?: boolean;
  id?: string;
  status?: 'error';
  invite?: string;
  videPermis?: boolean;
  'aria-label'?: string;
}

/** Liste à recherche distante sur l'entité cible (paramètre q de la liste). */
export function SelectLien({ cible, valeur, onChange, multiple, invite, videPermis, ...reste }: ProprietesDeLien) {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const [recherche, setRecherche] = useState('');
  const [ouvert, setOuvert] = useState(false);
  const q = useDiffere(recherche.trim(), 250);
  const definition = meta.entities[cible];
  const parametres = useMemo(() => ({ q, size: 30, fields: definition?.display && definition.members[definition.display] ? [definition.display] : undefined }), [definition, q]);
  const { data, isFetching, error } = useQuery({
    queryKey: cles.liste(cle, cible, parametres),
    queryFn: ({ signal }) => api.lister(cible, parametres, signal),
    enabled: ouvert && definition !== undefined,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  const options = (data?.items ?? []).map((x) => ({ value: x.id, label: x._display ?? x.id }));
  const versOption = (l: Lien) => ({ value: l.id, label: l._display || l.id });
  const versLien = (o: { value: string; label?: unknown }): Lien => ({ id: o.value, _display: typeof o.label === 'string' ? o.label : String(o.value) });
  const vide = isFetching ? <Spin size="small" /> : error ? 'La liste ne peut pas être lue' : q ? 'Aucun résultat' : 'Aucun élément';

  return (
    <Select
      {...reste}
      className="df-liste"
      mode={multiple ? 'multiple' : undefined}
      labelInValue
      showSearch={{ filterOption: false, onSearch: setRecherche }}
      value={Array.isArray(valeur) ? valeur.map(versOption) : valeur ? versOption(valeur) : undefined}
      onChange={(choix: unknown) => {
        if (Array.isArray(choix)) onChange((choix as { value: string; label?: unknown }[]).map(versLien));
        else onChange(choix ? versLien(choix as { value: string; label?: unknown }) : null);
        setRecherche('');
      }}
      onOpenChange={setOuvert}
      options={options}
      allowClear={videPermis}
      loading={isFetching}
      notFoundContent={vide}
      placeholder={invite ?? (definition ? `Rechercher ${definition.label.singular.toLowerCase()}…` : 'Choisir…')}
    />
  );
}

// ---------------------------------------------------------------- fichier

interface ProprietesDeDepot {
  membre: Membre;
  entite: Reference | null;
  valeur: Fichier | null;
  onChange(valeur: unknown): void;
  id?: string;
  invalide?: boolean;
  nomAccessible?: string;
}

/** Dépôt d'un fichier : il est envoyé tout de suite (POST /api/files), l'attribut reçoit l'objet rendu. */
function Depot({ membre, entite, valeur, onChange, id, invalide, nomAccessible }: ProprietesDeDepot) {
  const { api } = useSocle();
  const { message } = App.useApp();
  const [envoi, setEnvoi] = useState(false);
  const image = membre.type === 'image';
  const limite = lireTailleMaximale(membre.maxSize);
  const accepte = membre.accept?.length ? membre.accept.join(',') : image ? 'image/*' : undefined;

  const deposer = async (fichier: File) => {
    if (limite !== null && fichier.size > limite) {
      message.error(`Le fichier dépasse la taille admise (${formaterTailleMaximale(membre.maxSize)})`);
      return;
    }
    setEnvoi(true);
    try {
      onChange(await api.deposer(fichier, entite ? { entite, attribut: membre.name } : undefined));
    } catch (e) {
      message.error(estErreurApi(e) ? e.detail : "Le fichier n'a pas pu être envoyé");
    } finally {
      setEnvoi(false);
    }
  };

  const consignes = [
    membre.accept?.length ? membre.accept.map((t) => t.replace(/^.*\//, '').toUpperCase()).join(', ') : null,
    membre.maxSize ? `${formaterTailleMaximale(membre.maxSize)} au plus` : null,
  ].filter(Boolean).join(' · ');

  return (
    <div className={`df-depot${invalide ? ' df-depot-invalide' : ''}`}>
      {valeur ? <FichierDepose fichier={valeur} image={image} /> : null}
      <Space wrap>
        <Upload accept={accepte} showUploadList={false} maxCount={1} beforeUpload={(f) => { void deposer(f); return false; }} id={id}>
          <Button icon={<UploadOutlined aria-hidden />} loading={envoi} aria-label={nomAccessible ? `${valeur ? 'Remplacer' : 'Choisir'} : ${nomAccessible}` : undefined}>
            {valeur ? 'Remplacer' : image ? 'Choisir une image' : 'Choisir un fichier'}
          </Button>
        </Upload>
        {valeur ? <Button icon={<DeleteOutlined aria-hidden />} onClick={() => onChange(null)}>Retirer</Button> : null}
        {consignes ? <span className="df-discret">{consignes}</span> : null}
      </Space>
    </div>
  );
}

/** Nom, taille et type d'un fichier servi (avec ou sans identifiant), ou null. */
export function presentationDeFichier(v: unknown): FichierRenduSeul | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const { name, size, contentType } = v as Record<string, unknown>;
  return typeof name === 'string' ? { name, size: typeof size === 'number' ? size : 0, contentType: typeof contentType === 'string' ? contentType : '' } : null;
}

/**
 * Dépôt seul d'un spécimen de signature (décision 8 amendée, docs/conception-documents.md) : le fichier est envoyé
 * (POST /api/files) et l'attribut reçoit l'objet rendu, mais rien ne le montre, ni aperçu ni lien de téléchargement,
 * même entre le dépôt et l'enregistrement : seuls son nom et sa taille sont écrits. Pas de « Retirer » : on remplace.
 */
function DepotRenduSeul({ membre, entite, valeur, onChange, id, invalide, nomAccessible }: Omit<ProprietesDeDepot, 'valeur'> & { valeur: FichierRenduSeul | null }) {
  const { api, region } = useSocle();
  const { message } = App.useApp();
  const [envoi, setEnvoi] = useState(false);
  const limite = lireTailleMaximale(membre.maxSize);
  const accepte = membre.accept?.length ? membre.accept.join(',') : 'image/*';
  const deposer = async (fichier: File) => {
    if (limite !== null && fichier.size > limite) {
      message.error(`Le fichier dépasse la taille admise (${formaterTailleMaximale(membre.maxSize)})`);
      return;
    }
    setEnvoi(true);
    try {
      onChange(await api.deposer(fichier, entite ? { entite, attribut: membre.name } : undefined));
    } catch (e) {
      message.error(estErreurApi(e) ? e.detail : "Le fichier n'a pas pu être envoyé");
    } finally {
      setEnvoi(false);
    }
  };
  return (
    <div className={`df-depot df-depot-seul${invalide ? ' df-depot-invalide' : ''}`}>
      {valeur ? <FichierSansApercu fichier={valeur} langue={region.langue} /> : null}
      <Space wrap>
        <Upload accept={accepte} showUploadList={false} maxCount={1} beforeUpload={(f) => { void deposer(f); return false; }} id={id}>
          <Button icon={<UploadOutlined aria-hidden />} loading={envoi} aria-label={nomAccessible ? `${valeur ? 'Remplacer' : 'Déposer'} : ${nomAccessible}` : undefined}>
            {valeur ? 'Remplacer' : 'Déposer une image'}
          </Button>
        </Upload>
        <span className="df-discret">Jamais affichée : seul le rendu d'un document la lit</span>
      </Space>
    </div>
  );
}

/** Spécimen de signature : nom et taille seulement, sans aperçu ni téléchargement. */
export function FichierSansApercu({ fichier, langue }: { fichier: FichierRenduSeul; langue: string }) {
  return (
    <div className="df-fichier df-fichier-seul">
      <PaperClipOutlined aria-hidden />
      <span className="df-fichier-nom">{fichier.name}</span>
      {fichier.size ? <span className="df-discret">{formaterTaille(fichier.size, langue)}</span> : null}
    </div>
  );
}

/** Fichier déposé : aperçu d'une image, nom et taille, téléchargement (l'API exige l'en-tête d'authentification). */
export function FichierDepose({ fichier, image }: { fichier: Fichier; image: boolean }) {
  const { api, region } = useSocle();
  const { cle } = useApplication();
  const { message } = App.useApp();
  const apercu = useQuery({
    queryKey: cles.fichier(cle, fichier.id),
    queryFn: async ({ signal }) => URL.createObjectURL(await api.telecharger(fichier.id, signal)),
    enabled: image,
    staleTime: Infinity,
    retry: false,
  });
  const ouvrir = async () => {
    try {
      telecharger(await api.telecharger(fichier.id), fichier.name);
    } catch (e) {
      message.error(estErreurApi(e) ? e.detail : "Le fichier n'a pas pu être téléchargé");
    }
  };
  return (
    <div className="df-fichier">
      {image && apercu.data ? <img className="df-apercu" src={apercu.data} alt={`Aperçu de ${fichier.name}`} /> : null}
      <Button type="link" className="df-fichier-nom" icon={<PaperClipOutlined aria-hidden />} onClick={() => void ouvrir()}>
        {fichier.name}
      </Button>
      <span className="df-discret">{formaterTaille(fichier.size, region.langue)}</span>
    </div>
  );
}
