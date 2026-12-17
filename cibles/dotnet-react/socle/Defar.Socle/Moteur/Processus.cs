using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Moteur;

/// <summary>
/// Points d'accroche du workflow, des approbations et des événements (docs/execution.md, « Workflow »,
/// « Événements », « Notifications ») : le moteur de données et l'API les appellent sans rien savoir de leur mise
/// en œuvre (<see cref="Defar.Socle.Processus.MoteurProcessus"/>) ; <see cref="SansProcessus"/> les laisse vides.
/// </summary>
public interface IProcessus
{
    /// <summary>
    /// Condition SQL « l'utilisateur est approbateur d'un circuit de cet enregistrement » sur la table principale
    /// de <paramref name="requete"/> (visibilité des approbateurs), ou <c>null</c> si personne ne l'est.
    /// </summary>
    string? ConditionApprobateur(Operation operation, RequeteSql requete);

    /// <summary>Transitions que l'utilisateur peut déclencher et motifs des autres (<c>_allowed.transitions</c>, <c>.unavailable</c>).</summary>
    (IReadOnlyList<string> Transitions, Objet Indisponibles) Permissions(Operation operation, Entite entite, Vue enregistrement, AccesEnregistrement acces);

    /// <summary>
    /// <c>_allowed</c> d'un enregistrement neuf, à l'état initial (<c>GET …/defaults</c>) : transitions permises dès la
    /// création (gardes non évaluées) et motifs <c>state</c> ou <c>forbidden</c> des autres.
    /// </summary>
    (IReadOnlyList<string> Transitions, Objet Indisponibles) PermissionsCreation(Operation operation, Entite entite, IReadOnlyList<RoleSurEntite> roles);

    /// <summary>Création suivie d'une transition : déclenche la transition sur l'enregistrement tout juste créé, dans l'opération courante ; ne livre rien.</summary>
    void DeclencherALaCreation(Operation operation, Entite entite, string id, string transition);

    /// <summary>Premier circuit ouvert sur l'enregistrement, dans la forme du contrat (<c>_approval</c>), ou <c>null</c>.</summary>
    Objet? Approbation(Operation operation, Entite entite, string id);

    /// <summary>Expression d'une partie fournie par le moteur de processus (<c>business-lifecycle:rules.awaitingDecision</c>), ou <c>null</c> si elle n'en est pas une.</summary>
    JsonNode? FiltreIntegre(Operation operation, string element);

    /// <summary>Après la validation d'une création, dans la transaction : événements <c>created</c>, ouverture des circuits de l'état initial.</summary>
    void Cree(Operation operation, Entite entite, EnregistrementStocke enregistrement);

    /// <summary>Après la validation d'une modification : événements <c>updated</c> (une modification n'ouvre ni ne ferme de circuit).</summary>
    void Modifie(Operation operation, Entite entite, EnregistrementStocke avant, EnregistrementStocke apres);

    /// <summary>Après une suppression : fermeture des circuits ouverts (<c>cancelled</c>), événements <c>deleted</c>.</summary>
    void Supprime(Operation operation, Entite entite, EnregistrementStocke enregistrement);

    /// <summary>Après un chargement de données : ouverture des circuits des enregistrements dans l'état de départ d'une transition soumise à approbation.</summary>
    void Charge(Operation operation, IReadOnlyList<(Entite Entite, string Id)> enregistrements);

    /// <summary>Après la validation de la transaction externe : livraison des événements émis.</summary>
    void Livrer();

    /// <summary>Identifiants de connexion des approbateurs dont une décision est attendue sur l'enregistrement (étapes en attente).</summary>
    IReadOnlyList<string> Attendus(Operation operation, Entite entite, string id);

    /// <summary>Traite les échéances des circuits (relances, escalades), après un changement de l'horloge.</summary>
    void Echeances();

    /// <summary>Mode essai : émet un événement comme le ferait un tiers et le livre ; rend son identifiant.</summary>
    string EmettreEssai(string evenement, object? charge, string? enregistrement);

    /// <summary>Mode essai : journal des événements émis, des notifications produites ou des réactions en échec, à partir du rang <paramref name="depuis"/> (<c>{ items, total }</c>).</summary>
    Objet Journal(JournalEssai journal, long depuis);

    /// <summary>Déclenche une transition dans l'opération courante (contrôles, accord ou franchissement) ; ne livre rien.</summary>
    void DeclencherDans(Operation operation, Entite entite, string id, string transition, JsonObject? corps);

    /// <summary><c>POST …/{id}/transitions/{t}</c> : l'enregistrement après la transition, ou <c>{ id }</c> s'il n'est plus visible.</summary>
    Objet Declencher(Session session, string entite, string id, string transition, JsonObject? corps);

