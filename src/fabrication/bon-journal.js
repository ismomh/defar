// Ce que le bon de livraison dit du journal des modifications (docs/conception-journal-probant.md, section 7 ;
// docs/fabrication.md, « Bon de livraison ») : la section « Journal des modifications », dès qu'un objet est suivi, avec
// les objets suivis, les attributs dont les valeurs ne sont pas gardées, les rôles qui lisent, et deux lignes fixes :
// la conservation, et ce que la base laisse faire à son administrateur. Tout se déduit du modèle résolu ; rien n'est
// ajouté au bon d'un modèle sans objet suivi.
import { valeursTues } from '../execution/journal.js';

/** Lignes fixes du bon dès qu'un objet est suivi. */
export const LIGNE_CONSERVATION = 'Le journal garde les valeurs d\'avant et d\'après, et les noms des personnes au moment de l\'acte, sans purge : sa durée de conservation est à fixer avec l\'organisation avant la mise en service.';
export const LIGNE_ADMINISTRATEUR = 'L\'application n\'offre aucun moyen de modifier ni d\'effacer une entrée ; une personne qui administre la base de données, elle, le peut : ses accès se contrôlent hors de l\'application.';

const libelleDe = (e, ref) => e?.label?.singular ?? ref.split(':').pop();

/** Section « Journal des modifications » : { section } (null pour un modèle sans objet suivi). */
export function decrireJournal({ modele }) {
  const suivies = Object.entries(modele.entities ?? {}).filter(([, e]) => e.behaviors?.history);
  if (!suivies.length) return { section: null };
  const roles = Object.entries(modele.moduleRoles ?? {});
  const contenant = (ref) => Object.entries(modele.entities).find(([, e]) => Object.values(e.members).some((m) => m.composition && m.target === ref));
  return {
    section: {
      objets: suivies.map(([ref, e]) => ({
        entite: ref,
        libelle: libelleDe(e, ref),
        tus: Object.values(e.members).filter((m) => !m.hidden && valeursTues(m)).map((m) => ({ membre: m.name, libelle: m.label ?? m.name })),
        ...(contenant(ref) ? { avec: libelleDe(contenant(ref)[1], contenant(ref)[0]) } : {}),
        lecteurs: roles.filter(([, r]) => r.entities?.[ref]?.history).map(([nom, r]) => ({ role: nom, libelle: r.label ?? nom })),
      })),
      lignes: [LIGNE_CONSERVATION, LIGNE_ADMINISTRATEUR],
    },
  };
}

/** La section en Markdown. */
export function journalEnMarkdown(section) {
  const cites = (liste, cle) => liste.map((x) => `${x.libelle} (\`${x[cle]}\`)`).join(', ');
  const l = ['## Journal des modifications', ''];
  l.push('Chaque création, modification et suppression de ces objets laisse une entrée : la personne, le rôle exercé, l\'instant et les seules valeurs changées. Un export y est inscrit aussi. Le journal est vérifié par les constats `changes` des scénarios (rangs 1 et 3) et par la famille de contrôles « journal » (rang 4).');
  l.push('', '| Objet suivi | Lu par | Valeurs changées sans être gardées |', '|---|---|---|');
  for (const o of section.objets) l.push(`| ${o.libelle} (\`${o.entite}\`) | ${[o.avec && `avec « ${o.avec} »`, cites(o.lecteurs, 'role')].filter(Boolean).join(', ') || 'personne dans l\'application'} | ${cites(o.tus, 'membre') || 'aucune'} |`);
  l.push('');
  for (const ligne of section.lignes) l.push(`- ${ligne}`);
  l.push('');
  return l;
}
