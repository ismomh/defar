package defar.socle.donnees;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.modele.Entite;
import defar.socle.modele.ErreurModele;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.SorteRelation;
import defar.socle.modele.TypeAttribut;

/**
 * Schéma PostgreSQL d'une application, déduit de son modèle et décrit comme une donnée : une table par
 * entité, des tables de liaison pour les relations à plusieurs-plusieurs, les tables du système. Les
 * noms suivent {@link Nommage}. Trois usages : créer le schéma ({@link SchemaSql}), écrire la migration
 * d'une version du modèle à la suivante, et vérifier au démarrage que la base correspond au modèle.
 *
 * <p>Choix :
 * <ul>
 * <li>les contraintes d'une donnée valide (obligatoire, longueur, bornes) restent au moteur, qui les
 * signale toutes ensemble avec les messages du modèle ; la base garde ce qui protège l'intégrité :
 * clés étrangères, unicité, codes d'une énumération ;</li>
 * <li>les clés étrangères sont vérifiées à la fin de la transaction ({@code DEFERRABLE INITIALLY
 * DEFERRED}) : deux entités peuvent se désigner l'une l'autre, et un jeu de données se charge dans
 * n'importe quel ordre ;</li>
 * <li>l'unicité d'un attribut ne porte que sur les enregistrements vivants quand l'entité a la
 * suppression logique (index partiel).</li>
 * </ul>
 *
 * @param langueDuTri langue de la collation de tri des listes ({@link Nommage#COLLATION_TRI})
 * @param tables      tables par nom, dans l'ordre de création
 */
public record Schema(String langueDuTri, Map<String, Table> tables) {

    /**
     * Une table.
     *
     * @param clePrimaire colonnes de la clé primaire
     */
    public record Table(String nom, List<Colonne> colonnes, List<String> clePrimaire, List<Index> index, List<CleEtrangere> clesEtrangeres) {

        /** Colonne de ce nom, ou {@code null}. */
        public Colonne colonne(String nom) {
            return colonnes.stream().filter(c -> c.nom().equals(nom)).findFirst().orElse(null);
        }
    }

    /**
     * Une colonne.
     *
     * @param type   type PostgreSQL ({@code text}, {@code bigint}, {@code timestamptz}…)
     * @param nonNul {@code NOT NULL}
     * @param defaut expression de la valeur par défaut, ou {@code null}
     * @param codes  codes permis (attribut d'énumération, contrainte {@code CHECK}), ou {@code null}
     */
    public record Colonne(String nom, String type, boolean nonNul, String defaut, List<String> codes) {

        /** Nom de la contrainte des codes permis. */
        public String contrainteDesCodes(String table) {
            return Nommage.objet("ck", table, nom);
        }
    }

    /**
     * Index sur une colonne ; {@code condition} est la clause {@code WHERE} d'un index partiel, ou vide ;
     * {@code definition}, vide pour un index ordinaire, est ce qui suit {@code ON table} pour un index d'une autre forme
     * (méthode, plusieurs colonnes) : réservée aux tables du système, qu'aucun renommage ne touche.
     */
    public record Index(String nom, String colonne, boolean unique, String condition, String definition) {

        public Index(String nom, String colonne, boolean unique, String condition) {
            this(nom, colonne, unique, condition, "");
        }
    }

    /** Clé étrangère vers l'identifiant d'une table ; {@code cascade} : supprimée avec la ligne désignée. */
    public record CleEtrangere(String nom, String colonne, String cible, boolean cascade) {
    }

