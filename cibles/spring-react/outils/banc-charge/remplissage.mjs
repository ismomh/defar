// Remplissage d'une base de production avec des données FICTIVES : l'annuaire et quelques demandes modèles sont
// créés par l'API (l'application écrit elle-même ses circuits, son historique, ses notifications), puis chaque
// demande modèle est recopiée en SQL, avec toutes ses lignes du système, autant de fois qu'il le faut. Les copies
// changent d'identifiant, de demandeur (un agent de la même structure, donc le même responsable) et de date.
//
// Propre au projet examples/pilote-formulaires, sauf `recopieSql` et `nouveau`, que l'autre projet du banc reprend.
const MODULE = 'formulaires';
const MOTIF_REFUS = { motifRefus: 'Pièce illisible' };
const OBSERVATIONS = { observations: 'Dossier traité' };

const ENTITES = {
  DemandeTitresTransport: { table: 'formulaires_demande_titres_transport', enfants: ['formulaires_voyageur'], part: 0.45 },
  SituationFamille: { table: 'formulaires_situation_famille', enfants: ['formulaires_membre_famille'], part: 0.35 },
  NiveauAcces: { table: 'formulaires_niveau_acces', enfants: ['formulaires_zone_demandee'], part: 0.2 },
};

const jour = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
export const valeursDe = {
  DemandeTitresTransport: () => ({
    motifVoyage: 'MISSION', lieuDepart: 'Ville Fictive', lieuDestination: 'Autre Ville', dateDepart: jour(30), dateRetour: jour(40),
    voyageurs: [{ nomComplet: 'Voyageur Fictif', qualite: 'AGENT' }],
  }),
  SituationFamille: () => ({
    natureEvenement: 'MARIAGE', dateEvenement: jour(-10), situationMatrimoniale: 'MARIE', certifie: true,
    membres: [{ nomComplet: 'Conjoint Fictif', lienParente: 'CONJOINT', aCharge: false }],
  }),
  NiveauAcces: () => ({ niveauDemande: 'N2', dateDebut: jour(5), motif: 'Maintenance', zones: [{ zone: 'Atelier', plage: 'JOUR' }] }),
};

/**
 * Demandes modèles : qui demande, les actes joués, et le poids de l'état dans l'année. `ouverte` : demande encore
 * en cours, donc récente. Les parts des demandes en cours donnent environ 2 000 dossiers en attente pour 100 000
 * demandes par an, soit une semaine de retard.
 */
const TITRES = [
  { part: 0.93, actes: [['soumettre'], ['valider', '*'], ['valider', 'P-BUDG'], ['prendre-en-charge', 'P-PERS'], ['traiter', 'P-PERS', OBSERVATIONS]] },
  { part: 0.02, actes: [['soumettre'], ['refuser', '*', MOTIF_REFUS]] },
  { part: 0.02, actes: [['soumettre'], ['annuler']] },
  { part: 0.01, actes: [], ouverte: true },
  { part: 0.007, actes: [['soumettre']], ouverte: true },
  { part: 0.005, actes: [['soumettre'], ['valider', '*']], ouverte: true },
  { part: 0.005, actes: [['soumettre'], ['valider', '*'], ['valider', 'P-BUDG']], ouverte: true },
  { part: 0.003, actes: [['soumettre'], ['valider', '*'], ['valider', 'P-BUDG'], ['prendre-en-charge', 'P-PERS']], ouverte: true },
];
const FAMILLE = [
  { part: 0.94, actes: [['soumettre'], ['prendre-en-charge', 'P-PERS'], ['traiter', 'P-PERS', OBSERVATIONS]] },
  { part: 0.03, actes: [['soumettre'], ['prendre-en-charge', 'P-PERS'], ['rejeter', 'P-PERS', MOTIF_REFUS]] },
  { part: 0.01, actes: [], ouverte: true },
  { part: 0.012, actes: [['soumettre']], ouverte: true },
  { part: 0.008, actes: [['soumettre'], ['prendre-en-charge', 'P-PERS']], ouverte: true },
];
const ACCES = [
  { part: 0.95, actes: [['soumettre'], ['valider', '*'], ['valider', 'P-SEC'], ['prendre-en-charge', 'P-SEC-2'], ['traiter', 'P-SEC-2', OBSERVATIONS]] },
  { part: 0.03, actes: [['soumettre'], ['refuser', '*', MOTIF_REFUS]] },
  { part: 0.01, actes: [['soumettre']], ouverte: true },
  { part: 0.005, actes: [['soumettre'], ['valider', '*']], ouverte: true },
  { part: 0.005, actes: [['soumettre'], ['valider', '*'], ['valider', 'P-SEC']], ouverte: true },
];
const PLAN = [
  { entite: 'DemandeTitresTransport', demandeurs: { 'P-N1': 'P-LOG', 'P-S1': 'P-SUD' }, etats: TITRES },
  { entite: 'SituationFamille', demandeurs: { 'P-N1': null, 'P-S1': null }, etats: FAMILLE },
  { entite: 'NiveauAcces', demandeurs: { 'P-N1': 'P-LOG' }, etats: ACCES },
];

