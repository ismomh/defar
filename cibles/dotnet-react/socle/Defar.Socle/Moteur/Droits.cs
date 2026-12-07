using Defar.Socle.Donnees;
using Defar.Socle.Modele;
using NpgsqlTypes;

namespace Defar.Socle.Moteur;

/// <summary>Niveau d'accès à un membre : aucun, lecture, écriture.</summary>
public enum Niveau { Aucun = 0, Lecture = 1, Ecriture = 2 }

/// <summary>Droits d'un rôle de module sur une entité.</summary>
public sealed record RoleSurEntite(string Role, DroitEntite Droit)
{
    public Niveau NiveauDe(string membre) => Droits.Niveau(Droit.Attributes.TryGetValue(membre, out var n) ? n : Droit.Access);
}

/// <summary>
/// Accès d'une session à un enregistrement : les rôles dont le filtre le montre, et si l'utilisateur est
/// approbateur d'un de ses circuits. Les droits s'additionnent (docs/execution.md, « Droits et cloisonnement »).
/// </summary>
public sealed record AccesEnregistrement(IReadOnlyList<RoleSurEntite> Roles, bool Approbateur, bool Systeme = false)
{
    public static readonly AccesEnregistrement DuSysteme = new([], false, true);

    public bool Visible => Systeme || Approbateur || Roles.Count > 0;
    public bool PeutModifier => Systeme || Roles.Any(r => r.Droit.Update);
    public bool PeutSupprimer => Systeme || Roles.Any(r => r.Droit.Delete);
    public bool PeutCreer => Systeme || Roles.Any(r => r.Droit.Create);

    /// <summary>Niveau d'un membre : le plus haut des rôles qui voient l'enregistrement ; au moins la lecture pour un approbateur.</summary>
    public Niveau NiveauDe(string membre)
    {
        if (Systeme) return Niveau.Ecriture;
        var niveau = Roles.Count == 0 ? Niveau.Aucun : Roles.Max(r => r.NiveauDe(membre));
        return Approbateur && niveau < Niveau.Lecture ? Niveau.Lecture : niveau;
    }
}

/// <summary>Droits et cloisonnement d'après les rôles de module du modèle.</summary>
public static class Droits
{
    public static Niveau Niveau(string? niveau) => niveau switch
    {
        "write" => Moteur.Niveau.Ecriture,
        "read" => Moteur.Niveau.Lecture,
        _ => Moteur.Niveau.Aucun,
    };

    /// <summary>Rôles de la session qui donnent accès à l'entité (<c>access</c> autre que <c>none</c>), dans l'ordre du modèle.</summary>
    public static List<RoleSurEntite> RolesSur(ModeleResolu modele, Session session, Entite entite)
    {
        var roles = new List<RoleSurEntite>();
        foreach (var role in modele.RolesModule.Values)
            if (session.RolesModule.Contains(role.Reference) && role.Entities.TryGetValue(entite.Reference, out var droit) && droit.Access != "none")
                roles.Add(new RoleSurEntite(role.Reference, droit));
        return roles;
    }

    /// <summary>Niveau d'un membre pour l'entité : le plus haut de ses rôles (contrôle des filtres et tris d'une liste).</summary>
    public static Niveau NiveauEntite(IReadOnlyList<RoleSurEntite> roles, string membre) =>
        roles.Count == 0 ? Moteur.Niveau.Aucun : roles.Max(r => r.NiveauDe(membre));

    /// <summary>Niveau « partout » : le plus bas de ses rôles (contrôle des agrégats).</summary>
    public static Niveau NiveauPartout(IReadOnlyList<RoleSurEntite> roles, string membre) =>
        roles.Count == 0 ? Moteur.Niveau.Aucun : roles.Min(r => r.NiveauDe(membre));

