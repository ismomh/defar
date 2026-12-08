using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using Npgsql;
using NodaTime;

namespace Defar.Socle.Tests;

/// <summary>
/// Annuaire de la production rangé dans la base (table <c>defar_utilisateur</c>, docs/cibles/dotnet-react.md, « Sécurité ») :
/// deux moteurs, chacun sa source de données, son horloge et sa mémoire, sur le même schéma PostgreSQL, comme deux instances
/// d'une application.
/// </summary>
public sealed class AnnuairePersistantTests : IDisposable
{
    private const string Schema = "defar_annuaire_persistant";
    private readonly BasePostgres pg;
    private readonly ModeleResolu modele = ChargeurModele.Charger(Depot.ModeleResolu("gestion-salles"));
    private readonly List<NpgsqlDataSource> sources = [];

    public AnnuairePersistantTests()
    {
        pg = new BasePostgres(Schema);
        pg.CreerSchema(modele);
    }

    /// <summary>Une instance : moteur sur le schéma commun, annuaire persistant, horloge figée réglable.</summary>
    private (MoteurDonnees Moteur, AnnuairePersistant Annuaire, Horloge Horloge) Instance(string? conservation = null, Instant? maintenant = null)
    {
        var source = new NpgsqlDataSourceBuilder(Environment.GetEnvironmentVariable("DEFAR_TEST_PG") + $";Search Path={Schema}").Build();
        sources.Add(source);
        var magasin = new Magasin(modele, source);
        var horloge = new Horloge(maintenant ?? Instant.FromUtc(2027, 1, 11, 9, 0));
        var annuaire = new AnnuairePersistant(magasin, horloge, ReglagesAnnuaire.Lire("5m", conservation));
        var moteur = new MoteurDonnees(modele, magasin, RegistreIlots.Depuis(modele, new Dictionary<string, object>(), essai: false,
            integrees: [MoteurDonnees.AttenteDecision]), annuaire, horloge);
        Processus.MoteurProcessus.Installer(moteur);
        return (moteur, annuaire, horloge);
    }

    private List<object?[]> Lignes(string sql)
    {
        using var commande = new NpgsqlCommand(sql, pg.Connexion);
        using var lecteur = commande.ExecuteReader();
        var lignes = new List<object?[]>();
        while (lecteur.Read())
        {
            var ligne = new object?[lecteur.FieldCount];
            for (var i = 0; i < ligne.Length; i++) ligne[i] = lecteur.IsDBNull(i) ? null : lecteur.GetValue(i);
            lignes.Add(ligne);
        }
        return lignes;
    }

    private static PersonneAnnuaire Fatou(params string[] roles) => new("A003", "Fatou Ndiaye", roles.Length == 0 ? ["agent", "gestionnaire-salles"] : roles);

    private static List<string> Logins(IEnumerable<PersonneAnnuaire> personnes) => personnes.Select(p => p.Login).ToList();

    [Fact]
    public void Deux_instances_voient_les_memes_personnes_et_un_redemarrage_les_garde()
    {
        var (_, premiere, _) = Instance();
        var (moteur2, seconde, _) = Instance();
        premiere.Presenter(Fatou());
        premiere.Presenter(new PersonneAnnuaire("A002", "Moussa Fall", ["agent"]));

        // L'autre instance les voit : libellé, membres d'un rôle (roleMembers, approbateurs { role }).
        Assert.Equal("Fatou Ndiaye", seconde.Trouver("A003")!.Libelle);
        Assert.Equal(["A003"], Logins(seconde.Membres(modele, "reservations:gestionnaire")));
        Assert.Equal(["A002", "A003"], Logins(seconde.Membres(modele, "reservations:demandeur")));
        Assert.Equal(["A002", "A003"], Logins(seconde.Personnes()));
        Assert.Equal("Fatou Ndiaye", moteur2.Executer(Session.Systeme, op => op.Libelle("A003")));
        Assert.Equal(new Objet { ["login"] = "A003", ["label"] = "Fatou Ndiaye" },
            moteur2.Executer(Session.Systeme, op => op.Personne("A003")), new ComparateurJson());

        // Redémarrage : une instance neuve, sans mémoire, lit la même table.
        var (_, redemarree, _) = Instance();
        Assert.Equal(["agent", "gestionnaire-salles"], redemarree.Trouver("A003")!.Roles);

        // Un utilisateur jamais vu : inconnu, membre de rien, libellé = son identifiant.
        Assert.Null(redemarree.Trouver("Z999"));
        Assert.Equal("Z999", moteur2.Executer(Session.Systeme, op => op.Libelle("Z999")));
    }

