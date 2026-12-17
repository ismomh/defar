using System.Diagnostics;
using System.Text.Json.Nodes;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using NodaTime;

namespace Defar.Socle.Tests;

/// <summary>Accès au dépôt : vecteurs de conformité, exemples, modèles résolus.</summary>
public static class Depot
{
    public static string Racine { get; } = TrouverRacine();

    private static string TrouverRacine()
    {
        var dossier = new DirectoryInfo(AppContext.BaseDirectory);
        while (dossier is not null && !File.Exists(Path.Combine(dossier.FullName, "tests", "vecteurs", "expressions.json")))
            dossier = dossier.Parent;
        return dossier?.FullName ?? throw new InvalidOperationException("racine du dépôt introuvable (tests/vecteurs/expressions.json)");
    }

    public static string Chemin(params string[] parties) => Path.Combine([Racine, .. parties]);

    public static JsonArray Vecteurs(string fichier) =>
        (JsonArray)JsonNode.Parse(File.ReadAllText(Chemin("tests", "vecteurs", fichier)))!;

    /// <summary>Contexte d'un vecteur (horloge, fuseau, utilisateur), comme le décrit tests/vecteurs/README.md.</summary>
    public static ContexteEvaluation Contexte(JsonNode? contexte)
    {
        var fuseau = Temps.Fuseau(contexte?["fuseau"]?.GetValue<string>());
        var horloge = contexte?["horloge"]?.GetValue<string>() is { } h
            ? Temps.LireInstant(h, fuseau) ?? throw new InvalidOperationException($"horloge illisible : {h}")
            : SystemClock.Instance.GetCurrentInstant();
        UtilisateurEvaluation? utilisateur = null;
        if (contexte?["utilisateur"] is JsonObject u)
        {
            var roles = (u["roles"] as JsonArray ?? []).Select(r => r!.GetValue<string>()).ToHashSet(StringComparer.Ordinal);
            utilisateur = new UtilisateurEvaluation(Valeurs.DepuisJson(u["enregistrement"]), roles);
        }
        return new ContexteEvaluation(horloge) { Fuseau = fuseau, Utilisateur = utilisateur };
    }

    private static readonly Lazy<string> DossierModeles = new(ResoudreExemples);

    /// <summary>Modèle résolu d'un exemple, produit une fois par session de test avec <c>node bin/resoudre.js</c>.</summary>
    public static string ModeleResolu(string application) =>
        File.ReadAllText(Path.Combine(DossierModeles.Value, application, "modele.json"));

    /// <summary>Jeu d'essai résolu d'un exemple (<c>essai.json</c>, produit avec le modèle).</summary>
    public static string EssaiResolu(string application) =>
        File.ReadAllText(Path.Combine(DossierModeles.Value, application, "essai.json"));

    public static readonly string[] Exemples = ["gestion-salles", "suivi-achats", "conges"];

    private static string ResoudreExemples()
    {
        var deja = Environment.GetEnvironmentVariable("DEFAR_MODELES");
        if (!string.IsNullOrEmpty(deja)) return deja;
        var sortie = Path.Combine(Path.GetTempPath(), $"defar-dotnet-modeles-{Environment.ProcessId}");
        foreach (var application in Exemples)
        {
            var info = new ProcessStartInfo("node")
            {
                WorkingDirectory = Racine,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            foreach (var a in new[] { "bin/resoudre.js", $"examples/{application}", "--catalogue", "examples/catalogue", "--sortie", Path.Combine(sortie, application) })
                info.ArgumentList.Add(a);
            using var p = Process.Start(info)!;
            var erreurs = p.StandardError.ReadToEndAsync();
            p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            if (p.ExitCode != 0) throw new InvalidOperationException($"résolution de {application} en échec : {erreurs.Result}");
        }
        return sortie;
    }
}
