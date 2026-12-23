// Modèle résolu minimal des vecteurs de documents (tests/vecteurs/documents.json) et chargement d'un vecteur dans un
// magasin : partagé par le test du moteur de référence et, à l'étape 5 de docs/conception-documents.md, par
// l'outillage de la cible spring-react (même modèle, mêmes lignes, mêmes valeurs canoniques attendues).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sha256 = (octets) => createHash('sha256').update(octets).digest('hex');

/** Octets et empreinte des fichiers cités par les vecteurs (tests/vecteurs/fichiers/). */
export function fichiersDesVecteurs(doc, dossier) {
  return Object.fromEntries(Object.entries(doc.fichiers).map(([nom, rel]) => {
    const octets = readFileSync(join(dossier, rel));
    return [nom, { octets, empreinte: sha256(octets) }];
  }));
}

/**
 * Modèle résolu du vecteur v : module « vecteurs », ses entités, ses énumérations, l'entité des utilisateurs, et le
 * document « fiche » sur doc.document.entity dont la correspondance (fields, blank) est celle du vecteur, avec ses lignes répétées (rows).
 */
export function modeleDuVecteur(doc, v, fichiers) {
  const Q = (n) => `vecteurs:${n}`;
  const entities = {};
  for (const [nom, e] of Object.entries(doc.entites)) {
    const members = {};
    for (const [m, d] of Object.entries(e.membres)) {
      members[m] = d.relation
        ? { kind: 'relation', relation: d.relation, target: Q(d.target), name: m, label: d.label ?? m, ...(d.composition ? { composition: true, inverse: d.inverse } : {}), ...(d.maxItems ? { maxItems: d.maxItems } : {}) }
        : { kind: 'attribute', ...d, ...(d.enum ? { enum: Q(d.enum) } : {}), name: m, label: d.label ?? m };
    }
    entities[Q(nom)] = {
      module: 'vecteurs', name: nom, label: { singular: nom, plural: `${nom}s` }, display: e.display ?? null, key: null, referenceList: false,
      behaviors: { audit: false, softDelete: false, optimisticLock: false, history: false }, members, constraints: [], validations: [], workflows: [],
    };
  }
  const enums = Object.fromEntries(Object.entries(doc.enums).map(([n, valeurs]) => [Q(n), { label: n, values: valeurs.map(([code, label]) => ({ code, label })) }]));
  const gabarit = fichiers[doc.document.gabarit];
  const [entiteSpecimens, attributSpecimens] = doc.document.specimens.split('.');
  return {
    format: 'defar-modele/2',
    capabilities: ['documentRows/1', 'documents/1', 'maxItems/1'],
    app: {
      name: 'vecteurs', label: 'Vecteurs des documents', version: '1.0.0', locale: { language: 'fr', timezone: doc.fuseau, currency: 'XOF' },
      auth: { user: { entity: Q(doc.utilisateurs.entity), login: doc.utilisateurs.login } },
    },
    modules: { vecteurs: { name: 'vecteurs', label: 'Vecteurs', origin: 'local' } },
    roles: {}, menu: [], enums, entities, rules: {}, moduleRoles: {}, features: {}, screens: {}, workflows: [], events: {}, subscriptions: [],
    notifications: {}, elements: [], seed: [], toImplement: [],
    documents: {
      [Q('fiche')]: {
        module: 'vecteurs', name: 'fiche', label: 'Fiche des vecteurs', entity: Q(doc.document.entity),
        template: { resource: gabarit.empreinte, name: doc.fichiers[doc.document.gabarit].split('/').at(-1), inventory: doc.document.inventaire },
        specimens: { entity: Q(entiteSpecimens), attribute: attributSpecimens },
        ...(v.rows ? { rows: structuredClone(v.rows) } : {}), fields: structuredClone(v.fields), blank: [...(v.blank ?? [])],
      },
    },
  };
}

/**
 * Charge les lignes d'un vecteur dans le magasin : enregistrements (relations par identifiant, fichiers par leur nom
 * dans doc.fichiers), tours de circuit (_approvals, dans l'ordre), entrées de l'historique (_history, dans l'ordre).
 */
export function chargerLeVecteur(magasin, doc, v, fichiers) {
  const Q = (n) => `vecteurs:${n}`;
  for (const [nom, f] of Object.entries(fichiers)) {
    magasin.inserer('_files', { id: `fichier-${nom}`, name: doc.fichiers[nom].split('/').at(-1), contentType: 'image/png', size: f.octets.length, content: f.octets.toString('base64') });
  }
  for (const [nomEntite, lignes] of Object.entries(v.donnees)) {
    const e = doc.entites[nomEntite];
    for (const ligne of lignes) {
      const enr = {};
      for (const [cle, valeur] of Object.entries(ligne)) {
        const d = e.membres[cle];
        enr[cle] = d && (d.type === 'image' || d.type === 'file') && typeof valeur === 'string'
          ? { id: `fichier-${valeur}`, name: doc.fichiers[valeur].split('/').at(-1), contentType: 'image/png', size: fichiers[valeur].octets.length }
          : valeur;
      }
      magasin.inserer(Q(nomEntite), enr);
    }
  }
  const ref = Q(doc.document.entity);
  for (const t of v.tours ?? []) magasin.inserer('_approvals', { id: t.id, entity: ref, record: v.enregistrement, circuit: t.circuit });
  (v.historique ?? []).forEach((h, i) => magasin.inserer('_history', { id: `h${i + 1}`, entity: ref, record: v.enregistrement, ...h }));
}
