// Entrées de « Générer… » (Generer.tsx) : l'adresse de la page, le bouton, et l'invitation d'un objet encore seul.
import { useState } from 'react';
import type { Fiche } from '../../api/types';
import { Alerte, Bouton, LienBouton } from '../../atelier/base';
import { useLecture } from '../../atelier/saisie';
import { cleDeSuivi, suivis } from '../../api/saisies';
import { useMagasin } from '../../magasin';

export const adresseGenerer = (module: string, entite: string, { modele, sansEcrans }: { modele?: string; sansEcrans?: boolean } = {}) =>
  `#/modele/objets/${encodeURIComponent(module)}?generer=${encodeURIComponent(entite)}${modele ? `&modele=${encodeURIComponent(modele)}` : ''}${sansEcrans ? '&sans=ecrans' : ''}`;

const cle = (f: Fiche) => `defar-invitation:${f.module}/${f.nom}`;
const ecartee = (f: Fiche) => { try { return localStorage.getItem(cle(f)) === 'non'; } catch { return false; } };
/** Contenu dans un autre objet : il se saisit dans la fiche de celui-ci, et n'a pas d'écrans à lui. */
const contenu = (f: Fiche) => (f.relationsEntrantes ?? []).some((x: any) => (x.relations ?? []).some((r: any) => r.composition));

/** Dit une fois qu'un objet n'a encore ni écran ni cycle ; « Pas maintenant » est retenu dans le navigateur. */
export function Invitation({ f }: { f: Fiche }) {
  const [non, setNon] = useState(() => ecartee(f));
  const fermee = useLecture();
  // « Et maintenant ? » dit déjà la même chose, à la même place.
  const suivi = useMagasin(suivis).some((e) => cleDeSuivi(e) === cleDeSuivi({ sorte: 'entite', module: f.module, nom: f.nom }));
  if (non || suivi || fermee || f.catalogue || f.definition?.referenceList || f.cycles?.length || contenu(f) || (f.utilisePar ?? []).some((u: any) => u.sorte === 'ecran')) return null;
  const ecarter = () => { setNon(true); try { localStorage.setItem(cle(f), 'non'); } catch { /* pour cette page seulement */ } };
  return (
    <div className="invitation"><Alerte ton="info" titre="Cet objet n'a encore ni écran, ni cycle de vie" actions={<><LienBouton variante="principal" href={adresseGenerer(f.module!, f.nom!)}>Générer…</LienBouton><Bouton variante="nu" onPress={ecarter}>Pas maintenant</Bouton></>}>
      <p>Choisissez ce que vous voulez : une fiche, une liste, le menu, les droits, un cycle de vie.</p>
    </Alerte></div>
  );
}
