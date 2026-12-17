using System.Text.Json.Nodes;
using Defar.Socle.Modele;

namespace Defar.Socle.Tests;

/// <summary>Chargement et typage du modèle résolu defar-modele/1 des trois applications de référence.</summary>
public class ModeleTests
{
    public static TheoryData<string> Exemples() => new(Depot.Exemples);

    [Theory]
    [MemberData(nameof(Exemples))]
    public void Chaque_propriete_est_decrite_par_la_specification(string application)
    {
        var charge = ChargeurModele.ChargerAvecControle(Depot.ModeleResolu(application));
        Assert.True(charge.ProprietesNonDecrites.Count == 0,
            "propriétés que docs/modele-resolu.md ne décrit pas : " + string.Join(", ", charge.ProprietesNonDecrites));
    }

    [Theory]
    [MemberData(nameof(Exemples))]
    public void Tout_est_charge(string application)
    {
        var json = Depot.ModeleResolu(application);
        var brut = JsonNode.Parse(json)!.AsObject();
        var modele = ChargeurModele.Charger(json);
        Assert.Equal(ModeleResolu.FormatAttendu, modele.Format);
        Assert.Equal(brut["entities"]!.AsObject().Count, modele.Entites.Count);
        Assert.Equal(brut["rules"]!.AsObject().Count, modele.Regles.Count);
        Assert.Equal(brut["moduleRoles"]!.AsObject().Count, modele.RolesModule.Count);
        Assert.Equal(brut["screens"]!.AsObject().Count, modele.Ecrans.Count);
        Assert.Equal(brut["workflows"]!.AsArray().Count, modele.Workflows.Count);
        Assert.Equal(brut["toImplement"]!.AsArray().Count, modele.AImplementer.Count);
        Assert.Equal(brut["seed"]!.AsArray().Count, modele.Seed.Count);
    }

    [Theory]
    [MemberData(nameof(Exemples))]
    public void Les_references_se_resolvent(string application)
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu(application));
        foreach (var entite in modele.Entites.Values)
        {
            foreach (var r in entite.Relations)
            {
                Assert.True(modele.Entites.ContainsKey(r.Target), $"{entite.Reference}.{r.Name} → {r.Target}");
                if (r.Inverse is not null)
                    Assert.NotNull(modele.Entite(r.Target).Membre(r.Inverse));
            }
            foreach (var a in entite.Attributs.Where(a => a.Type == "enum"))
                Assert.True(a.Enum is not null && modele.Enums.ContainsKey(a.Enum), $"{entite.Reference}.{a.Name} → {a.Enum}");
            foreach (var v in entite.Validations) Assert.Equal("validation", modele.Regles[v].Usage);
            foreach (var w in entite.Workflows) Assert.Contains(modele.Workflows, x => x.Id == w);
        }
        foreach (var role in modele.Roles.Values)
            foreach (var inclus in role.Includes) Assert.True(modele.RolesModule.ContainsKey(inclus), $"{role.Name} → {inclus}");
        foreach (var regle in modele.Regles.Values.Where(r => r.Kind == "call"))
            Assert.True(modele.Regles.ContainsKey(regle.Rule!), $"{regle.Reference} → {regle.Rule}");
        Assert.NotNull(modele.App.Auth.User);
        Assert.True(modele.Entites.ContainsKey(modele.App.Auth.User!.Entity));
        Assert.Contains("approval-requested", modele.Notifications.Keys);
        Assert.Contains("approval-reminder", modele.Notifications.Keys);
    }

    [Fact]
    public void Gestion_salles_exemples_de_la_specification()
    {
        var modele = ChargeurModele.Charger(Depot.ModeleResolu("gestion-salles"));
        Assert.Equal("Africa/Dakar", modele.App.Locale.Timezone);
        Assert.Equal("rh-socle:Agent", modele.App.Auth.User!.Entity);
        var reservation = modele.Entite("reservations:Reservation");
        Assert.True(reservation.Behaviors.SoftDelete);
        var statut = Assert.IsType<Attribut>(reservation.Membre("statut"));
        Assert.True(statut.State);
        Assert.Equal("reservations:StatutReservation", statut.Enum);
        var duree = Assert.IsType<Attribut>(reservation.Membre("duree"));
        Assert.NotNull(duree.Computed?.Expr);
        var demandeur = Assert.IsType<Relation>(reservation.Membre("demandeur"));
        Assert.True(demandeur.Default?.EstCalcule);
        Assert.Equal("toImplement", modele.Regles["reservations:pasDeChevauchement"].Kind);
        Assert.Contains("reservations:pasDeChevauchement", reservation.Validations);
        Assert.Equal("call", modele.Regles["reservations:mesReservations"].Kind);
        Assert.True(modele.Regles["currentUser"].Platform);
        var workflow = Assert.Single(modele.Workflows, w => w.Entity == "reservations:Reservation");
        Assert.Equal("statut", workflow.StateField);
        Assert.Contains("circuit-validation", workflow.Approvals.Keys);
    }

    [Fact]
    public void Un_format_inconnu_est_refuse()
    {
        Assert.Throws<ErreurModele>(() => ChargeurModele.Charger("{\"format\": \"defar-modele/2\"}"));
    }
}
