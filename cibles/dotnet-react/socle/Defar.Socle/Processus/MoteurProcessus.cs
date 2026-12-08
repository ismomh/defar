using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;

namespace Defar.Socle.Processus;

/// <summary>
/// Moteur de processus (docs/execution.md, « Workflow », « Événements », « Notifications ») : transitions et motifs
/// d'indisponibilité, circuits d'approbation rangés dans <c>defar_approbation</c>, échéances, tâches, événements
/// rangés dans <c>defar_evenement</c> dans la transaction de l'action et livrés après elle, réactions, notifications.
/// Toutes ses écritures passent par le magasin du moteur de données, dans la transaction de l'appel.
/// </summary>
public sealed partial class MoteurProcessus : IProcessus
{
    /// <summary>Au-delà, des transitions franchies automatiquement en chaîne sont une erreur (<c>500</c>).</summary>
    public const int MaxFranchissementsEnChaine = 20;

    private readonly MoteurDonnees moteur;

    public MoteurProcessus(MoteurDonnees moteur)
    {
        this.moteur = moteur;
    }

    private ModeleResolu Modele => moteur.Modele;

    /// <summary>Installe un moteur de processus sur un moteur de données et le rend.</summary>
    public static MoteurProcessus Installer(MoteurDonnees moteur)
    {
        var processus = new MoteurProcessus(moteur);
        moteur.Processus = processus;
        return processus;
    }

    // ------------------------------------------------------------------ modèle

    private IEnumerable<Workflow> WorkflowsDe(Entite entite) => Modele.Workflows.Where(w => entite.Workflows.Contains(w.Id));

    private Workflow Workflow(string id) => Modele.Workflows.First(w => w.Id == id);

    private static Circuit ModeleDu(Workflow workflow, CircuitStocke circuit) => workflow.Approvals[circuit.Circuit];

    private Circuit ModeleDu(CircuitStocke circuit) => ModeleDu(Workflow(circuit.Workflow), circuit);

    private bool AApprobations(Entite entite) => WorkflowsDe(entite).Any(w => w.Approvals.Count > 0);

    /// <summary>Libellé d'un état : libellé du code dans l'énumération de l'attribut d'état, à défaut le code.</summary>
    private string LibelleEtat(Entite entite, Workflow workflow, string? etat)
    {
        if (etat is not null && entite.Membre(workflow.StateField) is Attribut { Enum: { } en } && Modele.Enums.TryGetValue(en, out var e)
            && e.Values.FirstOrDefault(v => v.Code == etat) is { } valeur)
            return valeur.Label;
        return etat ?? "";
    }

    private static string Majuscule(string texte) => texte.Length == 0 ? texte : char.ToUpperInvariant(texte[0]) + texte[1..];

    // ------------------------------------------------------------------ crochets du moteur de données

    public string? ConditionApprobateur(Operation operation, RequeteSql requete)
    {
        if (operation.Session.EstSysteme || operation.Session.Login is not { } login || !AApprobations(requete.Entite)) return null;
        return StockCircuits.ConditionApprobateur(requete, login);
    }

    public JsonNode? FiltreIntegre(Operation operation, string element)
    {
        if (element != MoteurDonnees.AttenteDecision) return null;
        var ids = new JsonArray();
        if (!operation.Session.EstSysteme && operation.Session.Login is { } login)
            foreach (var id in StockCircuits.EnAttenteDe(operation, login).Where(c => c.Attend(operation.Session))
                         .Select(c => c.Enregistrement).Distinct(StringComparer.Ordinal))
                ids.Add(id);
        return new JsonObject { ["in"] = new JsonArray(new JsonObject { ["var"] = "id" }, ids) };
    }

    public IReadOnlyList<string> Attendus(Operation operation, Entite entite, string id) =>
        StockCircuits.DeLEnregistrement(operation, entite.Reference, id, ouverts: true)
            .SelectMany(c => c.Etapes.Where(e => e.EnAttente).SelectMany(e => e.Approbateurs))
            .Distinct(StringComparer.Ordinal).ToList();

    public Objet? Approbation(Operation operation, Entite entite, string id)
    {
        var circuit = StockCircuits.DeLEnregistrement(operation, entite.Reference, id, ouverts: true).FirstOrDefault();
        if (circuit is null) return null;
        var workflow = Workflow(circuit.Workflow);
        var modele = ModeleDu(workflow, circuit);
        var transition = workflow.Transitions.First(t => t.Id == circuit.Transition);
        var etapes = new List<object?>();
        for (var i = 0; i < circuit.Etapes.Count; i++)
        {
            var etape = circuit.Etapes[i];
            var o = new Objet { ["label"] = modele.Steps[i].Label, ["status"] = etape.Statut };
            switch (etape.Statut)
            {
                case "pending":
                    o["since"] = etape.Ouverte is { } s ? Temps.EcrireInstantServi(s) : null;
                    o["approvers"] = etape.Approbateurs.Select(a => (object?)operation.Personne(a)).ToList();
                    break;
                case "approved" or "rejected":
                    o["by"] = operation.Personne(etape.Par);
                    o["at"] = etape.Le is { } l ? Temps.EcrireInstantServi(l) : null;
                    break;
            }
            etapes.Add(o);
        }
        return new Objet
        {
            ["transition"] = transition.Id,
            ["transitionLabel"] = transition.Label,
            ["circuit"] = modele.Id,
            ["label"] = modele.Label,
            ["since"] = Temps.EcrireInstantServi(circuit.OuverteLe),
            ["steps"] = etapes,
            ["canDecide"] = circuit.Attend(operation.Session),
        };
    }

