using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Migrations;
using Defar.Socle.Modele;
using Npgsql;

namespace Defar.Socle.Tests;

/// <summary>
/// Migrations d'une version du modèle à l'autre (Defar.Socle.Migrations) : migration initiale, suivante (appliqué
/// d'office contre « À DÉCIDER »), exécutant (table de suivi, empreintes, ordre) et vérification de la base au démarrage.
/// </summary>
public class MigrationsTests
{
    private static JsonObject Source(string application = "gestion-salles") => JsonNode.Parse(Depot.ModeleResolu(application))!.AsObject();

    private static ModeleResolu Charger(JsonObject source) => ChargeurModele.Charger(source.ToJsonString());

    private static JsonObject Version(JsonObject source, string version, Action<JsonObject> changer)
    {
        var copie = source.DeepClone().AsObject();
        copie["app"]!["version"] = version;
        changer(copie);
        return copie;
    }

    /// <summary>Nouvelle entité <c>reservations:Equipement</c>, reliée à une salle.</summary>
    private static void AjouterEquipement(JsonObject m)
    {
        var type = m["entities"]!["reservations:TypeSalle"]!.DeepClone().AsObject();
        type["name"] = "Equipement";
        var membres = type["members"]!.AsObject();
        membres["salle"] = new JsonObject { ["kind"] = "relation", ["name"] = "salle", ["label"] = "Salle", ["target"] = "reservations:Salle", ["relation"] = "manyToOne" };
        m["entities"]!.AsObject()["reservations:Equipement"] = type;
    }

    private static JsonObject Membres(JsonObject m, string entite) => m["entities"]![entite]!["members"]!.AsObject();

    private static string Chaine => Environment.GetEnvironmentVariable("DEFAR_TEST_PG")
                                    ?? throw new InvalidOperationException("DEFAR_TEST_PG n'est pas définie (outils/tester.sh)");

    [Fact]
    public void La_migration_initiale_est_le_schema_complet()
    {
        var modele = Charger(Source());
        var bilan = Migration.Initiale(modele);
        Assert.True(bilan.Ecrite);
        Assert.Empty(bilan.ADecider);
        Assert.EndsWith(SchemaSql.Script(modele), bilan.Sql);
        Assert.StartsWith("-- Migration initiale de « gestion-salles »", bilan.Sql);
        Assert.Equal(SchemaSql.Instructions(modele).Count, bilan.Automatiques);
    }

    [Fact]
    public void Un_modele_dont_le_schema_ne_change_pas_n_ecrit_rien()
    {
        var source = Source();
        // Un libellé ou une règle changés ne touchent pas la base.
        var suivant = Version(source, "0.2.0", m => Membres(m, "reservations:TypeSalle")["libelle"]!["label"] = "Intitulé");
        var bilan = Migration.Suivante(Charger(source), Charger(suivant));
        Assert.False(bilan.Ecrite);
        Assert.Equal("", bilan.Sql);
    }

    [Fact]
    public void Ce_qui_ajoute_est_applique_d_office()
    {
        var source = Source();
        var suivant = Version(source, "0.2.0", m =>
        {
            Membres(m, "reservations:TypeSalle")["couleur"] = new JsonObject { ["kind"] = "attribute", ["type"] = "text", ["name"] = "couleur", ["label"] = "Couleur", ["maxLength"] = 20 };
            Membres(m, "reservations:TypeSalle")["sigle"] = new JsonObject { ["kind"] = "attribute", ["type"] = "text", ["name"] = "sigle", ["label"] = "Sigle", ["unique"] = true };
            m["enums"]!["reservations:StatutReservation"]!["values"]!.AsArray().Add(new JsonObject { ["code"] = "archivee", ["label"] = "Archivée" });
        });
        var bilan = Migration.Suivante(Charger(source), Charger(suivant));
        Assert.True(bilan.Ecrite);
        Assert.Empty(bilan.ADecider);
        Assert.Contains("ALTER TABLE \"reservations_type_salle\" ADD COLUMN \"couleur\" text;", bilan.Sql);
        Assert.Contains("CREATE UNIQUE INDEX \"ux_reservations_type_salle_sigle\" ON \"reservations_type_salle\" (\"sigle\") WHERE NOT \"_supprime\";", bilan.Sql);
        Assert.Contains("ADD CONSTRAINT \"ck_reservations_reservation_statut\" CHECK (\"statut\" IN (", bilan.Sql);
        Assert.Contains("'archivee'", bilan.Sql);
        Assert.DoesNotContain("-- À DÉCIDER :", bilan.Sql);
    }