    /**
     * Version des tables du système que le socle crée. Elle change quand le socle ajoute ou modifie une
     * table du système : une base créée avant n'a pas les tables de la version courante, et la migration
     * suivante les ajoute (l'historique des migrations dit la version de chaque migration).
     * <ul>
     * <li>1 : {@code defar_fichier}, {@code defar_evenement}, {@code defar_approbation},
     * {@code defar_notification}, {@code defar_echec} ;</li>
     * <li>2 : plus {@code defar_utilisateur}, l'annuaire de la production (7 décembre 2026) ;</li>
     * <li>3 : plus {@code defar_donnee_initiale}, les lignes des données de référence déjà installées en
     * production (7 décembre 2026) ;</li>
     * <li>4 : primitives d'exécution (8 décembre 2026, docs/conception-primitives.md) : colonne
     * {@code profondeur} de {@code defar_evenement} ; {@code defar_echec} accepte un échec sans abonnement
     * ni événement (minuteur en échec, chaîne trop longue) et gagne la colonne {@code minuteur} ; plus
     * {@code defar_minuteur} (état des minuteurs), {@code defar_appel} (file des appels sortants) et
     * {@code defar_tentative} (journal des tentatives) ;</li>
     * <li>5 : paramètres applicatifs (8 décembre 2026, docs/conception-parametres.md) : plus
     * {@code defar_parametre} (valeur courante, une ligne par paramètre changé au moins une fois, jamais
     * effacée) et {@code defar_parametre_journal} (une ligne par changement effectif) ;</li>
     * <li>6 : historique des actes du cycle de vie (14 décembre 2026, docs/conception-documents.md, chantier 18) :
     * plus {@code defar_historique} (une ligne par acte, en ajout seul, jamais purgée) ; la migration qui la crée
     * reconstitue les circuits déjà clos de {@code defar_approbation} ({@code source} « reconstitue »).</li>
     * <li>7 : documents d'un enregistrement (15 décembre 2026, docs/conception-documents.md, étape 5) : colonnes de
     * {@code defar_fichier} pour la marque d'un document figé ({@code produit_document}, {@code produit_enregistrement},
     * {@code produit_sha256}, {@code produit_code}, cherché par un index) et pour celle d'un spécimen de signature
     * ({@code specimen}, faux par défaut, jamais remis à faux).</li>
     * <li>8 : références séquentielles (15 décembre 2026, docs/conception-documents.md, étape 8) : plus
     * {@code defar_compteur} (clé {@code (attribut, periode)}, valeur {@code bigint}), avancé par
     * {@code INSERT … ON CONFLICT DO UPDATE … RETURNING} dans la transaction de l'acte.</li>
     * <li>9 : reprise de données (17 décembre 2026, docs/conception-reprise.md, étape 3) : plus {@code defar_reprise}
     * (un lot par ligne : reprise, statut, auteur, fichier, empreintes du modèle, de la déclaration et du plan, plan
     * ligne à ligne, comptes, exemptions) et {@code defar_reprise_ligne} (compte rendu ligne à ligne, erreurs et
     * avertissements, avec l'enregistrement et sa version écrite pour une ligne écrite d'un lot appliqué), écrites dans la
     * transaction du lot, hors du point de reprise annulé du jugement ; colonne {@code auteur_declare} de
     * {@code defar_approbation} (auteur d'origine d'un circuit ouvert par une reprise, écarté des approbateurs).</li>
     * <li>10 : tenue en charge (22 décembre 2026, docs/tenue-en-charge.md) : index seuls, aucune colonne. Approbateurs
     * d'un circuit (GIN sur {@code etapes}), notifications d'une personne dans leur ordre, et non lues.</li>
     * <li>11 : version servie (22 décembre 2026, docs/conception-mise-a-jour.md, M1) : plus {@code defar_version}, une ligne
     * par migration jouée (application, version, empreinte du modèle), écrite par la migration elle-même.</li>
     * <li>12 : envoi des courriels (22 décembre 2026, docs/conception-courriels.md, C6) : plus {@code defar_courriel}, une
     * ligne par notification à envoyer, sans texte ni adresse.</li>
     * <li>13 : circuits gardés (22 décembre 2026, docs/conception-mise-a-jour.md, M7) : colonne {@code definition} de
     * {@code defar_approbation}, la version dont le circuit suit encore la définition ({@code formerCircuits} du modèle),
     * vide pour un circuit de la version servie.</li>
     * <li>14 : remplacement d'un approbateur absent (22 décembre 2026, docs/conception-remplacements.md) : plus
     * {@code defar_remplacement}, une ligne par période déclarée, jamais modifiée ni supprimée, seulement arrêtée.</li>
     * <li>15 : journal des modifications (22 décembre 2026, docs/conception-journal-probant.md) : plus
     * {@code defar_modification}, une ligne par écriture d'une entité suivie et par export, en ajout seul, jamais purgée.</li>
     * <li>16 : rejeu d'une réaction en échec (2 janvier 2027, docs/conception-actions-metier.md, étape 2) : colonnes
     * {@code rejeu_demande_le}, écrite par l'exploitant, et {@code rejoue_le} de {@code defar_echec}.</li>
     * </ul>
     */
    public static final int VERSION_SYSTEME = 16;

    /** Schéma complet d'un modèle, avec les tables du système de la version courante. */
    public static Schema de(Modele modele) {
        return de(modele, VERSION_SYSTEME);
    }

