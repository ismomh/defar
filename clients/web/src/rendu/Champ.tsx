// Composant « field » : un champ relié à un attribut du domaine par bind. Le modèle décide du
// composant de saisie, du libellé, de l'aide, du caractère obligatoire et de la lecture seule.
import { useId, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Form, Table, Tag } from 'antd';
import { CheckCircleOutlined, ClockCircleOutlined, CloseCircleOutlined, DeleteOutlined, EditOutlined, LockOutlined, PlayCircleOutlined, PlusOutlined } from '@ant-design/icons';
import type { Fichier, Membre, MetaApplication, Reference, Valeurs } from '../api/types';
import type { Api } from '../api/api';
import { useApplication, useSocle } from '../contexte';
import { colonnesDeComposition, deduireChamp, saisieDe } from '../modele/champs';
import { libelleParDefaut, resoudreChemin, tonDEtat, valeurAuChemin, workflowDeLEtat, type TonDEtat } from '../modele/modele';
import { estVide, texteDeValeur } from '../modele/valeurs';
import { useAssistant, useEcran, useEmplacement, type ContexteDAssistant } from './contexte';
import { booleen, nombre, texte, type Composant } from './noeuds';
import { FichierDepose, FichierSansApercu, presentationDeFichier, Saisie } from './Saisie';

/** Un ton se lit à l'icône autant qu'à la couleur. */
const ICONES_DE_TON: Record<TonDEtat, ReactNode> = {
  neutre: <EditOutlined aria-hidden />, attente: <ClockCircleOutlined aria-hidden />, succes: <CheckCircleOutlined aria-hidden />,
  refus: <CloseCircleOutlined aria-hidden />, clos: <LockOutlined aria-hidden />, cours: <PlayCircleOutlined aria-hidden />,
};

/** Pastille d'un état de workflow, colorée d'après le rôle de l'état dans le workflow. */
export function PastilleDEtat({ entite, attribut, code }: { entite: Reference | null; attribut: string; code: unknown }) {
  const { meta } = useApplication();
  if (typeof code !== 'string' || code === '') return <span className="df-vide">—</span>;
  const workflow = workflowDeLEtat(meta, entite, attribut);
  const membre = entite ? meta.entities[entite]?.members[attribut] : undefined;
  const libelle = texteDeValeur(meta, membre ?? null, code, { langue: 'fr', fuseau: 'UTC', devise: null });
  const ton = workflow ? tonDEtat(workflow, code) : 'neutre';
  return <span className={`df-etat df-ton-${ton}`}>{workflow ? ICONES_DE_TON[ton] : null}{libelle}</span>;
}

