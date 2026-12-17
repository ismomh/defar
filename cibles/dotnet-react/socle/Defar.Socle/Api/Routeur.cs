using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Moteur;

namespace Defar.Socle.Api;

/// <summary>Traitement d'une route : la requête (variables et session posées) donne la réponse ; un refus lève <see cref="ErreurMoteur"/>.</summary>
public delegate Reponse Traitement(Requete requete);

/// <summary>Authentification refusée (<c>401</c>, <c>unauthenticated</c>), avec la raison.</summary>
public sealed class ErreurAuthentification(string raison) : Exception(raison);

/// <summary>
/// Authentification des appels (contrat d'API, « Authentification ») : en mode essai, HTTP Basic par persona
/// (<see cref="Essai.ModeEssai"/>) ; en production, jeton porteur OIDC (<see cref="Securite.AuthentificationOidc"/>).
/// </summary>
public interface IAuthentification
{
    /// <summary>
    /// Session de la requête (en-tête <c>Authorization</c>, ou jeton déjà vérifié par l'habillage HTTP) ; <c>null</c>
    /// sans authentification ; refusée : <see cref="ErreurAuthentification"/>.
    /// </summary>
    Session? Authentifier(Requete requete);

    /// <summary>Valeur de l'en-tête <c>WWW-Authenticate</c> d'un refus <c>401</c>.</summary>
    string Defi { get; }
}

/// <summary>Aucune authentification acceptée (production sans OIDC configuré) : toute route authentifiée répond <c>401</c>.</summary>
public sealed class SansAuthentification : IAuthentification
{
    public Session? Authentifier(Requete requete) =>
        requete.Autorisation is null ? null : throw new ErreurAuthentification("aucun fournisseur d'identité n'est configuré");

    public string Defi => "Bearer";
}

/// <summary>
/// Table des routes de l'API, indépendante d'ASP.NET : motifs à segments (<c>/api/data/{module}/{entite}/{id}</c>),
/// segment littéral préféré à une variable. Ordre des refus : corps illisible (<c>400</c>), chemin inconnu (<c>404</c>),
/// méthode non admise (<c>405</c>), authentification (<c>401</c>), puis le traitement. Toute erreur devient un document RFC 9457.
/// </summary>
public sealed class Routeur(IAuthentification authentification, bool essai)
{
    private sealed record Route(string Methode, string[] Segments, Traitement Traitement, bool Anonyme)
    {
        public int Litteraux => Segments.Count(s => !s.StartsWith('{'));
    }

    private readonly List<Route> routes = [];

    public IAuthentification Authentification { get; } = authentification;
    public bool Essai { get; } = essai;

    /// <summary>Ajoute une route ; <paramref name="anonyme"/> : accessible sans authentification.</summary>
    public void Ajouter(string methode, string motif, Traitement traitement, bool anonyme = false) =>
        routes.Add(new Route(methode, Segments(motif), traitement, anonyme));

    private static string[] Segments(string chemin) => chemin.Trim('/').Split('/', StringSplitOptions.RemoveEmptyEntries);

    private static Dictionary<string, string>? Correspondance(Route route, string[] segments)
    {
        if (route.Segments.Length != segments.Length) return null;
        var variables = new Dictionary<string, string>(StringComparer.Ordinal);
        for (var i = 0; i < segments.Length; i++)
        {
            var motif = route.Segments[i];
            if (motif.StartsWith('{')) variables[motif[1..^1]] = Uri.UnescapeDataString(segments[i]);
            else if (!string.Equals(motif, segments[i], StringComparison.Ordinal)) return null;
        }
        return variables;
    }

    /// <summary>Le chemin désigne-t-il une route connue (toutes méthodes) ?</summary>
    public bool Connait(string chemin)
    {
        var segments = Segments(chemin);
        return routes.Any(r => Correspondance(r, segments) is not null);
    }

    public Reponse Traiter(Requete requete)
    {
        try
        {
            // Un corps qui n'est pas du JSON (hors envoi multipart d'un fichier) est refusé dès la lecture de la
            // requête, avant sa résolution et l'authentification (contrat d'API, « Authentification »).
            if (requete.Chemin.StartsWith("/api/", StringComparison.Ordinal) && requete.Methode is not ("GET" or "HEAD" or "DELETE" or "OPTIONS")
                && requete.Fichier is null && requete.Corps is { Length: > 0 }
                && !(requete.TypeContenu ?? "").StartsWith("multipart/form-data", StringComparison.OrdinalIgnoreCase))
                requete.Json();
            var segments = Segments(requete.Chemin);
            var candidates = routes
                .Select(r => (Route: r, Variables: Correspondance(r, segments)))
                .Where(c => c.Variables is not null)
                .ToList();
            if (candidates.Count == 0) throw ErreurMoteur.Introuvable($"chemin inconnu : {requete.Chemin}");
            // Pour une méthode donnée, la route la plus précise (segments littéraux d'abord, de gauche à droite).
            var choisie = candidates
                .Where(c => c.Route.Methode == requete.Methode)
                .OrderByDescending(c => Precision(c.Route))
                .FirstOrDefault();
            if (choisie.Route is null)
                throw new ErreurMoteur(405, "bad-request", $"méthode {requete.Methode} non admise sur {requete.Chemin}");

            requete.Variables = choisie.Variables!;
            Session? session;
            try
            {
                session = Authentification.Authentifier(requete);
            }
            catch (ErreurAuthentification e)
            {
                if (choisie.Route.Anonyme) session = null;
                else return NonAuthentifie(e.Message);
            }
            if (session is null && !choisie.Route.Anonyme) return NonAuthentifie("authentification requise");
            requete.Session = session;
            return choisie.Route.Traitement(requete);
        }
        catch (ErreurMoteur e)
        {
            return Reponse.Probleme(e);
        }
        catch (ErreurPartieAbsente e)
        {
            return Reponse.Probleme(ErreurMoteur.NonImplemente(e.Message));
        }
        catch (ErreurDepassement e)
        {
            return Reponse.Probleme(ErreurMoteur.Requete(e.Message));
        }
        catch (Exception e)
        {
            return Inattendue(e);
        }
    }

    /// <summary>Précision d'une route : un segment littéral pèse plus que tous ceux qui le suivent.</summary>
    private static long Precision(Route route)
    {
        long p = 0;
        foreach (var s in route.Segments) p = p * 2 + (s.StartsWith('{') ? 0 : 1);
        return p;
    }

    private Reponse NonAuthentifie(string raison) =>
        Reponse.Probleme(new ErreurMoteur(401, "unauthenticated", raison),
            new Dictionary<string, string> { ["WWW-Authenticate"] = Authentification.Defi });

    /// <summary>Erreur inattendue : <c>500</c> ; à l'essai avec le message et la pile, sinon « erreur inattendue ».</summary>
    private Reponse Inattendue(Exception e)
    {
        var probleme = Probleme.Document(500, "internal", Essai ? e.Message : "erreur inattendue");
        if (Essai) probleme["trace"] = e.ToString();
        return new Reponse(500, probleme, TypeContenu: Reponse.TypeProbleme);
    }
}