    /**
     * Schéma complet d'un modèle, avec les tables du système d'une version donnée : celle d'une base créée
     * par un socle plus ancien, pour écrire la migration qui la met à jour.
     */
    public static Schema de(Modele modele, int versionSysteme) {
        if (versionSysteme < 1 || versionSysteme > VERSION_SYSTEME) {
            throw new IllegalArgumentException("version des tables du système inconnue : " + versionSysteme + " (1 à " + VERSION_SYSTEME + ")");
        }
        Construction construction = new Construction(modele);
        construction.systeme(versionSysteme);
        modele.entites().values().forEach(construction::entite);
        return new Schema(modele.app().langue(), java.util.Collections.unmodifiableMap(construction.tables));
    }

    /** Construction du schéma depuis le modèle. */
    private static final class Construction {

        private final Modele modele;
        private final Map<String, Table> tables = new LinkedHashMap<>();

        Construction(Modele modele) {
            this.modele = modele;
        }

        void entite(Entite entite) {
            String table = Nommage.table(entite);
            // nom de colonne → membre qui l'a pris, pour refuser deux membres que la convention confond
            Map<String, String> prises = new HashMap<>();
            for (String technique : List.of(Nommage.ID, Nommage.ORDRE, Nommage.VERSION, Nommage.SUPPRIME, Nommage.CREE_PAR, Nommage.CREE_LE,
                    Nommage.MODIFIE_PAR, Nommage.MODIFIE_LE)) {
                prises.put(technique, technique);
            }
            List<Colonne> colonnes = new ArrayList<>();
            List<Index> index = new ArrayList<>();
            List<CleEtrangere> cles = new ArrayList<>();
            colonnes.add(new Colonne(Nommage.ID, "uuid", true, null, null));
            colonnes.add(new Colonne(Nommage.ORDRE, "bigint", true, "nextval('" + Nommage.SEQUENCE_ORDRE + "')", null));
            colonnes.add(new Colonne(Nommage.VERSION, "integer", true, "1", null));
            boolean suppressionLogique = entite.comportements().suppressionLogique();
            if (suppressionLogique) {
                colonnes.add(new Colonne(Nommage.SUPPRIME, "boolean", true, "false", null));
            }
            if (entite.comportements().audit()) {
                colonnes.add(new Colonne(Nommage.CREE_PAR, "text", false, null, null));
                colonnes.add(new Colonne(Nommage.CREE_LE, "timestamptz", false, null, null));
                colonnes.add(new Colonne(Nommage.MODIFIE_PAR, "text", false, null, null));
                colonnes.add(new Colonne(Nommage.MODIFIE_LE, "timestamptz", false, null, null));
            }
            index.add(index(table, Nommage.ORDRE, false, ""));
            String vivants = suppressionLogique ? "NOT " + Nommage.citer(Nommage.SUPPRIME) : "";

            for (Membre membre : entite.membres().values()) {
                if (membre.estCalcule()) {
                    continue; // un attribut calculé n'est pas enregistré
                }
                if (membre.relation() == SorteRelation.MANY_TO_MANY) {
                    if (modele.porteLaRelation(entite, membre)) {
                        liaison(entite, membre);
                    }
                    continue;
                }
                if (membre.estRelation() && !modele.porteLaRelation(entite, membre)) {
                    continue; // la relation est portée par l'autre côté
                }
                String colonne = Nommage.colonne(membre);
                String deja = prises.put(colonne, membre.nom());
                if (deja != null) {
                    throw new ErreurModele("entité « " + entite.ref() + " » : « " + deja + " » et « " + membre.nom() + " » donnent la même colonne « " + colonne + " »");
                }
                colonnes.add(new Colonne(colonne, TypeSql.de(membre).sql(), false, null, codesPermis(membre)));
                if (membre.estRelation()) {
                    cles.add(cle(table, colonne, Nommage.table(modele.entite(membre.cible())), false));
                    // Pas d'unicité sur une relation un-à-un : le moteur de référence ne la contrôle pas.
                    index.add(index(table, colonne, false, ""));
                } else if (membre.type().estFichier()) {
                    cles.add(cle(table, colonne, Nommage.TABLE_FICHIERS, false));
                    index.add(index(table, colonne, false, ""));
                } else if (membre.unique()) {
                    index.add(index(table, colonne, true, vivants));
                }
            }
            ajouter(new Table(table, List.copyOf(colonnes), List.of(Nommage.ID), List.copyOf(index), List.copyOf(cles)));
        }

