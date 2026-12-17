using System.Text.Json.Nodes;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using NodaTime;
using static Defar.Socle.Tests.Lecture;

namespace Defar.Socle.Tests;

/// <summary>Une application de référence avec ses îlots C# (assemblage Defar.Ilots.Exemples) et le moteur de processus.</summary>
public abstract class AvecIlots(string application, string schema) : IDisposable
{
    public ApplicationDeTest App { get; } = Construire(application, schema);

    private static ApplicationDeTest Construire(string application, string schema)
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu(application));
        return new ApplicationDeTest(modele, JsonNode.Parse(Depot.EssaiResolu(application))!.AsObject(), schema, IlotsDesExemples.Pour(modele));
    }

    public void Dispose() => App.Dispose();
}

public sealed class ProcessusGestionSalles() : AvecIlots("gestion-salles", "defar_processus_gestion_salles");

public sealed class ProcessusSuiviAchats() : AvecIlots("suivi-achats", "defar_processus_suivi_achats");

/// <summary>
/// Moteur de processus sur gestion-salles (docs/execution.md, « Workflow », « Événements », « Notifications ») :
/// circuit séquentiel, accords, refus motivé, motifs d'indisponibilité, validation à blanc, tâches, échéances,
/// notifications rendues en français, événements livrés après la transaction.
/// </summary>
public class ProcessusGestionSallesTests : IClassFixture<ProcessusGestionSalles>
{
    private const string Reservation = "reservations:Reservation";
    private readonly ApplicationDeTest app;
    private MoteurDonnees M => app.Moteur;
    private IProcessus Processus => app.Moteur.Processus;

    public ProcessusGestionSallesTests(ProcessusGestionSalles fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
    }

    private Session P(string nom) => app.Persona(nom);

    private string Soumise()
    {
        var baobab = app.Id("reservations:Salle", "nom", "Baobab");
        var id = (string)M.Creer(P("awa"), Reservation, J($$"""
            { "objet": "Revue de projet", "debut": "2027-01-11T09:00", "fin": "2027-01-11T10:30", "participants": 8, "salle": "{{baobab}}" }
            """))["id"]!;
        Assert.Equal("SOUMISE", Processus.Declencher(P("awa"), Reservation, id, "soumettre", null)["statut"]);
        return id;
    }

    private List<Objet> Journal(JournalEssai journal) => ((List<object?>)Processus.Journal(journal, 0)["items"]!).Cast<Objet>().ToList();

