// Ajouter un document, remplacer son gabarit, le produire à la fin d'une transition.
import { useState } from 'react';
import { useFiche, useIndex } from '../../api/requetes';
import type { Fiche } from '../../api/types';
import { Bouton } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire, useLecture, useSaisie } from '../../atelier/saisie';
import { SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { NonActivee } from '../../metier/Capacite';
import { ChampFichier, type Depot } from '../../metier/Depot';
import { nomEnTirets } from '../../metier/noms';
import { fenetre, fermerFenetre } from './commun';

const requis = (v: unknown) => (String(v ?? '').trim() ? null : 'Ce champ est obligatoire.');
const AIDE_GABARIT = 'Un PDF qui contient des champs à remplir, sans script.';
const DEPOSER = { mode: 'deposer' };

type Saisie = { label: string; entite: string | null; gabarit: any; depot: Depot | null };
function Creer({ module }: { module: string }) {
  const { data: index } = useIndex();
  const requete = useFiche({ sorte: 'module', module });
  const m = index?.modules.find((x) => x.nom === module);
  const objets = m?.entites ?? [];
  return (
    <SelonFiche frais requete={requete}>{(f) => {
      const gabarits: any[] = f.gabarits ?? [];
      const nom = (v: Saisie) => nomEnTirets(v.label, (m?.documents ?? []).map((d) => d.nom));
      const aDeposer = (v: Saisie) => !gabarits.length || v.gabarit?.mode === 'deposer';
      return (
        <Formulaire<Saisie> sujet="Nouveau document" element={{ sorte: 'module', module }} bouton="Ajouter le document" fermer={fermerFenetre}
          depart={{ label: '', entite: objets.length === 1 ? objets[0]!.nom : null, gabarit: null, depot: null }}
          controler={(v) => ({ label: requis(v.label), entite: requis(v.entite), ...(aDeposer(v) ? { depot: v.depot ? null : 'Choisissez un fichier PDF.' } : { gabarit: requis(v.gabarit) }) })}
          op={(v) => ({ operations: [
            ...(aDeposer(v) ? [{ op: 'deposerGabarit', module, depot: v.depot!.depot, nom: v.depot!.nom }] : []),
            { op: 'ajouterDocument', module, document: nom(v), label: v.label.trim(), entite: v.entite, gabarit: aDeposer(v) ? `templates/${v.depot!.nom}` : v.gabarit },
          ] })}
          ouvrir={(v) => ({ sorte: 'document', module, nom: nom(v) })}>
          {({ v, poser, erreurs }) => <>
            <ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} invite="Bon de sortie" changer={(label) => poser({ label })} />
            <ChampChoix label="Rempli depuis l'objet" requis valeur={v.entite} erreur={erreurs.entite} options={objets.map((e) => ({ valeur: e.nom, libelle: e.label }))} changer={(entite) => poser({ entite })} />
            {gabarits.length > 0 && <ChampChoix label="Gabarit" requis valeur={v.gabarit} erreur={erreurs.gabarit} options={[{ valeur: DEPOSER, libelle: 'Déposer un nouveau gabarit' }, ...gabarits.map((g) => ({ valeur: g.nom, libelle: `${g.nom.replace(/^templates\//, '')}${g.cite ? ' (déjà utilisé)' : ''}` }))]} changer={(gabarit) => poser({ gabarit, depot: null })} />}
            {aDeposer(v) && <ChampFichier label={gabarits.length ? 'Fichier' : 'Gabarit'} aide={AIDE_GABARIT} erreur={erreurs.depot} sorte="gabarit" module={module} accept="application/pdf,.pdf" changer={(depot) => poser({ depot })} />}
          </>}
        </Formulaire>
      );
    }}</SelonFiche>
  );
}

function Remplacer({ module, nom, citee }: { module: string; nom: string; citee: string }) {
  const [depot, setDepot] = useState<Depot | null>(null);
  const requete = useFiche({ sorte: 'module', module });
  const { occupe, saisir } = useSaisie({ sorte: 'module', module });
  const fermee = useLecture();
  const court = nom.replace(/^templates\//, '');
  const remplacer = async () => { if (depot && await saisir({ op: 'deposerGabarit', module, depot: depot.depot, nom: court })) fermerFenetre(); };
  return (
    <SelonFiche frais requete={requete}>{() => (
      <form className="formulaire" noValidate onSubmit={(e) => { e.preventDefault(); void remplacer(); }}>
        <p>Le nouveau fichier prend la place de « {court} ». Les champs de même nom restent liés ; {citee} sera à approuver de nouveau.</p>
        <ChampFichier label="Nouveau gabarit" aide={AIDE_GABARIT} sorte="gabarit" module={module} accept="application/pdf,.pdf" changer={setDepot} />
        <div className="gestes"><Bouton type="submit" variante="principal" empeche={fermee ?? (depot ? null : 'Choisissez d\'abord un fichier.')} isPending={occupe}>Remplacer</Bouton><Bouton variante="nu" onPress={fermerFenetre}>Annuler</Bouton></div>
      </form>
    )}</SelonFiche>
  );
}

type SaisieProduction = { transition: any; attribut: string | null };
function Produire({ d }: { d: Fiche }) {
  const { transitions = [], fichiers = [] } = d.choixSources ?? {};
  return (
    <Formulaire<SaisieProduction> sujet="Produire le document" element={{ sorte: 'document', module: d.module, nom: d.nom }} bouton="Produire à cette transition" fermer={fermerFenetre}
      depart={{ transition: transitions.length === 1 ? { transition: transitions[0].id, fonctionnalite: transitions[0].fonctionnalite } : null, attribut: fichiers.length === 1 ? fichiers[0].nom : null }}
      controler={(v) => ({ transition: v.transition ? null : 'Ce champ est obligatoire.', attribut: requis(v.attribut) })}
      op={(v) => ({ op: 'produireALaCloture', module: d.module, document: d.nom, ...v.transition, attribut: v.attribut })}>
      {({ v, poser, erreurs }) => <>
        <ChampChoix label="Quand cette transition est faite" requis valeur={v.transition} erreur={erreurs.transition} options={transitions.map((t: any) => ({ valeur: { transition: t.id, fonctionnalite: t.fonctionnalite }, libelle: t.label }))} changer={(transition) => poser({ transition })} />
        <ChampChoix label="Joint à" requis valeur={v.attribut} erreur={erreurs.attribut} options={fichiers.map((a: any) => ({ valeur: a.nom, libelle: a.label }))} changer={(attribut) => poser({ attribut })} />
        <p className="aide">Le document porte alors « Document définitif » et ne change plus.</p>
      </>}
    </Formulaire>
  );
}

export const DocumentsNonActives = ({ module }: { module: string }) => <NonActivee module={module} op={{ op: 'activerCapacite', capacite: 'documents' }} titre="Les documents ne sont pas activés" texte="Les activer permet de déposer un gabarit PDF et de le remplir depuis un objet. Rien ne change tant qu'aucun document n'est ajouté." />;

const TITRES = { creer: 'Ajouter un document', gabarit: 'Remplacer le gabarit', produire: 'Produire le document à une transition' };
export function Fenetres({ active }: { active: boolean }) {
  const o = useMagasin(fenetre);
  if (!o) return null;
  return (
    <Fenetre titre={TITRES[o.sorte]} fermer={fermerFenetre}>
      {o.sorte === 'produire' ? <Produire d={o.document} /> : o.sorte === 'gabarit' ? <Remplacer {...o} /> : active ? <Creer module={o.module} /> : <DocumentsNonActives module={o.module} />}
    </Fenetre>
  );
}