    /// <summary>
    /// Condition SQL de visibilité : l'un des filtres des rôles montre l'enregistrement, ou l'utilisateur est
    /// approbateur d'un de ses circuits.
    /// </summary>
    public static string Visibilite(Operation operation, Entite entite, RequeteSql requete)
    {
        if (operation.Session.EstSysteme) return "TRUE";
        var parties = new List<string>();
        foreach (var role in RolesSur(operation.Modele, operation.Session, entite))
        {
            var condition = ConditionDuRole(operation, requete, role);
            if (condition == "TRUE") return "TRUE";
            parties.Add(condition);
        }
        if (operation.Moteur.Processus.ConditionApprobateur(operation, requete) is { } approbateur) parties.Add(approbateur);
        return parties.Count == 0 ? "FALSE" : "(" + string.Join(" OR ", parties) + ")";
    }

    /// <summary>Condition SQL du filtre d'un rôle (<c>TRUE</c> sans filtre ; une partie absente à l'essai ne montre rien).</summary>
    public static string ConditionDuRole(Operation operation, RequeteSql requete, RoleSurEntite role)
    {
        var filtre = role.Droit.Filter;
        if (filtre is null) return "TRUE";
        return operation.Traducteur().TraduireFiltreDeRole(requete, filtre, f => operation.FiltreDePartie(f.Element!, new Json.Objet()));
    }

    /// <summary>Accès de la session à chacun des enregistrements <paramref name="ids"/> (une requête au plus).</summary>
    public static Dictionary<string, AccesEnregistrement> Acces(Operation operation, Entite entite, IReadOnlyCollection<string> ids)
    {
        var resultat = new Dictionary<string, AccesEnregistrement>(StringComparer.Ordinal);
        if (operation.Session.EstSysteme)
        {
            foreach (var id in ids) resultat[id] = AccesEnregistrement.DuSysteme;
            return resultat;
        }
        var roles = RolesSur(operation.Modele, operation.Session, entite);
        var requete = new RequeteSql(entite);
        var conditions = roles.Select(r => ConditionDuRole(operation, requete, r)).ToList();
        var approbateur = operation.Moteur.Processus.ConditionApprobateur(operation, requete);
        if (approbateur is null && conditions.All(c => c == "TRUE"))
        {
            foreach (var id in ids) resultat[id] = new AccesEnregistrement(roles, false);
            return resultat;
        }
        var colonnes = conditions.Select(c => $"({c})").ToList();
        colonnes.Add(approbateur is null ? "FALSE" : $"({approbateur})");
        var guids = ids.Select(i => IdentifiantRecu.Lire(i, out var g) ? g : Guid.Empty).Where(g => g != Guid.Empty).ToArray();
        var param = requete.Parametre(guids, NpgsqlDbType.Array | NpgsqlDbType.Uuid);
        var sql = $"SELECT {requete.Alias}.\"id\", {string.Join(", ", colonnes)} FROM {requete.From()} WHERE {requete.Alias}.\"id\" = ANY({param})";
        foreach (var ligne in operation.Magasin.Lignes(sql, requete.Parametres))
        {
            var visibles = roles.Where((_, i) => ligne[i + 1] is true).ToList();
            resultat[(string)ligne[0]!] = new AccesEnregistrement(visibles, ligne[roles.Count + 1] is true);
        }
        foreach (var id in ids) resultat.TryAdd(id, new AccesEnregistrement([], false));
        return resultat;
    }

    public static AccesEnregistrement Acces(Operation operation, Entite entite, string id) => Acces(operation, entite, [id])[id];

    /// <summary>Fonctionnalités ouvertes à la session (rôles de module, <c>features</c>).</summary>
    public static HashSet<string> Fonctionnalites(ModeleResolu modele, Session session)
    {
        var resultat = new HashSet<string>(StringComparer.Ordinal);
        foreach (var role in modele.RolesModule.Values)
            if (session.EstSysteme || session.RolesModule.Contains(role.Reference)) resultat.UnionWith(role.Features);
        return resultat;
    }
}
