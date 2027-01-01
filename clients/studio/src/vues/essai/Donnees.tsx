// Les enregistrements d'essai d'un objet, saisis par des champs de leur type ; les lignes d'une composition se
// saisissent avec leur enregistrement. Ce que livre un module du catalogue se lit seulement.
import { useState } from 'react';
import { useFiche } from '../../api/requetes';
import type { Element, Fiche as TypeFiche } from '../../api/types';
import { BoutonIcone, Bouton, Ligne, LigneAjouter, MenuActions, Tableau } from '../../atelier/base';
import { ChampChoix } from '../../atelier/champs';
import { confirmer, Fenetre, Formulaire, useLecture } from '../../atelier/saisie';
import { Fiche, Partie, SelonFiche } from '../../gabarits';
import { ajouter, ajouterEnReference, cleAChoisir, cleDe, destiner, modifier, nomDe, origineDe, reconnaissables, supprimer, type Enregistrement, type Valeurs } from '../../metier/essai';
import { Coller } from './Coller';
import { LienElement, useLibelleModule } from '../../metier/Liens';
import { ChampValeur, erreurDeValeur, texteDeValeur, type ChampDecrit } from '../../metier/Valeur';

const saisissables = (champs: ChampDecrit[]) => champs.filter((c) => !c.lecture);

