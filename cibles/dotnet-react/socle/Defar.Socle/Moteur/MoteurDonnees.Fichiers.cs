using System.Globalization;
using System.Text.Json.Nodes;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Moteur;

// Fichiers (contrat d'API, « Notifications et fichiers » ; docs/execution.md, « Fichiers et conditions
// d'affichage ») : dépôt, contrôle de accept et maxSize, lecture par le déposant ou par qui lit un
// enregistrement qui le référence.
public sealed partial class MoteurDonnees
{
    /// <summary>
    /// <c>POST /api/files</c> : dépose un fichier → <c>{ id, name, size, contentType }</c>. Avec
    /// <paramref name="entite"/> et <paramref name="attribut"/>, <c>accept</c> (type MIME, <c>image/*</c> admis) et
    /// <c>maxSize</c> (<c>B</c>, <c>KB</c>, <c>MB</c>, <c>GB</c>, multiples de 1024) sont contrôlés (<c>422</c>, codes
    /// <c>format</c> et <c>max</c>).
    /// </summary>
    public Objet DeposerFichier(Session session, string nom, string typeContenu, byte[] contenu, string? entite = null, string? attribut = null) =>
        Executer(session, op =>
        {
            if (entite is not null || attribut is not null)
            {
                var e = EntiteConnue(entite ?? "");
                if (attribut is null || e.Membre(attribut) is not Attribut { Type: "file" or "image", Hidden: false } a)
                    throw ErreurMoteur.Requete($"« {attribut} » n'est pas un attribut de type fichier de « {e.Reference} »");
                var acceptes = a.Options.Accept switch
                {
                    JsonArray liste => liste.Select(x => x!.GetValue<string>()).ToList(),
                    JsonValue v when v.TryGetValue<string>(out var seul) => [seul],
                    _ => new List<string>(),
                };
                if (acceptes.Count > 0 && !acceptes.Any(x => TypeAdmis(x, typeContenu)))
                    throw ErreurMoteur.Invalide([new ErreurChamp(a.Name, "format", $"« {a.Label} » : type de fichier non admis ({string.Join(", ", acceptes)})")]);
                if (a.Options.MaxSize is JsonValue taille && taille.TryGetValue<string>(out var texte) && Octets(texte) is { } max && contenu.LongLength > max)
                    throw ErreurMoteur.Invalide([new ErreurChamp(a.Name, "max", $"« {a.Label} » : le fichier dépasse {texte}")]);
            }
            return op.Magasin.Deposer(nom, typeContenu, contenu, session.Login, op.Maintenant);
        });

    /// <summary>
    /// Type reçu admis par une entrée de <c>accept</c> : comparé tel quel, casse et paramètres compris, comme la
    /// référence (execution.md, « Fichiers ») ; <c>image/*</c> admet tout <c>image/…</c> sans paramètre (non
    /// tranché par la spécification, la référence ne le reconnaît pas).
    /// </summary>
    private static bool TypeAdmis(string accepte, string type) =>
        accepte.EndsWith("/*", StringComparison.Ordinal)
            ? type.StartsWith(accepte[..^1], StringComparison.Ordinal) && !type.Contains(';') && type.Length > accepte.Length - 1
            : string.Equals(accepte, type, StringComparison.Ordinal);

    /// <summary>Taille <c>maxSize</c> en octets (<c>2MB</c> → 2 × 1024 × 1024), ou <c>null</c> si illisible.</summary>
    internal static long? Octets(string taille)
    {
        var texte = taille.Trim().ToUpperInvariant();
        var (unite, facteur) = texte.EndsWith("GB") ? ("GB", 1L << 30) : texte.EndsWith("MB") ? ("MB", 1L << 20)
            : texte.EndsWith("KB") ? ("KB", 1L << 10) : texte.EndsWith('B') ? ("B", 1L) : ("", 1L);
        return decimal.TryParse(texte[..^unite.Length], NumberStyles.Number, CultureInfo.InvariantCulture, out var n)
            ? (long)(n * facteur) : null;
    }

    /// <summary>
    /// <c>GET /api/files/{id}</c> : le fichier, si la session l'a déposé ou peut lire un enregistrement vivant qui le
    /// référence dans un attribut lisible ; sinon <c>404</c> (« fichier inconnu »), comme un fichier absent.
    /// </summary>
    public (string Nom, string TypeContenu, byte[] Contenu) LireFichier(Session session, string id) => Executer(session, op =>
    {
        var fichier = op.Magasin.ContenuFichier(id) ?? throw ErreurMoteur.Introuvable("fichier inconnu");
        var permis = session.EstSysteme || (fichier.DeposePar is not null && fichier.DeposePar == session.Login);
        foreach (var e in Modele.Entites.Values)
        {
            if (permis) break;
            foreach (var a in e.Attributs.Where(a => a.Type is "file" or "image" && !a.Hidden))
            {
                var ids = op.Magasin.ReferencesAuFichier(e, a, id);
                if (ids.Count == 0 || Droits.RolesSur(Modele, session, e).Count == 0) continue;
                var acces = Droits.Acces(op, e, ids);
                if (acces.Values.Any(x => x.Visible && x.NiveauDe(a.Name) >= Niveau.Lecture))
                {
                    permis = true;
                    break;
                }
            }
        }
        if (!permis) throw ErreurMoteur.Introuvable("fichier inconnu");
        return (fichier.Nom, fichier.TypeContenu, fichier.Contenu);
    });
}
