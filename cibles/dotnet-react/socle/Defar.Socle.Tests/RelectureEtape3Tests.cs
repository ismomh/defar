using Defar.Socle.Donnees;
using Defar.Socle.Json;
using Defar.Socle.Moteur;
using NodaTime;
using Npgsql;
using static Defar.Socle.Tests.Lecture;

namespace Defar.Socle.Tests;

public sealed class ProcessusConcurrent() : AvecIlots("gestion-salles", "defar_relecture3_gestion_salles");

/// <summary>
/// Défauts trouvés à la relecture de la fin de l'étape 3, chacun prouvé avant correction (le test échouait) :
/// interblocage des échéances avec une transaction qui verrouille plusieurs circuits (réaction), livraison hors de
/// l'ordre d'émission sous concurrence (deux livreurs, deux instances), rendu d'un texte qui a la forme d'une date
/// dans une notification, lecture du corps de <c>POST /api/essai/horloge</c>.
/// </summary>
public class RelectureEtape3Tests : IClassFixture<ProcessusConcurrent>
{
    private const string Reservation = "reservations:Reservation";
    private readonly ApplicationDeTest app;
    private MoteurDonnees M => app.Moteur;
    private IProcessus Processus => app.Moteur.Processus;

    public RelectureEtape3Tests(ProcessusConcurrent fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
    }

    private Session P(string nom) => app.Persona(nom);

    private string Soumise(string objet, int jour)
    {
        var baobab = app.Id("reservations:Salle", "nom", "Baobab");
        var id = (string)M.Creer(P("awa"), Reservation, J($$"""
            { "objet": "{{objet}}", "debut": "2027-01-{{jour}}T09:00", "fin": "2027-01-{{jour}}T10:00", "participants": 8, "salle": "{{baobab}}" }
            """))["id"]!;
        Processus.Declencher(P("awa"), Reservation, id, "soumettre", null);
        return id;
    }

    /// <summary>Connexion directe au schéma de l'application, hors du moteur (une autre instance, une réaction en cours).</summary>
    private static NpgsqlConnection Connexion(string schema)
    {
        var connexion = new NpgsqlConnection(Environment.GetEnvironmentVariable("DEFAR_TEST_PG") + $";Search Path={schema}");
        connexion.Open();
        return connexion;
    }

    private static void Sql(NpgsqlConnection c, NpgsqlTransaction t, string sql, params (string Nom, object Valeur)[] parametres)
    {
        using var commande = new NpgsqlCommand(sql, c, t);
        foreach (var (nom, valeur) in parametres) commande.Parameters.AddWithValue(nom, valeur);
        commande.ExecuteNonQuery();
    }

    private List<Objet> Journal(JournalEssai journal) => ((List<object?>)Processus.Journal(journal, 0)["items"]!).Cast<Objet>().ToList();

    [Fact]
    public async Task Echeances_sans_interblocage_avec_une_transaction_sur_plusieurs_circuits()
    {
        // Deux circuits ouverts : celui de « Point projet SI » (jeu d'essai, rang le plus bas) et un nouveau.
        var ancien = app.Ref("point-projet");
        var nouveau = Soumise("Revue d'architecture", 12);
        M.Horloge.Avancer(Duration.FromDays(3));
        // Une réaction qui annule deux réservations (comme liberer-salles) verrouille leurs circuits l'un après
        // l'autre, dans l'ordre où elle les rencontre : ici le plus récent d'abord.
        using var c = Connexion("defar_relecture3_gestion_salles");
        using var t = c.BeginTransaction();
        const string verrou = "SELECT 1 FROM \"defar_approbation\" WHERE \"enregistrement\" = @id AND \"statut\" = 'open' FOR UPDATE";
        Sql(c, t, verrou, ("id", Guid.Parse(nouveau)));
        var echeances = Task.Run(Processus.Echeances);
        await Task.Delay(400);
        // Puis le second : avec des échéances qui verrouillaient tous les circuits ouverts d'un coup, l'une des deux
        // transactions était tuée par PostgreSQL (40P01, interblocage).
        Sql(c, t, verrou, ("id", Guid.Parse(ancien)));
        t.Commit();
        await echeances;
        var relances = Journal(JournalEssai.Notifications).Where(n => (string)n["template"]! == "approval-reminder").Select(n => (string)n["record"]!).ToList();
        Assert.Contains(ancien, relances);
        Assert.Contains(nouveau, relances);
    }

    [Fact]
    public async Task Livraison_dans_l_ordre_d_emission_sous_concurrence()
    {
        var id = Soumise("Séminaire", 13);
        var table = NomsSql.Guillemets(NomsSql.Table(M.Modele.Entite(Reservation)));
        // Une écriture en cours (un autre utilisateur) tient la réservation d'Awa.
        using var c = Connexion("defar_relecture3_gestion_salles");
        using var t = c.BeginTransaction();
        Sql(c, t, $"SELECT 1 FROM {table} WHERE \"id\" = @id FOR UPDATE", ("id", Guid.Parse(id)));
        // Premier événement : Awa quitte l'organisation ; la réaction (annuler sa réservation) attend le verrou.
        var premier = Task.Run(() => Processus.EmettreEssai("rh-socle:AgentParti", new Objet { ["matricule"] = "A001" }, null));
        await Task.Delay(400);
        // Second événement, émis après : il ne doit pas être livré avant le premier (docs/execution.md, « Événements » :
        // dans l'ordre d'émission). Avec FOR UPDATE SKIP LOCKED seul, le second livreur sautait le premier événement.
        var second = Task.Run(() => Processus.EmettreEssai("reservations:ReservationValidee",
            new Objet { ["objet"] = "Grand oral", ["participants"] = 30m, ["debut"] = "2027-01-20T09:00:00Z", ["fin"] = "2027-01-20T10:00:00Z" }, null));
        var livreAvant = await Task.WhenAny(second, Task.Delay(1500)) == second;
        t.Commit();
        await Task.WhenAll(premier, second);
        Assert.False(livreAvant, "le second événement a été livré pendant que le premier attendait");
        Assert.Equal("ANNULEE", M.Lire(Session.Systeme, Reservation, id)["statut"]);
        Assert.Contains(Journal(JournalEssai.Notifications), n => (string)n["template"]! == "reservations:preparer-salle");
        Assert.Empty(Journal(JournalEssai.Echecs));
    }

    [Fact]
    public void Notification_rendue_selon_la_nature_de_la_valeur()
    {
        // Comme la référence : un texte qui a la forme d'une date (ou d'un instant) est rendu comme une date, quel que
        // soit le type déclaré (attribut texte, champ texte de la charge utile, instant sans heure).
        Processus.EmettreEssai("reservations:ReservationValidee", new Objet
        {
            ["objet"] = "2027-01-05", ["participants"] = 25m, ["salle"] = "2027-01-05T10:00:00Z", ["debut"] = "2027-01-05T10:00", ["fin"] = "2027-01-06",
        }, null);
        var note = Journal(JournalEssai.Notifications).Single(n => (string)n["template"]! == "reservations:preparer-salle");
        Assert.Equal("Salle 05/01/2027 10:00 à préparer pour 25 participants", note["subject"]);
        Assert.Equal("Réunion « 05/01/2027 », du 05/01/2027 10:00 au 06/01/2027.", note["body"]);
    }
}