    [Fact]
    public void Circuit_sequentiel_jusqu_a_la_validation()
    {
        var id = Soumise();
        var vue = M.Lire(P("awa"), Reservation, id);
        var approbation = vue.O("_approval");
        Assert.Equal(("valider", "circuit-validation", "Validation d'une réservation"), ((string)approbation["transition"]!, (string)approbation["circuit"]!, (string)approbation["label"]!));
        var etapes = approbation.L("steps").Cast<Objet>().ToList();
        Assert.Equal(["pending", "waiting", "waiting"], etapes.Select(e => (string)e["status"]!).ToList());
        Assert.Equal(P("moussa").Login, ((Objet)etapes[0].L("approvers")[0]!)["login"]);
        Assert.False((bool)approbation["canDecide"]!);
        // L'auteur ne décide pas : le motif nomme l'étape en attente.
        Assert.Equal(new Objet { ["code"] = "approval", ["message"] = "En attente d'approbation : « Chef de service »" },
            vue.O("_allowed").O("unavailable")["valider"], new ComparateurJson());

        // Le chef de service a une tâche et une notification.
        // (Il a déjà celle de « Point projet SI », soumise dans le jeu d'essai.)
        var taches = Processus.Taches(P("moussa"), null, null).Items().Where(t => (string)t.O("record")["id"]! == id).ToList();
        Assert.Single(taches);
        Assert.Equal(("valider", "rejeter", "Chef de service", false, "reservations:reservation-detail"),
            ((string)taches[0]["transition"]!, (string)taches[0]["reject"]!, (string)taches[0]["step"]!, (bool)taches[0]["late"]!, (string)taches[0]["screen"]!));
        Assert.Equal("Revue de projet", taches[0].O("record")["_display"]);
        var notification = Processus.Notifications(P("moussa"), null, null, nonLues: true).Items().First();
        Assert.Equal(("approval-requested", "Votre décision est attendue : Revue de projet", "Étape « Chef de service » — Réservation « Revue de projet »."),
            ((string)notification["template"]!, (string)notification["subject"]!, (string)notification["body"]!));

        // Accord du chef : l'état ne change pas, l'étape suivante attend le gestionnaire.
        var apres = Processus.Declencher(P("moussa"), Reservation, id, "valider", null);
        Assert.Equal("SOUMISE", apres["statut"]);
        Assert.Equal(vue["_version"], apres["_version"]);
        Assert.Equal([P("fatou").Login!], M.Executer(Session.Systeme, op => Processus.Attendus(op, M.Modele.Entite(Reservation), id)));
        Assert.Equal(1m, Processus.CompterTaches(P("moussa"))["count"]);

        // Dernier accord : la transition est franchie au nom du gestionnaire, le circuit fermé.
        var validee = Processus.Declencher(P("fatou"), Reservation, id, "valider", null);
        Assert.Equal("VALIDEE", validee["statut"]);
        Assert.Null(validee["_approval"]);
        Assert.Equal(P("fatou").Login, validee.O("_audit").O("updatedBy")["login"]);
        var evenement = Journal(JournalEssai.Evenements).Single(e => (string)e["event"]! == "reservations:ReservationValidee");
        Assert.Equal(new Objet
        {
            ["objet"] = "Revue de projet", ["salle"] = "Baobab", ["debut"] = "2027-01-11T09:00:00Z", ["fin"] = "2027-01-11T10:30:00Z", ["participants"] = 8m,
        }, evenement["payload"], new ComparateurJson());
        var pourAwa = Journal(JournalEssai.Notifications).Single(n => (string)n["to"]! == P("awa").Login);
        Assert.Equal("La salle Baobab vous est réservée du 11/01/2027 09:00 au 11/01/2027 10:30.", pourAwa["body"]);
        Assert.Equal("reservations:reservation-detail", pourAwa["screen"]);
    }

    [Fact]
    public void Refus_motive_et_validation_a_blanc()
    {
        var id = Soumise();
        var version = M.Lire(P("moussa"), Reservation, id)["_version"];
        // À blanc : le refus 422 est rendu, rien n'est écrit.
        var blanc = Processus.ValiderTransition(P("moussa"), Reservation, id, "rejeter", null);
        Assert.Equal(["commentaire:required"], blanc.L("errors").Cast<Objet>().Select(e => $"{e["path"]}:{e["code"]}").ToList());
        Assert.Equal(new List<object?>(), Processus.ValiderTransition(P("moussa"), Reservation, id, "rejeter", J("""{ "values": { "commentaire": "Salle déjà prise" } }"""))["errors"]);
        Assert.Equal(version, M.Lire(P("moussa"), Reservation, id)["_version"]);

        // Ordre des contrôles : hors de son état, interdit, valeur mal formée, valeur non attendue.
        Assert.Equal((409, "transition-not-available"), Code(() => Processus.Declencher(P("awa"), Reservation, id, "soumettre", null)));
        Assert.Equal((403, "transition-forbidden"), Code(() => Processus.Declencher(P("ibrahima"), Reservation, id, "rejeter", null)));
        Assert.Equal((422, "validation"), Code(() => Processus.Declencher(P("moussa"), Reservation, id, "rejeter", J("""{ "values": { "participants": "beaucoup" } }"""))));
        Assert.Equal((400, "bad-request"), Code(() => Processus.Declencher(P("moussa"), Reservation, id, "rejeter", J("""{ "values": { "participants": 9 } }"""))));
        Assert.Equal((409, "conflict"), Code(() => Processus.Declencher(P("moussa"), Reservation, id, "rejeter", J("""{ "_version": 99 }"""))));
        // U+0000 dans une valeur exigée : 422 format comme à l'écriture (PostgreSQL ne le range pas), jamais 500.
        Assert.Equal((422, "validation"), Code(() => Processus.Declencher(P("moussa"), Reservation, id, "rejeter", J("""{ "values": { "commentaire": "a\u0000b" } }"""))));

        var rejetee = Processus.Declencher(P("moussa"), Reservation, id, "rejeter", J("""{ "values": { "commentaire": "Salle déjà prise" } }"""));
        Assert.Equal(("REJETEE", "Salle déjà prise"), ((string)rejetee["statut"]!, (string)rejetee["commentaire"]!));
        Assert.Null(rejetee["_approval"]);
        var notification = Processus.Notifications(P("awa"), null, null, nonLues: false).Items().First();
        Assert.Equal(("reservations:reservation-rejetee", "Motif : Salle déjà prise"), ((string)notification["template"]!, (string)notification["body"]!));
        Assert.DoesNotContain(Processus.Taches(P("moussa"), null, null).Items(), t => (string)t.O("record")["id"]! == id);
    }

