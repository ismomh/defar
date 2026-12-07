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
}
