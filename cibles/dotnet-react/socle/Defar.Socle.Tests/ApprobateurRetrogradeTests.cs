using Defar.Socle.Json;
using Defar.Socle.Moteur;
using static Defar.Socle.Tests.Lecture;

namespace Defar.Socle.Tests;

/// <summary>
/// Approbateur désigné par rôle (docs/execution.md, « Approbateur désigné par rôle ») : l'étape « Gestionnaire des salles »
/// de gestion-salles désigne <c>{ role: reservations:gestionnaire }</c>. Une personne désignée à l'ouverture de l'étape puis
/// rétrogradée (son jeton ne porte plus le rôle) ne décide plus ; une désignation par règle reste acquise.
/// </summary>
public class ApprobateurRetrogradeTests : IClassFixture<ProcessusGestionSalles>
{
    private const string Reservation = "reservations:Reservation";
    private readonly ApplicationDeTest app;
    private MoteurDonnees M => app.Moteur;
    private IProcessus Processus => app.Moteur.Processus;

    public ApprobateurRetrogradeTests(ProcessusGestionSalles fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
    }

    private Session P(string nom) => app.Persona(nom);

    /// <summary>La même personne, avec d'autres rôles applicatifs (ceux de son jeton suivant).</summary>
    private Session Avec(string nom, params string[] roles)
    {
        var persona = P(nom);
        return M.Session(persona.Login!, persona.Libelle, roles);
    }

    private string Soumise()
    {
        var baobab = app.Id("reservations:Salle", "nom", "Baobab");
        var id = (string)M.Creer(P("awa"), Reservation, J($$"""
            { "objet": "Comité", "debut": "2027-01-12T09:00", "fin": "2027-01-12T10:00", "participants": 6, "salle": "{{baobab}}" }
            """))["id"]!;
        Processus.Declencher(P("awa"), Reservation, id, "soumettre", null);
        return id;
    }

    [Fact]
    public void Un_approbateur_designe_par_role_puis_retrograde_ne_decide_plus()
    {
        var id = Soumise();
        Processus.Declencher(P("moussa"), Reservation, id, "valider", null); // étape 1 (règle chefDuDemandeur)
        var retrogradee = Avec("fatou", "agent");
        Assert.Equal([P("fatou").Login!], M.Executer(Session.Systeme, op => Processus.Attendus(op, M.Modele.Entite(Reservation), id)));

        // Toujours désignée (elle lit l'enregistrement), mais sans le rôle : ni canDecide, ni transition, ni tâche.
        var vue = M.Lire(retrogradee, Reservation, id);
        Assert.False((bool)vue.O("_approval")["canDecide"]!);
        Assert.Equal("approval", vue.O("_allowed").O("unavailable").O("valider")["code"]);
        Assert.DoesNotContain(Processus.Taches(retrogradee, null, null).Items(), t => (string)t.O("record")["id"]! == id);
        Assert.Equal(0m, Processus.CompterTaches(retrogradee)["count"]);
        var refus = Refus(() => Processus.Declencher(retrogradee, Reservation, id, "valider", null));
        Assert.Equal((403, "transition-forbidden"), (refus.Statut, refus.Code));
        refus = Refus(() => Processus.Declencher(retrogradee, Reservation, id, "rejeter", J("""{ "values": { "commentaire": "non" } }""")));
        Assert.Equal(403, refus.Statut);
        Assert.Equal("SOUMISE", M.Lire(Session.Systeme, Reservation, id)["statut"]);

        // Son jeton porte de nouveau le rôle : elle décide.
        var vueGestionnaire = M.Lire(P("fatou"), Reservation, id);
        Assert.True((bool)vueGestionnaire.O("_approval")["canDecide"]!);
        Assert.Contains(Processus.Taches(P("fatou"), null, null).Items(), t => (string)t.O("record")["id"]! == id);
        Assert.Equal("VALIDEE", Processus.Declencher(P("fatou"), Reservation, id, "valider", null)["statut"]);
    }

    [Fact]
    public void Une_designation_par_regle_reste_acquise_sans_role()
    {
        var id = Soumise();
        // Moussa est désigné par la règle chefDuDemandeur, pas par un rôle : ses rôles changés (plus « agent »), il décide encore.
        var sansRole = Avec("moussa", "directeur");
        Assert.True((bool)M.Lire(sansRole, Reservation, id).O("_approval")["canDecide"]!);
        Assert.Equal("SOUMISE", Processus.Declencher(sansRole, Reservation, id, "valider", null)["statut"]);
        Assert.Equal([P("fatou").Login!], M.Executer(Session.Systeme, op => Processus.Attendus(op, M.Modele.Entite(Reservation), id)));
    }
}