/** Crée par l'API les structures et les agents du jeu d'essai du projet, comme l'administrateur de l'annuaire. */
async function creerLAnnuaire(api, essai) {
  const lignes = (entite) => essai.data.filter((d) => d.entity === entite).flatMap((d) => d.rows);
  const structures = new Map();
  const agents = new Map();
  const dg = await api('P-ADM', 'POST', '/data/rh-socle/Structure', { code: 'DG', libelle: 'Direction générale' });
  structures.set('DG', dg.id);
  for (const { responsable: _, parent, ...s } of lignes('rh-socle:Structure')) {
    structures.set(s.code, (await api('P-ADM', 'POST', '/data/rh-socle/Structure', { ...s, parent: structures.get(parent) })).id);
  }
  for (const { structure, ...a } of lignes('rh-socle:Agent')) {
    if (a.matricule === 'P-ADM') continue; // personne n'écrit son propre rattachement
    agents.set(a.matricule, (await api('P-ADM', 'POST', '/data/rh-socle/Agent', { ...a, structure: structures.get(structure) })).id);
  }
  for (const s of lignes('rh-socle:Structure')) {
    await api('P-ADM', 'PATCH', `/data/rh-socle/Structure/${structures.get(s.code)}`, { responsable: agents.get(s.responsable), _version: 1 });
  }
}

/** Joue les demandes modèles ; rend pour chacune son identifiant, son demandeur et sa part. */
async function creerLesModeles(api) {
  const modeles = [];
  for (const { entite, demandeurs, etats } of PLAN) {
    const qui = Object.entries(demandeurs);
    for (const [demandeur, responsable] of qui) {
      for (const { part, actes, ouverte = false } of etats) {
        const chemin = `/data/${MODULE}/${entite}`;
        const { id } = await api(demandeur, 'POST', chemin, valeursDe[entite]());
        for (const [transition, par, values] of actes) {
          const acteur = par === '*' ? responsable : (par ?? demandeur);
          await api(acteur, 'POST', `${chemin}/${id}/transitions/${transition}`, values ? { values } : {});
        }
        modeles.push({ entite, id, demandeur, ouverte, part: ENTITES[entite].part * part / qui.length });
      }
    }
  }
  return modeles;
}

export const q = (texte) => `'${String(texte).replaceAll("'", "''")}'`;

/** Les étapes d'un circuit ouvert portent leurs dates dans le jsonb : elles reculent comme les colonnes. */
export const DECALER = `CREATE FUNCTION pg_temp.decaler(t text, d interval) RETURNS text LANGUAGE plpgsql AS $$
DECLARE m text; BEGIN
  FOR m IN SELECT DISTINCT r[1] FROM regexp_matches(t, '(\\d{4}-\\d\\d-\\d\\dT\\d\\d:\\d\\d:\\d\\d(?:\\.\\d+)?Z)', 'g') r LOOP
    t := replace(t, m, to_char((m::timestamptz - d) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  END LOOP; RETURN t; END $$;`;

/** Recopie des lignes d'une table du modèle vers chaque ligne de la table temporaire `copies` (id, agent, matricule, recul). */
export const recopieSql = (colonnesDe) => (table, condition, remplacements) => {
  const colonnes = colonnesDe(table).filter((c) => !['_ordre', 'rang'].includes(c.nom));
  const valeur = (c) => remplacements[c.nom]
    ?? (/^timestamp/.test(c.type) || c.type === 'date' ? `(x.${JSON.stringify(c.nom)} - c.recul)${c.type === 'date' ? '::date' : ''}` : `x.${JSON.stringify(c.nom)}`);
  return `INSERT INTO ${table} (${colonnes.map((c) => JSON.stringify(c.nom)).join(', ')}) SELECT ${colonnes.map(valeur).join(', ')}
    FROM copies c JOIN ${table} x ON ${condition} ORDER BY c.recul DESC;`;
};
export const nouveau = (colonne) => `md5(${colonne}::text || '/' || c.n)::uuid`;

/** Recopie des lignes du système d'un enregistrement : circuits, historique, notifications, événements, modifications. */
export function recopieDuSysteme(recopier, { id, demandeur, ouverte }) {
  const auteur = (colonne) => `CASE WHEN x.${colonne} = ${q(demandeur)} THEN c.matricule ELSE x.${colonne} END`;
  return [
    recopier('defar_approbation', `x.enregistrement = ${q(id)}`, {
      id: nouveau('x.id'), enregistrement: 'c.id', ouverte_par: auteur('ouverte_par'), close_par: auteur('close_par'),
      ...(ouverte ? { etapes: 'pg_temp.decaler(x.etapes::text, c.recul)::jsonb' } : {}),
    }),
    recopier('defar_historique', `x.enregistrement = ${q(id)}`, {
      id: nouveau('x.id'), enregistrement: 'c.id', circuit_ouvert: nouveau('x.circuit_ouvert'), par: auteur('par'),
    }),
    // Une notification sur deux environ n'est jamais ouverte : le compteur de la barre du haut les lit.
    recopier('defar_notification', `x.enregistrement = ${q(id)}`, {
      id: nouveau('x.id'), enregistrement: 'c.id::text', destinataire: auteur('destinataire'), lue: 'c.n % 2 = 0',
    }),
    recopier('defar_evenement', `x.enregistrement = ${q(id)}`, { id: nouveau('x.id'), enregistrement: 'c.id::text' }),
    // Journal des modifications : la demande et ses lignes, s'il est tenu (docs/conception-journal-probant.md).
    recopier('defar_modification', `(x.enregistrement = ${q(id)} OR x.contenants::text LIKE '%${id}%')`, {
      id: nouveau('x.id'), enregistrement: `CASE WHEN x.enregistrement = ${q(id)} THEN c.id ELSE ${nouveau('x.enregistrement')} END`,
      contenants: `replace(x.contenants::text, ${q(id)}, c.id::text)::jsonb`, contenu: `replace(x.contenu::text, ${q(id)}, c.id::text)::jsonb`, par: auteur('par'),
    }),
  ];
}