        /** Codes permis d'un attribut d'énumération, ou {@code null}. */
        private List<String> codesPermis(Membre membre) {
            if (membre.type() != TypeAttribut.ENUM) {
                return null;
            }
            var enumeration = modele.enumerations().get(membre.enumeration());
            if (enumeration == null) {
                throw new ErreurModele("énumération inconnue : " + membre.enumeration());
            }
            return List.copyOf(enumeration.codes());
        }

        /** Table de liaison : une ligne par enregistrement désigné, dans l'ordre où la relation les donne. */
        private void liaison(Entite entite, Membre relation) {
            String table = Nommage.tableDeLiaison(entite, relation);
            ajouter(new Table(table, List.of(
                    new Colonne(Nommage.LIAISON_SOURCE, "uuid", true, null, null),
                    new Colonne(Nommage.LIAISON_CIBLE, "uuid", true, null, null),
                    new Colonne(Nommage.LIAISON_RANG, "integer", true, null, null)),
                    List.of(Nommage.LIAISON_SOURCE, Nommage.LIAISON_CIBLE),
                    List.of(index(table, Nommage.LIAISON_CIBLE, false, "")),
                    List.of(cle(table, Nommage.LIAISON_SOURCE, Nommage.table(entite), true),
                            cle(table, Nommage.LIAISON_CIBLE, Nommage.table(modele.entite(relation.cible())), false))));
        }