    [Fact]
    public void Relances_par_delai_ecoule()
    {
        var id = Soumise();
        M.Horloge.Avancer(Duration.FromDays(5));
        Processus.Echeances();
        Processus.Echeances();
        var relances = Journal(JournalEssai.Notifications)
            .Where(n => (string)n["template"]! == "approval-reminder" && (string)n["record"]! == id).ToList();
        // Deux délais de deux jours écoulés : deux relances, une seule fois.
        Assert.Equal(2, relances.Count);
        Assert.All(relances, r => Assert.Equal(P("moussa").Login, r["to"]));
        Assert.Equal("Étape « Chef de service » — Réservation « Revue de projet », en attente depuis le 04/01/2027 08:00.", relances[0]["body"]);
        Assert.True((bool)Processus.Taches(P("moussa"), null, null).Items().Single(t => (string)t.O("record")["id"]! == id)["late"]!);
    }

    [Fact]
    public void Notifications_lues_et_celles_d_autrui()
    {
        Soumise();
        var notification = Processus.Notifications(P("moussa"), null, null, nonLues: true).Items().Single();
        Assert.Equal(1m, Processus.CompterNotifications(P("moussa"))["count"]);
        Assert.Equal((404, "not-found"), Code(() => { Processus.MarquerLue(P("awa"), (string)notification["id"]!); return null; }));
        Processus.MarquerLue(P("moussa"), (string)notification["id"]!);
        Assert.Equal(0m, Processus.CompterNotifications(P("moussa"))["count"]);
        Assert.Empty(Processus.Notifications(P("moussa"), null, null, nonLues: true).Items());
        Assert.True((bool)Processus.Notifications(P("moussa"), null, null, nonLues: false).Items().Single()["read"]!);
    }

    [Fact]
    public void Evenement_d_un_tiers_et_reaction_a_implementer()
    {
        // Awa quitte l'organisation : sa réservation soumise à venir est annulée par la réaction (îlot C#).
        var id = Soumise();
        Processus.EmettreEssai("rh-socle:AgentParti", new Objet { ["matricule"] = "A001", ["structure"] = "ETU" }, null);
        Assert.Equal("ANNULEE", M.Lire(Session.Systeme, Reservation, id)["statut"]);
        Assert.Empty(Journal(JournalEssai.Echecs));
        Assert.Equal(["rh-socle:AgentParti"], Journal(JournalEssai.Evenements).Select(e => (string)e["event"]!).Distinct().ToList());
    }

    private static (int, string) Code(Func<object?> action)
    {
        var refus = Refus(action);
        return (refus.Statut, refus.Code);
    }
}

/// <summary>
/// Moteur de processus sur suivi-achats : circuits parallèles (visa de tous, décision au choix), franchissement en
/// chaîne, accords simultanés (verrou de l'enregistrement et des circuits), réaction en échec consignée sans
/// défaire l'action, API « custom ».
/// </summary>
public class ProcessusSuiviAchatsTests : IClassFixture<ProcessusSuiviAchats>
{
    private const string Demande = "achats:DemandeAchat";
    private readonly ApplicationDeTest app;
    private MoteurDonnees M => app.Moteur;
    private IProcessus Processus => app.Moteur.Processus;

    public ProcessusSuiviAchatsTests(ProcessusSuiviAchats fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
    }

    private Session P(string nom) => app.Persona(nom);

    private string Soumise(string objet, decimal prix)
    {
        var info = app.Id("achats:CategorieAchat", "code", "INFO");
        var unite = app.Id("achats:UniteMesure", "code", "U");
        var id = (string)M.Creer(P("awa"), Demande, J($$"""
            { "objet": "{{objet}}", "categorie": "{{info}}", "dateBesoin": "2027-02-01",
              "lignes": [{ "designation": "Imprimante laser", "quantite": 1, "unite": "{{unite}}", "prixUnitaire": {{prix}} }] }
            """))["id"]!;
        Processus.Declencher(P("awa"), Demande, id, "soumettre", null);
        return id;
    }