    public (IReadOnlyList<string> Transitions, Objet Indisponibles) Permissions(Operation operation, Entite entite, Vue enregistrement, AccesEnregistrement acces)
    {
        var permises = new List<string>();
        var motifs = new Objet();
        var circuits = StockCircuits.DeLEnregistrement(operation, entite.Reference, enregistrement.Id, ouverts: true);
        foreach (var workflow in WorkflowsDe(entite))
            foreach (var transition in workflow.Transitions)
            {
                var motif = Motif(operation, entite, workflow, transition, enregistrement, acces, circuits);
                if (motif is null) permises.Add(transition.Id);
                else motifs[transition.Id] = motif;
            }
        return (permises, motifs);
    }

    /// <summary>
    /// <c>_allowed</c> d'un enregistrement neuf (contrat d'API, « Valeurs par défaut ») : transitions dont l'état de
    /// départ contient l'état initial de leur workflow, sans approbation, qu'un des rôles de l'utilisateur sur l'entité
    /// permet (un rôle de la transition ; sans rôles déclarés, un rôle qui peut modifier l'entité) ; les gardes ne sont
    /// pas évaluées. Pour les autres, dans l'ordre des workflows puis des transitions : <c>state</c> ou <c>forbidden</c>.
    /// </summary>
    public (IReadOnlyList<string> Transitions, Objet Indisponibles) PermissionsCreation(Operation operation, Entite entite, IReadOnlyList<RoleSurEntite> roles)
    {
        var permises = new List<string>();
        var motifs = new Objet();
        foreach (var workflow in WorkflowsDe(entite))
        {
            var litEtat = operation.Session.EstSysteme || Droits.NiveauEntite(roles, workflow.StateField) >= Niveau.Lecture;
            foreach (var transition in workflow.Transitions)
            {
                if (!transition.From.Contains(workflow.Initial))
                    motifs[transition.Id] = new Objet
                    {
                        ["code"] = "state",
                        ["message"] = litEtat ? $"Impossible dans l'état « {LibelleEtat(entite, workflow, workflow.Initial)} »" : "Impossible dans l'état actuel",
                    };
                else if (transition.Approval is null && PermiseALaCreation(operation, transition, roles))
                    permises.Add(transition.Id);
                else
                    motifs[transition.Id] = new Objet { ["code"] = "forbidden", ["message"] = $"Vous ne pouvez pas déclencher « {transition.Label} »" };
            }
        }
        return (permises, motifs);
    }

    /// <summary>Permission d'une transition sur un enregistrement neuf : un des rôles de la transition, sinon un rôle qui peut modifier l'entité.</summary>
    private static bool PermiseALaCreation(Operation op, Transition transition, IReadOnlyList<RoleSurEntite> roles) =>
        op.Session.EstSysteme
        || (transition.Roles.Count > 0 ? roles.Any(r => transition.Roles.Contains(r.Role)) : roles.Any(r => r.Droit.Update));

    /// <summary>
    /// Motif d'indisponibilité d'une transition (contrat d'API, « Enregistrement », <c>_allowed.unavailable</c>) : le
    /// premier contrôle qui échoue, dans l'ordre de ceux d'une transition ; <c>null</c> si elle est permise.
    /// </summary>
    private Objet? Motif(Operation op, Entite entite, Workflow workflow, Transition transition, Vue vue, AccesEnregistrement acces, List<CircuitStocke> circuits)
    {
        var etat = vue.Enregistrement.Valeur(workflow.StateField) as string;
        if (etat is null || !transition.From.Contains(etat))
        {
            var message = acces.NiveauDe(workflow.StateField) >= Niveau.Lecture
                ? $"Impossible dans l'état « {LibelleEtat(entite, workflow, etat)} »"
                : "Impossible dans l'état actuel";
            return new Objet { ["code"] = "state", ["message"] = message };
        }
        if (!op.Session.EstSysteme && transition.Approval is not null
            && circuits.FirstOrDefault(c => c.Workflow == workflow.Id && c.Transition == transition.Id) is { } circuit
            && !circuit.Attend(op.Session))
        {
            var modele = ModeleDu(workflow, circuit);
            var etapes = circuit.Etapes.Select((e, i) => (e, i)).Where(x => x.e.EnAttente).Select(x => $"« {modele.Steps[x.i].Label} »");
            return new Objet { ["code"] = "approval", ["message"] = $"En attente d'approbation : {string.Join(", ", etapes)}" };
        }
        if (!PeutDeclencher(op, workflow, transition, acces, circuits))
            return new Objet { ["code"] = "forbidden", ["message"] = $"Vous ne pouvez pas déclencher « {transition.Label} »" };
        if (GardeFausse(op, transition, vue) is { } refus)
        {
            var o = new Objet { ["code"] = "condition", ["message"] = Majuscule(refus.Message) };
            if (refus.Regle is not null) o["rule"] = refus.Regle;
            return o;
        }
        return null;
    }