        /**
         * Tables du système, calquées sur celles du moteur de référence ({@code _events}, {@code _approvals},
         * {@code _notifications}, {@code _failures}, {@code _files}), plus l'annuaire de la production
         * ({@code defar_utilisateur}, que la référence tient en mémoire : ses personas). Les étapes d'un circuit sont en
         * {@code jsonb} (on y cherche les approbateurs) ; la charge d'un événement et les erreurs d'un échec
         * en {@code json}, qui garde l'ordre des champs tel qu'il a été écrit. L'enregistrement d'un
         * événement ou d'une notification est un texte : un tiers peut le désigner par un identifiant quelconque.
         */
        void systeme(int version) {
            Colonne id = new Colonne(Nommage.ID, "uuid", true, null, null);
            Colonne rang = new Colonne("rang", "bigint", true, "nextval('" + Nommage.SEQUENCE_ORDRE + "')", null);
            List<Colonne> fichiers = new java.util.ArrayList<>(List.of(id,
                    requis("nom", "text"), requis("type_contenu", "text"), requis("taille", "bigint"),
                    // contenu vide quand le fichier est rangé hors de la base (stockage « disque »)
                    facultatif("contenu", "bytea"),
                    facultatif("depose_par", "text"), requis("depose_le", "timestamptz")));
            List<Index> indexDesFichiers = new java.util.ArrayList<>();
            if (version >= 7) {
                // Document figé (action produce) : document, enregistrement, empreinte du PDF et code de vérification,
                // vides pour un fichier déposé. Spécimen de signature : marque posée quand le fichier devient la valeur
                // d'un attribut renderOnly, jamais retirée (le fichier n'est alors servi à personne).
                fichiers.addAll(List.of(facultatif("produit_document", "text"), facultatif("produit_enregistrement", "text"),
                        facultatif("produit_sha256", "text"), facultatif("produit_code", "text"),
                        new Colonne("specimen", "boolean", true, "false", null)));
                indexDesFichiers.add(index(Nommage.TABLE_FICHIERS, "produit_code", false, ""));
            }
            ajouter(new Table(Nommage.TABLE_FICHIERS, fichiers, List.of(Nommage.ID), indexDesFichiers, List.of()));
            List<Colonne> evenements = new java.util.ArrayList<>(List.of(id, rang,
                    requis("evenement", "text"), requis("version", "integer"), facultatif("entite", "text"), facultatif("enregistrement", "text"),
                    requis("charge", "json"), requis("emis_le", "timestamptz"), new Colonne("livre", "boolean", true, "false", null)));
            if (version >= 4) {
                // Profondeur dans la chaîne des réactions : 0 pour une action, un minuteur ou un tiers.
                evenements.add(new Colonne("profondeur", "integer", true, "0", null));
            }
            ajouter(new Table(Nommage.TABLE_EVENEMENTS, evenements,
                    List.of(Nommage.ID),
                    // La livraison et la reprise périodique lisent les événements en attente, dans l'ordre d'émission.
                    List.of(new Index("ix_" + Nommage.TABLE_EVENEMENTS + "_en_attente", "rang", false, "NOT " + Nommage.citer("livre"))),
                    List.of()));
            List<Colonne> approbations = new java.util.ArrayList<>(List.of(id, rang,
                    requis("entite", "text"), requis("enregistrement", "uuid"), requis("workflow", "text"), requis("transition", "text"),
                    requis("circuit", "text"), requis("statut", "text"), facultatif("ouverte_par", "text"), requis("ouverte_le", "timestamptz"),
                    facultatif("close_par", "text"), facultatif("close_le", "timestamptz"), requis("etapes", "jsonb")));
            if (version >= 9) {
                // Circuit ouvert par une reprise de données : l'auteur d'origine déclaré par le fichier, écarté des
                // approbateurs comme l'auteur de la demande (docs/conception-reprise.md, décision 6).
                approbations.add(facultatif("auteur_declare", "text"));
            }
            if (version >= 13) {
                approbations.add(facultatif("definition", "text"));
            }
            List<Index> indexDesApprobations = new java.util.ArrayList<>(List.of(
                    index(Nommage.TABLE_APPROBATIONS, "enregistrement", false, ""), index(Nommage.TABLE_APPROBATIONS, "statut", false, "")));
            if (version >= 10) {
                // « Est-il approbateur désigné ? » se demande à chaque liste : sans index, tous les circuits seraient relus.
                indexDesApprobations.add(new Index("ix_" + Nommage.TABLE_APPROBATIONS + "_etapes", "etapes", false, "",
                        "USING gin (" + Nommage.citer("etapes") + " jsonb_path_ops)"));
            }
            ajouter(new Table(Nommage.TABLE_APPROBATIONS, approbations,
                    List.of(Nommage.ID),
                    indexDesApprobations, List.of()));
            ajouter(new Table(Nommage.TABLE_NOTIFICATIONS, List.of(id, rang,
                    requis("destinataire", "text"), requis("modele", "text"), facultatif("libelle", "text"), requis("canaux", "jsonb"),
                    facultatif("sujet", "text"), facultatif("corps", "text"), facultatif("entite", "text"), facultatif("enregistrement", "text"),
                    facultatif("ecran", "text"), requis("emise_le", "timestamptz"), new Colonne("lue", "boolean", true, "false", null)),
                    List.of(Nommage.ID),
                    version < 10 ? List.of(index(Nommage.TABLE_NOTIFICATIONS, "destinataire", false, "")) : List.of(
                            // La boîte se lit par pages, la plus récente d'abord ; le compteur des non lues, toutes les 30 secondes.
                            new Index("ix_" + Nommage.TABLE_NOTIFICATIONS + "_boite", "destinataire", false, "",
                                    "(" + Nommage.citer("destinataire") + ", " + Nommage.citer("rang") + ")"),
                            new Index("ix_" + Nommage.TABLE_NOTIFICATIONS + "_non_lues", "destinataire", false, "NOT " + Nommage.citer("lue"),
                                    "(" + Nommage.citer("destinataire") + ", " + Nommage.citer("rang") + ") INCLUDE (" + Nommage.citer("canaux") + ")")),
                    List.of()));
            if (version >= 4) {
                // Un échec de minuteur n'a ni abonnement ni événement ; une chaîne trop longue n'a pas d'abonnement.
                List<Colonne> echecs = new java.util.ArrayList<>(List.of(id, rang,
                        facultatif("abonnement", "text"), facultatif("evenement", "text"), facultatif("evenement_id", "uuid"),
                        requis("survenu_le", "timestamptz"), requis("code", "text"), facultatif("message", "text"), requis("erreurs", "json"),
                        facultatif("minuteur", "text")));
                if (version >= 16) {
                    echecs.add(facultatif("rejeu_demande_le", "timestamptz"));
                    echecs.add(facultatif("rejoue_le", "timestamptz"));
                }
                ajouter(new Table(Nommage.TABLE_ECHECS, echecs, List.of(Nommage.ID), List.of(), List.of()));
            } else {
                ajouter(new Table(Nommage.TABLE_ECHECS, List.of(id, rang,
                        requis("abonnement", "text"), requis("evenement", "text"), requis("evenement_id", "uuid"), requis("survenu_le", "timestamptz"),
                        requis("code", "text"), facultatif("message", "text"), requis("erreurs", "json")),
                        List.of(Nommage.ID), List.of(), List.of()));
            }
            if (version >= 2) {
                // Annuaire : une ligne par identifiant de connexion, réécrite à chaque présentation d'un jeton
                // (libellé et rôles applicatifs du dernier jeton) ; les rôles en jsonb, cherchés par « @> ».
                ajouter(new Table(Nommage.TABLE_UTILISATEURS, List.of(
                        requis("login", "text"), facultatif("libelle", "text"), requis("roles", "jsonb"),
                        requis("premiere_connexion", "timestamptz"), requis("derniere_connexion", "timestamptz")),
                        List.of("login"), List.of(), List.of()));
            }
            if (version >= 3) {
                // Données de référence installées : une ligne par enregistrement d'un jeu « seed » pris en compte (créé, ou
                // trouvé déjà là), pour ne l'installer qu'une fois, même s'il est ensuite modifié ou supprimé.
                // Une ligne est désignée par son identité dans le jeu (clé métier, nom ou rang), qui survit au renommage de l'entité.
                ajouter(new Table(Nommage.TABLE_DONNEES_INITIALES, List.of(
                        requis("entite", "text"), requis("identite", "text"), requis("enregistrement", "uuid"), requis("version", "text"),
                        requis("installee_le", "timestamptz"), requis("creee", "boolean")),
                        List.of("entite", "identite"), List.of(), List.of()));
            }
            if (version >= 4) {
                // État des minuteurs : une ligne par minuteur, insérée à l'initialisation (ON CONFLICT DO NOTHING),
                // relue FOR UPDATE SKIP LOCKED à chaque passage.
                ajouter(new Table(Nommage.TABLE_MINUTEURS, List.of(
                        requis("id", "text"), requis("empreinte", "text"), requis("derniere", "timestamptz"), requis("executions", "integer")),
                        List.of("id"), List.of(), List.of()));
                // File des appels sortants : le corps est figé à la mise en file ; bail d'une tentative en cours.
                ajouter(new Table(Nommage.TABLE_APPELS, List.of(id, rang,
                        requis("service", "text"), requis("operation", "text"), requis("methode", "text"), requis("chemin", "text"),
                        facultatif("corps", "json"), requis("cle", "text"), requis("etat", "text"), requis("tentative", "integer"),
                        requis("prochaine", "timestamptz"), facultatif("bail", "timestamptz"), requis("profondeur", "integer"),
                        requis("evenement", "text"), requis("evenement_id", "uuid"), requis("abonnement", "text"),
                        facultatif("entite", "text"), facultatif("enregistrement", "text"), requis("valeurs", "json"),
                        facultatif("derniere_erreur", "json"), requis("cree_le", "timestamptz"), facultatif("termine_le", "timestamptz")),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_APPELS, "etat", false, "")),
                        List.of()));
                // Journal des tentatives (GET /api/essai/appels à l'essai ; suivi en production), sans en-têtes.
                ajouter(new Table(Nommage.TABLE_TENTATIVES, List.of(id, rang,
                        requis("appel", "uuid"), requis("service", "text"), requis("operation", "text"), requis("tentative", "integer"),
                        requis("methode", "text"), requis("chemin", "text"), facultatif("corps", "json"), requis("cle", "text"),
                        facultatif("statut", "integer"), requis("delai_depasse", "boolean"), requis("interrompue", "boolean"),
                        requis("issue", "text"), requis("survenue_le", "timestamptz"), requis("evenement", "text"),
                        requis("evenement_id", "uuid"), requis("abonnement", "text")),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_TENTATIVES, "appel", false, "")),
                        List.of()));
            }
            if (version >= 5) {
                // Paramètres applicatifs : la ligne d'un paramètre est créée au premier changement (ou, verrouillée,
                // à la première écriture : INSERT … ON CONFLICT DO NOTHING puis SELECT … FOR UPDATE) et jamais effacée ;
                // valeur vide quand le paramètre est à son défaut. Clé : la référence « module:nom » en deux colonnes.
                ajouter(new Table(Nommage.TABLE_PARAMETRES, List.of(
                        requis("module", "text"), requis("nom", "text"), facultatif("valeur", "jsonb"), requis("est_defaut", "boolean"),
                        requis("version", "integer"), facultatif("modifie_par", "text"), facultatif("modifie_le", "timestamptz")),
                        List.of("module", "nom"), List.of(), List.of()));
                // Journal : avant et après sont les valeurs effectives (le défaut pour un retour au défaut) ; auteur vide : le système.
                ajouter(new Table(Nommage.TABLE_JOURNAL_PARAMETRES, List.of(id, rang,
                        requis("module", "text"), requis("nom", "text"), requis("modifie_le", "timestamptz"), facultatif("modifie_par", "text"),
                        facultatif("avant", "jsonb"), facultatif("apres", "jsonb"), requis("retour_au_defaut", "boolean")),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_JOURNAL_PARAMETRES, "nom", false, "")),
                        List.of()));
            }
            if (version >= 6) {
                // Historique des actes du cycle de vie (docs/execution.md, « Historique ») : en ajout seul, jamais purgé ;
                // l'ordre de lecture est le rang d'insertion. Personne, libellés et valeurs figés à l'acte ; noms de
                // transition, de circuit et d'étape en texte, comme dans defar_approbation.
                ajouter(new Table(Nommage.TABLE_HISTORIQUE, List.of(id, rang,
                        requis("entite", "text"), requis("enregistrement", "uuid"), requis("sorte", "text"), requis("instant", "timestamptz"),
                        facultatif("par", "text"), requis("par_libelle", "text"),
                        facultatif("transition", "text"), facultatif("circuit", "text"), facultatif("circuit_ouvert", "uuid"),
                        facultatif("etape", "text"), facultatif("etape_rang", "integer"), facultatif("issue", "text"),
                        facultatif("etat_depart", "text"), facultatif("etat_arrivee", "text"), facultatif("etape_ouverte_le", "timestamptz"),
                        requis("libelles", "jsonb"), facultatif("valeurs", "jsonb"), requis("source", "text")),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_HISTORIQUE, "enregistrement", false, "")),
                        List.of()));
            }
            if (version >= 8) {
                // Compteurs des références séquentielles (docs/execution.md, « Références séquentielles ») : attribut
                // « module:Entité.attribut », période « 2027 », « 2027-03 » ou vide (période unique) ; la valeur est le
                // dernier rang attribué ou porté par une ligne chargée. La ligne verrouillée par l'INSERT … ON CONFLICT
                // le reste jusqu'à la fin de la transaction de l'acte : deux attributions concurrentes se suivent.
                ajouter(new Table(Nommage.TABLE_COMPTEURS, List.of(
                        requis("attribut", "text"), requis("periode", "text"), requis("valeur", "bigint")),
                        List.of("attribut", "periode"), List.of(), List.of()));
            }
            if (version >= 12) {
                // File des courriels : écrite avec la notification ; ni le texte ni l'adresse n'y sont recopiés.
                ajouter(new Table(Nommage.TABLE_COURRIELS, List.of(id, rang,
                        requis("notification", "uuid"), requis("etat", "text"), requis("tentative", "integer"), requis("prochaine", "timestamptz"),
                        facultatif("bail", "timestamptz"), facultatif("derniere_erreur", "text"), requis("cree_le", "timestamptz"),
                        facultatif("termine_le", "timestamptz")),
                        List.of(Nommage.ID),
                        List.of(new Index("ix_" + Nommage.TABLE_COURRIELS + "_en_attente", "prochaine", false, Nommage.citer("termine_le") + " IS NULL")),
                        List.of()));
            }
            if (version >= 14) {
                // Remplacements : lus à chaque requête par les personnes en cours ; « annonce » : le remplaçant a été
                // prévenu du début de sa période.
                ajouter(new Table(Nommage.TABLE_REMPLACEMENTS, List.of(id, rang,
                        requis("absent", "text"), requis("remplacant", "text"), requis("du", "date"), requis("au", "date"), facultatif("modules", "jsonb"),
                        requis("cree_par", "text"), requis("cree_le", "timestamptz"), facultatif("arrete_par", "text"), facultatif("arrete_le", "timestamptz"),
                        new Colonne("annonce", "boolean", true, "false", null)),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_REMPLACEMENTS, "remplacant", false, ""), index(Nommage.TABLE_REMPLACEMENTS, "absent", false, "")),
                        List.of()));
            }
            if (version >= 15) {
                // Journal des modifications (docs/execution.md, « Journal des modifications ») : un enregistrement se lit avec
                // ceux qu'il contient (GIN sur « contenants ») ; suppressions et exports se lisent par entité, page à page.
                ajouter(new Table(Nommage.TABLE_MODIFICATIONS, List.of(id, rang,
                        requis("entite", "text"), facultatif("enregistrement", "uuid"), requis("sorte", "text"), requis("instant", "timestamptz"),
                        facultatif("par", "text"), requis("par_libelle", "text"), requis("contenants", "jsonb"), facultatif("transition", "text"),
                        facultatif("valeurs", "jsonb"), requis("contenu", "jsonb"), requis("source", "text"), facultatif("requete", "text")),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_MODIFICATIONS, "enregistrement", false, ""),
                                new Index("ix_" + Nommage.TABLE_MODIFICATIONS + "_contenants", "contenants", false, "",
                                        "USING gin (" + Nommage.citer("contenants") + " jsonb_path_ops)"),
                                new Index("ix_" + Nommage.TABLE_MODIFICATIONS + "_sorte", "entite", false, "",
                                        "(" + Nommage.citer("entite") + ", " + Nommage.citer("sorte") + ", " + Nommage.citer("rang") + ")")),
                        List.of()));
            }
            if (version >= 9) {
                // Reprise de données (docs/execution.md, « Reprise de données ») : le lot et son compte rendu, écrits dans la
                // transaction du lot, hors du point de reprise annulé du jugement (docs/cibles/spring-react.md, « Reprise de
                // données », Journal), réécrits à l'application. La
                // marque _import d'un enregistrement se lit par ses lignes écrites d'un lot appliqué (index sur
                // l'enregistrement) ; les lignes d'un lot se lisent dans l'ordre du fichier (rang d'insertion).
                ajouter(new Table(Nommage.TABLE_REPRISES, List.of(id, rang,
                        requis("reprise", "text"), requis("libelle", "text"), requis("entite", "text"), requis("statut", "text"),
                        facultatif("par", "text"), requis("par_libelle", "text"), requis("controle_le", "timestamptz"),
                        facultatif("applique_le", "timestamptz"), facultatif("rejete_le", "timestamptz"), facultatif("fenetre_jusqua", "timestamptz"),
                        requis("fichier_sha256", "text"), requis("fichier_taille", "bigint"), requis("fichier_lignes", "integer"),
                        requis("modele_sha256", "text"), requis("declaration_sha256", "text"), requis("plan_sha256", "text"), requis("plan", "jsonb"),
                        requis("comptes", "jsonb"), requis("colonnes_ignorees", "jsonb"), requis("exemptions", "jsonb")),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_REPRISES, "reprise", false, "")),
                        List.of()));
                ajouter(new Table(Nommage.TABLE_LIGNES_DE_REPRISE, List.of(id, rang,
                        requis("lot", "uuid"), requis("reprise", "text"), requis("entite", "text"), requis("ligne", "integer"),
                        requis("issue", "text"), facultatif("enregistrement", "uuid"), facultatif("version", "integer"),
                        requis("erreurs", "jsonb"), requis("avertissements", "jsonb"), new Colonne("correction_close", "boolean", true, "false", null),
                        requis("appliquee", "boolean")),
                        List.of(Nommage.ID),
                        List.of(index(Nommage.TABLE_LIGNES_DE_REPRISE, "lot", false, ""),
                                index(Nommage.TABLE_LIGNES_DE_REPRISE, "enregistrement", false, "")),
                        List.of()));
            }
            if (version >= 11) {
                // Versions servies : la dernière ligne (rang) dit à quelle application et à quelle version est la base ; le
                // démarrage la compare aux siennes (VerificationAuDemarrage).
                ajouter(new Table(Nommage.TABLE_VERSIONS, List.of(rang,
                        requis("application", "text"), requis("version", "text"), requis("modele_sha256", "text"), requis("appliquee_le", "timestamptz")),
                        List.of("rang"), List.of(), List.of()));
            }
        }

        private void ajouter(Table table) {
            if (tables.putIfAbsent(table.nom(), table) != null) {
                throw new ErreurModele("deux tables portent le nom « " + table.nom() + " » : la convention de nommage confond deux éléments du modèle");
            }
        }

        private static Colonne requis(String nom, String type) {
            return new Colonne(nom, type, true, null, null);
        }

        private static Colonne facultatif(String nom, String type) {
            return new Colonne(nom, type, false, null, null);
        }

        private static Index index(String table, String colonne, boolean unique, String condition) {
            return new Index(Nommage.objet(unique ? "ux" : "ix", table, colonne), colonne, unique, condition);
        }

        private static CleEtrangere cle(String table, String colonne, String cible, boolean cascade) {
            return new CleEtrangere(Nommage.objet("fk", table, colonne), colonne, cible, cascade);
        }
    }
}