const estObjet = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Valeur en lecture : texte formaté, pastille d'état, liens, fichier. */
export function ValeurLue({ membre, entite, valeur }: { membre: Membre | null; entite: Reference | null; valeur: unknown }) {
  const { meta } = useApplication();
  const { region } = useSocle();
  if (estVide(valeur)) return <span className="df-vide">—</span>;
  if (membre?.state) return <PastilleDEtat entite={entite} attribut={membre.name} code={valeur} />;
  if (membre?.renderOnly && estObjet(valeur) && typeof valeur.name === 'string') {
    return <FichierSansApercu fichier={presentationDeFichier(valeur)!} langue={region.langue} />;
  }
  if ((membre?.type === 'file' || membre?.type === 'image') && estObjet(valeur) && typeof valeur.name === 'string') {
    return <FichierDepose fichier={valeur as unknown as Fichier} image={membre.type === 'image'} />;
  }
  if (Array.isArray(valeur) && valeur.every(estObjet)) {
    return <span className="df-liens">{valeur.map((v, i) => <Tag key={typeof v.id === 'string' ? v.id : i}>{texteDeValeur(meta, null, v, region)}</Tag>)}</span>;
  }
  const ecrit = texteDeValeur(meta, membre, valeur, region);
  if (membre?.type === 'url' && typeof valeur === 'string' && /^https?:\/\//i.test(valeur)) return <a href={valeur} target="_blank" rel="noopener noreferrer">{ecrit}</a>;
  if (membre?.type === 'email' && typeof valeur === 'string') return <a href={`mailto:${valeur}`}>{ecrit}</a>;
  if (membre?.multiline) return <span className="df-texte-long">{ecrit}</span>;
  return <>{ecrit}</>;
}

/**
 * Valeur d'un chemin à travers des relations (« salle.capacite ») : l'enregistrement ne porte que
 * { id, _display } de l'élément lié ; le reste se lit sur l'élément lié lui-même, s'il est consultable.
 */
async function lireAuChemin(api: Api, meta: MetaApplication, entite: Reference | null, valeurs: Valeurs, chemin: string, signal: AbortSignal): Promise<unknown> {
  let courante = entite;
  let porteur: Valeurs = valeurs;
  const segments = chemin.split('.');
  for (let i = 0; i < segments.length; i += 1) {
    const directe = valeurAuChemin(porteur, segments.slice(i).join('.'));
    if (directe !== undefined) return directe;
    const membre: Membre | undefined = courante ? meta.entities[courante]?.members[segments[i]!] : undefined;
    const lien = porteur[segments[i]!];
    if (i === segments.length - 1 || !estObjet(lien) || typeof lien.id !== 'string') return lien ?? null;
    const cible = membre?.target;
    if (!cible || !meta.entities[cible]) return null;
    if (i === segments.length - 2 && meta.entities[cible].display === segments[i + 1]) return lien._display ?? null;
    porteur = await api.lire(cible, lien.id, signal);
    courante = cible;
  }
  return null;
}

/** Valeur au bout d'un chemin, lue sur l'élément lié quand l'enregistrement ne la porte pas. */
export function useValeurLiee(entite: Reference | null, valeurs: Valeurs | undefined, chemin: string, actif: boolean): unknown {
  const { api } = useSocle();
  const { cle, meta } = useApplication();
  const premier = chemin.split('.')[0]!;
  const lien = valeurs?.[premier];
  const idLie = estObjet(lien) && typeof lien.id === 'string' ? lien.id : null;
  const directe = valeurAuChemin(valeurs, chemin);
  const { data } = useQuery({
    queryKey: [cle, 'donnees', 'chemin', entite, chemin, idLie],
    queryFn: ({ signal }) => lireAuChemin(api, meta, entite, valeurs ?? {}, chemin, signal),
    enabled: actif && directe === undefined && idLie !== null,
    retry: false,
    staleTime: 30_000,
  });
  if (!actif) return directe;
  return directe !== undefined ? directe : idLie === null ? null : data;
}

/**
 * Dans un assistant, un membre déjà saisi à une étape précédente (récapitulatif) se montre en lecture,
 * avec un lien qui ramène à son étape. Rend cette étape, ou null.
 */
export function etapeDejaSaisie(assistant: ContexteDAssistant | null, chemin: string): number | null {
  if (!assistant) return null;
  const etape = assistant.etapeDe(chemin.split('.')[0] ?? '');
  return etape !== null && etape < assistant.courante ? etape : null;
}

/** Lien « Modifier » d'un membre saisi à une étape précédente de l'assistant. */
export function LienModifier({ etape, libelle }: { etape: number; libelle: string }) {
  const assistant = useAssistant();
  if (!assistant) return null;
  return <Button type="link" size="small" className="df-modifier" onClick={() => assistant.modifier(etape)} aria-label={`Modifier ${libelle.toLowerCase()} (étape ${etape})`}>Modifier</Button>;
}

export function Champ({ c }: { c: Composant }) {
  const { meta } = useApplication();
  const ecran = useEcran();
  const assistant = useAssistant();
  const emplacement = useEmplacement();
  const id = useId();
  const chemin = texte(c, 'bind') ?? '';
  const f = ecran.formulaire;
  const champ = deduireChamp(meta, ecran.entite, chemin, {
    creation: f?.creation ?? false,
    enregistrement: f?.enregistrement,
    valeurs: f && !f.chargement ? f.valeurs : null,
    libelle: texte(c, 'label'),
    aide: texte(c, 'hint'),
    obligatoire: Object.hasOwn(c.attributs, 'required') ? booleen(c, 'required') : undefined,
    desactive: booleen(c, 'disabled'),
  });
  const aTravers = chemin.includes('.');
  const valeur = useValeurLiee(ecran.entite, f?.valeurs, chemin, aTravers);
  const erreurs = f?.erreurs[chemin] ?? [];
  const membreFinal = resoudreChemin(meta, ecran.entite, chemin).membre;
  const dejaSaisi = etapeDejaSaisie(assistant, chemin);

  if (emplacement === 'titre') {
    return <span className="df-champ-titre" data-champ={chemin} aria-label={champ.libelle}><ValeurLue membre={membreFinal} entite={champ.entite} valeur={valeur} /></span>;
  }

  let corps: ReactNode;
  if (champ.saisie === 'composition' && champ.membre) {
    corps = (
      <TableauDeComposition
        relation={champ.membre}
        colonnes={colonnesDeComposition(meta, champ.membre)}
        lignes={Array.isArray(valeur) ? (valeur as Valeurs[]) : []}
        onChange={(lignes) => f?.definir(champ.nom, lignes)}
        lectureSeule={champ.lectureSeule || dejaSaisi !== null}
        erreurs={f?.erreurs ?? {}}
      />
    );
  } else if (champ.lectureSeule || !champ.membre || !f || dejaSaisi !== null) {
    corps = <div id={id} className="df-valeur"><ValeurLue membre={membreFinal} entite={champ.entite} valeur={valeur} /></div>;
  } else {
    corps = (
      <Saisie
        id={id}
        membre={champ.membre}
        entite={champ.entite}
        valeur={valeur}
        onChange={(v) => f.definir(champ.nom, v)}
        invalide={erreurs.length > 0}
        invite={texte(c, 'placeholder')}
        lignes={nombre(c, 'rows')}
        obligatoire={champ.obligatoire}
        presentation={c.nom === 'radio' ? (booleen(c, 'inline') ? 'radioEnLigne' : 'radio') : c.nom === 'segmented' ? 'segmente' : c.nom === 'checkbox' ? 'case' : undefined}
      />
    );
  }

  // Fiche en lecture : libellé discret, et devant sa valeur quand celle-ci tient sur une ligne.
  const lu = f?.enregistrement !== undefined && f.enregistrement !== null && f.enregistrement._allowed?.update === false && champ.saisie !== 'composition';
  const classes = `df-champ${champ.lectureSeule ? ' df-champ-lu' : ''}${lu && !membreFinal?.multiline ? ' df-champ-de-front' : ''}`;

  return (
    <div className={classes} data-champ={chemin}>
      <Form.Item
        label={champ.libelle}
        htmlFor={id}
        required={champ.obligatoire}
        validateStatus={erreurs.length ? 'error' : undefined}
        help={erreurs.length ? erreurs.join(' ') : undefined}
        extra={dejaSaisi === null ? champ.aide ?? undefined : undefined}
      >
        {corps}
        {dejaSaisi !== null && !champ.lectureSeule ? <LienModifier etape={dejaSaisi} libelle={champ.libelle} /> : null}
      </Form.Item>
    </div>
  );
}

// ---------------------------------------------------------------- composition

interface ProprietesDeComposition {
  relation: Membre;
  colonnes: string[];
  lignes: Valeurs[];
  onChange(lignes: Valeurs[]): void;
  lectureSeule: boolean;
  /** Erreurs du formulaire, par chemin (« lignes.2.quantite »). */
  erreurs: Record<string, string[]>;
  vide?: string;
}

let compteurDeLignes = 0;

/** Lignes d'une composition, modifiables sur place : le tableau envoyé remplace l'ensemble. */
export function TableauDeComposition({ relation, colonnes, lignes, onChange, lectureSeule, erreurs, vide }: ProprietesDeComposition) {
  const { meta } = useApplication();
  const enfant = relation.target ? meta.entities[relation.target] : undefined;
  const membres = colonnes.map((nom) => enfant?.members[nom] ?? null);
  const modifier = (rang: number, nom: string, valeur: unknown) => onChange(lignes.map((l, i) => (i === rang ? { ...l, [nom]: valeur } : l)));
  const erreurDe = (rang: number, nom: string) => erreurs[`${relation.name}.${rang}.${nom}`] ?? [];
  const complete = !lectureSeule && relation.maxItems !== undefined && lignes.length >= relation.maxItems;
  const idDeLaBorne = useId();
  const erreursDeLigne = (rang: number) => erreurs[`${relation.name}.${rang}`] ?? [];

  return (
    <div className="df-composition">
      <Table<Valeurs>
        size="small"
        pagination={false}
        dataSource={lignes}
        rowKey={(l) => (typeof l.id === 'string' ? l.id : String(l._cle ?? ''))}
        locale={{ emptyText: <span className="df-discret">{vide ?? 'Aucune ligne'}</span> }}
        scroll={{ x: 'max-content' }}
        columns={[
          ...colonnes.map((nom, k) => {
            const membre = membres[k] ?? null;
            const numerique = membre?.type === 'integer' || membre?.type === 'decimal' || membre?.type === 'amount';
            return {
              key: nom,
              title: <>{membre?.label ?? libelleParDefaut(nom)}{!lectureSeule && membre?.required ? <span className="df-requis" aria-hidden="true"> *</span> : null}</>,
              align: numerique ? 'right' as const : undefined,
              render: (_: unknown, ligne: Valeurs, rang: number) => {
                const figee = lectureSeule || !membre || membre.computed || membre.access !== 'write' || saisieDe(membre) === 'composition' || saisieDe(membre) === 'lies'
                  || (membre.kind === 'relation' && (!membre.target || !meta.entities[membre.target]));
                if (figee) return <ValeurLue membre={membre} entite={relation.target ?? null} valeur={ligne[nom]} />;
                const fautes = erreurDe(rang, nom);
                return (
                  <div className="df-cellule">
                    <Saisie membre={membre} entite={relation.target ?? null} valeur={ligne[nom]} onChange={(v) => modifier(rang, nom, v)} invalide={fautes.length > 0} nomAccessible={`${membre.label}, ligne ${rang + 1}`} obligatoire={membre.required} />
                    {fautes.length ? <div className="df-erreur" role="alert">{fautes.join(' ')}</div> : null}
                  </div>
                );
              },
            };
          }),
          ...(lectureSeule ? [] : [{
            key: '_actions',
            title: <span className="df-masque">Actions</span>,
            width: 48,
            render: (_: unknown, _ligne: Valeurs, rang: number) => (
              <Button type="text" danger icon={<DeleteOutlined aria-hidden />} aria-label={`Retirer la ligne ${rang + 1}`} onClick={() => onChange(lignes.filter((__, i) => i !== rang))} />
            ),
          }]),
        ]}
        expandable={{
          // Erreur portant sur la ligne entière : elle s'affiche sous la ligne.
          expandedRowKeys: lignes.map((l, i) => (erreursDeLigne(i).length ? (typeof l.id === 'string' ? l.id : String(l._cle ?? '')) : null)).filter((x): x is string => x !== null),
          expandedRowRender: (_l, rang) => <div className="df-erreur" role="alert">{erreursDeLigne(rang).join(' ')}</div>,
          rowExpandable: (l) => erreursDeLigne(lignes.indexOf(l)).length > 0,
          showExpandColumn: false,
        }}
      />
      {lectureSeule ? null : (
        <Button className="df-ajout-ligne" type="dashed" icon={<PlusOutlined aria-hidden />} disabled={complete} aria-describedby={complete ? idDeLaBorne : undefined} onClick={() => { compteurDeLignes += 1; onChange([...lignes, { _cle: `nouvelle-${compteurDeLignes}` }]); }}>
          Ajouter une ligne
        </Button>
      )}
      {complete ? <span id={idDeLaBorne} className="df-discret" role="status">{`${relation.maxItems} ligne${relation.maxItems === 1 ? '' : 's'} au plus.`}</span> : null}
      {(erreurs[relation.name] ?? []).length ? <div className="df-erreur" role="alert">{erreurs[relation.name]!.join(' ')}</div> : null}
    </div>
  );
}