    /// <summary>
    /// Droit de déclencher (docs/execution.md, « Déclencher une transition », 4) : transition soumise à approbation,
    /// les seuls approbateurs en attente de son circuit ; transition <c>onReject</c> d'un circuit ouvert, aussi ses
    /// approbateurs en attente ; transition à <c>roles</c>, un de ces rôles s'il montre l'enregistrement ; sinon le
    /// droit de le modifier.
    /// </summary>
    private bool PeutDeclencher(Operation op, Workflow workflow, Transition transition, AccesEnregistrement acces, List<CircuitStocke> circuits)
    {
        if (op.Session.EstSysteme) return true;
        var session = op.Session;
        if (transition.Approval is not null)
            return circuits.Any(c => c.Workflow == workflow.Id && c.Transition == transition.Id && c.Attend(session));
        if (circuits.Any(c => c.Workflow == workflow.Id && ModeleDu(workflow, c).OnReject == transition.Id && c.Attend(session))) return true;
        if (transition.Roles.Count > 0) return acces.Roles.Any(r => transition.Roles.Contains(r.Role));
        return acces.PeutModifier;
    }

    /// <summary>Refus d'une garde <c>when</c> fausse : message (celui de la règle si la garde est exactement <c>{ rule }</c>) et règle.</summary>
    private sealed record RefusGarde(string Message, string? Regle);

    private RefusGarde? GardeFausse(Operation op, Transition transition, Vue vue)
    {
        if (transition.When is null || Evaluateur.Verite(op.Evaluer(transition.When, vue))) return null;
        string? regle = null;
        string? message = null;
        if (transition.When is JsonObject garde && garde.Count == 1 && garde["rule"] is JsonValue r && r.TryGetValue<string>(out var reference))
        {
            regle = reference;
            if (Modele.Regles.TryGetValue(reference, out var definition)) message = definition.Message;
        }
        return new RefusGarde(message ?? $"les conditions de « {transition.Label} » ne sont pas réunies", regle);
    }

    // ------------------------------------------------------------------ cycle de vie des enregistrements

    public void Cree(Operation operation, Entite entite, EnregistrementStocke enregistrement)
    {
        EmettreCycleDeVie(operation, entite, "created", null, enregistrement);
        OuvrirCircuits(operation, entite, enregistrement.Id, Auteur(operation), notifier: true, profondeur: 0);
    }

    public void Modifie(Operation operation, Entite entite, EnregistrementStocke avant, EnregistrementStocke apres) =>
        EmettreCycleDeVie(operation, entite, "updated", avant, apres);

    public void Supprime(Operation operation, Entite entite, EnregistrementStocke enregistrement)
    {
        foreach (var circuit in StockCircuits.DeLEnregistrement(operation, entite.Reference, enregistrement.Id, ouverts: true, verrouiller: true))
            Fermer(operation, circuit, "cancelled", null);
        EmettreCycleDeVie(operation, entite, "deleted", enregistrement, null);
    }

    public void Charge(Operation operation, IReadOnlyList<(Entite Entite, string Id)> enregistrements)
    {
        foreach (var (entite, id) in enregistrements)
            if (AApprobations(entite)) OuvrirCircuits(operation, entite, id, auteur: null, notifier: false, profondeur: 0);
    }

    private static string? Auteur(Operation op) => op.Session.EstSysteme ? null : op.Session.Login;

    // ------------------------------------------------------------------ transitions

    public Objet Declencher(Session session, string entite, string id, string transition, JsonObject? corps) => moteur.Executer(session, op =>
    {
        var e = moteur.EntiteConnue(entite);
        DeclencherDans(op, e, id, transition, corps);
        op.Magasin.ApresValidation(Livrer);
        return moteur.PresenterOuIdentifiant(op, e, id);
    });

    public Objet ValiderTransition(Session session, string entite, string id, string transition, JsonObject? corps)
    {
        try
        {
            moteur.Executer<object?>(session, op =>
            {
                DeclencherDans(op, moteur.EntiteConnue(entite), id, transition, corps);
                return null;
            }, annuler: true);
            return new Objet { ["errors"] = new List<object?>() };
        }
        catch (ErreurMoteur erreur) when (erreur.Statut == 422)
        {
            return new Objet { ["errors"] = erreur.Erreurs.Select(x => (object?)x.VersObjet()).ToList() };
        }
    }

