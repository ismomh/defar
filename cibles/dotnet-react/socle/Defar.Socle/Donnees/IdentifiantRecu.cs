namespace Defar.Socle.Donnees;

/// <summary>
/// Identifiants des enregistrements et des fichiers : des chaînes opaques (contrat-api.md, « Principes »), servies
/// sous la forme canonique d'un UUID (<c>xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx</c>, minuscules). Un identifiant reçu
/// se compare tel quel, comme dans la référence : une autre écriture du même UUID (majuscules, sans tirets, entre
/// accolades) ne désigne rien.
/// </summary>
public static class IdentifiantRecu
{
    /// <summary>Lit un identifiant reçu : vrai seulement pour la forme canonique.</summary>
    public static bool Lire(string? texte, out Guid guid)
    {
        if (texte is { Length: 36 } && Guid.TryParseExact(texte, "D", out guid) && string.Equals(guid.ToString("D"), texte, StringComparison.Ordinal))
            return true;
        guid = Guid.Empty;
        return false;
    }
}
