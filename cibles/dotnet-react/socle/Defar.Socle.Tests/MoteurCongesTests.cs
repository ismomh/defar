using System.Text.Json.Nodes;
using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Moteur;
using NodaTime;
using static Defar.Socle.Tests.Lecture;

namespace Defar.Socle.Tests;

public sealed class Conges : IDisposable
{
    public ApplicationDeTest App { get; } = new("conges", "defar_moteur_conges", new Dictionary<string, object>
    {
        ["rh-socle:rules.sameStructureAs"] = new IlotsConges.MemeStructure(),
        ["conges:entities.DemandeConge.attributes.joursOuvres"] = new IlotsConges.JoursOuvres(),
    });

    public void Dispose() => App.Dispose();
}

/// <summary>Îlots d'essai de conges, écrits d'après la description des parties (pas d'après leur code).</summary>
public static class IlotsConges
{
    /// <summary>L'agent désigné par le champ appartient à la structure de l'utilisateur connecté.</summary>
    public sealed class MemeStructure : IIlotFiltre
    {
        public JsonNode? Filtre(ContexteIlot contexte)
        {
            var champ = (string)contexte.Parametres["field"]!;
            if (contexte.Utilisateur?["structure"] is not IReadOnlyDictionary<string, object?> structure) return JsonValue.Create(false);
            return new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = $"{champ}.structure" }, (string)structure["id"]!) };
        }
    }

    /// <summary>Jours du lundi au vendredi de la période, bornes comprises, hors jours fériés.</summary>
    public sealed class JoursOuvres : IIlotCalcul
    {
        public object? Calculer(ContexteIlot contexte)
        {
            var r = contexte.Enregistrement!;
            if (r["dateDebut"] is not string debut || r["dateFin"] is not string fin) return null;
            var feries = contexte.Donnees.Chercher("JourFerie").Select(j => (string)j["date"]!).ToHashSet();
            var jour = LocalDate.FromDateTime(DateTime.Parse(debut));
            var dernier = LocalDate.FromDateTime(DateTime.Parse(fin));
            var n = 0;
            for (; jour <= dernier; jour = jour.PlusDays(1))
                if (jour.DayOfWeek is not (IsoDayOfWeek.Saturday or IsoDayOfWeek.Sunday) && !feries.Contains(jour.ToString("yyyy-MM-dd", null))) n++;
            return n;
        }
    }
}

/// <summary>
/// Moteur de données sur conges : filtres de rôle par une règle « call » vers une partie à implémenter (îlot de
/// filtre avec paramètre), calcul par un îlot, clé métier date, agrégats comparés à la référence (boîte noire).
/// </summary>
public class MoteurCongesTests : IClassFixture<Conges>
{
    private const string Demande = "conges:DemandeConge";
    private readonly ApplicationDeTest app;
    private MoteurDonnees M => app.Moteur;

    public MoteurCongesTests(Conges fixture)
    {
        app = fixture.App;
        app.Reinitialiser();
    }

    [Fact]
    public void Visibilite_par_une_regle_appelee_et_un_ilot_de_filtre()
    {
        // Valeurs relevées sur la référence (npm run essayer -- examples/conges), même tri.
        var tri = new ParametresListe(Sort: "intitule");
        Assert.Equal(["Awa Diop du 2027-01-25 au 2027-01-26", "Awa Diop du 2027-02-08 au 2027-02-12", "Awa Diop du 2027-03-01 au 2027-03-05"],
            M.Lister(app.Persona("awa"), Demande, tri).Affichages());
        Assert.Equal(["Awa Diop du 2027-01-25 au 2027-01-26", "Awa Diop du 2027-02-08 au 2027-02-12", "Awa Diop du 2027-03-01 au 2027-03-05",
            "Moussa Fall du 2027-01-18 au 2027-02-05"], M.Lister(app.Persona("moussa"), Demande, tri).Affichages());
        Assert.Equal(["Fatou Ndiaye du 2026-12-28 au 2027-01-05", "Fatou Ndiaye du 2027-01-14 au 2027-01-15", "Mariama Ba du 2027-01-04 au 2027-01-06"],
            M.Lister(app.Persona("fatou"), Demande, tri).Affichages());
        Assert.Equal(7, M.Lister(app.Persona("khady"), Demande, tri).Items().Count);
        Assert.Equal(["Awa Diop — 2027", "Moussa Fall — 2027"], M.Lister(app.Persona("moussa"), "conges:SoldeConge", tri).Affichages());
    }