    /// <summary>
    /// Contrôles d'une transition dans l'ordre garanti (docs/execution.md, « Déclencher une transition »), puis accord
    /// (transition soumise à approbation, déclenchée par un utilisateur) ou franchissement.
    /// </summary>
    public void DeclencherDans(Operation op, Entite e, string id, string transitionId, JsonObject? corps)
    {
        // 1. Accès à l'entité, enregistrement visible (lu verrouillé jusqu'à la fin de la transaction).
        moteur.ExigerAcces(op, e);
        var avant = op.Magasin.Lire(e, id, verrouiller: true) ?? throw ErreurMoteur.Introuvable();
        var acces = Droits.Acces(op, e, id);
        if (!acces.Visible) throw ErreurMoteur.Introuvable();
        // 2. Transition connue.
        var (workflow, transition) = WorkflowsDe(e).SelectMany(w => w.Transitions.Select(t => (w, t))).FirstOrDefault(x => x.t.Id == transitionId);
        if (transition is null) throw ErreurMoteur.Introuvable($"« {transitionId} » n'est pas une transition de « {e.Name} »");
        // 3. État de départ.
        var etat = avant.Valeur(workflow.StateField) as string;
        if (etat is null || !transition.From.Contains(etat))
        {
            var ou = acces.NiveauDe(workflow.StateField) >= Niveau.Lecture ? $"dans l'état « {LibelleEtat(e, workflow, etat)} »" : "dans l'état actuel";
            throw ErreurMoteur.Conflit("transition-not-available", $"« {transition.Label} » n'est pas possible {ou}");
        }
        // 4. Droit de déclencher.
        var circuits = StockCircuits.DeLEnregistrement(op, e.Reference, id, ouverts: true, verrouiller: true);
        if (!PeutDeclencher(op, workflow, transition, acces, circuits))
            throw ErreurMoteur.Interdit($"vous ne pouvez pas déclencher « {transition.Label} »", "transition-forbidden");
        // 5. Verrouillage optimiste.
        if (e.Behaviors.OptimisticLock && corps is not null && corps.ContainsKey("_version"))
        {
            if (Valeurs.DepuisJson(corps["_version"]) is not decimal v || v != avant.Version)
                throw ErreurMoteur.Conflit("conflict", "cet enregistrement a été modifié entre-temps : rechargez-le");
        }
        // 6. Garde.
        var vue = op.Vue(e, id)!;
        if (GardeFausse(op, transition, vue) is { } refus)
        {
            var erreurs = refus.Regle is null ? null : new[] { new ErreurChamp("", "rule", refus.Message, refus.Regle) };
            throw ErreurMoteur.Conflit("transition-not-available", Majuscule(refus.Message), erreurs);
        }
        // 7. Valeurs : lues comme une écriture (membre inconnu 400, valeur mal formée 422 seule), puis hors de requires 400.
        var lues = LireValeurs(op, e, transition, corps?["values"]);
        // 8. Attributs exigés renseignés (valeur reçue, sinon valeur enregistrée).
        var invalides = new List<ErreurChamp>();
        foreach (var exige in transition.Requires)
        {
            if (e.Membre(exige) is not { } membre) continue;
            var recu = lues.Recus.FirstOrDefault(r => r.Membre.Name == exige);
            var valeur = recu.Membre is not null ? recu.Valeur : avant.Valeur(exige);
            if (valeur is null or "" || valeur is IReadOnlyList<object?> { Count: 0 })
                invalides.Add(new ErreurChamp(exige, "required", $"« {membre.Label} » est obligatoire pour « {transition.Label} »"));
        }
        if (invalides.Count > 0) throw ErreurMoteur.Invalide(invalides);

        if (transition.Approval is not null && !op.Session.EstSysteme)
            Accorder(op, e, workflow, transition, avant, lues);
        else
            Franchir(op, e, workflow, transition, avant, lues.Recus, auteurDemande: Auteur(op), profondeur: 0);
    }

    /// <summary>
    /// Création suivie d'une transition (contrat d'API, « Création suivie d'une transition », point 2), sur
    /// l'enregistrement tout juste créé dans la même transaction : état de départ (<c>409</c>), transition soumise à
    /// approbation (<c>403</c> : son circuit ne peut pas s'ouvrir sur un enregistrement qui n'existait pas), permission
    /// (<c>403</c>), garde (<c>409</c>), attributs exigés lus sur l'enregistrement créé (<c>422</c>), puis franchissement
    /// (validation dans le nouvel état, <c>set</c>, notifications, <c>emit</c>, circuits de l'état atteint).
    /// </summary>
    public void DeclencherALaCreation(Operation op, Entite e, string id, string transitionId)
    {
        var (workflow, transition) = WorkflowsDe(e).SelectMany(w => w.Transitions.Select(t => (w, t))).FirstOrDefault(x => x.t.Id == transitionId);
        if (transition is null) throw ErreurMoteur.Requete($"« {transitionId} » n'est pas une transition de « {e.Name} »");
        var avant = op.Magasin.Lire(e, id, verrouiller: true) ?? throw ErreurMoteur.Introuvable();
        var acces = Droits.Acces(op, e, id);
        var etat = avant.Valeur(workflow.StateField) as string;
        if (etat is null || !transition.From.Contains(etat))
        {
            var ou = op.Session.EstSysteme || acces.NiveauDe(workflow.StateField) >= Niveau.Lecture
                ? $"dans l'état « {LibelleEtat(e, workflow, etat)} »" : "dans l'état actuel";
            throw ErreurMoteur.Conflit("transition-not-available", $"« {transition.Label} » n'est pas possible {ou}");
        }
        if (transition.Approval is not null)
            throw ErreurMoteur.Interdit($"« {transition.Label} » demande une approbation : elle ne se déclenche pas à la création", "transition-forbidden");
        var circuits = StockCircuits.DeLEnregistrement(op, e.Reference, id, ouverts: true, verrouiller: true);
        if (!PeutDeclencher(op, workflow, transition, acces, circuits))
            throw ErreurMoteur.Interdit($"vous ne pouvez pas déclencher « {transition.Label} »", "transition-forbidden");
        var vue = op.Vue(e, id)!;
        if (GardeFausse(op, transition, vue) is { } refus)
        {
            var erreurs = refus.Regle is null ? null : new[] { new ErreurChamp("", "rule", refus.Message, refus.Regle) };
            throw ErreurMoteur.Conflit("transition-not-available", Majuscule(refus.Message), erreurs);
        }
        var invalides = new List<ErreurChamp>();
        foreach (var exige in transition.Requires)
        {
            if (e.Membre(exige) is not { } membre) continue;
            var valeur = avant.Valeur(exige);
            if (valeur is null or "" || valeur is IReadOnlyList<object?> { Count: 0 })
                invalides.Add(new ErreurChamp(exige, "required", $"« {membre.Label} » est obligatoire pour « {transition.Label} »"));
        }
        if (invalides.Count > 0) throw ErreurMoteur.Invalide(invalides);
        Franchir(op, e, workflow, transition, avant, [], auteurDemande: Auteur(op), profondeur: 0);
    }

