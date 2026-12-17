using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Moteur;

// Conditions d'affichage des écrans (contrat d'API, « Conditions d'affichage ») et lectures du mode essai sans
// contrôle de droits (observation d'un enregistrement, résolution d'une clé métier).
public sealed partial class MoteurDonnees
{
    /// <summary>Règles citées par un <c>when</c> du contenu d'un écran (contenu et emplacements), dans l'ordre du contenu, sans doublon.</summary>
    public static IReadOnlyList<string> ReglesWhen(Ecran ecran)
    {
        var regles = new List<string>();
        foreach (var noeud in Noeuds(ecran.Content))
            if (noeud["when"] is JsonValue v && v.TryGetValue<string>(out var regle) && !regles.Contains(regle)) regles.Add(regle);
        return regles;
    }

    /// <summary>
    /// <c>POST /api/screens/{module}/{écran}/conditions</c> : écran connu (<c>404</c>) et accessible (<c>403</c>) ;
    /// chaque règle citée par un <c>when</c> est évaluée sur un brouillon (<see cref="Brouillon"/>) : l'enregistrement
    /// existant si le corps porte son <c>id</c>, les valeurs reçues posées dessus, une valeur illisible tenue pour vide,
    /// les lignes reçues d'une composition à la place des siennes.
    /// </summary>
    public Objet Conditions(Session session, string reference, JsonObject? corps) => Executer(session, op =>
    {
        if (!Modele.Ecrans.TryGetValue(reference, out var ecran)) throw ErreurMoteur.Introuvable($"écran inconnu : {reference}");
        if (!session.EstSysteme && !Droits.Fonctionnalites(Modele, session).Contains(ecran.Feature))
            throw ErreurMoteur.Interdit($"vous n'avez pas accès à l'écran {reference}");
        var resultat = new Objet();
        var regles = ReglesWhen(ecran);
        if (regles.Count == 0) return new Objet { ["conditions"] = resultat };

        object? donnees = null;
        if (ecran.Entity is not null && Modele.Entites.TryGetValue(ecran.Entity, out var e))
        {
            // Un id non nul, de quelque type qu'il soit, désigne un enregistrement existant et visible, sinon 404
            // comme une lecture : les conditions d'un enregistrement caché en diraient le contenu.
            EnregistrementStocke? existant = null;
            if (corps?["id"] is { } noeudId)
            {
                var id = noeudId is JsonValue v && v.TryGetValue<string>(out var s) ? s : null;
                existant = id is null ? null : op.Magasin.Lire(e, id);
                if (existant is null || !Droits.Acces(op, e, id!).Visible) throw ErreurMoteur.Introuvable();
            }
            donnees = Brouillon(op, e, existant, corps ?? []);
        }
        foreach (var regle in regles)
            resultat[regle] = Evaluateur.Verite(op.Evaluer(new JsonObject { ["rule"] = regle }, donnees));
        return new Objet { ["conditions"] = resultat };
    });

    /// <summary>
    /// Brouillon des conditions d'affichage (docs/execution.md, « Conditions avec compositions ») : l'enregistrement
    /// existant, ou un enregistrement neuf dont les membres non reçus prennent leur valeur par défaut ; les valeurs
    /// reçues sont posées dessus sans contrôle (une valeur illisible vaut vide) ; les lignes reçues d'une composition
    /// <b>remplacent</b> ses lignes (un membre de ligne non reçu prend sa valeur par défaut), et les attributs calculés
    /// sont évalués sur elles. Rien n'est écrit : les lignes ne vivent que dans la vue.
    /// </summary>
    private Vue Brouillon(Operation op, Entite e, EnregistrementStocke? existant, JsonObject corps)
    {
        var brouillon = existant?.Copie() ?? new EnregistrementStocke { Id = Guid.Empty.ToString("D") };
        var recus = new Dictionary<string, object?>(StringComparer.Ordinal);
        var lignes = new List<(Relation Composition, JsonNode? Noeud)>();
        foreach (var (cle, noeud) in corps)
        {
            if (cle == "id" || cle.StartsWith('_') || e.Membre(cle) is not { Hidden: false } membre) continue;
            if (membre is Relation { Composition: true } composition)
            {
                lignes.Add((composition, noeud));
                continue;
            }
            if (membre is Attribut { EstCalcule: true } || !Porteur.EstStocke(e, membre)) continue;
            recus[cle] = Convertir(op, membre, noeud, out var valeur) is null ? valeur : null;
        }
        Remplir(op, e, brouillon, recus, neuf: existant is null, lien: null);
        var vue = op.VueDe(e, brouillon);
        foreach (var (composition, noeud) in lignes)
        {
            var cible = Modele.Entite(composition.Target);
            var enfants = new List<object?>();
            var elements = noeud switch
            {
                JsonArray liste => liste.ToList(),
                JsonObject objet when composition.VersUn => [objet],
                _ => [],
            };
            foreach (var element in elements.OfType<JsonObject>())
            {
                var enfant = new EnregistrementStocke { Id = Guid.NewGuid().ToString("D") };
                var valeursLigne = new Dictionary<string, object?>(StringComparer.Ordinal);
                foreach (var (cle, n) in element)
                {
                    if (cle == "id" || cle.StartsWith('_') || cle == composition.Inverse || cible.Membre(cle) is not { Hidden: false } m) continue;
                    if (m is Relation { Composition: true } || m is Attribut { EstCalcule: true } || !Porteur.EstStocke(cible, m)) continue;
                    valeursLigne[cle] = Convertir(op, m, n, out var v) is null ? v : null;
                }
                if (composition.Inverse is { } inverse) enfant.Valeurs[inverse] = brouillon.Id;
                Remplir(op, cible, enfant, valeursLigne, neuf: true, lien: composition.Inverse);
                enfants.Add(op.VueDe(cible, enfant));
            }
            vue.Fixer(composition.Name, composition.VersUn ? enfants.FirstOrDefault() : enfants);
        }
        return vue;
    }

