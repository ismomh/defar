using System.Text.Json.Nodes;

namespace Defar.Socle.Modele;

// Modèle résolu defar-modele/1 (docs/modele-resolu.md), en enregistrements immuables. Les expressions, le
// contenu des écrans, les charges utiles et les lignes de données restent des nœuds JSON : ils sont lus par
// l'évaluateur, le traducteur de filtres ou le moteur, jamais réinterprétés au chargement.

public sealed record ModeleResolu(
    string Format,
    Application App,
    IReadOnlyDictionary<string, ModuleModele> Modules,
    IReadOnlyDictionary<string, RoleApplicatif> Roles,
    IReadOnlyList<GroupeMenu> Menu,
    IReadOnlyDictionary<string, Enumeration> Enums,
    IReadOnlyDictionary<string, Entite> Entites,
    IReadOnlyDictionary<string, Regle> Regles,
    IReadOnlyDictionary<string, RoleModule> RolesModule,
    IReadOnlyDictionary<string, Fonctionnalite> Fonctionnalites,
    IReadOnlyDictionary<string, Ecran> Ecrans,
    IReadOnlyList<Workflow> Workflows,
    IReadOnlyDictionary<string, Evenement> Evenements,
    IReadOnlyList<Abonnement> Abonnements,
    IReadOnlyDictionary<string, ModeleNotification> Notifications,
    IReadOnlyList<ElementType> Elements,
    IReadOnlyList<JeuDonnees> Seed,
    IReadOnlyList<PartieAImplementer> AImplementer)
{
    public const string FormatAttendu = "defar-modele/1";

    public Entite Entite(string reference) =>
        Entites.TryGetValue(reference, out var e) ? e : throw new KeyNotFoundException($"entité inconnue : « {reference} »");
}

// ---------------------------------------------------------------- app

public sealed record Application(
    string Name, string Label, string? Version, string? Description,
    Locale Locale, JsonObject DesignSystem, JsonObject? Target, Authentification Auth);

public sealed record Locale(string Language, string Timezone, string? Currency);

public sealed record Authentification(string? Provider, UtilisateurAuth? User, string? RolesClaim);

/// <summary>Entité des utilisateurs, attribut de l'identifiant de connexion, courriel, et revendication du jeton qui porte l'identifiant (<c>claim</c>, facultative).</summary>
public sealed record UtilisateurAuth(string Entity, string Login, string? Email, string? Claim = null);

public sealed record ModuleModele(string Name, string Label, string? Version, string Origin, string? Description);

public sealed record RoleApplicatif(string Name, string Label, IReadOnlyList<string> Includes, string? Description);

public sealed record GroupeMenu(string Group, IReadOnlyList<EntreeMenu> Items);

public sealed record EntreeMenu(string Id, string Label, string? Icon, string? Category, string? Screen, string? Feature);

public sealed record Enumeration(string Reference, string Label, IReadOnlyList<ValeurEnum> Values);

public sealed record ValeurEnum(string Code, string Label);

// ---------------------------------------------------------------- entités

public sealed record Entite(
    string Reference,
    string Module,
    string Name,
    LibelleEntite Label,
    string? Description,
    string? Display,
    string? Key,
    bool ReferenceList,
    Comportements Behaviors,
    IReadOnlyDictionary<string, Membre> Members,
    IReadOnlyList<Contrainte> Constraints,
    IReadOnlyList<string> Validations,
    IReadOnlyList<string> Workflows)
{
    /// <summary>Membres dans l'ordre du modèle.</summary>
    public IEnumerable<Membre> Membres => Members.Values;
    public IEnumerable<Attribut> Attributs => Members.Values.OfType<Attribut>();
    public IEnumerable<Relation> Relations => Members.Values.OfType<Relation>();
    public Membre? Membre(string nom) => Members.TryGetValue(nom, out var m) ? m : null;
}

public sealed record LibelleEntite(string Singular, string Plural);

public sealed record Comportements(bool Audit, bool SoftDelete, bool OptimisticLock, bool History);

/// <summary>Valeur par défaut d'un membre : une valeur littérale, ou une expression (<c>{ "expr": … }</c>).</summary>
public sealed record Defaut(JsonNode? Valeur, JsonNode? Expr)
{
    public bool EstCalcule => Expr is not null;
}

public abstract record Membre(string Name, string Label, string? Description, string? Help, bool Required, bool ReadOnly, bool Hidden, Defaut? Default)
{
    public abstract string Kind { get; }
}

public sealed record Attribut(
    string Name, string Label, string? Description, string? Help, bool Required, bool ReadOnly, bool Hidden, Defaut? Default,
    string Type,
    string? Enum,
    bool State,
    Calcul? Computed,
    OptionsAttribut Options) : Membre(Name, Label, Description, Help, Required, ReadOnly, Hidden, Default)
{
    public override string Kind => "attribute";
    public bool EstCalcule => Computed is not null;
}

