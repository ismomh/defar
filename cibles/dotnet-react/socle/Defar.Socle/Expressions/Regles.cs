using System.Text.Json.Nodes;
using Defar.Socle.Json;
using Defar.Socle.Modele;

namespace Defar.Socle.Expressions;

/// <summary>Appel des règles nommées (opérateur <c>rule</c>) : paramètres déjà évalués, données courantes.</summary>
public interface IRegistreRegles
{
    object? Appeler(string reference, IReadOnlyDictionary<string, object?> parametres, object? donnees, ContexteEvaluation contexte);
}

/// <summary>Implémentation d'une règle « à implémenter » (îlot), fournie par l'application.</summary>
public delegate object? ImplementationRegle(Regle regle, IReadOnlyDictionary<string, object?> parametres, object? donnees, ContexteEvaluation contexte);

/// <summary>
/// Registre des règles d'un modèle résolu (docs/execution.md, « Expressions et règles ») : règles
/// <c>expr</c> et <c>call</c>, règle de la plateforme <c>currentUser</c> ; <c>roleMembers</c> et les règles
/// « à implémenter » passent par les fonctions fournies (annuaire, îlots).
/// </summary>
public sealed class RegistreReglesModele(
    ModeleResolu modele,
    ImplementationRegle? implementations = null,
    Func<string, ContexteEvaluation, object?>? membresDuRole = null) : IRegistreRegles
{
    public object? Appeler(string reference, IReadOnlyDictionary<string, object?> parametres, object? donnees, ContexteEvaluation contexte)
    {
        if (!modele.Regles.TryGetValue(reference, out var regle))
            throw new ErreurEvaluation("regle-inconnue", $"règle inconnue : « {reference} »");
        switch (regle.Kind)
        {
            case "expr":
                return Evaluateur.Evaluer(regle.Expr, donnees, contexte, parametres);
            case "call":
            {
                var avec = new Objet();
                foreach (var (cle, valeur) in regle.With ?? [])
                    avec[cle] = valeur is JsonValue v && v.TryGetValue<string>(out var s) ? s : Evaluateur.Evaluer(valeur, donnees, contexte, parametres);
                return Appeler(regle.Rule ?? throw new ErreurEvaluation("regle-en-echec", $"la règle « {reference} » n'appelle aucune règle"), avec, donnees, contexte);
            }
            case "platform" when regle.Name == "currentUser":
            {
                if (!parametres.TryGetValue("field", out var champ) || champ is not string nomChamp)
                    throw new ErreurEvaluation("regle-en-echec", "currentUser attend le paramètre « field » (nom d'un champ)");
                var utilisateur = contexte.Utilisateur?.Enregistrement;
                if (utilisateur is null) return false; // sans enregistrement lié, l'utilisateur ne désigne rien
                return Evaluateur.Egal(Evaluateur.LireVariable(nomChamp, new Portee(donnees)), utilisateur, contexte.Fuseau);
            }
            case "platform" when regle.Name == "roleMembers":
            {
                if (!parametres.TryGetValue("role", out var role) || role is not string nomRole)
                    throw new ErreurEvaluation("regle-en-echec", "roleMembers attend le paramètre « role »");
                return membresDuRole is null
                    ? throw new ErreurEvaluation("not-implemented", "roleMembers demande l'annuaire des utilisateurs")
                    : membresDuRole(nomRole, contexte);
            }
            case "toImplement":
                return implementations is null
                    ? throw new ErreurEvaluation("not-implemented", $"la partie « {regle.Element} » n'est pas implémentée")
                    : implementations(regle, parametres, donnees, contexte);
            default:
                throw new ErreurEvaluation("regle-en-echec", $"règle « {reference} » de sorte « {regle.Kind} » inconnue");
        }
    }
}