    [Fact]
    public void Les_roles_et_le_nom_du_dernier_jeton_font_foi_meme_presentes_a_l_autre_instance()
    {
        var (_, premiere, _) = Instance();
        var (_, seconde, _) = Instance();
        premiere.Presenter(Fatou());
        // Rétrogradée dans le fournisseur d'identité, elle se présente à l'autre instance, dans le délai de réécriture.
        seconde.Presenter(new PersonneAnnuaire("A003", "Fatou N.", ["agent"]));
        Assert.Empty(premiere.Membres(modele, "reservations:gestionnaire"));
        Assert.Equal("Fatou N.", premiere.Trouver("A003")!.Libelle);
        Assert.Equal(["agent"], Lignes("SELECT roles->>0 FROM defar_utilisateur WHERE login = 'A003'").Select(l => (string)l[0]!).ToList());
    }

    [Fact]
    public void Une_personne_sans_role_de_l_application_n_est_pas_inscrite_et_perd_ses_roles()
    {
        var (_, annuaire, _) = Instance();
        annuaire.Presenter(new PersonneAnnuaire("X001", "Service tiers", []));
        Assert.Null(annuaire.Trouver("X001"));
        Assert.Empty(Lignes("SELECT 1 FROM defar_utilisateur WHERE login = 'X001'"));

        annuaire.Presenter(Fatou());
        annuaire.Presenter(new PersonneAnnuaire("A003", "Fatou Ndiaye", []));
        Assert.Empty(annuaire.Trouver("A003")!.Roles);
        Assert.Empty(annuaire.Membres(modele, "reservations:demandeur"));
    }

    [Fact]
    public void Une_personne_inchangee_n_est_reecrite_qu_apres_le_delai_et_la_derniere_connexion_ne_recule_pas()
    {
        var debut = Instant.FromUtc(2027, 1, 11, 9, 0);
        var (_, premiere, horloge) = Instance(maintenant: debut);
        var (_, enRetard, _) = Instance(maintenant: debut - Duration.FromHours(1));
        DateTime Derniere() => (DateTime)Lignes("SELECT derniere_connexion FROM defar_utilisateur WHERE login = 'A003'").Single()[0]!;
        premiere.Presenter(Fatou());
        Assert.Equal(debut.ToDateTimeUtc(), Derniere().ToUniversalTime());

        horloge.Figer(debut + Duration.FromMinutes(2));
        premiere.Presenter(Fatou());
        Assert.Equal(debut.ToDateTimeUtc(), Derniere().ToUniversalTime()); // dans le délai : pas réécrite

        horloge.Figer(debut + Duration.FromMinutes(6));
        premiere.Presenter(Fatou());
        Assert.Equal((debut + Duration.FromMinutes(6)).ToDateTimeUtc(), Derniere().ToUniversalTime());

        // Une instance à l'horloge en retard réécrit un changement sans faire reculer la dernière connexion.
        enRetard.Presenter(Fatou("agent"));
        Assert.Equal((debut + Duration.FromMinutes(6)).ToDateTimeUtc(), Derniere().ToUniversalTime());
        Assert.Equal(["agent"], premiere.Trouver("A003")!.Roles);
        var premiereConnexion = (DateTime)Lignes("SELECT premiere_connexion FROM defar_utilisateur WHERE login = 'A003'").Single()[0]!;
        Assert.Equal(debut.ToDateTimeUtc(), premiereConnexion.ToUniversalTime());
    }