export function Donnees({ element }: { element: Element }) {
  const requete = useFiche(element);
  const [ouvert, setOuvert] = useState<string | null>(null); // clé d'un enregistrement, « nouveau » ou « coller »
  const [destinee, setDestinee] = useState<string | null>(null);
  const fermee = useLecture();
  const module = useLibelleModule();
  return (
    <SelonFiche requete={requete} retour="#/modele/essai">{(f) => {
      const enregistrements: Enregistrement[] = f.enregistrements;
      const champs: ChampDecrit[] = f.champs;
      const choisi = enregistrements.find((e) => cleDe(e) === ouvert);
      const nouveau = () => setOuvert('nouveau');
      const fichiers = champs.filter((c) => c.lecture);
      return (
        <Fiche element={element} nom={f.label!} sorte={`Données d'essai · ${module(f.module)}`} titre={f.label} liste={{ href: '#/modele/essai', libelle: 'Jeu d\'essai' }}
          phrase={<p>{f.catalogue ? 'Cet objet vient du catalogue : ce qu\'il livre se lit seulement, et vos ajouts vont au jeu d\'essai du projet.' : <>Voir <LienElement element={{ sorte: 'entite', module: f.module, nom: f.nom }}>la définition de l'objet</LienElement>.</>}</p>}>
          <Partie id="enregistrements" titre="Enregistrements" compte={enregistrements.length} estVide={!enregistrements.length} vide="Aucun encore." ajouter={{ libelle: 'Ajouter un enregistrement', faire: nouveau }} outils={!fermee && <Bouton petit variante="nu" icone="tableau" onPress={() => setOuvert('coller')}>Coller des lignes…</Bouton>}>
            {enregistrements.length > 0 && (
              <Tableau legende={`Enregistrements : ${f.label}`} lignes={enregistrements} cle={cleDe} ouvrir={(e) => setOuvert(cleDe(e))} pied={!fermee && <LigneAjouter faire={nouveau}>Ajouter un enregistrement…</LigneAjouter>}
                colonnes={[
                  { cle: '@nom', titre: champs.find((c) => c.nom === f.nommant)?.label ?? 'Nom', cellule: (e) => nomDe(f, e) },
                  ...champs.filter((c) => !c.lecture && !c.long && c.nom !== f.nommant).slice(0, 4).map((c) => ({ cle: c.nom, titre: c.label, cellule: (e: Enregistrement) => texteDeValeur(c, e.valeurs[c.nom]) })),
                  { cle: '@origine', titre: 'Origine', cellule: origineDe },
                  { cle: '@gestes', titre: 'Actions', cachee: true, cellule: (e) => !fermee && e.origine !== 'catalogue' && <MenuActions compact sujet={nomDe(f, e)} actions={[{ libelle: 'Modifier', icone: 'crayon', faire: () => setOuvert(cleDe(e)) }, ...(e.origine === 'module' && f.jeux ? [{ libelle: e.sorte === 'seed' ? 'Garder pour l\'essai seulement' : 'Livrer avec l\'application…', icone: 'livraison' as const, faire: () => setDestinee(cleDe(e)) }] : []), { libelle: 'Supprimer…', icone: 'corbeille', danger: true, faire: () => void confirmer({ titre: `Supprimer « ${nomDe(f, e)} » ?`, sansUtilise: true, element, op: supprimer(f, e) }) }]} /> },
                ]} />
            )}
            {fichiers.length > 0 && <p className="aide">{fichiers.map((c) => `« ${c.label} »`).join(', ')} : un fichier ne se saisit pas ici. Pendant l'essai, joignez-le depuis l'écran de l'application.</p>}
          </Partie>
          {choisi && (choisi.origine === 'catalogue' || fermee ? <Lecture f={f} e={choisi} fermer={() => setOuvert(null)} /> : <Edition key={cleDe(choisi)} f={f} element={element} e={choisi} fermer={() => setOuvert(null)} />)}
          {enregistrements.filter((e) => cleDe(e) === destinee).map((e) => <Destination key={cleDe(e)} f={f} element={element} e={e} fermer={() => setDestinee(null)} />)}
          {ouvert === 'nouveau' && <Edition f={f} element={element} fermer={() => setOuvert(null)} />}
          {ouvert === 'coller' && <Coller f={f} element={element} fermer={() => setOuvert(null)} />}
        </Fiche>
      );
    }}</SelonFiche>
  );
}

const Lecture = ({ f, e, fermer }: { f: TypeFiche; e: Enregistrement; fermer: () => void }) => (
  <Fenetre titre={nomDe(f, e)} fermer={fermer}><div>{(f.champs as ChampDecrit[]).filter((c) => e.valeurs[c.nom] !== undefined).map((c) => <Ligne key={c.nom} label={c.label}><p>{texteDeValeur(c, e.valeurs[c.nom])}</p></Ligne>)}</div></Fenetre>
);

/** À quoi sert un enregistrement : essayé seulement, ou livré avec l'application et reconnu à chaque version. */
function Destination({ f, element, e, fermer }: { f: TypeFiche; element: Element; e: Enregistrement; fermer: () => void }) {
  const sorte = e.sorte === 'seed' ? 'sample' : 'seed';
  const choisir = cleAChoisir(f, sorte);
  return (
    <Fenetre titre={sorte === 'seed' ? `Livrer « ${nomDe(f, e)} » avec l'application` : `Garder « ${nomDe(f, e)} » pour l'essai`} fermer={fermer}>
      <Formulaire<{ cle: string | null }> sujet={nomDe(f, e)} element={element} depart={{ cle: reconnaissables(f).find((c) => c.nom === f.nommant)?.nom ?? null }} bouton={sorte === 'seed' ? 'Livrer avec l\'application' : 'Garder pour l\'essai'} fermer={fermer}
        controler={(v) => ({ cle: choisir && !v.cle ? 'Choisissez le champ qui la fait reconnaître.' : null })} op={(v) => destiner(f, e, sorte, v.cle)}>
        {({ v, poser, erreurs }) => (<>
          <p>{sorte === 'seed' ? 'Cette donnée sera là dès l\'installation, et chaque nouvelle version la remettra à jour.' : 'Cette donnée ne sera plus livrée : elle ne servira qu\'à l\'aperçu et aux scénarios.'}</p>
          {choisir && <ChampCle f={f} valeur={v.cle} erreur={erreurs.cle} changer={(cle) => poser({ cle })} />}
        </>)}
      </Formulaire>
    </Fenetre>
  );
}
const ChampCle = ({ f, valeur, erreur, changer }: { f: TypeFiche; valeur: string | null; erreur?: string; changer: (x: string | null) => void }) => (
  <ChampChoix label={`À quoi reconnaît-on « ${f.label} » ?`} requis valeur={valeur} erreur={erreur} options={reconnaissables(f).map((c) => ({ valeur: c.nom, libelle: c.label }))} changer={changer}
    aide="Une nouvelle version de l'application remet ces données à jour : ce champ dit de laquelle il s'agit. Il devient obligatoire, sans doublon, et ne se change plus ensuite." />
);

const SORTE = '@sorte';
const CLE = '@cle';
function Edition({ f, element, e, fermer }: { f: TypeFiche; element: Element; e?: Enregistrement; fermer: () => void }) {
  const champs = saisissables(f.champs);
  const reference = f.listeDeReference && !f.enregistrements.some((x: Enregistrement) => x.sorte === 'sample');
  const depart: Valeurs = { ...Object.fromEntries(champs.map((c) => [c.nom, e?.valeurs[c.nom] ?? null])), ...(e ? {} : { [SORTE]: reference ? 'seed' : 'sample', [CLE]: reconnaissables(f).find((c) => c.nom === f.nommant)?.nom ?? reconnaissables(f)[0]?.nom ?? null }) };
  const fautes = (v: Valeurs) => ({ ...(!e && cleAChoisir(f, v[SORTE]) && !v[CLE] ? { [CLE]: 'Ajoutez d\'abord à cet objet un code ou un nom : un texte court, un nombre entier ou une date.' } : {}), ...Object.fromEntries(champs.flatMap((c): [string, string | null][] => (c.type === 'lignes'
    ? (v[c.nom] ?? []).flatMap((l: Valeurs, i: number) => saisissables(c.champs ?? []).map((x): [string, string | null] => [`${c.nom}.${i}.${x.nom}`, erreurDeValeur(x, l[x.nom])]))
    : [[c.nom, erreurDeValeur(!e && cleAChoisir(f, v[SORTE]) && c.nom === v[CLE] ? { ...c, requis: true } : c, v[c.nom])]]))) });
  return (
    <Fenetre titre={e ? nomDe(f, e) : `Ajouter : ${f.label}`} fermer={fermer} large>
      <Formulaire<Valeurs> sujet={e ? nomDe(f, e) : 'Nouvel enregistrement'} element={element} depart={depart} bouton={e ? 'Enregistrer' : 'Ajouter l\'enregistrement'} fermer={fermer} enchainer={e ? undefined : 'Ajouter et continuer'} reprendre={(v) => Object.fromEntries([SORTE, CLE, ...champs.filter((c) => c.type === 'date').map((c) => c.nom)].map((n) => [n, v[n]]))}
        controler={fautes} op={(v) => (e ? modifier(f, e, v) : cleAChoisir(f, v[SORTE]) ? ajouterEnReference(f, v, v[CLE]) : ajouter(f, v, v[SORTE]))}>
        {({ v, poser, erreurs }) => (
          <>
            <div className="champs-cote">{champs.filter((c) => c.type !== 'lignes').map((c) => <ChampValeur key={c.nom} c={c} valeur={v[c.nom]} erreur={erreurs[c.nom]} changer={(x) => poser({ [c.nom]: x })} />)}</div>
            {champs.filter((c) => c.type === 'lignes').map((c) => <Lignes key={c.nom} c={c} lignes={v[c.nom] ?? []} erreurs={erreurs} changer={(l) => poser({ [c.nom]: l })} />)}
            {!e && f.jeux && <ChampChoix label="À quoi il sert" requis valeur={v[SORTE]} options={[{ valeur: 'sample', libelle: 'À essayer seulement' }, { valeur: 'seed', libelle: 'Donnée de référence, livrée avec l\'application' }]} changer={(x) => poser({ [SORTE]: x })} />}
            {!e && cleAChoisir(f, v[SORTE]) && <ChampCle f={f} valeur={v[CLE]} erreur={erreurs[CLE]} changer={(x) => poser({ [CLE]: x })} />}
          </>
        )}
      </Formulaire>
    </Fenetre>
  );
}

function Lignes({ c, lignes, erreurs, changer }: { c: ChampDecrit; lignes: Valeurs[]; erreurs: Record<string, string>; changer: (l: Valeurs[]) => void }) {
  return (
    <fieldset className="lignes-saisies"><legend>{c.label}</legend>
      {lignes.map((l, i) => (
        <div key={i} className="ligne-saisie" role="group" aria-label={`${c.label}, ligne ${i + 1}`}>
          <div className="champs-cote">{saisissables(c.champs ?? []).filter((x) => x.type !== 'lignes').map((x) => <ChampValeur key={x.nom} c={x} valeur={l[x.nom]} erreur={erreurs[`${c.nom}.${i}.${x.nom}`]} changer={(y) => changer(lignes.map((z, j) => (j === i ? { ...z, [x.nom]: y } : z)))} />)}</div>
          <BoutonIcone petit nom={`Retirer la ligne ${i + 1}`} icone="corbeille" onPress={() => changer(lignes.filter((_x, j) => j !== i))} />
        </div>
      ))}
      <Bouton petit icone="plus" onPress={() => changer([...lignes, {}])}>Ajouter une ligne</Bouton>
    </fieldset>
  );
}