    /// <summary>
    /// Valeurs d'une transition : un objet (ou rien), lu comme une écriture ; une valeur mal formée est refusée seule
    /// (<c>422</c> <c>format</c>), avant le contrôle « hors de <c>requires</c> » (<c>400</c>) des valeurs bien formées
    /// (comme la référence ; écart de spécification 38).
    /// </summary>
    private MoteurDonnees.Corps LireValeurs(Operation op, Entite e, Transition transition, JsonNode? valeurs)
    {
        if (valeurs is null) return new MoteurDonnees.Corps();
        if (valeurs is not JsonObject objet) throw ErreurMoteur.Requete("values : un objet est attendu");
        var lues = moteur.LireCorps(op, e, objet);
        if (lues.Formats.Count > 0) throw ErreurMoteur.Invalide(lues.Formats);
        foreach (var nom in lues.Recus.Select(r => r.Membre.Name).Concat(lues.Compositions.Keys))
            if (!transition.Requires.Contains(nom))
                throw ErreurMoteur.Requete($"« {nom} » n'est pas attendu par la transition « {transition.Label} »");
        return lues;
    }

    /// <summary>
    /// Accord d'un approbateur (docs/execution.md, « Circuits d'approbation ») : ses étapes en attente passent
    /// <c>approved</c>, les valeurs éventuelles sont écrites et validées, puis le circuit avance ; complet, il franchit
    /// sa transition au nom de l'approbateur, l'auteur de la demande étant conservé.
    /// </summary>
    private void Accorder(Operation op, Entite e, Workflow workflow, Transition transition, EnregistrementStocke avant, MoteurDonnees.Corps lues)
    {
        var login = op.Session.Login!;
        var circuit = StockCircuits.DeLEnregistrement(op, e.Reference, avant.Id, ouverts: true, verrouiller: true)
            .First(c => c.Workflow == workflow.Id && c.Transition == transition.Id);
        var modele = ModeleDu(workflow, circuit);
        foreach (var etape in circuit.Etapes.Where(x => x.EnAttente && x.Designe(op.Session)))
        {
            etape.Statut = "approved";
            etape.Par = login;
            etape.Le = op.Maintenant;
            if (modele.Mode != "parallel") break;
        }
        var courant = avant;
        if (lues.Recus.Count > 0)
        {
            var apres = avant.Copie();
            foreach (var (membre, valeur) in lues.Recus) apres.Valeurs[membre.Name] = valeur;
            var erreurs = moteur.Reecrire(op, e, apres, new HashSet<string>(lues.Recus.Select(r => r.Membre.Name), StringComparer.Ordinal));
            if (erreurs.Count > 0) throw ErreurMoteur.Invalide(erreurs);
            EmettreCycleDeVie(op, e, "updated", avant, apres);
            courant = apres;
        }
        var complet = Avancer(op, e, courant.Id, circuit, modele, notifier: true);
        StockCircuits.MettreAJour(op, circuit);
        if (complet) Franchir(op, e, workflow, transition, op.Magasin.Lire(e, courant.Id)!, [], circuit.OuvertePar, profondeur: 0);
    }