    [Fact]
    public void Agregats_comme_la_reference()
    {
        var khady = app.Persona("khady");
        var parService = M.Agreger(khady, Demande, new(Group: "agent.structure", Measure: "count,countDistinct:agent,sum:joursOuvres"));
        var attendu = Valeurs.Lire("""
            [{"key":"agent.structure","kind":"group","path":"agent.structure","label":"Structure","type":"relation","target":"rh-socle:Structure"},
             {"key":"count","kind":"measure","function":"count","label":"Nombre","type":"integer"},
             {"key":"countDistinct:agent","kind":"measure","function":"countDistinct","path":"agent","label":"Agent (valeurs distinctes)","type":"integer"},
             {"key":"sum:joursOuvres","kind":"measure","function":"sum","path":"joursOuvres","label":"Jours ouvrés (total)","type":"integer"}]
            """);
        Assert.True(Valeurs.EgalesJson(attendu, parService["columns"]), Valeurs.Ecrire(parService["columns"]));
        var rangees = parService.L("rows").Cast<Objet>().ToList();
        Assert.Equal(["Service des études", "Service logistique"], rangees.Select(r => (string)r.O("agent.structure")["_display"]!).ToList());
        Assert.Equal([4m, 3m], rangees.Select(r => (decimal)r["count"]!).ToList());
        Assert.Equal([2m, 2m], rangees.Select(r => (decimal)r["countDistinct:agent"]!).ToList());
        Assert.Equal([27m, 11m], rangees.Select(r => (decimal)r["sum:joursOuvres"]!).ToList());

        var parMois = M.Agreger(khady, Demande, new(Group: "month:dateDebut,type", Measure: "sum:joursOuvres"));
        Assert.Equal("""[{"month:dateDebut":"2026-12","type":"ANNUEL","sum:joursOuvres":6},{"month:dateDebut":"2027-01","type":"ANNUEL","sum:joursOuvres":15},{"month:dateDebut":"2027-01","type":"MALADIE","sum:joursOuvres":3},{"month:dateDebut":"2027-01","type":"EXCEPTIONNEL","sum:joursOuvres":4},{"month:dateDebut":"2027-02","type":"ANNUEL","sum:joursOuvres":5},{"month:dateDebut":"2027-03","type":"ANNUEL","sum:joursOuvres":5}]""",
            Valeurs.Ecrire(parMois["rows"]));
        Assert.Equal("Date de début (mois)", ((Objet)parMois.L("columns")[0]!)["label"]);
    }

    [Fact]
    public void Cle_metier_date_et_rechargement()
    {
        var feries = M.Lister(Session.Systeme, "conges:JourFerie", new(Sort: "date")).Items();
        Assert.NotEmpty(feries);
        var premier = feries[0];
        // Recharger un jour férié par sa clé (forme canonique AAAA-MM-JJ) met à jour l'enregistrement existant.
        M.Charger([new("conges:JourFerie", new JsonArray(new JsonObject { ["date"] = premier["date"]!.ToString(), ["libelle"] = "Renommé" }))]);
        var apres = M.Lire(Session.Systeme, "conges:JourFerie", (string)premier["id"]!);
        Assert.Equal("Renommé", apres["libelle"]);
        Assert.Equal(feries.Count, M.Lister(Session.Systeme, "conges:JourFerie", new()).Items().Count);
        // Une valeur qui ne désigne rien fait échouer le chargement.
        var refus = Refus(() => M.Charger([new(Demande, new JsonArray(new JsonObject { ["agent"] = "A999", ["type"] = "ANNUEL" }))]));
        Assert.Equal(400, refus.Statut);
    }

    [Fact]
    public void Hors_essai_une_partie_absente_est_une_erreur_500()
    {
        // Les autres parties sont là (le chargement ouvre des circuits, dont l'approbateur est rh-socle:managerOf).
        using var production = new ApplicationDeTest(app.Modele, app.Essai, "defar_moteur_conges_production",
            IlotsDesExemples.Pour(app.Modele, "conges:entities.DemandeConge.attributes.joursOuvres"), modeEssai: false);
        var refus = Refus(() => production.Moteur.Lister(production.Persona("khady"), Demande, new()));
        Assert.Equal((500, "not-implemented"), (refus.Statut, refus.Code));
        Assert.Contains("conges:entities.DemandeConge.attributes.joursOuvres", refus.Detail);
    }
}

/// <summary>Recensement des îlots par réflexion (attribut <see cref="IlotAttribute"/>).</summary>
public class RegistreIlotsTests
{
    [Fact]
    public void Recensement_des_ilots_d_une_application()
    {
        var modele = Defar.Socle.Modele.ChargeurModele.Charger(Depot.ModeleResolu("gestion-salles"));
        var registre = RegistreIlots.Recenser(modele, [typeof(RegistreIlotsTests).Assembly], essai: false, integrees: [MoteurDonnees.AttenteDecision]);
        Assert.True(registre.EstImplementee("reservations:rules.pasDeChevauchement"));
        Assert.True(registre.EstImplementee(MoteurDonnees.AttenteDecision));
        Assert.DoesNotContain(registre.NonImplementees(), p => p.Element == "reservations:rules.pasDeChevauchement");
        Assert.Throws<ErreurPartieAbsente>(() => registre.Obtenir<object>("rh-socle:rules.managerOf"));
        // Un îlot qui ne correspond à aucune partie du modèle est refusé.
        var conges = Defar.Socle.Modele.ChargeurModele.Charger(Depot.ModeleResolu("conges"));
        Assert.Throws<InvalidOperationException>(() => RegistreIlots.Recenser(conges, [typeof(RegistreIlotsTests).Assembly], essai: true));
    }
}
