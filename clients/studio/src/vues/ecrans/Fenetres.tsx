// Fenêtres de la page des écrans : ajouter au plan, relier deux écrans, choisir où créer un écran, maquettes à montrer.
import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { adresseApi, appeler } from '../../api/client';
import { clientRequetes, CLES, useFiche, useIndex } from '../../api/requetes';
import type { Fiche, Index } from '../../api/types';
import { Bouton, LienBouton, pluriel, Silhouette, Vide } from '../../atelier/base';
import { ChampChoix, ChampTexte } from '../../atelier/champs';
import { Fenetre, Formulaire } from '../../atelier/saisie';
import { aller } from '../../cadre/route';
import { SelonFiche } from '../../gabarits';
import { useMagasin } from '../../magasin';
import { ajouter, champsAAjouter, composantsDe, elementEcran, libelleDe, peutOuvrir, poserNoeud, proprietes, sortesDAjout, sujetDe, surComposant, trouver, typeDe, type Ajout, type AvecChoix } from '../../metier/ecrans';
import { adresseCreation, choisi, choisir, fenetre, fermerFenetre } from './commun';
import { useEcransAOuvrir } from './Reglages';

const TITRES: Record<string, string> = { section: 'Titre de la section', onglet: 'Nom de l\'onglet', etape: 'Nom de l\'étape' };

function AjouterAuPlan({ f }: { f: Fiche }) {
  const c = useMagasin(choisi);
  const actuel = c?.ecran === `${f.module}:${f.nom}` ? trouver(f, c.pointeur) : null;
  const sortes = sortesDAjout(f);
  const champs = champsAAjouter(f);
  const suivi = useRef<string | null | undefined>(undefined);
  const a = f.ajouts ?? {};
  return (
    <Formulaire<Ajout & Record<string, any>> sujet="Ajout à l'écran" element={elementEcran(f)} fermer={fermerFenetre} enchainer="Ajouter et continuer"
      depart={{ sorte: sortes[0]!.valeur, chemin: champs.seul, libelle: '', titre: '', rang: 0 }}
      controler={(v) => ({ chemin: v.sorte === 'champ' && !v.chemin ? 'Choisissez un champ.' : null, titre: v.sorte in TITRES && !v.titre.trim() ? 'Ce champ est obligatoire.' : null })}
      op={(v) => (x) => { const r = ajouter(x ?? f, actuel?.pointeur ?? null, v); suivi.current = r.choisir; return r; }}
      apres={() => { if (suivi.current) choisir(f, suivi.current); }}>
      {({ v, poser, erreurs }) => <>
        <ChampChoix label="Ajouter" valeur={v.sorte} options={sortes} changer={(sorte) => poser({ sorte, rang: 0 })} />
        {v.sorte === 'champ' && <>
          <ChampChoix label="Champ de l'objet" requis valeur={v.chemin} erreur={erreurs.chemin} options={champs.options} changer={(chemin) => poser({ chemin })} />
          <ChampTexte label="Libellé" valeur={v.libelle} changer={(libelle) => poser({ libelle })} aide="Vide : celui de l'objet." />
        </>}
        {v.sorte in TITRES && <ChampTexte key={v.sorte} label={TITRES[v.sorte]!} requis valeur={v.titre} erreur={erreurs.titre} changer={(titre) => poser({ titre })} />}
        {v.sorte === 'tableau' && <ChampChoix label="Lignes à montrer" valeur={v.rang} options={(a.lignes ?? []).map((x: any, i: number) => ({ valeur: i, libelle: x.label }))} changer={(rang) => poser({ rang })} />}
        {v.sorte === 'delais' && <ChampChoix label="Circuit de" valeur={v.rang} options={(f.circuits ?? []).map((x: any, i: number) => ({ valeur: i, libelle: x.label }))} changer={(rang) => poser({ rang })} aide="Le temps que prend chaque étape : décisions, délai moyen et le plus long." />}
        {v.sorte === 'bouton' && <ChampChoix label="Ce qu'il fait" valeur={v.rang} options={(a.boutons ?? []).map((x: any, i: number) => ({ valeur: i, libelle: x.label }))} changer={(rang) => poser({ rang })} />}
        <p className="aide">{actuel ? `Se place d'après la ligne choisie, « ${libelleDe(actuel).texte ?? libelleDe(actuel).type} ». ` : 'Se place à la fin de l\'écran. '}Il se déplace ensuite.</p>
      </>}
    </Formulaire>
  );
}