    [Fact]
    public void La_conservation_oublie_les_personnes_absentes_depuis()
    {
        var debut = Instant.FromUtc(2027, 1, 11, 9, 0);
        var (moteur, annuaire, horloge) = Instance(conservation: "90d", maintenant: debut);
        annuaire.Presenter(new PersonneAnnuaire("A002", "Moussa Fall", ["agent"]));
        horloge.Figer(debut + Duration.FromDays(60));
        annuaire.Presenter(Fatou());

        horloge.Figer(debut + Duration.FromDays(91));
        // Lectures : Moussa est oublié (ni membre, ni libellé), Fatou reste.
        Assert.Null(annuaire.Trouver("A002"));
        Assert.Equal(["A003"], Logins(annuaire.Membres(modele, "reservations:demandeur")));
        Assert.Equal("A002", moteur.Executer(Session.Systeme, op => op.Libelle("A002")));
        Assert.Equal(2, Lignes("SELECT 1 FROM defar_utilisateur").Count);
        // La purge suit une présentation.
        annuaire.Presenter(Fatou());
        Assert.Equal(["A003"], Lignes("SELECT login FROM defar_utilisateur").Select(l => (string)l[0]!).ToList());
        Assert.Equal(Duration.FromDays(90), ReglagesAnnuaire.Lire(null, "P90D").Conservation);
        Assert.Throws<InvalidOperationException>(() => ReglagesAnnuaire.Lire("bientôt", null));
        Assert.Throws<InvalidOperationException>(() => ReglagesAnnuaire.Lire(null, "-PT1M"));
    }

    [Fact]
    public void Les_personnes_declarees_sont_connues_sans_etre_ecrites_puis_leur_ligne_l_emporte()
    {
        var (_, annuaire, _) = Instance();
        annuaire.Inscrire(new PersonneAnnuaire("A009", "Khady Sarr", ["gestionnaire-salles"]));
        Assert.Equal("Khady Sarr", annuaire.Trouver("A009")!.Libelle);
        Assert.Equal(["A009"], Logins(annuaire.Membres(modele, "reservations:gestionnaire")));
        Assert.Empty(Lignes("SELECT 1 FROM defar_utilisateur"));

        annuaire.Presenter(new PersonneAnnuaire("A009", "Khady Sarr Diallo", ["agent"]));
        Assert.Equal("Khady Sarr Diallo", annuaire.Trouver("A009")!.Libelle);
        Assert.Empty(annuaire.Membres(modele, "reservations:gestionnaire"));
        Assert.Equal(["A009"], Logins(annuaire.Membres(modele, "reservations:demandeur")));
    }

    [Fact]
    public void Les_membres_d_un_role_se_lisent_dans_la_transaction_de_l_action()
    {
        var (moteur, annuaire, _) = Instance();
        var (_, autre, _) = Instance();
        annuaire.Presenter(Fatou());
        // La règle roleMembers, évaluée dans une opération, voit une écriture faite par l'autre instance avant elle.
        autre.Presenter(new PersonneAnnuaire("A007", "Awa Diop", ["gestionnaire-salles"]));
        var membres = moteur.Executer(Session.Systeme, op =>
            op.Evaluer(JsonNode.Parse("""{ "rule": ["roleMembers", { "role": "reservations:gestionnaire" }] }"""), null));
        Assert.Equal(["A003", "A007"], ((IEnumerable<object?>)membres!).Select(m => (string)m!).ToList());
    }

    public void Dispose()
    {
        foreach (var source in sources) source.Dispose();
        pg.Dispose();
    }
}