    /// <summary>
    /// Franchit une transition (docs/execution.md, « Franchir une transition ») : état d'arrivée et valeurs, validation,
    /// fermeture des circuits ouverts, actions <c>onComplete</c>, événement <c>updated</c>, ouverture des circuits du
    /// nouvel état (qui peuvent en franchir d'autres, <see cref="MaxFranchissementsEnChaine"/> au plus).
    /// </summary>
    private void Franchir(Operation op, Entite e, Workflow workflow, Transition transition, EnregistrementStocke avant,
        IReadOnlyList<(Membre Membre, object? Valeur)> valeurs, string? auteurDemande, int profondeur)
    {
        if (profondeur > MaxFranchissementsEnChaine)
            throw new ErreurMoteur(500, "internal", $"plus de {MaxFranchissementsEnChaine} transitions franchies en chaîne");
        // 1. État et valeurs, validation.
        var apres = avant.Copie();
        apres.Valeurs[workflow.StateField] = transition.To;
        foreach (var (membre, valeur) in valeurs) apres.Valeurs[membre.Name] = valeur;
        var changes = new HashSet<string>(StringComparer.Ordinal) { workflow.StateField };
        changes.UnionWith(valeurs.Select(v => v.Membre.Name));
        var erreurs = moteur.Reecrire(op, e, apres, changes);
        if (erreurs.Count > 0) throw ErreurMoteur.Invalide(erreurs);

        // 2. Fermeture des circuits ouverts.
        foreach (var circuit in StockCircuits.DeLEnregistrement(op, e.Reference, avant.Id, ouverts: true, verrouiller: true))
        {
            if (circuit.Workflow == workflow.Id && circuit.Transition == transition.Id) Fermer(op, circuit, "approved", null);
            else if (circuit.Workflow == workflow.Id && ModeleDu(workflow, circuit).OnReject == transition.Id) Fermer(op, circuit, "rejected", Auteur(op));
            else Fermer(op, circuit, "cancelled", null);
        }

        // 3. Actions onComplete.
        var courant = apres;
        foreach (var action in transition.OnComplete.OfType<JsonObject>())
        {
            if (action["set"] is JsonObject set)
                courant = Affecter(op, e, courant, set);
            else if (action["notify"] is JsonObject notify)
            {
                var vue = op.Vue(e, courant.Id)!;
                var modele = notify["template"]!.GetValue<string>();
                foreach (var login in Destinataires(op, notify["to"], vue))
                    Notifier(op, login, modele, vue, e.Reference, courant.Id, null);
            }
            else if (action["emit"] is JsonValue emit && emit.TryGetValue<string>(out var evenement))
                EmettreDepuis(op, evenement, op.Vue(e, courant.Id)!);
        }

        // 4. Événements du cycle de vie (avant la transition, après les actions).
        EmettreCycleDeVie(op, e, "updated", avant, courant);

        // 5. Circuits des transitions soumises à approbation qui partent du nouvel état.
        OuvrirCircuits(op, e, courant.Id, auteurDemande, notifier: true, profondeur);
    }

    /// <summary>Action <c>set</c> : valeur évaluée sur l'enregistrement, écrite et validée comme une écriture interne.</summary>
    private EnregistrementStocke Affecter(Operation op, Entite e, EnregistrementStocke courant, JsonObject set)
    {
        var champ = set["field"]!.GetValue<string>();
        var membre = e.Membre(champ) ?? throw new InvalidOperationException($"set : « {champ} » n'est pas un membre de « {e.Reference} »");
        var valeur = op.Evaluer(set["value"], op.VueDe(e, courant));
        var json = Valeurs.VersJson(valeur switch { Vue v => v.Id, _ => Operation.Normaliser(valeur) });
        if (moteur.Convertir(op, membre, json, out var convertie) is { } message)
            throw ErreurMoteur.Invalide([new ErreurChamp(champ, "format", $"« {membre.Label} » : {message}")]);
        var apres = courant.Copie();
        apres.Valeurs[champ] = convertie;
        var erreurs = moteur.Reecrire(op, e, apres, new HashSet<string>(StringComparer.Ordinal) { champ });
        if (erreurs.Count > 0) throw ErreurMoteur.Invalide(erreurs);
        return apres;
    }

    // ------------------------------------------------------------------ circuits

    /// <summary>Ferme un circuit : <c>approved</c> (étapes non décidées : <c>skipped</c>), <c>rejected</c> (étapes en attente de l'appelant : <c>rejected</c>, les autres <c>cancelled</c>), <c>cancelled</c>.</summary>
    private static void Fermer(Operation op, CircuitStocke circuit, string statut, string? refusant)
    {
        foreach (var etape in circuit.Etapes.Where(x => !x.Decidee))
        {
            if (statut == "approved") etape.Statut = "skipped";
            else if (statut == "rejected" && etape.EnAttente && refusant is not null && etape.Approbateurs.Contains(refusant))
            {
                etape.Statut = "rejected";
                etape.Par = refusant;
                etape.Le = op.Maintenant;
            }
            else etape.Statut = "cancelled";
        }
        circuit.Statut = statut;
        circuit.ClosePar = Auteur(op);
        circuit.CloseLe = op.Maintenant;
        StockCircuits.MettreAJour(op, circuit);
    }

    /// <summary>
    /// Ouvre les circuits des transitions soumises à approbation qui partent de l'état de l'enregistrement, s'il n'y
    /// en a pas déjà un ouvert pour elles ; un circuit complet dès son ouverture franchit sa transition.
    /// </summary>
    private void OuvrirCircuits(Operation op, Entite e, string id, string? auteur, bool notifier, int profondeur)
    {
        foreach (var workflow in WorkflowsDe(e))
        {
            var enregistrement = op.Magasin.Lire(e, id);
            if (enregistrement is null) return;
            var etat = enregistrement.Valeur(workflow.StateField) as string;
            foreach (var transition in workflow.Transitions.Where(t => t.Approval is not null && etat is not null && t.From.Contains(etat)))
            {
                var ouverts = StockCircuits.DeLEnregistrement(op, e.Reference, id, ouverts: true);
                if (ouverts.Any(c => c.Workflow == workflow.Id && c.Transition == transition.Id)) continue;
                var modele = workflow.Approvals[transition.Approval!];
                var circuit = new CircuitStocke
                {
                    Id = Guid.CreateVersion7().ToString("D"),
                    Entite = e.Reference,
                    Enregistrement = id,
                    Workflow = workflow.Id,
                    Transition = transition.Id,
                    Circuit = modele.Id,
                    OuvertePar = auteur,
                    OuverteLe = op.Maintenant,
                    Etapes = modele.Steps.Select(_ => new EtapeStockee()).ToList(),
                };
                StockCircuits.Inserer(op, circuit);
                var complet = Avancer(op, e, id, circuit, modele, notifier);
                StockCircuits.MettreAJour(op, circuit);
                if (complet)
                {
                    Franchir(op, e, workflow, transition, op.Magasin.Lire(e, id)!, [], auteur, profondeur + 1);
                    return;
                }
            }
        }
    }