/** SQL de recopie des modèles : `total` demandes sur `annees` ans, `agents` agents fictifs de plus. */
function sqlDeRemplissage({ modeles, demandesParAn, annees, agents }, colonnesDe) {
  const sql = [
    'SET synchronous_commit = off;',
    `INSERT INTO rh_socle_agent (id, _cree_par, _cree_le, _modifie_par, _modifie_le, matricule, nom_complet, fonction, poste, date_embauche, structure_id)
     SELECT md5('agent' || n)::uuid, 'P-ADM', now(), 'P-ADM', now(), 'F-' || lpad(n::text, 5, '0'), 'Agent fictif ' || n, 'Agent', 'Poste ' || n, '2015-03-02', s.id
     FROM generate_series(1, ${agents}) n JOIN (SELECT id, row_number() OVER (ORDER BY code) - 1 AS r, count(*) OVER () AS nb FROM rh_socle_structure) s ON s.r = n % s.nb;`,
    `INSERT INTO defar_utilisateur (login, libelle, roles, premiere_connexion, derniere_connexion)
     SELECT matricule, nom_complet, '["agent"]', now(), now() FROM rh_socle_agent WHERE matricule LIKE 'F-%';`,
    // Agents de chaque structure, numérotés, pour tirer le demandeur d'une copie.
    `CREATE TEMP TABLE pool AS SELECT structure_id, id, matricule, row_number() OVER (PARTITION BY structure_id ORDER BY md5(id::text)) - 1 AS r,
       count(*) OVER (PARTITION BY structure_id) AS nb FROM rh_socle_agent WHERE date_embauche IS NOT NULL;`,
    DECALER,
  ];
  const recopier = recopieSql(colonnesDe);
  modeles.forEach(({ entite, id, demandeur, ouverte, part }, i) => {
    const { table, enfants } = ENTITES[entite];
    const n = Math.round(demandesParAn * part * (ouverte ? 1 : annees));
    const jours = ouverte ? 15 : 365 * annees;
    sql.push(`CREATE TEMP TABLE copies AS SELECT n, md5(${q(id)} || '/' || n)::uuid AS id, p.id AS agent, p.matricule,
        make_interval(secs => floor(((n - 0.5) / ${n}) * ${jours} * 86400)) AS recul
        FROM generate_series(1, ${n}) n CROSS JOIN (SELECT structure_id FROM rh_socle_agent WHERE matricule = ${q(demandeur)}) s
        JOIN pool p ON p.structure_id = s.structure_id AND p.r = (n * 7919 + ${i}) % p.nb;`);
    // Le demandeur, partout où son identifiant de connexion est écrit.
    const auteur = (colonne) => `CASE WHEN x.${colonne} = ${q(demandeur)} THEN c.matricule ELSE x.${colonne} END`;
    sql.push(recopier(table, `x.id = ${q(id)}`, {
      id: 'c.id', demandeur_id: 'c.agent', beneficiaire_id: 'c.agent', _cree_par: auteur('_cree_par'), _modifie_par: auteur('_modifie_par'),
      ...(entite === 'DemandeTitresTransport' ? { lieu_destination: "'Ville ' || (c.n % 500)" } : {}),
    }));
    for (const enfant of enfants) {
      const parent = colonnesDe(enfant).find((c) => c.reference === table).nom;
      sql.push(recopier(enfant, `x.${parent} = ${q(id)}`, { id: nouveau('x.id'), [parent]: 'c.id' }));
    }
    sql.push(...recopieDuSysteme(recopier, { id, demandeur, ouverte }));
    sql.push('DROP TABLE copies;');
  });
  sql.push('ANALYZE;');
  return sql.join('\n');
}

/** Annuaire et demandes modèles par l'API ; rend le SQL de recopie, à jouer application arrêtée. */
export async function preparer({ api, essai, ...tailles }) {
  await creerLAnnuaire(api, essai);
  const modeles = await creerLesModeles(api);
  return (colonnesDe) => sqlDeRemplissage({ modeles, ...tailles }, colonnesDe);
}
