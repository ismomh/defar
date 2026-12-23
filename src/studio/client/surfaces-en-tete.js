// Studio, client : en-tête d'une fiche (header d'un écran form, docs/conception-en-tete-de-fiche.md), dans les
// propriétés de l'écran. Quatre parties, un choix par place ; chaque choix réécrit l'en-tête entier par modifierEcran.
import { champ, constructeurs } from './saisie.js';

const PARTIES = [
  { partie: 'reference', max: 1, titre: 'Référence', placeholder: 'Sans référence' },
  { partie: 'marks', max: 3, titre: 'Marque', placeholder: 'Ajouter une marque', aide: 'Un « oui ou non » : son nom s\'affiche quand la réponse est oui.' },
  { partie: 'subtitle', max: 4, titre: 'Sous-titre', placeholder: 'Ajouter au sous-titre' },
  { partie: 'values', max: 4, titre: 'Valeur mise en avant', placeholder: 'Ajouter une valeur', aide: 'La première s\'affiche en plus grand.' },
];
const lus = (enTete, partie) => (partie === 'reference' ? [enTete?.reference].filter(Boolean) : enTete?.[partie] ?? []);

/** En-tête après le choix d'un champ (ou null, qui l'enlève) à une place d'une partie ; null quand il ne reste rien. */
export function enTeteApres(enTete, partie, rang, chemin) {
  const liste = [...lus(enTete, partie)];
  if (chemin) liste[rang] = chemin; else liste.splice(rang, 1);
  const suite = { ...enTete };
  if (!liste.length) delete suite[partie]; else suite[partie] = partie === 'reference' ? liste[0] : liste;
  return Object.keys(suite).length ? suite : null;
}

constructeurs.enTeteDeFiche = (f, { partie, rang }, valeur) => {
  if (!f?.enTete) return { erreur: 'cet écran a changé depuis son ouverture : relisez-le, puis recommencez' };
  if (valeur && lus(f.enTete.actuel, partie).some((c, i) => c === valeur && i !== rang)) return { erreur: 'ce champ est déjà choisi ici' };
  return { op: 'modifierEcran', module: f.module, ecran: f.nom, changements: { header: enTeteApres(f.enTete.actuel, partie, rang, valeur ?? null) } };
};

/** Réglages de l'en-tête ; vide pour un écran qui n'est pas une fiche. `k` : préfixe des clés de champ. */
export function reglagesDeLEnTete(e, k, element) {
  if (!e.enTete) return '';
  const place = ({ partie, max, titre, placeholder, aide }) => {
    const choisis = lus(e.enTete.actuel, partie);
    const admis = e.enTete.chemins.filter((c) => c.marque === (partie === 'marks'));
    if (!admis.length && !choisis.length) return '';
    return `<div class="studio-formulaire-champs">${Array.from({ length: Math.min(choisis.length + 1, max) }, (_, rang) => {
      const valeur = choisis[rang] ?? null;
      const options = admis.filter((c) => c.chemin === valeur || !choisis.includes(c.chemin)).map((c) => ({ valeur: c.chemin, libelle: c.label }));
      if (valeur && !options.some((o) => o.valeur === valeur)) options.unshift({ valeur, libelle: valeur });
      return champ({
        cle: `${k}:entete:${partie}:${rang}`, type: 'choix', label: max > 1 ? `${titre} ${rang + 1}` : titre, valeur, placeholder: valeur ? 'Retirer' : placeholder,
        options, aide: rang === 0 ? aide : undefined, saisie: { element, construire: 'enTeteDeFiche', args: { partie, rang } },
      });
    }).join('\n')}</div>`;
  };
  return `<div role="group" aria-label="En-tête de la fiche" data-en-tete-ecran><h5>En-tête de la fiche</h5>
<p class="studio-petit">Ce qui se lit en premier, autour du titre d'un dossier déjà enregistré. Un champ montré ici, s'il n'est pas modifiable, n'est plus répété plus bas. Aucun droit n'en dépend.</p>
${PARTIES.map(place).join('\n')}
</div>`;
}