    /// <summary>
    /// Fait avancer un circuit : en séquentiel, ouvre les étapes une à une jusqu'à une étape en attente ; en parallèle,
    /// les ouvre toutes. Rend vrai si le circuit est complet (<c>quorum: any</c> : dès un accord, les étapes en attente
    /// passant <c>skipped</c>).
    /// </summary>
    private bool Avancer(Operation op, Entite e, string id, CircuitStocke circuit, Circuit modele, bool notifier)
    {
        var vue = op.Vue(e, id)!;
        if (modele.Mode == "parallel")
        {
            for (var i = 0; i < circuit.Etapes.Count; i++)
                if (circuit.Etapes[i].Statut == "waiting") OuvrirEtape(op, e, vue, circuit, modele, i, notifier);
            if (modele.Quorum == "any" && circuit.Etapes.Any(x => x.Statut == "approved"))
            {
                foreach (var etape in circuit.Etapes.Where(x => x.EnAttente)) etape.Statut = "skipped";
                return true;
            }
            return !circuit.Etapes.Any(x => x.EnAttente);
        }
        for (var i = 0; i < circuit.Etapes.Count; i++)
        {
            if (circuit.Etapes[i].Statut == "waiting") OuvrirEtape(op, e, vue, circuit, modele, i, notifier);
            if (circuit.Etapes[i].EnAttente) return false;
        }
        return true;
    }

    /// <summary>Ouvre une étape : condition, approbateurs (sans l'auteur de la demande, sauf <c>allowSelfApproval</c>), <c>onNoApprover</c>, notification.</summary>
    private void OuvrirEtape(Operation op, Entite e, Vue vue, CircuitStocke circuit, Circuit modele, int rang, bool notifier)
    {
        var definition = modele.Steps[rang];
        var etape = circuit.Etapes[rang];
        etape.Ouverte = op.Maintenant;
        if (definition.When is not null && !Evaluateur.Verite(op.Evaluer(definition.When, vue)))
        {
            etape.Statut = "skipped";
            return;
        }
        var (approbateurs, parRole) = Approbateurs(op, definition.Approver, vue, circuit, modele);
        if (approbateurs.Count == 0)
        {
            etape.Statut = modele.OnNoApprover == "skip" ? "skipped" : "pending";
            return;
        }
        etape.Statut = "pending";
        etape.Designer(approbateurs, parRole);
        if (notifier) DemanderApprobation(op, e, vue, circuit, rang, approbateurs);
    }

    private void DemanderApprobation(Operation op, Entite e, Vue vue, CircuitStocke circuit, int rang, IEnumerable<string> approbateurs)
    {
        foreach (var login in approbateurs)
            Notifier(op, login, "approval-requested", vue, e.Reference, vue.Id, VariablesEtape(e, circuit, rang));
    }

    private Dictionary<string, object?> VariablesEtape(Entite e, CircuitStocke circuit, int rang) => new(StringComparer.Ordinal)
    {
        ["_step"] = ModeleDu(circuit).Steps[rang].Label,
        ["_entity"] = e.Label.Singular,
        ["_since"] = circuit.Etapes[rang].Ouverte is { } o ? Temps.EcrireInstantServi(o) : null,
    };

    /// <summary>
    /// Approbateurs d'une étape (ou de <c>escalateTo</c>) : identifiants de connexion, sans l'auteur de la demande sauf
    /// <c>allowSelfApproval</c> ; et le rôle de module qui les désigne, pour une désignation <c>{ role }</c> (sinon <c>null</c>).
    /// </summary>
    private (List<string> Logins, string? ParRole) Approbateurs(Operation op, JsonObject? approbateur, Vue vue, CircuitStocke circuit, Circuit modele)
    {
        var logins = new List<string>();
        string? parRole = null;
        if (approbateur?["role"] is JsonValue role && role.TryGetValue<string>(out var r))
        {
            parRole = r;
            logins.AddRange(MembresDuRole(op, r));
        }
        else if (approbateur?["user"] is JsonValue user && user.TryGetValue<string>(out var u)) logins.Add(u);
        else if (approbateur?["rule"] is JsonValue regle && regle.TryGetValue<string>(out var reference))
        {
            var appel = new JsonObject { ["rule"] = new JsonArray(reference, approbateur["with"]?.DeepClone() ?? new JsonObject()) };
            logins.AddRange(Designer(op, op.Evaluer(appel, vue)));
        }
        var resultat = logins.Distinct(StringComparer.Ordinal).ToList();
        if (!modele.AllowSelfApproval && circuit.OuvertePar is { } auteur) resultat.Remove(auteur);
        return (resultat, parRole);
    }

    /// <summary>Identifiants de connexion des utilisateurs qui ont un rôle de module (annuaire), triés.</summary>
    private List<string> MembresDuRole(Operation op, string role) =>
        moteur.Annuaire.Membres(Modele, role).Select(p => p.Login).ToList();

