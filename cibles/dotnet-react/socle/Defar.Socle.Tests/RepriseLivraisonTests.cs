using Defar.Socle.Json;
using Defar.Socle.Moteur;
using Defar.Socle.Processus;
using Npgsql;

namespace Defar.Socle.Tests;

public sealed class ProcessusReprise() : AvecIlots("gestion-salles", "defar_reprise_livraison");

/// <summary>
/// Livraison d'un événement tuée par une erreur transitoire de la base (docs/execution.md, « Événements ») : elle est
/// reprise ; si elle échoue encore, l'action qui l'a émise reste acquise (pas de <c>500</c>) et l'événement reste à livrer.
/// </summary>
public class RepriseLivraisonTests : IClassFixture<ProcessusReprise>
{
    private readonly ApplicationDeTest app;
    private MoteurProcessus Processus => (MoteurProcessus)app.Moteur.Processus;

    public RepriseLivraisonTests(ProcessusReprise fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
        Processus.AvantLivraison = null;
    }

    private static PostgresException Interblocage() => new("deadlock detected", "ERROR", "ERROR", PostgresErrorCodes.DeadlockDetected);

    private long EnAttente() => app.Moteur.Executer(Session.Systeme, op =>
        (long)(decimal)op.Magasin.Lignes("SELECT count(*) FROM \"defar_evenement\" WHERE NOT \"livre\"")[0][0]!);

    private long Annulees() => app.Moteur.Executer(Session.Systeme, op =>
        (long)(decimal)op.Magasin.Lignes("SELECT count(*) FROM \"reservations_reservation\" WHERE \"statut\" = 'ANNULEE'")[0][0]!);

    private void AgentParti() =>
        Processus.EmettreEssai("rh-socle:AgentParti", new Objet { ["matricule"] = app.Persona("awa").Login, ["structure"] = null }, null);

    [Fact]
    public void Une_livraison_tuee_par_un_interblocage_est_reprise()
    {
        var annulees = Annulees();
        var tentatives = new List<int>();
        Processus.AvantLivraison = tentative =>
        {
            tentatives.Add(tentative);
            if (tentative == 1) throw Interblocage();
        };
        AgentParti();
        Assert.Equal(0, EnAttente());
        Assert.Null(Processus.LivraisonInterrompue);
        // La réaction (libérer les salles de l'agent parti) a bien été faite, une seule fois.
        Assert.True(Annulees() > annulees);
        // L'événement repris à la 2e tentative ; les suivants (émis par la réaction) passent du premier coup.
        Assert.Equal([1, 2], tentatives.Take(2));
        Assert.DoesNotContain(3, tentatives);
    }

    [Fact]
    public void Une_livraison_qui_echoue_encore_laisse_l_action_acquise_et_l_evenement_a_livrer()
    {
        var annulees = Annulees();
        var tentatives = 0;
        Processus.AvantLivraison = _ =>
        {
            tentatives++;
            throw Interblocage();
        };
        AgentParti(); // ne lève pas : l'émission est enregistrée
        Assert.Equal(MoteurProcessus.TentativesLivraison, tentatives);
        Assert.IsType<PostgresException>(Processus.LivraisonInterrompue);
        Assert.Equal(1, EnAttente());
        Assert.Equal(annulees, Annulees());

        // Prochaine livraison (prochain appel, ou reprise périodique) : l'événement est livré.
        Processus.AvantLivraison = null;
        Processus.Livrer();
        Assert.Null(Processus.LivraisonInterrompue);
        Assert.Equal(0, EnAttente());
        Assert.True(Annulees() > annulees);
    }

    [Fact]
    public void Une_erreur_qui_n_est_pas_transitoire_n_est_pas_reprise()
    {
        var tentatives = 0;
        Processus.AvantLivraison = _ =>
        {
            tentatives++;
            throw new InvalidOperationException("panne");
        };
        Assert.Throws<InvalidOperationException>(AgentParti);
        Assert.Equal(1, tentatives);
        Processus.AvantLivraison = null;
        Processus.Livrer();
        Assert.Equal(0, EnAttente());
    }
}
