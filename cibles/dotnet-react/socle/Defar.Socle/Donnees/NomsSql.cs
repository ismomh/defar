using System.Text;
using Defar.Socle.Modele;

namespace Defar.Socle.Donnees;

/// <summary>
/// Noms de la base, sans table de correspondance (docs/cibles/spring-react.md, « Correspondance modèle →
/// base ») : <c>rh-socle:Agent</c> → table <c>rh_socle_agent</c>, <c>nomComplet</c> → colonne
/// <c>nom_complet</c>, relation vers un enregistrement, fichier ou image → <c>&lt;nom&gt;_id</c>. Tous les
/// identifiants sont écrits entre guillemets dans le SQL (un attribut peut s'appeler <c>type</c> ou <c>order</c>).
/// </summary>
public static class NomsSql
{
    public const int LongueurMax = 63;

    /// <summary>
    /// <c>nomComplet</c> → <c>nom_complet</c>, <c>rh-socle</c> → <c>rh_socle</c> : un tiret bas entre une
    /// minuscule ou un chiffre et la majuscule qui la suit, tout en minuscules, puis tout caractère hors de
    /// <c>[a-z0-9_]</c> remplacé par un tiret bas (<c>_DemandeAchat_lignes</c> → <c>_demande_achat_lignes</c>).
    /// </summary>
    public static string Serpent(string nom)
    {
        var sb = new StringBuilder(nom.Length + 4);
        for (var i = 0; i < nom.Length; i++)
        {
            var c = nom[i];
            if (c is >= 'A' and <= 'Z' && i > 0 && nom[i - 1] is >= 'a' and <= 'z' or >= '0' and <= '9') sb.Append('_');
            sb.Append(c);
        }
        var minuscules = sb.ToString().ToLowerInvariant();
        var resultat = new StringBuilder(minuscules.Length);
        foreach (var c in minuscules) resultat.Append(c is >= 'a' and <= 'z' or >= '0' and <= '9' or '_' ? c : '_');
        return resultat.ToString();
    }

    /// <summary>Nom d'une contrainte ou d'un index : <c>&lt;préfixe&gt;_&lt;table&gt;_&lt;colonne&gt;</c> (<c>fk</c>, <c>ux</c>, <c>ix</c>, <c>ck</c>).</summary>
    public static string Objet(string prefixe, string table, string colonne) => Borner($"{prefixe}_{table}_{colonne}");

    public static string Table(string referenceEntite)
    {
        var (module, nom) = Decouper(referenceEntite);
        return Borner($"{Serpent(module)}_{Serpent(nom)}");
    }

    public static string Table(Entite entite) => Borner($"{Serpent(entite.Module)}_{Serpent(entite.Name)}");

    /// <summary>Colonne d'un membre stocké ; <c>null</c> pour un attribut calculé ou une relation que l'entité ne porte pas.</summary>
    public static string Colonne(Membre membre) => membre switch
    {
        Attribut { Type: "file" or "image" } a => Borner($"{Serpent(a.Name)}_id"),
        Attribut a => Borner(Serpent(a.Name)),
        Relation r => Borner($"{Serpent(r.Name)}_id"),
        _ => throw new InvalidOperationException(),
    };

    /// <summary>Table de liaison d'une relation à plusieurs-plusieurs : <c>&lt;table&gt;__&lt;relation&gt;</c>.</summary>
    public static string TableDeLiaison(Entite entite, Relation relation) => Borner($"{Table(entite)}__{Serpent(relation.Name)}");

    public static string Guillemets(string identifiant) => "\"" + identifiant.Replace("\"", "\"\"") + "\"";

    /// <summary>
    /// Un identifiant PostgreSQL a au plus 63 octets : au-delà, il est coupé à 54 caractères et terminé par
    /// <c>_</c> et l'empreinte CRC-32 du nom complet (8 chiffres hexadécimaux en minuscules).
    /// </summary>
    public static string Borner(string nom)
    {
        if (nom.Length <= LongueurMax) return nom;
        var empreinte = Crc32(Encoding.UTF8.GetBytes(nom)).ToString("x8");
        return $"{nom[..(LongueurMax - 9)]}_{empreinte}";
    }

    /// <summary>CRC-32 (IEEE 802.3, polynôme réfléchi <c>0xEDB88320</c>), celui de <c>java.util.zip.CRC32</c>.</summary>
    public static uint Crc32(ReadOnlySpan<byte> octets)
    {
        var crc = 0xFFFFFFFFu;
        foreach (var o in octets)
        {
            crc ^= o;
            for (var k = 0; k < 8; k++) crc = (crc & 1) != 0 ? (crc >> 1) ^ 0xEDB88320u : crc >> 1;
        }
        return ~crc;
    }

    private static (string Module, string Nom) Decouper(string reference)
    {
        var i = reference.IndexOf(':');
        if (i <= 0) throw new ArgumentException($"référence qualifiée attendue (module:Nom) : « {reference} »");
        return (reference[..i], reference[(i + 1)..]);
    }
}
