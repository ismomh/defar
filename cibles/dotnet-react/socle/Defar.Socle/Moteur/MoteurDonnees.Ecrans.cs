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
    /// chaque règle citée par un <c>when</c> est évaluée sur un brouillon : l'enregistrement existant si le corps
    /// porte son <c>id</c>, les valeurs reçues posées dessus, une valeur illisible tenue pour vide.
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
            var brouillon = existant?.Copie() ?? new EnregistrementStocke { Id = Guid.Empty.ToString("D") };
            foreach (var (cle, noeud) in corps ?? [])
            {
                if (cle == "id" || cle.StartsWith('_') || e.Membre(cle) is not { Hidden: false } membre) continue;
                if (membre is Attribut { EstCalcule: true } || membre is Relation { Composition: true } || !Porteur.EstStocke(e, membre)) continue;
                brouillon.Valeurs[cle] = Convertir(op, membre, noeud, out var valeur) is null ? valeur : null;
            }
            donnees = op.VueDe(e, brouillon);
        }
        foreach (var regle in regles)
            resultat[regle] = Evaluateur.Verite(op.Evaluer(new JsonObject { ["rule"] = regle }, donnees));
        return new Objet { ["conditions"] = resultat };
    });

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
