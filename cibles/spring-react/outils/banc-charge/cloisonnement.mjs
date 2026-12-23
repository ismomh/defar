// Second projet du banc : examples/epreuve-cloisonnement, dont chaque liste de demandes de matériel est restreinte à
// la portée des rôles de la personne (son site, sa structure, les structures qui en dépendent, ou tout). Données
// FICTIVES : l'organigramme et les agents du projet, plus vingt sites de quatre antennes et leurs agents.
import { DECALER, nouveau, q, recopieDuSysteme, recopieSql } from './remplissage.mjs';

const DEMANDE = '/data/acces/DemandeMateriel';
const requete = (chemin, p) => `${chemin}?${new URLSearchParams(Object.entries(p).map(([k, v]) => [k, String(v)]))}`;
const auHasard = (liste) => liste[Math.floor(Math.random() * liste.length)];
const valeurs = () => ({ objet: 'Écran de remplacement', quantite: 1, lignes: [{ designation: 'Écran', quantite: 1 }] });

/** Demandes modèles d'un site qui a un gestionnaire, puis d'un site qui n'en a pas (sa demande attend). */
const ETATS = [
  { part: 0.94, actes: [['soumettre'], ['accorder', '*']] },
  { part: 0.03, actes: [['soumettre'], ['refuser', '*']] },
  { part: 0.01, actes: [], ouverte: true },
  { part: 0.02, actes: [['soumettre']], ouverte: true },
];
const PLAN = [{ demandeur: 'N101', gestionnaire: 'N105', site: 'SITE-NORD' }, { demandeur: 'S201', gestionnaire: 'S204', site: 'SITE-SUD' }];

export async function preparer({ api, essai, demandesParAn, annees, agents }) {
  const lignes = (entite) => essai.data.filter((d) => d.entity === entite).flatMap((d) => d.rows);
  const structures = new Map([['DG', (await api('D001', 'POST', '/data/rh-socle/Structure', { code: 'DG', libelle: 'Direction générale' })).id]]);
  for (const { _ref, parent, responsable, ...s } of lignes('rh-socle:Structure')) {
    structures.set(s.code, (await api('D001', 'POST', '/data/rh-socle/Structure', { ...s, parent: structures.get(parent) })).id);
  }
  for (const { _ref, structure, ...a } of lignes('rh-socle:Agent')) {
    if (a.matricule === 'D001') continue; // personne n'écrit son propre rattachement
    await api('D001', 'POST', '/data/rh-socle/Agent', { ...a, structure: structures.get(structure) });
  }
  const modeles = [];
  for (const { demandeur, gestionnaire, site } of PLAN) {
    for (const { part, actes, ouverte = false } of ETATS) {
      const { id } = await api(demandeur, 'POST', DEMANDE, valeurs());
      for (const [transition, par] of actes) await api(par ? gestionnaire : demandeur, 'POST', `${DEMANDE}/${id}/transitions/${transition}`, {});
      modeles.push({ id, demandeur, site, ouverte, part: part / PLAN.length });
    }
  }
  return (colonnesDe) => sqlDeRemplissage({ modeles, demandesParAn, annees, agents }, colonnesDe);
}