    /// <summary><c>POST …/{id}/transitions/{t}/validate</c> : <c>{ errors }</c> d'un refus <c>422</c>, tout annulé.</summary>
    Objet ValiderTransition(Session session, string entite, string id, string transition, JsonObject? corps);

    /// <summary><c>GET /api/tasks</c> (<c>page</c>, <c>size</c>).</summary>
    Objet Taches(Session session, string? page, string? taille);

    /// <summary><c>GET /api/tasks/count</c>.</summary>
    Objet CompterTaches(Session session);

    /// <summary><c>GET /api/notifications</c> (<c>page</c>, <c>size</c>, <c>unread</c>).</summary>
    Objet Notifications(Session session, string? page, string? taille, bool nonLues);

    /// <summary><c>GET /api/notifications/count</c> : notifications non lues.</summary>
    Objet CompterNotifications(Session session);

    /// <summary><c>POST /api/notifications/{id}/read</c> (<c>404</c> pour une notification d'autrui ou inconnue).</summary>
    void MarquerLue(Session session, string id);

    /// <summary>Opération <c>custom</c> d'une API déclarée : la partie à implémenter, dans une transaction suivie de la livraison.</summary>
    object? AppelerApi(Session session, OperationApi api, JsonNode? entree);
}

/// <summary>Journaux du mode essai (<c>/api/essai/evenements</c>, <c>/notifications</c>, <c>/echecs</c>).</summary>
public enum JournalEssai { Evenements, Notifications, Echecs }

/// <summary>Aucun processus : pas de circuit, pas de transition calculée, pas d'événement (étape 2 du chantier).</summary>
public sealed class SansProcessus : IProcessus
{
    public static readonly SansProcessus Instance = new();

    public string? ConditionApprobateur(Operation operation, RequeteSql requete) => null;

    public (IReadOnlyList<string> Transitions, Objet Indisponibles) Permissions(Operation operation, Entite entite, Vue enregistrement, AccesEnregistrement acces) =>
        ([], new Objet());

    public (IReadOnlyList<string> Transitions, Objet Indisponibles) PermissionsCreation(Operation operation, Entite entite, IReadOnlyList<RoleSurEntite> roles) =>
        ([], new Objet());

    public Objet? Approbation(Operation operation, Entite entite, string id) => null;

    /// <summary>Sans circuit, rien n'attend de décision : <c>awaitingDecision</c> ne retient rien.</summary>
    public JsonNode? FiltreIntegre(Operation operation, string element) =>
        element == MoteurDonnees.AttenteDecision ? JsonValue.Create(false) : null;

    public void Cree(Operation operation, Entite entite, EnregistrementStocke enregistrement) { }
    public void Modifie(Operation operation, Entite entite, EnregistrementStocke avant, EnregistrementStocke apres) { }
    public void Supprime(Operation operation, Entite entite, EnregistrementStocke enregistrement) { }
    public void Charge(Operation operation, IReadOnlyList<(Entite Entite, string Id)> enregistrements) { }
    public void Livrer() { }

    public IReadOnlyList<string> Attendus(Operation operation, Entite entite, string id) => [];

    public void Echeances() { }

    /// <summary>Sans moteur d'événements, un événement émis à l'essai n'est pas livré : refus explicite plutôt qu'un succès trompeur.</summary>
    public string EmettreEssai(string evenement, object? charge, string? enregistrement) =>
        throw ErreurMoteur.NonImplemente("les événements ne sont pas encore pris en charge par ce socle (moteur de processus)");

    /// <summary>Rien n'est émis ni notifié sans moteur de processus : journaux vides.</summary>
    public Objet Journal(JournalEssai journal, long depuis) => new() { ["items"] = new List<object?>(), ["total"] = 0m };

    private static ErreurMoteur Absent => ErreurMoteur.NonImplemente("le workflow n'est pas pris en charge sans moteur de processus");
    public void DeclencherDans(Operation operation, Entite entite, string id, string transition, JsonObject? corps) => throw Absent;
    public Objet Declencher(Session session, string entite, string id, string transition, JsonObject? corps) => throw Absent;
    public void DeclencherALaCreation(Operation operation, Entite entite, string id, string transition) => throw Absent;
    public Objet ValiderTransition(Session session, string entite, string id, string transition, JsonObject? corps) => throw Absent;
    public Objet Taches(Session session, string? page, string? taille) => throw Absent;
    public Objet CompterTaches(Session session) => throw Absent;
    public Objet Notifications(Session session, string? page, string? taille, bool nonLues) => throw Absent;
    public Objet CompterNotifications(Session session) => throw Absent;
    public void MarquerLue(Session session, string id) => throw Absent;
    public object? AppelerApi(Session session, OperationApi api, JsonNode? entree) => throw Absent;
}