/// <summary>Options d'un type, recopiées telles quelles par la résolution.</summary>
public sealed record OptionsAttribut(
    bool Unique, int? MaxLength, JsonNode? Min, JsonNode? Max, string? Pattern, bool NotInPast,
    int? Scale, int? Precision, string? Currency, bool Multiline, JsonNode? Accept, JsonNode? MaxSize);

public sealed record Calcul(JsonNode? Expr, bool ToImplement, string? Element, string? Description);

public sealed record Relation(
    string Name, string Label, string? Description, string? Help, bool Required, bool ReadOnly, bool Hidden, Defaut? Default,
    string Cardinalite,
    string Target,
    string? Inverse,
    bool Composition,
    bool Reference) : Membre(Name, Label, Description, Help, Required, ReadOnly, Hidden, Default)
{
    public override string Kind => "relation";
    public bool VersUn => Cardinalite is "manyToOne" or "oneToOne";
}

public sealed record Contrainte(
    string Rule, string? Field, string? Than, string? Message, string? Description,
    JsonNode? When, JsonNode? Expr, JsonNode? Value, JsonNode? Min, JsonNode? Max, IReadOnlyList<string>? Fields);

// ---------------------------------------------------------------- règles et droits

public sealed record ParametreRegle(bool Required, bool Field, string? Description);

public sealed record Regle(
    string Reference,
    string Name,
    string Kind,
    string Usage,
    bool Platform,
    string? Module,
    string? Feature,
    string? Entity,
    string? Label,
    string? Description,
    string? Message,
    JsonNode? Expr,
    string? Rule,
    JsonObject? With,
    string? Element,
    string? Source,
    IReadOnlyDictionary<string, ParametreRegle> Params);

public sealed record RoleModule(
    string Reference, string Module, string Name, string Label, string? Description,
    IReadOnlyList<string> Features, IReadOnlyDictionary<string, DroitEntite> Entities);

public sealed record DroitEntite(
    string Access, bool Create, bool Update, bool Delete,
    IReadOnlyDictionary<string, string> Attributes, FiltreRole? Filter);

/// <summary>Filtre d'un rôle : <c>{ expr }</c>, <c>{ rule, with }</c> ou partie à implémenter.</summary>
public sealed record FiltreRole(JsonNode? Expr, string? Rule, JsonObject? With, bool ToImplement, string? Element, string? Description);

// ---------------------------------------------------------------- fonctionnalités, écrans

public sealed record Fonctionnalite(
    string Reference, string Module, string Name, string Label, string? Description,
    IReadOnlyList<string> Screens, IReadOnlyList<EntreeMenu> Menu, IReadOnlyList<OperationApi> Api);

/// <summary>Opération déclarée d'une fonctionnalité ; <see cref="Source"/> garde toutes ses propriétés.</summary>
public sealed record OperationApi(string Id, string? Label, string Operation, string? Entity, string Visibility, string? Transition, JsonObject Source);

public sealed record Ecran(string Reference, string Module, string Feature, string Id, string? Title, string? Template, string? Entity, JsonArray Content);

// ---------------------------------------------------------------- workflows

public sealed record Workflow(
    string Id, string Module, string Feature, string? Label, string Entity, string StateField,
    string Initial, IReadOnlyList<string> Final, IReadOnlyList<string> EditableStates,
    IReadOnlyList<Transition> Transitions, IReadOnlyDictionary<string, Circuit> Approvals);

public sealed record Transition(
    string Id, string Label, IReadOnlyList<string> From, string To, IReadOnlyList<string> Roles,
    JsonNode? When, IReadOnlyList<string> Requires, string? Approval, JsonArray OnComplete);

public sealed record Circuit(
    string Id, string Label, string Mode, string Quorum, string? OnReject, string OnNoApprover, bool AllowSelfApproval,
    IReadOnlyList<EtapeCircuit> Steps);

public sealed record EtapeCircuit(string? Label, JsonObject Approver, string? Timeout, string? OnTimeout, JsonNode? When, JsonObject? EscalateTo);

// ---------------------------------------------------------------- événements, abonnements, notifications

public sealed record Evenement(
    string Reference, string Module, string Name, string Label, string? Description, int? Version,
    string? Entity, IReadOnlyDictionary<string, ChampCharge> Payload, CycleDeVie? Lifecycle, bool Exported, bool External,
    JsonObject? Delivery);

public sealed record ChampCharge(string Type, string? From, bool Required, string? Description);

public sealed record CycleDeVie(string On, IReadOnlyList<string>? Fields);

public sealed record Abonnement(string Id, string Module, string Feature, string? Label, string Event, JsonNode? When, JsonObject Reaction);

public sealed record ModeleNotification(
    string Reference, string Id, string? Module, bool Builtin, string Label, string? Entity, string? Event, string? Screen,
    IReadOnlyList<string> Channels, string Subject, string Body);

public sealed record ElementType(string Module, string? Feature, string? File, string Type, JsonNode? Document);

public sealed record JeuDonnees(string Entity, JsonArray Rows);

public sealed record PartieAImplementer(
    string Element, string Module, string Kind, string Usage, string? Entity, string? Description, string? Message,
    string? Event, JsonObject? Params, string? Source, JsonNode? Inputs, JsonNode? Outputs);
