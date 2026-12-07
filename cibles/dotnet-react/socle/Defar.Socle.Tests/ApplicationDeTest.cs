using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using Npgsql;

namespace Defar.Socle.Tests;

/// <summary>
/// Une application de référence exécutée par le moteur sur PostgreSQL : son modèle résolu, son schéma (dans un
/// schéma PostgreSQL propre au test), son jeu d'essai. <see cref="Reinitialiser"/> remet l'essai en place.
/// </summary>
public sealed class ApplicationDeTest : IDisposable
{
    private readonly BasePostgres pg;
    private readonly NpgsqlDataSource source;

    public ModeleResolu Modele { get; }
    public JsonObject Essai { get; }
    public MoteurDonnees Moteur { get; }

    public ApplicationDeTest(string application, string schema, IReadOnlyDictionary<string, object>? ilots = null, bool essai = true)
        : this(ChargeurModele.Charger(Depot.ModeleResolu(application)), JsonNode.Parse(Depot.EssaiResolu(application))!.AsObject(), schema, ilots, essai)
    {
    }

    public ApplicationDeTest(ModeleResolu modele, JsonObject essai, string schema, IReadOnlyDictionary<string, object>? ilots = null, bool modeEssai = true)
    {
        Modele = modele;
        Essai = essai;
        pg = new BasePostgres(schema);
        pg.CreerSchema(modele);
        var constructeur = new NpgsqlDataSourceBuilder(Environment.GetEnvironmentVariable("DEFAR_TEST_PG") + $";Search Path={schema}");
        source = constructeur.Build();
        var registre = RegistreIlots.Depuis(modele, ilots ?? new Dictionary<string, object>(), modeEssai, integrees: [MoteurDonnees.AttenteDecision]);
        Moteur = new MoteurDonnees(modele, new Magasin(modele, source), registre);
        Processus.MoteurProcessus.Installer(Moteur);
        Reinitialiser();
    }

    public IReadOnlyDictionary<string, Designe> Reinitialiser() => Moteur.ChargerEssai(Essai);

    /// <summary>Session d'une persona du jeu d'essai, par son nom (<c>awa</c>).</summary>
    public Session Persona(string nom)
    {
        var persona = Essai["personas"]![nom] ?? throw new ArgumentException($"persona inconnue : {nom}");
        return Moteur.SessionDe(persona["login"]!.GetValue<string>());
    }

    /// <summary>Identifiant d'un enregistrement du jeu d'essai par son <c>_ref</c>.</summary>
    public string Ref(string nom) => Moteur.References[nom].Id;

    /// <summary>Identifiant d'un enregistrement par la valeur d'un attribut (vue du système).</summary>
    public string Id(string entite, string attribut, object valeur)
    {
        var liste = Moteur.Lister(Session.Systeme, entite, new ParametresListe(Filter: new JsonObject
        {
            ["=="] = new JsonArray(new JsonObject { ["var"] = attribut }, Valeurs.VersJson(valeur)),
        }.ToJsonString()));
        return (string)((Objet)((List<object?>)liste["items"]!).Single()!)["id"]!;
    }

    public void Dispose()
    {
        source.Dispose();
        pg.Dispose();
    }
}

/// <summary>Raccourcis de lecture des objets rendus par le moteur.</summary>
public static class Lecture
{
    public static List<Objet> Items(this Objet liste) => ((List<object?>)liste["items"]!).Cast<Objet>().ToList();

    public static List<string> Affichages(this Objet liste) => liste.Items().Select(i => (string)i["_display"]!).ToList();

    public static Objet O(this Objet o, string cle) => (Objet)o[cle]!;

    public static List<object?> L(this Objet o, string cle) => (List<object?>)o[cle]!;

    public static JsonObject J(string texte) => JsonNode.Parse(texte)!.AsObject();

    public static ErreurMoteur Refus(Action action) => Assert.Throws<ErreurMoteur>(action);

    public static ErreurMoteur Refus(Func<object?> action) => Assert.Throws<ErreurMoteur>(action);

    /// <summary>Erreurs de validation <c>chemin:code</c>.</summary>
    public static List<string> Codes(this ErreurMoteur e) => e.Erreurs.Select(x => $"{x.Path}:{x.Code}").ToList();
}