function sqlDeRemplissage({ modeles, demandesParAn, annees, agents }, colonnesDe) {
  const recopier = recopieSql(colonnesDe);
  const sql = [
    'SET synchronous_commit = off;', DECALER,
    `INSERT INTO rh_socle_structure (id, _cree_le, code, libelle, niveau, parent_id)
     SELECT md5('site' || n)::uuid, now(), 'SITE-F' || n, 'Site fictif ' || n, 'SITE', (SELECT id FROM rh_socle_structure WHERE code = 'DG') FROM generate_series(1, 20) n;`,
    `INSERT INTO rh_socle_structure (id, _cree_le, code, libelle, niveau, parent_id)
     SELECT md5('antenne' || n || '/' || a)::uuid, now(), 'ANT-F' || n || '-' || a, 'Antenne fictive ' || n || '-' || a, 'ANTENNE', md5('site' || n)::uuid
     FROM generate_series(1, 20) n, generate_series(1, 4) a;`,
    `INSERT INTO rh_socle_agent (id, _cree_le, matricule, nom_complet, structure_id)
     SELECT md5('agent' || n)::uuid, now(), 'F-' || lpad(n::text, 5, '0'), 'Agent fictif ' || n, s.id
     FROM generate_series(1, ${agents}) n JOIN (SELECT id, row_number() OVER (ORDER BY code) - 1 AS r, count(*) OVER () AS nb FROM rh_socle_structure) s ON s.r = n % s.nb;`,
    `INSERT INTO defar_utilisateur (login, libelle, roles, premiere_connexion, derniere_connexion)
     SELECT matricule, nom_complet, '["agent"]', now(), now() FROM rh_socle_agent WHERE matricule LIKE 'F-%';`,
    `INSERT INTO acces_equipement (id, _cree_le, libelle, statut, structure_id)
     SELECT md5('equipement' || n)::uuid, now(), 'Équipement fictif ' || n, 'EN_SERVICE', s.id
     FROM generate_series(1, 10000) n JOIN (SELECT id, row_number() OVER (ORDER BY code) - 1 AS r, count(*) OVER () AS nb FROM rh_socle_structure) s ON s.r = n % s.nb;`,
    // Les demandes en cours restent sur le site de leur modèle, dont le gestionnaire est désigné ; les autres vont partout.
    `CREATE TEMP TABLE pool AS WITH RECURSIVE arbre AS (
         SELECT id, code AS site FROM rh_socle_structure WHERE niveau = 'SITE' OR code = 'DG'
         UNION ALL SELECT s.id, a.site FROM rh_socle_structure s JOIN arbre a ON s.parent_id = a.id WHERE s.niveau = 'ANTENNE')
       SELECT a.id, a.matricule, r.site, row_number() OVER (PARTITION BY r.site ORDER BY a.matricule) - 1 AS r_site, count(*) OVER (PARTITION BY r.site) AS nb_site,
         row_number() OVER (ORDER BY md5(a.id::text)) - 1 AS r, count(*) OVER () AS nb FROM rh_socle_agent a JOIN arbre r ON r.id = a.structure_id;`,
  ];
  modeles.forEach(({ id, demandeur, site, ouverte, part }, i) => {
    const n = Math.round(demandesParAn * part * (ouverte ? 1 : annees));
    const jours = ouverte ? 15 : 365 * annees;
    sql.push(`CREATE TEMP TABLE copies AS SELECT n, md5(${q(id)} || '/' || n)::uuid AS id, p.id AS agent, p.matricule,
        make_interval(secs => floor(((n - 0.5) / ${n}) * ${jours} * 86400)) AS recul
        FROM generate_series(1, ${n}) n JOIN pool p ON ${ouverte ? `p.site = ${q(site)} AND p.r_site = (n * 7919 + ${i}) % p.nb_site` : `p.r = (n * 7919 + ${i}) % p.nb`};`);
    const auteur = (colonne) => `CASE WHEN x.${colonne} = ${q(demandeur)} THEN c.matricule ELSE x.${colonne} END`;
    sql.push(
      recopier('acces_demande_materiel', `x.id = ${q(id)}`, {
        id: 'c.id', demandeur_id: 'c.agent', _cree_par: auteur('_cree_par'), _modifie_par: auteur('_modifie_par'), objet: "'Matériel ' || (c.n % 500)",
      }),
      recopier('acces_ligne_materiel', `x.demande_id = ${q(id)}`, { id: nouveau('x.id'), demande_id: 'c.id' }),
      ...recopieDuSysteme(recopier, { id, demandeur, ouverte }),
      'DROP TABLE copies;',
    );
  });
  sql.push('ANALYZE;');
  return sql.join('\n');
}