const NOUVEAU = '@nouveau';
/** Un bouton de l'écran ouvre un autre écran : un bouton qui y est déjà, ou un nouveau. */
function Relier({ f, cible }: { f: Fiche; cible?: string }) {
  const boutons = composantsDe(f).filter(peutOuvrir);
  const ecrans = useEcransAOuvrir(f, cible);
  const suivi = useRef<string | null | undefined>(undefined);
  const nomDe = (n: string | null) => ecrans.find((e) => e.valeur === n)?.libelle ?? '';
  const depart = { cible: cible ?? null, bouton: NOUVEAU, texte: '' };
  return (
    <Formulaire sujet="Lien entre deux écrans" element={elementEcran(f)} bouton="Relier" fermer={fermerFenetre} depart={depart}
      controler={(v) => ({ cible: v.cible ? null : 'Choisissez l\'écran à ouvrir.' })}
      op={(v) => (x): AvecChoix => {
        const g = x ?? f;
        const c = v.bouton === NOUVEAU ? null : trouver(g, v.bouton);
        const r = c ? surComposant(g, c.pointeur, typeDe(c)!, { geste: 'ecran', valeur: v.cible }) : poserNoeud(g, { button: { content: v.texte.trim() || nomDe(v.cible), screen: v.cible } }, null);
        suivi.current = c ? c.pointeur : r.choisir;
        return r;
      }}
      apres={() => { if (suivi.current) choisir(f, suivi.current); }}>
      {({ v, poser, erreurs }) => <>
        <p>Un bouton de « {f.label} » mène à un autre écran.</p>
        <ChampChoix label="Écran à ouvrir" requis valeur={v.cible} erreur={erreurs.cible} options={ecrans} changer={(x) => poser({ cible: x })} />
        {boutons.length > 0 && <ChampChoix label="Bouton" valeur={v.bouton} options={[{ valeur: NOUVEAU, libelle: 'Un nouveau bouton' }, ...boutons.map((b) => ({ valeur: b.pointeur, libelle: sujetDe(b), ...(proprietes(b).screen ? { detail: 'Il ouvre déjà un écran : ce choix le remplace' } : {}) }))]} changer={(bouton) => poser({ bouton })} />}
        {v.bouton === NOUVEAU && <ChampTexte label="Texte du bouton" valeur={v.texte} invite={nomDe(v.cible)} changer={(texte) => poser({ texte })} aide="Vide : le titre de l'écran ouvert." />}
      </>}
    </Formulaire>
  );
}

/** Un écran appartient à une fonctionnalité : on la choisit d'abord. */
function OuCreer({ module }: { module?: string }) {
  const { data: index } = useIndex();
  if (!index) return <Silhouette lignes={2} />;
  const modules = [...index.modules].sort((a, b) => Number(b.nom === module) - Number(a.nom === module)).filter((m) => m.fonctionnalites?.length);
  if (!modules.length) return <Vide titre="Il faut d'abord une fonctionnalité" action={<LienBouton href="#/modele/regles">Créer une fonctionnalité</LienBouton>}><p>Elle réunit les écrans, les règles et le cycle de vie d'un même travail, et c'est elle que les droits ouvrent.</p></Vide>;
  return (
    <>
      <p>Dans quelle fonctionnalité ? Qui a droit à la fonctionnalité verra l'écran.</p>
      {modules.map((m) => <section key={m.nom}>{modules.length > 1 && <h3>{m.label}</h3>}<ul className="lignes">{m.fonctionnalites!.map((x) => <li key={x.nom}><a href={adresseCreation(m.nom, x.nom)} onClick={fermerFenetre}>{x.label}</a><small> {pluriel(x.ecrans?.length ?? 0, 'écran')}</small></li>)}</ul></section>)}
    </>
  );
}

function Maquettes() {
  const { data, error, isPending } = useQuery({ queryKey: ['maquettes'], queryFn: () => appeler<{ url: string; pages: number; avertissements?: string[] }>('POST', '/api/maquettes', {}), staleTime: 0, gcTime: 0, retry: false });
  if (error) return <p role="alert">{(error as Error).message}</p>;
  if (isPending) return <Silhouette annonce="Préparation des maquettes…" lignes={2} />;
  return (
    <>
      <p>{pluriel(data.pages, 'page')}, une par écran, remplies avec le jeu d'essai et annotées : à montrer en réunion ou à imprimer.</p>
      {data.avertissements && data.avertissements.length > 0 && <ul className="lignes">{data.avertissements.map((a) => <li key={a}>{a}</li>)}</ul>}
      <div className="gestes"><a className="bouton est-principal" href={data.url.startsWith('/') ? adresseApi(data.url) : data.url} target="_blank" rel="noopener">Ouvrir les maquettes</a><Bouton variante="nu" onPress={fermerFenetre}>Fermer</Bouton></div>
    </>
  );
}

export function Fenetres() {
  const o = useMagasin(fenetre);
  const requete = useFiche(o?.sorte === 'ajout' ? o.ecran : o?.sorte === 'relier' ? o.source : null);
  if (!o) return null;
  const titre = { ajout: 'Ajouter à l\'écran', relier: 'Relier deux écrans', creer: 'Créer un écran', maquettes: 'Maquettes à montrer ou à imprimer' }[o.sorte];
  return (
    <Fenetre key={JSON.stringify(o)} titre={titre} fermer={fermerFenetre}>
      {o.sorte === 'creer' ? <OuCreer module={o.module} /> : o.sorte === 'maquettes' ? <Maquettes />
        : <SelonFiche frais requete={requete}>{(f) => (o.sorte === 'ajout' ? <AjouterAuPlan f={f} /> : <Relier f={f} cible={o.cible} />)}</SelonFiche>}
    </Fenetre>
  );
}
/** Création d'un écran : sa fonctionnalité si elle est seule possible, sinon on la choisit. */
export function creerUnEcran(module?: string, fonctionnalite?: string) {
  const toutes = clientRequetes.getQueryData<Index>(CLES.index)?.modules.flatMap((m) => (m.fonctionnalites ?? []).map((f) => [m.nom, f.nom] as const)) ?? [];
  if (!fonctionnalite && toutes.length === 1) [module, fonctionnalite] = toutes[0]!;
  if (module && fonctionnalite) aller(adresseCreation(module, fonctionnalite)); else fenetre.poser({ sorte: 'creer', module });
}
