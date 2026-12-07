using Defar.Socle.Json;
using Defar.Socle.Moteur;
using static Defar.Socle.Tests.Lecture;

namespace Defar.Socle.Tests;

public sealed class GestionSallesConcurrente : IDisposable
{
    public ApplicationDeTest App { get; } = new("gestion-salles", "defar_relecture_gestion_salles");
    public void Dispose() => App.Dispose();
}

/// <summary>
/// Défauts trouvés à la relecture de la fin de l'étape 2, prouvés en boîte noire avant correction : écritures
/// simultanées avec le même <c>_version</c> (toutes passaient, la dernière écrasait les autres) ; créations
/// simultanées d'une même valeur <c>unique</c> (les perdantes recevaient <c>500</c> au lieu de <c>422 unique</c>).
/// </summary>
public class RelectureEtape2Tests(GestionSallesConcurrente fixture) : IClassFixture<GestionSallesConcurrente>
{
    private readonly ApplicationDeTest app = fixture.App;

    [Fact]
    public async Task Deux_modifications_simultanees_avec_le_meme_version_ne_passent_pas_toutes_deux()
    {
        app.Reinitialiser();
        var m = app.Moteur;
        var fatou = app.Persona("fatou");
        var id = app.Id("reservations:Salle", "nom", "Baobab");
        var version = (decimal)m.Lire(fatou, "reservations:Salle", id)["_version"]!;
        const int n = 12;
        using var depart = new Barrier(n);
        var essais = Enumerable.Range(0, n).Select(i => Task.Run(() =>
        {
            depart.SignalAndWait();
            try
            {
                m.Modifier(fatou, "reservations:Salle", id, J($$"""{ "_version": {{version}}, "localisation": "course {{i}}" }"""));
                return 200;
            }
            catch (ErreurMoteur e)
            {
                return e.Statut;
            }
        })).ToArray();
        var statuts = await Task.WhenAll(essais);
        Assert.Equal(1, statuts.Count(s => s == 200));
        Assert.Equal(n - 1, statuts.Count(s => s == 409));
        Assert.Equal(version + 1, (decimal)m.Lire(fatou, "reservations:Salle", id)["_version"]!);
    }

    [Fact]
    public async Task Une_suppression_simultanee_d_une_modification_ne_la_perd_pas()
    {
        app.Reinitialiser();
        var m = app.Moteur;
        var fatou = app.Persona("fatou");
        // Une salle qu'aucune réservation n'utilise (sinon la suppression rend 409 in-use).
        var type = app.Id("reservations:TypeSalle", "libelle", "Salle de réunion");
        var id = (string)m.Creer(fatou, "reservations:Salle", J($$"""{ "nom": "Éphémère", "capacite": 4, "type": "{{type}}" }"""))["id"]!;
        var version = (decimal)m.Lire(fatou, "reservations:Salle", id)["_version"]!;
        using var depart = new Barrier(2);
        int Essayer(Action action)
        {
            depart.SignalAndWait();
            try
            {
                action();
                return 200;
            }
            catch (ErreurMoteur e)
            {
                return e.Statut;
            }
        }
        var modification = Task.Run(() => Essayer(() => m.Modifier(fatou, "reservations:Salle", id, J($$"""{ "_version": {{version}}, "capacite": 9 }"""))));
        var suppression = Task.Run(() => Essayer(() => m.Supprimer(fatou, "reservations:Salle", id)));
        var statuts = await Task.WhenAll(modification, suppression);
        // Dans l'un ou l'autre ordre : soit la modification passe puis la suppression, soit la suppression passe et
        // la modification ne trouve plus l'enregistrement (404). Jamais une modification d'un enregistrement supprimé.
        Assert.Equal(200, statuts[1]);
        Assert.Contains(statuts[0], new[] { 200, 404 });
        Assert.Equal(404, Refus(() => m.Lire(fatou, "reservations:Salle", id)).Statut);
    }

    [Fact]
    public async Task Des_creations_simultanees_d_une_meme_valeur_unique_rendent_422_unique()
    {
        app.Reinitialiser();
        var m = app.Moteur;
        var fatou = app.Persona("fatou");
        var type = app.Id("reservations:TypeSalle", "libelle", "Salle de réunion");
        const int n = 12;
        using var depart = new Barrier(n);
        var essais = Enumerable.Range(0, n).Select(_ => Task.Run(() =>
        {
            depart.SignalAndWait();
            try
            {
                m.Creer(fatou, "reservations:Salle", J($$"""{ "nom": "Concurrente", "capacite": 3, "type": "{{type}}" }"""));
                return (Statut: 201, Erreurs: "");
            }
            catch (ErreurMoteur e)
            {
                return (e.Statut, Erreurs: string.Join(",", e.Erreurs.Select(x => $"{x.Path}:{x.Code}")));
            }
        })).ToArray();
        var resultats = await Task.WhenAll(essais);
        Assert.Equal(1, resultats.Count(r => r.Statut == 201));
        Assert.All(resultats.Where(r => r.Statut != 201), r => Assert.Equal((422, "nom:unique"), (r.Statut, r.Erreurs)));
    }
}