    [Fact]
    public void Ce_qui_detruirait_des_donnees_reste_a_decider()
    {
        var source = Version(Source(), "0.2.0", AjouterEquipement);
        var suivant = Version(Source(), "0.3.0", m =>
        {
            var membres = Membres(m, "reservations:TypeSalle");
            membres.Remove("libelle");
            membres["intitule"] = new JsonObject { ["kind"] = "attribute", ["type"] = "text", ["name"] = "intitule", ["label"] = "Intitulé" };
            Membres(m, "reservations:Salle")["capacite"]!["type"] = "decimal";
            var valeurs = m["enums"]!["reservations:StatutReservation"]!["values"]!.AsArray();
            valeurs.RemoveAt(valeurs.Count - 1);
            m["entities"]!["reservations:TypeSalle"]!["display"] = "code";
        });
        var bilan = Migration.Suivante(Charger(source), Charger(suivant));
        Assert.True(bilan.Ecrite);
        // Rien de destructeur n'est exécuté : chaque DROP, changement de type ou code retiré est en commentaire.
        foreach (var ligne in bilan.Sql.Split('\n').Where(l => !l.StartsWith("--", StringComparison.Ordinal)))
        {
            Assert.DoesNotContain("DROP TABLE", ligne);
            Assert.DoesNotContain("DROP COLUMN", ligne);
            Assert.DoesNotContain(" TYPE ", ligne);
        }
        Assert.Contains(bilan.ADecider, d => d.Contains("colonne « libelle » retirée") && d.Contains("renommée en « intitule »"));
        Assert.Contains(bilan.ADecider, d => d.Contains("type de « capacite » changé (bigint → numeric)"));
        Assert.Contains(bilan.ADecider, d => d.Contains("table « reservations_equipement » retirée"));
        Assert.Contains("-- DROP TABLE \"reservations_equipement\";", bilan.Sql);
        Assert.Contains("-- ALTER TABLE \"reservations_type_salle\" RENAME COLUMN \"libelle\" TO \"intitule\";\n", bilan.Sql);
        Assert.Contains("ALTER TABLE \"reservations_type_salle\" ADD COLUMN \"intitule\" text;", bilan.Sql);
    }

    [Fact]
    public void Un_code_retire_reste_a_decider()
    {
        var source = Source();
        var suivant = Version(source, "0.2.0", m =>
        {
            var valeurs = m["enums"]!["reservations:StatutReservation"]!["values"]!.AsArray();
            valeurs.RemoveAt(valeurs.Count - 1);
        });
        var bilan = Migration.Suivante(Charger(source), Charger(suivant));
        Assert.Single(bilan.ADecider);
        Assert.Contains("retiré(s) de « statut »", bilan.ADecider[0]);
        Assert.Equal(0, bilan.Automatiques);
    }

    [Fact]
    public void Une_nouvelle_entite_cree_sa_table_ses_index_et_ses_cles()
    {
        var source = Source();
        var suivant = Version(source, "0.2.0", AjouterEquipement);
        var bilan = Migration.Suivante(Charger(source), Charger(suivant));
        Assert.Empty(bilan.ADecider);
        Assert.Contains("CREATE TABLE \"reservations_equipement\" (", bilan.Sql);
        Assert.Contains("CREATE INDEX \"ix_reservations_equipement_salle_id\"", bilan.Sql);
        Assert.Contains("ADD CONSTRAINT \"fk_reservations_equipement_salle_id\" FOREIGN KEY (\"salle_id\") REFERENCES \"reservations_salle\"", bilan.Sql);
    }