const ouvrir = (m, qui) => Promise.all([
  m('session', 'lecture', qui, 'GET', '/meta/session'), m('modèle de l\'application', 'lecture', qui, 'GET', '/meta/app'),
  m('compteur des tâches', 'lecture', qui, 'GET', '/tasks/count'), m('compteur des notifications', 'lecture', qui, 'GET', '/notifications/count'),
]);
/** Liste des demandes telle que l'écran la demande, sous le nom de la portée qui la restreint. */
const lister = (m, qui, portee, p = {}) => m(`demandes, ${portee}`, 'lecture', qui, 'GET', requete(DEMANDE, {
  page: 1, size: 20, fields: 'objet,quantite,demandeur.nomComplet,statut', ...p,
}));
async function ouvrirUneFiche(m, qui, items) {
  if (!items.length) return null;
  const { id } = auHasard(items);
  const fiche = await m('fiche', 'lecture', qui, 'GET', `${DEMANDE}/${id}`);
  await m('historique', 'lecture', qui, 'GET', `${DEMANDE}/${id}/_history`);
  return fiche;
}

async function agent(m, qui) {
  await ouvrir(m, qui);
  await ouvrirUneFiche(m, qui, (await lister(m, qui, 'les siennes')).items);
  await m('choisir un équipement', 'lecture', qui, 'GET', requete('/data/acces/Equipement', { page: 1, size: 20, q: 'fictif' }));
  const creee = await m('créer une demande', 'ecriture', qui, 'POST', DEMANDE, valeurs());
  await m('modifier une demande', 'ecriture', qui, 'PATCH', `${DEMANDE}/${creee.id}`, { quantite: 2, _version: creee._version });
  await m('soumettre', 'ecriture', qui, 'POST', `${DEMANDE}/${creee.id}/transitions/soumettre`, {});
}
async function gestionnaire(m, qui) {
  await ouvrir(m, qui);
  const { items } = await m('mes tâches', 'lecture', qui, 'GET', '/tasks?page=1&size=20');
  await lister(m, qui, 'son site');
  await lister(m, qui, 'son site, soumises', { filter: JSON.stringify({ '==': [{ var: 'statut' }, 'SOUMISE'] }) });
  if (!items.length) return;
  const { id } = auHasard(items).record;
  const fiche = await m('fiche', 'lecture', qui, 'GET', `${DEMANDE}/${id}`);
  await m('accorder', 'ecriture', qui, 'POST', `${DEMANDE}/${id}/transitions/accorder`, { _version: fiche._version }, [409]);
}
/** Délais par étape sur toutes les années : le tableau de bord le plus lourd, demandé par --delais. */
const DELAIS = process.argv.includes('--delais');
/** --sans-journal : le même modèle sans journal des modifications, pour mesurer ce qu'il coûte. */
const JOURNAL = !process.argv.includes('--sans-journal');
const lecteur = (portee) => async function lecture(m, qui) {
  await ouvrir(m, qui);
  const premiere = await lister(m, qui, portee);
  await lister(m, qui, `${portee}, dernière page`, { page: Math.max(1, Math.ceil(premiere.total / 20)) });
  await lister(m, qui, `${portee}, recherche`, { q: `Matériel ${Math.floor(Math.random() * 500)}` });
  await m(`nombre par statut, ${portee}`, 'lecture', qui, 'GET', requete(`${DEMANDE}/aggregate`, { group: 'statut', measure: 'count' }));
  if (DELAIS) await m(`délais par étape, ${portee}`, 'lecture', qui, 'GET', requete(`${DEMANDE}/aggregate`, { source: 'steps', group: 'circuit,step', measure: 'count,avg:duration,max:duration' }));
  const fiche = await ouvrirUneFiche(m, qui, premiere.items);
  if (!JOURNAL || portee !== 'toutes') return; // seul le contrôleur a le droit de lire le journal
  const { total } = await m('modifications d\'une demande', 'lecture', qui, 'GET', `${DEMANDE}/${fiche.id}/_changes`);
  if (!total) throw new Error('Une demande sans entrée au journal : la mesure ne porterait sur rien.');
  await m('suppressions et exports', 'lecture', qui, 'GET', `${DEMANDE}/_changes?kind=deleted,exported`);
};

/** Quatre agents, deux gestionnaires de site, quatre lecteurs : un par forme de portée, plus un second à sa structure. */
export const PERSONNES = [
  ['N101', agent], ['N101', agent], ['S201', agent], ['S201', agent], ['N105', gestionnaire], ['S204', gestionnaire],
  ['N103', lecteur('sa structure et dessous')], ['N106', lecteur('sa structure')], ['S205', lecteur('sa structure')], ['D001', lecteur('toutes')],
];