    /// <summary>
    /// Ramène une valeur à des identifiants de connexion (docs/execution.md, « Désigner un utilisateur ») :
    /// enregistrement des utilisateurs → son login ; chaîne : login connu, identifiant d'un enregistrement des
    /// utilisateurs (→ son login), sinon prise pour un login ; liste : chacun de ses éléments.
    /// </summary>
    internal List<string> Designer(Operation op, object? valeur)
    {
        var logins = new List<string>();
        void Ajouter(object? v)
        {
            switch (v)
            {
                case null:
                    return;
                case IReadOnlyList<object?> liste:
                    foreach (var x in liste) Ajouter(x);
                    return;
                case Vue vue:
                    if (LoginDe(vue) is { } l) logins.Add(l);
                    return;
                case IReadOnlyDictionary<string, object?> objet:
                    Ajouter(objet.GetValueOrDefault("id"));
                    return;
                case string s:
                    if (s.Length == 0) return;
                    if (op.DansLAnnuaire(s) is not null || op.ParLogin(s) is not null) logins.Add(s);
                    else if (Modele.App.Auth.User is { } auth && Modele.Entites.TryGetValue(auth.Entity, out var entite)
                             && IdentifiantRecu.Lire(s, out _) && op.Vue(entite, s) is { } fiche && LoginDe(fiche) is { } login)
                        logins.Add(login);
                    else logins.Add(s);
                    return;
                default:
                    logins.Add(Valeurs.Apercu(v));
                    return;
            }
        }
        Ajouter(valeur);
        return logins.Distinct(StringComparer.Ordinal).ToList();
    }

    private string? LoginDe(Vue vue) =>
        Modele.App.Auth.User is { } auth && vue.Entite.Reference == auth.Entity ? vue[auth.Login] as string : null;

    // ------------------------------------------------------------------ échéances

    /// <summary>
    /// Échéances (docs/execution.md, « Échéances ») : chaque circuit ouvert est traité dans sa propre transaction, son
    /// seul verrou tenu le temps de le traiter. Verrouiller tous les circuits d'un coup interbloquait les échéances avec
    /// une transaction qui en verrouille plusieurs à la suite (réaction qui annule plusieurs enregistrements) ; un
    /// circuit en échec n'empêche plus le traitement des autres (l'erreur est relevée après eux).
    /// </summary>
    public void Echeances()
    {
        var ids = moteur.Executer(Session.Systeme, op => StockCircuits.IdentifiantsOuverts(op));
        Exception? premiere = null;
        foreach (var id in ids)
        {
            try
            {
                moteur.Executer<object?>(Session.Systeme, op =>
                {
                    // Relu verrouillé : un circuit fermé ou avancé entre-temps est vu tel qu'il est maintenant.
                    if (StockCircuits.OuvertVerrouille(op, id) is { } circuit) EcheancesDu(op, circuit);
                    return null;
                });
            }
            catch (Exception erreur) when (erreur is not OperationCanceledException)
            {
                premiere ??= erreur;
            }
        }
        Livrer();
        if (premiere is not null) System.Runtime.ExceptionServices.ExceptionDispatchInfo.Throw(premiere);
    }

    private void EcheancesDu(Operation op, CircuitStocke circuit)
    {
        var e = Modele.Entite(circuit.Entite);
        var vue = op.Vue(e, circuit.Enregistrement);
        if (vue is null) return;
        var modele = ModeleDu(circuit);
        var change = false;
        for (var i = 0; i < circuit.Etapes.Count; i++)
        {
            var etape = circuit.Etapes[i];
            if (!etape.EnAttente) continue;
            var definition = modele.Steps[i];
            if (etape.Approbateurs.Count == 0)
            {
                var (trouves, parRole) = Approbateurs(op, definition.Approver, vue, circuit, modele);
                if (trouves.Count > 0)
                {
                    etape.Designer(trouves, parRole);
                    DemanderApprobation(op, e, vue, circuit, i, trouves);
                    change = true;
                }
            }
            if (definition.Timeout is null || etape.Ouverte is null || Temps.LireDuree(definition.Timeout) is not { } delai || delai <= NodaTime.Duration.Zero)
                continue;
            var ecoules = (long)Math.Floor((op.Maintenant - etape.Ouverte.Value).TotalTicks / delai.TotalTicks);
            if (definition.OnTimeout == "remind")
            {
                while (etape.Relances < ecoules)
                {
                    foreach (var login in etape.Approbateurs)
                        Notifier(op, login, "approval-reminder", vue, e.Reference, vue.Id, VariablesEtape(e, circuit, i));
                    etape.Relances++;
                    change = true;
                }
            }
            else if (definition.OnTimeout == "escalate" && ecoules >= 1 && !etape.Escaladee)
            {
                var (escalade, parRole) = Approbateurs(op, definition.EscalateTo, vue, circuit, modele);
                var ajoutes = escalade.Where(a => !etape.Approbateurs.Contains(a)).ToList();
                etape.Designer(escalade, parRole);
                etape.Escaladee = true;
                DemanderApprobation(op, e, vue, circuit, i, ajoutes);
                change = true;
            }
        }
        if (change) StockCircuits.MettreAJour(op, circuit);
    }
}