    [Fact]
    public void Les_migrations_s_appliquent_dans_l_ordre_et_gardent_les_donnees()
    {
        const string schema = "defar_migrations_ordre";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var source = Source();
            var v1 = Charger(source);
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            Assert.Equal(["V1__initiale.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            Assert.True(VerificationBase.Verifier(Chaine, schema, v1).Conforme);
            nettoyage.Executer($"INSERT INTO \"reservations_type_salle\" (\"id\", \"code\", \"libelle\") VALUES ('{Guid.NewGuid()}', 'REU', 'Réunion')");

            // Le modèle 0.2.0 n'est pas encore migré : la base ne lui correspond pas.
            var suivant = Version(source, "0.2.0", m =>
                Membres(m, "reservations:TypeSalle")["couleur"] = new JsonObject { ["kind"] = "attribute", ["type"] = "text", ["name"] = "couleur", ["label"] = "Couleur" });
            var v2 = Charger(suivant);
            var avant = VerificationBase.Verifier(Chaine, schema, v2);
            Assert.Equal(["reservations_type_salle.couleur : colonne absente"], avant.Ecarts);

            File.WriteAllText(Path.Combine(dossier, "V2__version_0_2_0.sql"), Migration.Suivante(v1, v2).Sql);
            Assert.Equal(["V2__version_0_2_0.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            Assert.Empty(ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            var apres = VerificationBase.Verifier(Chaine, schema, v2);
            Assert.True(apres.Conforme, string.Join("\n", apres.Ecarts));
            Assert.Empty(apres.Avertissements);
            using var compte = new NpgsqlCommand("SELECT count(*) FROM \"reservations_type_salle\" WHERE \"code\" = 'REU' AND \"couleur\" IS NULL", nettoyage.Connexion);
            Assert.Equal(1L, compte.ExecuteScalar());

            // L'historique ne se réécrit pas : migration appliquée modifiée, absente, ou plus ancienne que la dernière.
            File.AppendAllText(Path.Combine(dossier, "V1__initiale.sql"), "-- retouche\n");
            Assert.Contains("a changé depuis son application", Assert.Throws<ErreurMigration>(() => ExecutantMigrations.Appliquer(Chaine, schema, dossier)).Message);
            File.Delete(Path.Combine(dossier, "V1__initiale.sql"));
            Assert.Contains("n'est pas dans le dossier", Assert.Throws<ErreurMigration>(() => ExecutantMigrations.Appliquer(Chaine, schema, dossier)).Message);
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            nettoyage.Executer($"DELETE FROM \"{ExecutantMigrations.TableSuivi}\" WHERE \"version\" = 1");
            Assert.Contains("plus ancienne que la dernière appliquée", Assert.Throws<ErreurMigration>(() => ExecutantMigrations.Appliquer(Chaine, schema, dossier)).Message);
            File.WriteAllText(Path.Combine(dossier, "mauvais.sql"), "");
            Assert.Contains("V<n>__<nom>.sql", Assert.Throws<ErreurMigration>(() => ExecutantMigrations.Lister(dossier)).Message);
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    [Fact]
    public void Une_migration_non_tranchee_n_est_pas_appliquee()
    {
        const string schema = "defar_migrations_a_decider";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var source = Source();
            var v1 = Charger(source);
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            Assert.Equal(["V1__initiale.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));

            // 0.2.0 : la capacité devient décimale (à décider) et le type de salle reçoit une couleur (d'office).
            var v2 = Charger(Version(source, "0.2.0", m =>
            {
                Membres(m, "reservations:Salle")["capacite"]!["type"] = "decimal";
                Membres(m, "reservations:Salle")["capacite"]!.AsObject()["scale"] = 1;
                Membres(m, "reservations:TypeSalle")["couleur"] = new JsonObject { ["kind"] = "attribute", ["type"] = "text", ["name"] = "couleur", ["label"] = "Couleur" };
            }));
            var bilan = Migration.Suivante(v1, v2);
            Assert.Single(bilan.ADecider);
            var fichier = Path.Combine(dossier, "V2__version_0_2_0.sql");
            File.WriteAllText(fichier, bilan.Sql);
            var refus = Assert.Throws<ErreurMigration>(() => ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            Assert.Contains("n'est pas tranchée", refus.Message);
            Assert.Contains("capacite", refus.Message);
            // Rien n'est appliqué, pas même ce qui l'aurait été d'office.
            Assert.Equal(["reservations_type_salle.couleur : colonne absente", "reservations_salle.capacite : type « bigint » au lieu de « numeric »"],
                VerificationBase.Verifier(Chaine, schema, v2).Ecarts);

            // Tranchée : la décision remplace la marque, le SQL proposé est décommenté.
            File.WriteAllText(fichier, bilan.Sql
                .Replace(ExecutantMigrations.MarqueADecider, "-- DÉCIDÉ :")
                .Replace("-- ALTER TABLE \"reservations_salle\" ALTER COLUMN", "ALTER TABLE \"reservations_salle\" ALTER COLUMN"));
            Assert.Equal(["V2__version_0_2_0.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            var apres = VerificationBase.Verifier(Chaine, schema, v2);
            Assert.True(apres.Conforme, string.Join("\n", apres.Ecarts));
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    /// <summary>
    /// Relecture adverse de l'étape 4 : une relation et un attribut obligatoires (et unique) ajoutés à une table qui a
    /// des lignes. Les colonnes du modèle restent facultatives en base (l'obligation est jugée par le moteur) : tout
    /// s'applique d'office, données gardées.
    /// </summary>
    [Fact]
    public void Une_relation_obligatoire_ajoutee_s_applique_d_office_sur_une_table_qui_a_des_lignes()
    {
        const string schema = "defar_migrations_relation";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var source = Source();
            var v1 = Charger(source);
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            Assert.Equal(["V1__initiale.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            nettoyage.Executer($"INSERT INTO \"reservations_type_salle\" (\"id\", \"code\", \"libelle\") VALUES ('{Guid.NewGuid()}', 'REU', 'Réunion'), ('{Guid.NewGuid()}', 'FOR', 'Formation')");

            var v2 = Charger(Version(source, "0.2.0", m =>
            {
                Membres(m, "reservations:TypeSalle")["parent"] = new JsonObject
                {
                    ["kind"] = "relation", ["relation"] = "manyToOne", ["target"] = "reservations:TypeSalle", ["name"] = "parent", ["label"] = "Parent", ["required"] = true,
                };
                Membres(m, "reservations:TypeSalle")["sigle"] = new JsonObject
                {
                    ["kind"] = "attribute", ["type"] = "text", ["name"] = "sigle", ["label"] = "Sigle", ["required"] = true, ["unique"] = true,
                };
            }));
            var bilan = Migration.Suivante(v1, v2);
            Assert.Empty(bilan.ADecider);
            File.WriteAllText(Path.Combine(dossier, "V2__version_0_2_0.sql"), bilan.Sql);
            Assert.Equal(["V2__version_0_2_0.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            var apres = VerificationBase.Verifier(Chaine, schema, v2);
            Assert.True(apres.Conforme, string.Join("\n", apres.Ecarts));
            using var compte = new NpgsqlCommand("SELECT count(*) FROM \"reservations_type_salle\"", nettoyage.Connexion);
            Assert.Equal(2L, compte.ExecuteScalar());
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    /// <summary>
    /// Relecture adverse de l'étape 4 : « unique » ajouté à un attribut qui existait déjà. L'index unique serait refusé
    /// si des lignes portent la même valeur (comme un code retiré, refusé si des lignes le portent) : appliqué d'office,
    /// il arrêtait le démarrage de la production sur une erreur PostgreSQL. Il reste « À DÉCIDER » ; un index unique sur
    /// une colonne nouvelle (vide) reste appliqué d'office.
    /// </summary>
    [Fact]
    public void Unique_ajoute_a_un_attribut_existant_reste_a_decider()
    {
        const string schema = "defar_migrations_unique";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var source = Source();
            var v1 = Charger(source);
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            Assert.Equal(["V1__initiale.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            nettoyage.Executer($"INSERT INTO \"reservations_type_salle\" (\"id\", \"code\", \"libelle\") VALUES ('{Guid.NewGuid()}', 'REU', 'Réunion'), ('{Guid.NewGuid()}', 'RE2', 'Réunion')");

            var v2 = Charger(Version(source, "0.2.0", m => Membres(m, "reservations:TypeSalle")["libelle"]!.AsObject()["unique"] = true));
            var bilan = Migration.Suivante(v1, v2);
            Assert.Single(bilan.ADecider);
            Assert.Contains("« libelle » devient unique", bilan.ADecider[0]);
            Assert.DoesNotContain(bilan.Sql.Split('\n'), l => l.StartsWith("CREATE UNIQUE INDEX", StringComparison.Ordinal));
            Assert.Contains("-- CREATE UNIQUE INDEX \"ux_reservations_type_salle_libelle\"", bilan.Sql);
            var fichier = Path.Combine(dossier, "V2__version_0_2_0.sql");
            File.WriteAllText(fichier, bilan.Sql);
            Assert.Contains("n'est pas tranchée", Assert.Throws<ErreurMigration>(() => ExecutantMigrations.Appliquer(Chaine, schema, dossier)).Message);

            // Tranchée après correction des doublons : appliquée, base conforme.
            nettoyage.Executer("UPDATE \"reservations_type_salle\" SET \"libelle\" = 'Réunion (2)' WHERE \"code\" = 'RE2'");
            File.WriteAllText(fichier, bilan.Sql.Replace(ExecutantMigrations.MarqueADecider, "-- DÉCIDÉ :").Replace("-- CREATE UNIQUE INDEX", "CREATE UNIQUE INDEX"));
            Assert.Equal(["V2__version_0_2_0.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            Assert.True(VerificationBase.Verifier(Chaine, schema, v2).Conforme);
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    /// <summary>
    /// Relecture adverse de l'étape 4 : une marque « À DÉCIDER » réenregistrée en forme décomposée (NFD, par certains
    /// éditeurs) n'était plus reconnue : la migration, non tranchée, aurait été appliquée (sans effet) et son empreinte
    /// figée. La marque se reconnaît quelle que soit la forme de normalisation Unicode.
    /// </summary>
    [Fact]
    public void Une_marque_a_decider_en_forme_decomposee_reste_une_marque()
    {
        var sql = "ALTER TABLE \"t\" ADD COLUMN \"a\" text;\n" + "-- À DÉCIDER : table « t » : type de « b » changé\n".Normalize(System.Text.NormalizationForm.FormD);
        Assert.Equal(["-- À DÉCIDER : table « t » : type de « b » changé"], ExecutantMigrations.DecisionsEnAttente(sql));
    }

    /// <summary>
    /// Relecture adverse de l'étape 4 : le mode essai supprime et recrée son schéma à chaque démarrage. Pointé par erreur
    /// sur le schéma d'une base de production (menée par les migrations : table <c>defar_migration</c>), il en effaçait
    /// toutes les données. Il refuse désormais de recréer un tel schéma.
    /// </summary>
    [Fact]
    public void Le_mode_essai_ne_recree_pas_le_schema_d_une_base_de_production()
    {
        const string schema = "defar_migrations_essai_garde";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var v1 = Charger(Source());
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            ExecutantMigrations.Appliquer(Chaine, schema, dossier);
            nettoyage.Executer($"INSERT INTO \"reservations_type_salle\" (\"id\", \"code\", \"libelle\") VALUES ('{Guid.NewGuid()}', 'REU', 'Réunion')");
            var options = new Defar.Socle.Configuration.OptionsDefar { ChaineConnexion = Chaine, Schema = schema };
            var refus = Assert.Throws<ErreurMigration>(() => Defar.Socle.Configuration.ExtensionsDefar.RecreerSchema(v1, options));
            Assert.Contains("defar_migration", refus.Message);
            using var compte = new NpgsqlCommand("SELECT count(*) FROM \"reservations_type_salle\"", nettoyage.Connexion);
            Assert.Equal(1L, compte.ExecuteScalar());
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    /// <summary>
    /// Relecture adverse de l'étape 4 : une migration tranchée garde ses commentaires, dont certains portent une
    /// apostrophe (« retirer alors l'ajout… ») ; le script entier part en une commande Npgsql, qui ne doit pas y voir
    /// une chaîne ouverte. Colonne retirée tranchée par son retrait, colonne ajoutée gardée : appliquée, base conforme.
    /// </summary>
    [Fact]
    public void Une_migration_tranchee_s_applique_malgre_les_apostrophes_de_ses_commentaires()
    {
        const string schema = "defar_migrations_apostrophes";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var source = Source();
            var v1 = Charger(source);
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            ExecutantMigrations.Appliquer(Chaine, schema, dossier);
            var v2 = Charger(Version(source, "0.2.0", m =>
            {
                var membres = Membres(m, "reservations:TypeSalle");
                membres.Remove("libelle");
                membres["intitule"] = new JsonObject { ["kind"] = "attribute", ["type"] = "text", ["name"] = "intitule", ["label"] = "Intitulé" };
                m["entities"]!["reservations:TypeSalle"]!["display"] = "code";
            }));
            var bilan = Migration.Suivante(v1, v2);
            Assert.Contains("l'ajout", bilan.Sql);
            var tranchee = bilan.Sql.Replace(ExecutantMigrations.MarqueADecider, "-- DÉCIDÉ :")
                .Replace("-- ALTER TABLE \"reservations_type_salle\" DROP COLUMN", "ALTER TABLE \"reservations_type_salle\" DROP COLUMN");
            File.WriteAllText(Path.Combine(dossier, "V2__version_0_2_0.sql"), tranchee);
            Assert.Equal(["V2__version_0_2_0.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            var apres = VerificationBase.Verifier(Chaine, schema, v2);
            Assert.True(apres.Conforme, string.Join("\n", apres.Ecarts));
            Assert.Empty(apres.Avertissements);
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    [Fact]
    public void La_verification_releve_une_base_qui_ne_correspond_pas_au_modele()
    {
        const string schema = "defar_migrations_verification";
        using var base_ = new BasePostgres(schema);
        var modele = Charger(Source("suivi-achats"));
        base_.CreerSchema(modele);
        var attendu = SchemaSql.Schema(modele);
        Assert.True(VerificationBase.Verifier(base_.Connexion, schema, attendu).Conforme);

        var table = attendu.Tables.First(t => t.Colonnes.Any(c => c.Codes is not null));
        var enumeree = table.Colonnes.First(c => c.Codes is not null);
        var unique = attendu.Tables.SelectMany(t => t.Index).First(i => i.Unique);
        var cle = attendu.Tables.First(t => t.ClesEtrangeres.Count > 0);
        base_.Executer($"ALTER TABLE \"{table.Nom}\" DROP CONSTRAINT \"{NomsSql.Objet("ck", table.Nom, enumeree.Nom)}\"");
        base_.Executer($"ALTER TABLE \"{table.Nom}\" ADD CONSTRAINT \"{NomsSql.Objet("ck", table.Nom, enumeree.Nom)}\" CHECK (\"{enumeree.Nom}\" IN ('x'))");
        base_.Executer($"DROP INDEX \"{unique.Nom}\"");
        base_.Executer($"ALTER TABLE \"{cle.Nom}\" DROP CONSTRAINT \"{cle.ClesEtrangeres[0].Nom}\"");
        base_.Executer("ALTER TABLE \"defar_notification\" ALTER COLUMN \"sujet\" TYPE varchar(10)");
        base_.Executer("ALTER TABLE \"defar_notification\" ALTER COLUMN \"corps\" SET NOT NULL");
        base_.Executer("CREATE TABLE \"a_la_main\" (\"x\" int)");
        base_.Executer("ALTER TABLE \"defar_echec\" ADD COLUMN \"note\" text");

        var verification = VerificationBase.Verifier(base_.Connexion, schema, attendu);
        Assert.False(verification.Conforme);
        Assert.Contains(verification.Ecarts, e => e.StartsWith($"{table.Nom}.{enumeree.Nom} : codes admis x au lieu de", StringComparison.Ordinal));
        Assert.Contains($"index unique « {unique.Nom} » absent", verification.Ecarts);
        Assert.Contains($"clé étrangère « {cle.ClesEtrangeres[0].Nom} » absente", verification.Ecarts);
        Assert.Contains("defar_notification.sujet : type « character varying » au lieu de « text »", verification.Ecarts);
        Assert.Contains("defar_notification.corps : NOT NULL alors que le modèle l'admet vide", verification.Ecarts);
        Assert.Equal(["defar_echec.note : colonne inconnue du modèle", "table « a_la_main » inconnue du modèle"], verification.Avertissements);
        Assert.Equal(5, verification.Ecarts.Count);
    }

    [Fact]
    public void Une_base_sans_schema_n_est_pas_conforme()
    {
        var verification = VerificationBase.Verifier(Chaine, "defar_schema_qui_n_existe_pas", Charger(Source()));
        Assert.Equal(["le schéma « defar_schema_qui_n_existe_pas » n'existe pas (aucune migration appliquée ?)"], verification.Ecarts);
    }

    [Fact]
    public void Les_migrations_disent_la_version_des_tables_du_systeme()
    {
        var modele = Charger(Source());
        var initiale = Migration.Initiale(modele).Sql;
        Assert.Contains($"-- Tables du système : version {SchemaSql.VersionSysteme}.\n", initiale);
        Assert.Equal(SchemaSql.VersionSysteme, Migration.VersionSystemeDe(initiale));
        Assert.Equal(2, SchemaSql.VersionSysteme);
        Assert.Equal(1, Migration.VersionSystemeDe("-- Migration initiale de « gestion-salles » 0.1.0\nCREATE SEQUENCE \"defar_ordre\";\n"));
        Assert.Contains($"CREATE TABLE \"{SchemaSql.TableUtilisateurs}\" (\n  \"login\" text PRIMARY KEY,\n  \"libelle\" text,\n  \"roles\" jsonb NOT NULL,\n" +
                        "  \"premiere_connexion\" timestamptz NOT NULL,\n  \"derniere_connexion\" timestamptz NOT NULL\n)", initiale);
        Assert.DoesNotContain(SchemaSql.TableUtilisateurs, string.Join("\n", SchemaSql.Instructions(modele, 1)));
        // Même modèle, même version des tables du système : rien à écrire.
        Assert.False(Migration.Suivante(modele, modele).Ecrite);
    }

    [Fact]
    public void Une_base_aux_tables_du_systeme_en_version_1_recoit_l_annuaire_dans_la_migration_suivante()
    {
        const string schema = "defar_migrations_systeme";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var v1 = Charger(Source());
            // Migration initiale écrite par un socle d'avant l'annuaire persistant : sans en-tête de version, sans la table.
            var ancienne = "-- Migration initiale de « gestion-salles » 0.1.0\n" + string.Concat(SchemaSql.Instructions(v1, 1).Select(i => i + ";\n"));
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), ancienne);
            ExecutantMigrations.Appliquer(Chaine, schema, dossier);
            nettoyage.Executer($"INSERT INTO \"reservations_type_salle\" (\"id\", \"code\", \"libelle\") VALUES ('{Guid.NewGuid()}', 'ANCIEN', 'Ancien')");
            var avant = VerificationBase.Verifier(Chaine, schema, v1);
            Assert.False(avant.Conforme);
            Assert.Contains(avant.Ecarts, e => e.Contains(SchemaSql.TableUtilisateurs, StringComparison.Ordinal));

            // Le modèle n'a pas changé ; la version des tables du système de la base (1) suffit à écrire la migration.
            var bilan = Migration.Suivante(v1, v1, Migration.VersionSystemeDe(ancienne));
            Assert.True(bilan.Ecrite);
            Assert.Empty(bilan.ADecider);
            Assert.Equal(1, bilan.Automatiques);
            Assert.Contains("-- Tables du système mises à jour depuis la version 1.\n-- Tables du système : version 2.\n", bilan.Sql);
            File.WriteAllText(Path.Combine(dossier, "V2__version_0_1_0.sql"), bilan.Sql);
            Assert.Equal(["V2__version_0_1_0.sql"], ExecutantMigrations.Appliquer(Chaine, schema, dossier));
            var apres = VerificationBase.Verifier(Chaine, schema, v1);
            Assert.True(apres.Conforme, string.Join("\n", apres.Ecarts));
            using var compte = new NpgsqlCommand("SELECT count(*) FROM \"reservations_type_salle\" WHERE \"code\" = 'ANCIEN'", nettoyage.Connexion);
            Assert.Equal(1L, compte.ExecuteScalar());
            Assert.False(Migration.Suivante(v1, v1, Migration.VersionSystemeDe(bilan.Sql)).Ecrite);
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }

    [Fact]
    public void Une_base_migree_par_une_version_plus_recente_le_dit_au_lieu_de_refuser_sans_explication()
    {
        const string schema = "defar_migrations_retour";
        using var nettoyage = new BasePostgres(schema);
        var dossier = Directory.CreateTempSubdirectory("defar-migrations-").FullName;
        try
        {
            var source = Source();
            var v1 = Charger(source);
            var v2 = Charger(Version(source, "0.2.0", m =>
                Membres(m, "reservations:TypeSalle")["couleur"] = new JsonObject { ["kind"] = "attribute", ["type"] = "text", ["name"] = "couleur", ["label"] = "Couleur" }));
            File.WriteAllText(Path.Combine(dossier, "V1__initiale.sql"), Migration.Initiale(v1).Sql);
            File.WriteAllText(Path.Combine(dossier, "V2__version_0_2_0.sql"), Migration.Suivante(v1, v2).Sql);
            ExecutantMigrations.Appliquer(Chaine, schema, dossier);

            // L'application 0.1.0 est redéployée sur la base migrée en 0.2.0 : V2 n'est plus dans son dossier.
            File.Delete(Path.Combine(dossier, "V2__version_0_2_0.sql"));
            Assert.Empty(ExecutantMigrations.Appliquer(Chaine, schema, dossier, out var futures));
            Assert.Equal([2], futures);
            var options = new Defar.Socle.Configuration.OptionsDefar { ChaineConnexion = Chaine, Schema = schema, Migrations = dossier };
            // Colonne en trop seulement : la base peut servir l'ancienne version (avertissement).
            Defar.Socle.Configuration.ExtensionsDefar.PreparerBase(v1, options, dossier, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance);

            // Une base que l'ancienne version ne peut pas servir : le refus dit pourquoi et quoi faire.
            nettoyage.Executer("ALTER TABLE \"reservations_type_salle\" ALTER COLUMN \"libelle\" TYPE varchar(40)");
            var refus = Assert.Throws<ErreurMigration>(() =>
                Defar.Socle.Configuration.ExtensionsDefar.PreparerBase(v1, options, dossier, Microsoft.Extensions.Logging.Abstractions.NullLogger.Instance));
            Assert.StartsWith("la base a été migrée par une version plus récente de l'application (migration(s) V2", refus.Message);
            Assert.Contains("restaurez la sauvegarde", refus.Message);
        }
        finally
        {
            Directory.Delete(dossier, recursive: true);
        }
    }
}
