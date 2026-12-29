// « Fonctionnalités » : chaque fonctionnalité, ses écrans, son cycle, ses règles et ses droits ; et la fiche d'une règle.
import { lazy, Suspense } from 'react';
import { useFiche, useIndex } from '../../api/requetes';
import type { Element } from '../../api/types';
import { Bouton, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { aller, useRoute } from '../../cadre/route';
import { Fiche, ListeEtFiche, Partie, SelonFiche, type GroupeListe } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { nomEnTirets } from '../../metier/noms';
import { Fenetres as FenetresCycles } from '../cycles/Formulaires';
import { fenetre, fermerFenetre } from './commun';
import { Dupliquer } from './Dupliquer';
import { AjouterAuMenu, FicheFonctionnalite } from './Fonctionnalite';
import { FicheRegle } from './Regle';

const Composer = lazy(() => import('./Composer'));

function CreerFonctionnalite({ module: depart }: { module: string }) {
  const { data: index } = useIndex();
  const modules = index?.modules ?? [];
  const nomDe = (v: { module: string; label: string }) => nomEnTirets(v.label, (modules.find((m) => m.nom === v.module)?.fonctionnalites ?? []).map((x) => x.nom));
  const m = useMagasin(fenetre);
  if (!m) return null;
  return (
    <Formulaire key={depart} sujet="Nouvelle fonctionnalité" element={{ sorte: 'module', module: depart }} bouton="Créer la fonctionnalité" fermer={fermerFenetre} depart={{ module: depart, label: '', description: '' }}
      controler={(v) => ({ label: v.label.trim() ? null : 'Ce champ est obligatoire.' })}
      op={(v) => ({ op: 'ajouterFonctionnalite', module: v.module, fonctionnalite: nomDe(v), label: v.label.trim(), ...(v.description.trim() ? { description: v.description.trim() } : {}) })}
      ouvrir={(v) => ({ sorte: 'fonctionnalite', module: v.module, nom: nomDe(v) })}>
      {({ v, poser, erreurs }) => <>
        <ChampTexte label="Nom" requis valeur={v.label} erreur={erreurs.label} invite="Demander un congé" changer={(label) => poser({ label })} />
        <ChampTexte label="Quel travail permet-elle ?" type="zone" valeur={v.description} changer={(description) => poser({ description })} />
        {modules.length > 1 && <ChampChoix label="Module" valeur={v.module} options={modules.map((x) => ({ valeur: x.nom, libelle: x.label }))} changer={(module) => { poser({ module }); }} />}
      </>}
    </Formulaire>
  );
}

function Fenetres() {
  const o = useMagasin(fenetre);
  const requete = useFiche(o?.sorte === 'menu' ? o.fonctionnalite : null);
  if (!o) return null;
  return (
    <Fenetre titre={{ menu: 'Ajouter une entrée de menu', dupliquer: 'Dupliquer une fonctionnalité', fonctionnalite: 'Créer une fonctionnalité' }[o.sorte]} fermer={fermerFenetre}>
      {o.sorte === 'fonctionnalite' ? <CreerFonctionnalite module={o.module} />
        : o.sorte === 'dupliquer' ? <Dupliquer key={o.fonctionnalite.nom} element={o.fonctionnalite} />
          : <SelonFiche frais requete={requete}>{(f) => <AjouterAuMenu f={f} />}</SelonFiche>}
    </Fenetre>
  );
}

function FonctionnalitesDuModule({ element }: { element: Element }) {
  const requete = useFiche(element);
  const { data: index } = useIndex();
  const nom = element.module!;
  const liste = index?.modules.find((m) => m.nom === nom)?.fonctionnalites ?? [];
  return (
    <SelonFiche requete={requete} retour="#/modele/regles">{(f) => (
      <Fiche element={element} nom={f.label!} sorte="Module" titre={f.label} phrase={f.description && <p>{f.description}</p>} liste={{ href: '#/modele/regles', libelle: 'Fonctionnalités' }}>
        <Partie id="fonctionnalites" titre="Fonctionnalités" compte={liste.length} estVide={!liste.length} vide="Aucune. Elle réunit les écrans, les règles et le cycle de vie d'un même travail." ajouter={{ libelle: 'Créer une fonctionnalité', faire: () => fenetre.poser({ sorte: 'fonctionnalite', module: nom }) }}>
          <ul className="lignes">{liste.map((x) => <li key={x.nom}><a href={`#/modele/regles/${nom}/${x.nom}`}>{x.label}</a> <small>{pluriel(x.ecrans?.length ?? 0, 'écran')}</small></li>)}</ul>
        </Partie>
      </Fiche>
    )}</SelonFiche>
  );
}

export default function Fonctionnalites() {
  const r = useRoute();
  const { data: index } = useIndex();
  if (!index) return <div className="page"><Silhouette annonce="Lecture des fonctionnalités…" /></div>;
  const e = r.element;
  if (e?.sorte === 'regle' && r.requete.get('vue') === 'composer') return <Suspense fallback={<div className="page"><Silhouette /></div>}><Composer key={`${e.module}:${e.nom}`} element={e} /></Suspense>;
  const module = e?.module ?? index.modules[0]?.nom;
  const creer = () => (module ? fenetre.poser({ sorte: 'fonctionnalite', module }) : aller('#/modele/application'));
  const groupes: GroupeListe[] = index.modules.map((m) => ({ cle: m.nom, titre: m.label, lien: `#/modele/regles/${m.nom}`, lignes: (m.fonctionnalites ?? []).map((f) => ({ element: { sorte: 'fonctionnalite', module: m.nom, nom: f.nom }, titre: f.label, detail: pluriel(f.ecrans?.length ?? 0, 'écran') })) }));
  // La règle ouverte garde sa fonctionnalité marquée dans la liste.
  const actif = e?.sorte === 'regle' ? { sorte: 'fonctionnalite', module: e.module, nom: e.fonctionnalite } : e;
  const vide = groupes.every((g) => !g.lignes.length);
  return (
    <>
      <ListeEtFiche titre="Fonctionnalités" groupes={groupes} actif={actif} ajouter={{ libelle: 'Créer une fonctionnalité', faire: creer }} vide={<Vide titre="Aucune fonctionnalité"><p>Une fonctionnalité réunit les écrans, les règles et le cycle de vie d'un même travail.</p></Vide>}>
        {r.invalide ? <Vide titre="Cette adresse ne désigne rien"><p>Choisissez une fonctionnalité dans la liste.</p></Vide>
          : e?.sorte === 'regle' ? <FicheRegle key={`${e.module}:${e.nom}`} element={e} />
            : e?.sorte === 'fonctionnalite' ? <FicheFonctionnalite key={`${e.module}:${e.nom}`} element={e} />
              : e?.sorte === 'module' ? <FonctionnalitesDuModule key={module} element={e} />
                : <Vide titre={vide ? 'Dites quel travail l\'application permet' : 'Choisissez une fonctionnalité'} action={<Bouton variante="principal" icone="plus" onPress={creer}>Créer une fonctionnalité</Bouton>}><p>{vide ? 'Demander un congé, suivre une commande : chaque travail a sa fonctionnalité, que les droits ouvrent à certains rôles.' : 'Sa fiche réunit ses écrans, son cycle de vie, ses règles, sa place au menu et qui y a droit.'}</p></Vide>}
      </ListeEtFiche>
      <Fenetres />
      <FenetresCycles />
    </>
  );
}
