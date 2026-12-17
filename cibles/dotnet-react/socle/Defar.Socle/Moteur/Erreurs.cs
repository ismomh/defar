using Defar.Socle.Json;

namespace Defar.Socle.Moteur;

/// <summary>Erreur de validation rendue dans <c>errors</c> : chemin, code de la contrainte, message, règle qualifiée (code <c>rule</c>).</summary>
public sealed record ErreurChamp(string Path, string Code, string Message, string? Rule = null)
{
    /// <summary>
    /// Membres enregistrés que l'erreur cite (contrat d'API, « Validation d'une étape ») : <c>null</c> pour une
    /// erreur de membre, qui cite le premier segment de son chemin. Jamais servi.
    /// </summary>
    public IReadOnlyList<string>? Cites { get; init; }

    /// <summary>Les membres cités sont inconnus (règle appelée, règle ou calcul à implémenter). Jamais servi.</summary>
    public bool CitesInconnus { get; init; }

    public Objet VersObjet()
    {
        var o = new Objet { ["path"] = Path, ["code"] = Code };
        if (Rule is not null) o["rule"] = Rule;
        o["message"] = Message;
        return o;
    }

    /// <summary>Même erreur, chemin préfixé (enfant d'une composition : <c>lignes.2.quantite</c>).</summary>
    public ErreurChamp Prefixee(string prefixe) =>
        this with { Path = Path.Length == 0 ? prefixe : $"{prefixe}.{Path}", Cites = null, CitesInconnus = false };
}

/// <summary>
/// Refus d'une opération (contrat d'API, « Erreurs ») : statut HTTP, code, message français affichable tel quel,
/// erreurs de validation. Se rend en document RFC 9457 par <see cref="Probleme"/>.
/// </summary>
public sealed class ErreurMoteur(int statut, string code, string detail, IReadOnlyList<ErreurChamp>? erreurs = null) : Exception(detail)
{
    public int Statut { get; } = statut;
    public string Code { get; } = code;
    public string Detail { get; } = detail;
    public IReadOnlyList<ErreurChamp> Erreurs { get; } = erreurs ?? [];

    public static ErreurMoteur Requete(string detail) => new(400, "bad-request", detail);
    public static ErreurMoteur Interdit(string detail, string code = "forbidden") => new(403, code, detail);
    public static ErreurMoteur NonModifiable(string detail) => new(403, "attribute-not-writable", detail);
    public static ErreurMoteur Introuvable(string detail = "L'enregistrement n'existe pas ou ne vous est pas visible") => new(404, "not-found", detail);
    public static ErreurMoteur Conflit(string code, string detail, IReadOnlyList<ErreurChamp>? erreurs = null) => new(409, code, detail, erreurs);
    public static ErreurMoteur NonImplemente(string detail) => new(500, "not-implemented", detail);

    public static ErreurMoteur Invalide(IReadOnlyList<ErreurChamp> erreurs) =>
        new(422, "validation", erreurs.Count == 1 ? erreurs[0].Message : $"{erreurs.Count} erreurs", erreurs);

    /// <summary>Document RFC 9457 : <c>type</c>, <c>title</c>, <c>status</c>, <c>code</c>, <c>detail</c>, <c>errors</c>.</summary>
    public Objet Probleme() => Moteur.Probleme.Document(Statut, Code, Detail, Erreurs);
}

/// <summary>Documents d'erreur RFC 9457 du contrat (<c>application/problem+json</c>).</summary>
public static class Probleme
{
    public const string Prefixe = "https://fabrique.local/problems/";

    /// <summary>Titre d'un code d'erreur, comme les sert la référence.</summary>
    public static string Titre(string code) => code switch
    {
        "bad-request" => "Requête invalide",
        "unauthenticated" => "Authentification requise",
        "forbidden" => "Action non autorisée",
        "attribute-not-writable" => "Attribut non modifiable",
        "transition-forbidden" => "Transition non autorisée",
        "not-found" => "Introuvable",
        "conflict" => "Enregistrement modifié entre-temps",
        "not-editable" => "Enregistrement non modifiable dans cet état",
        "transition-not-available" => "Transition impossible dans cet état",
        "in-use" => "Enregistrement utilisé ailleurs",
        "validation" => "Données invalides",
        "not-implemented" => "Partie non implémentée",
        _ => "Erreur inattendue",
    };

    public static Objet Document(int statut, string code, string detail, IReadOnlyList<ErreurChamp>? erreurs = null) => new()
    {
        ["type"] = Prefixe + code,
        ["title"] = Titre(code),
        ["status"] = (decimal)statut,
        ["code"] = code,
        ["detail"] = detail,
        ["errors"] = (erreurs ?? []).Select(e => (object?)e.VersObjet()).ToList(),
    };
}
