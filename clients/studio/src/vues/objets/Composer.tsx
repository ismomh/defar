// Composer le calcul d'un attribut, ou une contrainte d'un objet : la page des règles, sur la fiche de l'objet.
import { useState } from 'react';
import { adresseDe } from '../../../../../src/studio/adresses.js';
import { useFiche } from '../../api/requetes';
import type { Element } from '../../api/types';
import { LienBouton, Vide } from '../../atelier/base';
import { ChampTexte } from '../../atelier/champs';
import { aller } from '../../cadre/route';
import { SelonFiche } from '../../gabarits';
import { PageComposeur } from '../../metier/composeur/Page';

export default function Composer({ element, calcul, contrainte }: { element: Element; calcul: string | null; contrainte: string | null }) {
  const requete = useFiche(element);
  const [message, setMessage] = useState('');
  return (
    <SelonFiche requete={requete} retour="#/modele/objets">{(f) => {
      const commun = { element, module: f.module!, entite: f.nom!, sous: f.label! };
      const objet = { href: adresseDe(element)!, libelle: f.label! };
      const attribut = calcul ? f.definition?.attributes?.[calcul] : null;
      if (attribut) {
        const label = f.attributs.find((x: any) => x.nom === calcul)?.label ?? calcul!;
        const c = attribut.computed;
        return <PageComposeur key={c?.toImplement ? 'neuf' : 'ecrit'} {...commun} genre="valeur" usage="computation" attribut={calcul!} depart={c?.expr} titre={`Calcul de « ${label} »`} retour={{ href: adresseDe({ sorte: 'membre', module: f.module, entite: f.nom, nom: calcul! })!, libelle: label }}
          tete={c?.toImplement && <p>{c.description}</p>}
          // Un attribut calculé n'est plus saisi : ce qui valait pour sa saisie le quitte dans le même geste.
          enregistrer={(expr) => ({ op: 'modifierAttribut', module: f.module, entite: f.nom, attribut: calcul, changements: { computed: { ...(c ? {} : { description: `Calcul de « ${label} »` }), ...(c?.toImplement ? { toImplement: null } : {}), expr }, ...(c ? {} : Object.fromEntries(['required', 'default', 'readOnly'].filter((k) => attribut[k] !== undefined).map((k) => [k, null]))) } })} />;
      }
      const i = contrainte === 'nouvelle' ? -1 : Number(contrainte ?? NaN);
      const actuelle = f.definition?.constraints?.[i];
      if (i !== -1 && actuelle?.rule !== 'expr') return <div className="page"><Vide titre="Ce calcul n'existe plus" action={<LienBouton href={objet.href}>Revenir à l'objet</LienBouton>} /></div>;
      if (i !== -1) return <PageComposeur {...commun} genre="condition" usage="validation" depart={actuelle.expr} titre="Contrainte" retour={objet} tete={actuelle.message && <p>Message : « {actuelle.message} »</p>} enregistrer={(expr) => ({ op: 'modifierContrainte', module: f.module, entite: f.nom, position: i, attendue: actuelle, changements: { expr } })} />;
      return <PageComposeur {...commun} genre="condition" usage="validation" depart={undefined} titre="Nouvelle contrainte" retour={objet} empeche={message.trim() ? null : 'Écrivez le message montré quand la saisie est refusée.'}
        tete={<ChampTexte label="Message quand la saisie est refusée" requis valeur={message} invite="La date de fin doit suivre la date de début" changer={setMessage} />}
        enregistrer={(expr) => ({ op: 'ajouterContrainte', module: f.module, entite: f.nom, contrainte: { rule: 'expr', expr, message: message.trim() } })} apres={() => aller(objet.href)} />;
    }}</SelonFiche>
  );
}