    /// <summary>Valeurs reçues posées sur un brouillon ; s'il est neuf, les autres membres portés prennent leur valeur par défaut, dans l'ordre des membres.</summary>
    private void Remplir(Operation op, Entite e, EnregistrementStocke brouillon, Dictionary<string, object?> recus, bool neuf, string? lien)
    {
        if (!neuf)
        {
            foreach (var (cle, valeur) in recus) brouillon.Valeurs[cle] = valeur;
            return;
        }
        foreach (var membre in e.Membres)
        {
            if (membre.Name == lien || membre is Relation { Composition: true } || membre is Attribut { EstCalcule: true }) continue;
            if (membre is Relation r && (r.Cardinalite == "oneToMany" || !Porteur.PorteLaRelation(e, r))) continue;
            brouillon.Valeurs[membre.Name] = recus.TryGetValue(membre.Name, out var recu) ? recu : Defaut(op, e, membre, brouillon);
        }
    }

    /// <summary>
    /// Mode essai, <c>POST /api/essai/observer</c> : valeurs d'un enregistrement <b>sans contrôle de droits</b>,
    /// chemin par chemin ; un enregistrement lié y figure comme <c>{ id, key, _display }</c>. <c>exists</c> : il existe
    /// et n'est pas supprimé.
    /// </summary>
    public Objet Observer(string entite, string id, IReadOnlyList<string> chemins) => Executer(Moteur.Session.Systeme, op =>
    {
        var e = EntiteConnue(entite);
        var vue = IdentifiantRecu.Lire(id, out _) ? op.Vue(e, id) : null;
        if (vue is null) return new Objet { ["exists"] = false, ["values"] = new Objet(), ["awaiting"] = new List<object?>() };
        var valeurs = new Objet();
        foreach (var chemin in chemins) valeurs[chemin] = Observee(Evaluateur.LireVariable(chemin, new Portee(vue)));
        return new Objet
        {
            ["exists"] = true,
            ["values"] = valeurs,
            ["awaiting"] = Processus.Attendus(op, e, id).Cast<object?>().ToList(),
        };
    });

    private static object? Observee(object? valeur) => valeur switch
    {
        Vue v => new Objet
        {
            ["id"] = v.Id,
            ["key"] = v.Entite.Key is { } cle ? v[cle] : null,
            ["_display"] = v["_display"],
        },
        IReadOnlyList<object?> liste => liste.Select(Observee).ToList(),
        _ => valeur,
    };

    /// <summary>
    /// Mode essai, <c>POST /api/essai/resoudre</c> : identifiant de l'enregistrement vivant qui a cette clé métier,
    /// comparée sous sa forme canonique ; <c>404</c> s'il n'y en a pas (ou si l'entité n'a pas de clé).
    /// </summary>
    public string ResoudreCle(string entite, object? cle) => Executer(Moteur.Session.Systeme, op =>
    {
        var e = EntiteConnue(entite);
        var canonique = e.Key is not null && e.Membre(e.Key) is Attribut a ? Cles.Canonique(a, cle) : null;
        return (canonique is null ? null : ParCle(op, e, canonique))
               ?? throw ErreurMoteur.Introuvable($"aucun enregistrement de {e.Reference} n'a pour clé {Valeurs.Ecrire(cle)}");
    });
}
