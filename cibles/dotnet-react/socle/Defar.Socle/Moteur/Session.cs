using Defar.Socle.Modele;
using NodaTime;

namespace Defar.Socle.Moteur;

/// <summary>
/// Utilisateur d'un appel (docs/execution.md, « Utilisateurs et sessions ») : identifiant de connexion, libellé
/// de l'annuaire, rôles applicatifs et rôles de module qu'ils donnent. Le système agit sans utilisateur : il voit
/// et peut tout, n'a pas de login et figure dans l'audit comme « Système ».
/// </summary>
public sealed record Session(
    string? Login,
    string Libelle,
    IReadOnlyList<string> RolesApplicatifs,
    IReadOnlySet<string> RolesModule,
    bool EstSysteme = false,
    string? Identifiant = null)
{
    public static readonly Session Systeme = new(null, "Système", [], new HashSet<string>(), EstSysteme: true);

    /// <summary>
    /// Session d'un utilisateur : ses rôles de module sont l'union des <c>includes</c> de ses rôles applicatifs ;
    /// un rôle applicatif inconnu du modèle ne donne rien.
    /// </summary>
    public static Session Utilisateur(ModeleResolu modele, string login, string? libelle, IEnumerable<string> rolesApplicatifs, string? identifiant = null)
    {
        var roles = rolesApplicatifs.ToList();
        var rolesModule = new HashSet<string>(StringComparer.Ordinal);
        foreach (var role in roles)
            if (modele.Roles.TryGetValue(role, out var r)) rolesModule.UnionWith(r.Includes);
        return new Session(login, string.IsNullOrEmpty(libelle) ? login : libelle, roles, rolesModule, false, identifiant ?? login);
    }
}

/// <summary>Personne connue de l'annuaire : identifiant de connexion, libellé, rôles applicatifs.</summary>
public sealed record PersonneAnnuaire(string Login, string Libelle, IReadOnlyList<string> Roles);

/// <summary>
/// Annuaire des utilisateurs connus du socle (contrat-api.md, « Authentification ») : les personas en mode essai, les
/// personnes déclarées par la configuration et les utilisateurs déjà présentés en production. Il sert le libellé d'un
/// identifiant de connexion sans fiche, et les membres d'un rôle (<c>roleMembers</c>, approbateurs <c>{ role }</c>,
/// destinataires par rôle). Cette classe le tient en mémoire de l'instance (essai, tests) ;
/// <see cref="AnnuairePersistant"/> le range dans la base (production).
/// </summary>
public class Annuaire
{
    private readonly Dictionary<string, PersonneAnnuaire> personnes = new(StringComparer.Ordinal);
    private readonly Lock verrou = new();

    /// <summary>Inscrit une personne connue d'avance : persona du jeu d'essai, personne déclarée par la configuration.</summary>
    public void Inscrire(PersonneAnnuaire personne)
    {
        lock (verrou) personnes[personne.Login] = personne;
    }

    /// <summary>
    /// Un utilisateur s'est présenté avec un jeton valide (libellé <c>name</c>, rôles de l'application retenus) : inscrit ou
    /// mis à jour. Sans rôle de l'application, il n'est pas inscrit ; s'il l'était, ses rôles sont vidés.
    /// </summary>
    public virtual void Presenter(PersonneAnnuaire personne)
    {
        lock (verrou)
        {
            if (personne.Roles.Count > 0 || personnes.ContainsKey(personne.Login)) personnes[personne.Login] = personne;
        }
    }

    /// <summary>Personne déclarée ou inscrite en mémoire.</summary>
    protected PersonneAnnuaire? Declaree(string login)
    {
        lock (verrou) return personnes.GetValueOrDefault(login);
    }

    /// <summary>Personnes déclarées ou inscrites en mémoire, triées par identifiant de connexion.</summary>
    protected IReadOnlyList<PersonneAnnuaire> Declarees()
    {
        lock (verrou) return personnes.Values.OrderBy(p => p.Login, StringComparer.Ordinal).ToList();
    }

    public virtual PersonneAnnuaire? Trouver(string login) => Declaree(login);

    /// <summary>Personnes connues, triées par identifiant de connexion.</summary>
    public virtual IReadOnlyList<PersonneAnnuaire> Personnes() => Declarees();

    /// <summary>
    /// Membres d'un rôle de module : les personnes dont un rôle applicatif l'inclut (<c>includes</c> du modèle), triées
    /// par identifiant de connexion.
    /// </summary>
    public virtual IReadOnlyList<PersonneAnnuaire> Membres(ModeleResolu modele, string roleModule) =>
        Personnes().Where(p => p.Roles.Any(r => modele.Roles.TryGetValue(r, out var role) && role.Includes.Contains(roleModule))).ToList();

    public virtual void Vider()
    {
        lock (verrou) personnes.Clear();
    }
}

/// <summary>
/// Horloge de l'application (docs/execution.md, « Horloge ») : figée en mode essai, réelle sinon. Les durées
/// sont fixes (un jour vaut 24 heures).
/// </summary>
public sealed class Horloge(Instant? figee = null) : IClock
{
    private readonly Lock verrou = new();
    private Instant? figee = figee;

    public bool Figee
    {
        get { lock (verrou) return figee is not null; }
    }

    public Instant GetCurrentInstant()
    {
        lock (verrou) return figee ?? SystemClock.Instance.GetCurrentInstant();
    }

    /// <summary>Fige l'horloge sur un instant (<c>null</c> : la libère).</summary>
    public void Figer(Instant? instant)
    {
        lock (verrou) figee = instant;
    }

    /// <summary>Avance l'horloge d'une durée (figée : à partir de l'instant figé ; sinon elle se fige à maintenant + durée).</summary>
    public Instant Avancer(Duration duree)
    {
        lock (verrou)
        {
            var nouvel = (figee ?? SystemClock.Instance.GetCurrentInstant()) + duree;
            figee = nouvel;
            return nouvel;
        }
    }
}