    private List<Objet> Journal(JournalEssai journal) => ((List<object?>)Processus.Journal(journal, 0)["items"]!).Cast<Objet>().ToList();

    [Fact]
    public async Task Visas_simultanes_un_seul_franchissement()
    {
        for (var essai = 0; essai < 5; essai++)
        {
            var id = Soumise($"Imprimante {essai}", 750000m);
            Assert.Equal(new[] { P("mariama").Login!, P("moussa").Login! }.Order().ToList(), M.Executer(Session.Systeme, op => Processus.Attendus(op, M.Modele.Entite(Demande), id)).Order().ToList());
            using var depart = new Barrier(2);
            var accords = new[] { "mariama", "moussa" }.Select(nom => Task.Run(() =>
            {
                depart.SignalAndWait();
                return Processus.Declencher(P(nom), Demande, id, "viser", null);
            })).ToArray();
            await Task.WhenAll(accords);
            // Les deux accords comptent ; le visa complet ouvre la décision, sans étape sous 2 000 000 : approuvée.
            Assert.Equal("APPROUVEE", M.Lire(Session.Systeme, Demande, id)["statut"]);
            var approuvees = Journal(JournalEssai.Evenements).Where(e => (string)e["event"]! == "achats:DemandeApprouvee" && (string?)e["record"] == id).ToList();
            Assert.Single(approuvees);
            Assert.Single(M.Lister(Session.Systeme, "budget:Engagement", new(Filter: $$"""{ "==": [{ "var": "demande" }, "{{id}}"] }""")).Items());
        }
        Assert.Empty(Journal(JournalEssai.Echecs));
    }

    [Fact]
    public void Reaction_en_echec_consignee_sans_defaire_l_action()
    {
        var exercice = app.Id("budget:Exercice", "annee", 2027m);
        M.Modifier(Session.Systeme, "budget:Exercice", exercice, J("""{ "ouvert": false }"""));
        var id = Soumise("Imprimante sans budget", 750000m);
        Processus.Declencher(P("mariama"), Demande, id, "viser", null);
        Processus.Declencher(P("moussa"), Demande, id, "viser", null);
        Assert.Equal("APPROUVEE", M.Lire(Session.Systeme, Demande, id)["statut"]);
        var echec = Journal(JournalEssai.Echecs).Single();
        Assert.Equal(("budget:engager-budget", "achats:DemandeApprouvee", "internal"), ((string)echec["subscription"]!, (string)echec["event"]!, (string)echec["code"]!));
        Assert.StartsWith("aucun exercice ouvert au 2027-01-04", (string)echec["message"]!);
        // Les autres réactions ont eu lieu : les acheteurs sont prévenus.
        Assert.Contains(Journal(JournalEssai.Notifications), n => (string)n["template"]! == "achats:demande-a-commander" && (string)n["to"]! == P("fatou").Login);
    }

    [Fact]
    public void Api_custom_par_la_partie_a_implementer()
    {
        var api = M.Modele.Fonctionnalites.Values.SelectMany(f => f.Api).Single(a => a.Id == "achats:solder-demande");
        var fauteuils = app.Ref("fauteuils");
        var sortie = (Objet)Processus.AppelerApi(P("mariama"), api, JsonNode.Parse($$"""{ "demande": "{{fauteuils}}" }"""))!;
        Assert.Equal(new Objet { ["demande"] = fauteuils, ["statut"] = "RECUE", ["soldee"] = true }, sortie, new ComparateurJson());
        Assert.Equal("RECUE", M.Lire(Session.Systeme, Demande, fauteuils)["statut"]);
        // L'événement émis par la transition (DemandeSoldee) est livré après l'appel.
        Assert.Contains(Journal(JournalEssai.Evenements), e => (string)e["event"]! == "achats:DemandeSoldee");
        var deNouveau = (Objet)Processus.AppelerApi(P("mariama"), api, JsonNode.Parse($$"""{ "demande": "{{fauteuils}}" }"""))!;
        Assert.False((bool)deNouveau["soldee"]!);
    }
}
