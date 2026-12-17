// Studio, client : saisie d'une proposition en opérations typées (docs/edition.md), sans assistant. Hors du menu
// depuis le chantier 13 (conception-edition-directe.md, décision 3) : l'analyste saisit sur les fiches ; la page reste
// à son adresse #/nouvelle pour essayer le studio sans IA et pour les opérations des types d'éléments.
import { cellule, echapper, entete, page } from './commun.js';
import { etat } from './etat.js';

// ---- Saisie d'une proposition -------------------------------------------------------------------

export function vueNouvelle() {
  const f = etat.formulaire;
  return page(`${entete('Saisir une proposition', 'Page de développement, hors du menu : des opérations typées (docs/edition.md), chacune avec son « pourquoi ». Pour modifier le modèle, utilisez les fiches du groupe « Modèle ».', '<wf-button ghost data-action="exemple">Remplir avec un exemple</wf-button>')}
<wf-card>
  <wf-input data-champ="demande" label="Demande de l'analyste" value="${echapper(f.demande)}" placeholder="Quand on rejette une réservation, on doit choisir un motif…"></wf-input>
  <wf-input data-champ="perimetre" label="Périmètre (JSON)" rows="3" value="${echapper(f.perimetre)}" placeholder='[{ "module": "reservations", "entite": "Reservation" }]' hint="Liste de { module } ou { module, entite | fonctionnalite | role | regle | enumeration }"></wf-input>
  <wf-input data-champ="operations" label="Opérations (JSON)" rows="14" value="${echapper(f.operations)}" placeholder='[{ "op": "ajouterAttribut", … , "pourquoi": "…" }]' hint="Chaque opération : op, ses paramètres, pourquoi (obligatoire), hypothese (facultatif)"></wf-input>
  <div class="studio-actions"><wf-button primary icon="arrow-right" data-action="preparer">Préparer la proposition</wf-button></div>
</wf-card>
${operationsDesTypes()}`);
}

/**
 * Opérations apportées par les types des capacités activées (job.planifier…) : celles d'une capacité non
 * activée sont masquées (décision 6) ; la carte le dit, avec l'opération qui active.
 */
function operationsDesTypes() {
  const ops = etat.projet.operationsTypes ?? [];
  const inactives = (etat.projet.capacites ?? []).filter((c) => c.origine === 'catalogue' && !c.activee && c.disponible);
  if (!ops.length && !inactives.length) return '';
  return `<wf-card title="Opérations des types d'éléments" data-operations-types>
  ${ops.length ? `<wf-table columns="Opération|Ce qu'elle fait|Capacité">
${ops.map((o) => `  ${cellule(o.nom)} | ${cellule(o.label)} | ${cellule(o.capacite ?? o.module)}`).join('\n')}
  </wf-table>` : '<p class="studio-petit">Aucune capacité activée n\'apporte d\'opération.</p>'}
  ${inactives.length ? `<p class="studio-petit">${echapper(`Capacités disponibles non activées, dont les opérations ne sont pas montrées : ${inactives.map((c) => `${c.label ?? c.capacite} (${c.capacite})`).join(', ')}. Pour en utiliser une, la proposition l'active d'abord par une ligne activerCapacite (capacite, module, version).`)}</p>` : ''}
</wf-card>`;
}

export function exemple() {
  const m = etat.projet.modules[0];
  const e = m?.entites[0];
  const role = m?.roles[0];
  const fct = m?.fonctionnalites.find((x) => !role?.fonctionnalites.includes(x.nom));
  const operations = [
    { op: 'ajouterAttribut', module: m.nom, entite: e.nom, attribut: 'observations', definition: { type: 'text', label: 'Observations', maxLength: 500 }, pourquoi: 'pouvoir noter des observations' },
    { op: 'modifierAttribut', module: m.nom, entite: e.nom, attribut: 'observations', changements: { help: 'Visible de tous les utilisateurs' }, pourquoi: 'préciser l\'usage', hypothese: true },
  ];
  if (role && fct) operations.push({ op: 'accorderFonctionnalite', module: m.nom, role: role.nom, fonctionnalite: fct.nom, pourquoi: `le rôle ${role.label} doit pouvoir les consulter` });
  etat.formulaire = {
    demande: `On veut pouvoir noter des observations sur chaque ${e.label.toLowerCase()}.`,
    perimetre: JSON.stringify([{ module: m.nom, entite: e.nom }], null, 2),
    operations: JSON.stringify(operations, null, 2),
  };
}
