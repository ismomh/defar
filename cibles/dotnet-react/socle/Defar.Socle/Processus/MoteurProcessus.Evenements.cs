using System.Text.Json.Nodes;
using Defar.Socle.Donnees;
using Defar.Socle.Expressions;
using Defar.Socle.Ilots;
using Defar.Socle.Json;
using Defar.Socle.Modele;
using Defar.Socle.Moteur;
using NodaTime;
using NpgsqlTypes;

namespace Defar.Socle.Processus;

// Événements (docs/execution.md, « Événements ») : émission dans la transaction de l'action (journal
// defar_evenement), livraison après elle, un événement par transaction (FOR UPDATE SKIP LOCKED), réactions
// derrière un point de reprise, échecs consignés dans defar_echec.
public sealed partial class MoteurProcessus
{
    /// <summary>Au-delà, des événements livrés en chaîne par un même appel sont une erreur (<c>500</c>).</summary>
    public const int MaxLivraisonsEnChaine = 500;

    private static string TableEvenements => NomsSql.Guillemets(SchemaSql.TableEvenements);
    private static string TableEchecs => NomsSql.Guillemets(SchemaSql.TableEchecs);

    /// <summary>Une livraison est en cours dans ce fil d'exécution : les livraisons demandées par ses réactions s'y fondent.</summary>
    private static readonly AsyncLocal<bool> EnLivraison = new();

    // ------------------------------------------------------------------ émission

    /// <summary>Événements <c>lifecycle</c> de l'entité pour <paramref name="sur"/> (<c>created</c>, <c>updated</c> filtré par <c>fields</c>, <c>deleted</c>).</summary>
    private void EmettreCycleDeVie(Operation op, Entite e, string sur, EnregistrementStocke? avant, EnregistrementStocke? apres)
    {
        foreach (var evenement in Modele.Evenements.Values.Where(x => x.Entity == e.Reference && x.Lifecycle?.On == sur))
        {
            if (sur == "updated" && evenement.Lifecycle!.Fields is { Count: > 0 } champs && avant is not null && apres is not null
                && champs.All(c => Valeurs.EgalesJson(avant.Valeur(c), apres.Valeur(c))))
                continue;
            var source = (apres ?? avant)!;
            Emettre(op, evenement, op.VueDe(e, source));
        }
    }

    /// <summary>Action <c>emit</c> : charge utile tirée de l'enregistrement à ce moment.</summary>
    private void EmettreDepuis(Operation op, string reference, Vue vue)
    {
        var evenement = Modele.Evenements.TryGetValue(reference, out var ev) ? ev
            : throw new InvalidOperationException($"événement inconnu : « {reference} »");
        Emettre(op, evenement, vue);
    }

    private void Emettre(Operation op, Evenement evenement, Vue vue) =>
        Inserer(op, evenement, vue.Entite.Reference, vue.Id, ChargeUtile(evenement, vue));

    /// <summary>
    /// Charge utile : chaque champ <c>from</c> lu par son chemin sur l'enregistrement ; un enregistrement y figure par
    /// sa clé métier, à défaut son identifiant ; sans <c>from</c>, ou chemin interrompu : <c>null</c>.
    /// </summary>
    private static Objet ChargeUtile(Evenement evenement, Vue vue)
    {
        var charge = new Objet();
        foreach (var (nom, champ) in evenement.Payload)
            charge[nom] = champ.From is null ? null : Designation(Evaluateur.LireVariable(champ.From, new Portee(vue)));
        return charge;
    }

    private static object? Designation(object? valeur) => valeur switch
    {
        Vue v => v.Entite.Key is { } cle && v[cle] is { } k and not Vue ? k : v.Id,
        IReadOnlyList<object?> liste => liste.Select(Designation).ToList(),
        _ => valeur,
    };

    private static string Inserer(Operation op, Evenement evenement, string? entite, string? enregistrement, object? charge)
    {
        var id = Guid.CreateVersion7();
        op.Magasin.Modifier(
            $"INSERT INTO {TableEvenements} (\"id\", \"evenement\", \"version\", \"entite\", \"enregistrement\", \"charge\", \"emis_le\") " +
            "VALUES (@id, @ev, @v, @e, @enr, @charge, @le)",
            [
                new ParametreSql("id", id, NpgsqlDbType.Uuid), new ParametreSql("ev", evenement.Reference, NpgsqlDbType.Text),
                new ParametreSql("v", evenement.Version ?? 1, NpgsqlDbType.Integer),
                new ParametreSql("e", (object?)entite ?? DBNull.Value, NpgsqlDbType.Text),
                new ParametreSql("enr", (object?)enregistrement ?? DBNull.Value, NpgsqlDbType.Text),
                new ParametreSql("charge", Valeurs.Ecrire(charge), NpgsqlDbType.Json),
                new ParametreSql("le", op.Maintenant.ToDateTimeUtc(), NpgsqlDbType.TimestampTz),
            ]);
        return id.ToString("D");
    }

    /// <summary>Mode essai : émet un événement comme un tiers (charge gardée telle quelle) et le livre.</summary>
    public string EmettreEssai(string evenement, object? charge, string? enregistrement)
    {
        if (!Modele.Evenements.TryGetValue(evenement, out var modele)) throw ErreurMoteur.Introuvable($"événement inconnu : {evenement}");
        var id = moteur.Executer(Session.Systeme, op => Inserer(op, modele, modele.Entity, enregistrement, charge));
        Livrer();
        return id;
    }

    // ------------------------------------------------------------------ livraison

    private sealed record EvenementEmis(string Id, string Evenement, int Version, string? Entite, string? Enregistrement, object? Charge, Instant Le);

    /// <summary>Tentatives d'une livraison tuée par une erreur transitoire de la base (interblocage, sérialisation…).</summary>
    public const int TentativesLivraison = 4;

    /// <summary>
    /// Dernière livraison abandonnée sur une erreur transitoire après <see cref="TentativesLivraison"/> tentatives
    /// (l'événement reste à livrer : prochain appel ou reprise périodique) ; <c>null</c> après une livraison complète.
    /// </summary>
    public Exception? LivraisonInterrompue { get; private set; }

    /// <summary>Pour les tests : appelé au début de chaque tentative de livraison d'un événement, dans sa transaction.</summary>
    public Action<int>? AvantLivraison { get; set; }

    /// <summary>
    /// Livre les événements en attente, dans l'ordre d'émission, jusqu'à épuisement : chacun dans sa transaction, sous
    /// le verrou consultatif des livraisons (un livreur à la fois, même entre instances), marqué livré, ses réactions
    /// faites chacune derrière un point de reprise. Une livraison tuée par une erreur transitoire (<c>40P01</c>,
    /// <c>40001</c>, connexion perdue) est reprise (rien n'en avait été validé) ; si elle échoue encore, elle est
    /// abandonnée sans erreur : l'action qui a émis l'événement est enregistrée et sa réponse n'en dépend pas
    /// (docs/execution.md, « Événements »), l'événement reste à livrer.
    /// </summary>
    public void Livrer()
    {
        if (EnLivraison.Value) return;
        EnLivraison.Value = true;
        try
        {
            for (var n = 0; ; n++)
            {
                if (n >= MaxLivraisonsEnChaine)
                    throw new ErreurMoteur(500, "internal", $"plus de {MaxLivraisonsEnChaine} événements livrés en chaîne");
                if (!LivrerUnAvecReprise()) break;
            }
            LivraisonInterrompue = null;
        }
        catch (Exception e) when (Transitoire(e))
        {
            LivraisonInterrompue = e;
        }
        finally
        {
            EnLivraison.Value = false;
        }
    }

    private bool LivrerUnAvecReprise()
    {
        for (var tentative = 1; ; tentative++)
        {
            try
            {
                return moteur.Executer(Session.Systeme, op =>
                {
                    AvantLivraison?.Invoke(tentative);
                    return LivrerUn(op);
                });
            }
            catch (Exception e) when (Transitoire(e) && tentative < TentativesLivraison)
            {
                Thread.Sleep(TimeSpan.FromMilliseconds(25 * tentative * tentative + Random.Shared.Next(25)));
            }
        }
    }

    /// <summary>Erreur de la base qui tient au moment, pas à la livraison : interblocage, échec de sérialisation, connexion perdue.</summary>
    public static bool Transitoire(Exception e) => e switch
    {
        Npgsql.PostgresException p => p.SqlState is Npgsql.PostgresErrorCodes.DeadlockDetected or Npgsql.PostgresErrorCodes.SerializationFailure
                                      || p.IsTransient,
        Npgsql.NpgsqlException n => n.IsTransient,
        _ => false,
    };

    private bool LivrerUn(Operation op)
    {
        // Un seul livreur à la fois par schéma, toutes instances confondues (verrou consultatif de transaction) : avec
        // FOR UPDATE SKIP LOCKED seul, un second livreur sautait l'événement en cours de livraison et livrait le suivant
        // avant lui, hors de l'ordre d'émission. Le livreur qui attend reprend au premier événement non livré.
        op.Magasin.Modifier("SELECT pg_advisory_xact_lock(hashtext('defar_evenement'), hashtext(current_schema()))", []);
        var lignes = op.Magasin.Lignes(
            $"SELECT \"id\"::text, \"evenement\", \"version\", \"entite\", \"enregistrement\", \"charge\"::text, \"emis_le\" FROM {TableEvenements} " +
            "WHERE NOT \"livre\" ORDER BY \"rang\" LIMIT 1 FOR UPDATE SKIP LOCKED");
        if (lignes.Count == 0) return false;
        var l = lignes[0];
        var emis = new EvenementEmis((string)l[0]!, (string)l[1]!, (int)(decimal)l[2]!, l[3] as string, l[4] as string,
            Valeurs.Lire((string)l[5]!), Temps.LireInstant((string)l[6]!, DateTimeZone.Utc)!.Value);
        op.Magasin.Modifier($"UPDATE {TableEvenements} SET \"livre\" = TRUE WHERE \"id\" = @id",
            [new ParametreSql("id", Guid.Parse(emis.Id), NpgsqlDbType.Uuid)]);
        foreach (var abonnement in Modele.Abonnements.Where(a => a.Event == emis.Evenement))
        {
            try
            {
                op.Magasin.PointDeReprise(() => Reagir(op, abonnement, emis));
            }
            catch (Exception erreur) when (erreur is not Npgsql.NpgsqlException { IsTransient: true })
            {
                var (code, message, erreurs) = erreur switch
                {
                    ErreurMoteur m => (m.Code, m.Detail, m.Erreurs.Select(x => (object?)x.VersObjet()).ToList()),
                    ErreurPartieAbsente a => (a.Code, a.Message, new List<object?>()),
                    ErreurCaractereNul c => ("bad-request", c.Message, new List<object?>()),
                    _ => ("internal", erreur.Message, new List<object?>()),
                };
                Consigner(op, abonnement, emis, code, message, erreurs);
            }
            op.Oublier();
        }
        return true;
    }

    private static void Consigner(Operation op, Abonnement abonnement, EvenementEmis emis, string code, string message, List<object?> erreurs) =>
        op.Magasin.Modifier(
            $"INSERT INTO {TableEchecs} (\"id\", \"abonnement\", \"evenement\", \"evenement_id\", \"survenu_le\", \"code\", \"message\", \"erreurs\") " +
            "VALUES (@id, @ab, @ev, @evid, @le, @code, @message, @erreurs)",
            [
                new ParametreSql("id", Guid.CreateVersion7(), NpgsqlDbType.Uuid), new ParametreSql("ab", abonnement.Id, NpgsqlDbType.Text),
                new ParametreSql("ev", emis.Evenement, NpgsqlDbType.Text), new ParametreSql("evid", Guid.Parse(emis.Id), NpgsqlDbType.Uuid),
                new ParametreSql("le", op.Maintenant.ToDateTimeUtc(), NpgsqlDbType.TimestampTz), new ParametreSql("code", code, NpgsqlDbType.Text),
                new ParametreSql("message", message, NpgsqlDbType.Text), new ParametreSql("erreurs", Valeurs.Ecrire(erreurs), NpgsqlDbType.Json),
            ]);

    /// <summary>
    /// Réaction d'un abonnement (docs/execution.md, « Réactions ») : <c>when</c> sur la charge utile, puis
    /// <c>notify</c>, <c>create</c>, <c>callApi</c> ou la partie à implémenter, au nom du système.
    /// </summary>
    private void Reagir(Operation op, Abonnement abonnement, EvenementEmis emis)
    {
        var charge = emis.Charge as IReadOnlyDictionary<string, object?> ?? new Objet();
        if (abonnement.When is not null && !Evaluateur.Verite(op.Evaluer(abonnement.When, charge))) return;
        var reaction = abonnement.Reaction;
        if (reaction["notify"] is JsonObject notify)
        {
            var modele = notify["template"]!.GetValue<string>();
            foreach (var login in Destinataires(op, notify["to"], charge))
                Notifier(op, login, modele, charge, emis.Entite, emis.Enregistrement, null);
        }
        else if (reaction["create"] is JsonObject creation)
        {
            var e = Modele.Entite(creation["entity"]!.GetValue<string>());
            var corps = new JsonObject();
            foreach (var (nom, expression) in creation["set"] as JsonObject ?? [])
            {
                var valeur = Operation.Normaliser(op.Evaluer(expression, charge));
                if (e.Membre(nom) is Relation relation && valeur is not null)
                    valeur = relation.VersUn ? Enregistrement(op, Modele.Entite(relation.Target), valeur)
                        : (valeur as IReadOnlyList<object?> ?? [valeur]).Select(v => Enregistrement(op, Modele.Entite(relation.Target), v)).ToList();
                corps[nom] = Valeurs.VersJson(valeur is Vue v ? v.Id : valeur);
            }
            moteur.CreerDans(op, e, corps);
        }
        else if (reaction["callApi"] is JsonValue appel && appel.TryGetValue<string>(out var reference))
        {
            var api = Modele.Fonctionnalites.Values.SelectMany(f => f.Api).FirstOrDefault(a => a.Id == reference)
                      ?? throw new InvalidOperationException($"API inconnue : « {reference} »");
            var entree = Valeurs.VersJson(charge) as JsonObject ?? [];
            switch (api.Operation)
            {
                case "create":
                    moteur.CreerDans(op, Modele.Entite(api.Entity!), entree);
                    break;
                case "update":
                    moteur.ModifierDans(op, Modele.Entite(api.Entity!), emis.Enregistrement ?? throw ErreurMoteur.Introuvable(), entree);
                    break;
                case "transition":
                    DeclencherDans(op, Modele.Entite(api.Entity!), emis.Enregistrement ?? throw ErreurMoteur.Introuvable(), api.Transition!, null);
                    break;
                case "custom":
                    AppelerPartieApi(op, api, Valeurs.DepuisJson(entree));
                    break;
                default:
                    throw new InvalidOperationException($"l'opération {api.Operation} ne s'appelle pas depuis une réaction");
            }
        }
        else if (reaction["element"] is JsonValue element && element.TryGetValue<string>(out var partie))
        {
            if (moteur.Ilots.Obtenir<IIlotReaction>(partie) is not { } ilot) return;
            var description = new Objet
            {
                ["name"] = emis.Evenement, ["version"] = (decimal)emis.Version, ["at"] = Temps.EcrireInstantServi(emis.Le), ["record"] = emis.Enregistrement,
            };
            ilot.Reagir(op.ContexteIlot(partie, null, new Objet(), ecriture: true, charge, description));
        }
    }

    /// <summary>Enregistrement désigné dans une réaction <c>create</c> : par son identifiant, à défaut par sa clé métier (sinon la valeur reste telle quelle, et la validation la refuse).</summary>
    private object? Enregistrement(Operation op, Entite cible, object? valeur)
    {
        if (valeur is Vue vue) return vue.Id;
        if (valeur is string s && IdentifiantRecu.Lire(s, out _) && op.Vue(cible, s) is not null) return s;
        if (cible.Key is { } cle && valeur is not null)
        {
            var requete = new RequeteSql(cible);
            var condition = op.Traducteur().Traduire(requete, new JsonObject { ["=="] = new JsonArray(new JsonObject { ["var"] = cle }, Valeurs.VersJson(valeur)) });
            var ids = op.Magasin.Identifiants(requete, condition, limite: 1);
            if (ids.Count == 1) return ids[0];
        }
        return valeur;
    }

    // ------------------------------------------------------------------ API déclarées « custom »

    public object? AppelerApi(Session session, OperationApi api, JsonNode? entree)
    {
        var resultat = moteur.Executer(session, op => Valeurs.VersJson(Servir(AppelerPartieApi(op, api, Valeurs.DepuisJson(entree)))));
        Livrer();
        return Valeurs.DepuisJson(resultat);
    }

    private object? AppelerPartieApi(Operation op, OperationApi api, object? entree)
    {
        var element = $"{api.Id.Split(':')[0]}:api.{api.Id.Split(':')[1]}";
        if (moteur.Ilots.Obtenir<IIlotApi>(element) is not { } ilot) return null;
        return Operation.Normaliser(ilot.Appeler(op.ContexteIlot(element, null, new Objet(), ecriture: true, entree: entree)));
    }

    /// <summary>Valeur rendue par une partie, servie en JSON : un enregistrement par son lien <c>{ id, _display }</c>.</summary>
    private static object? Servir(object? valeur) => valeur switch
    {
        Vue v => MoteurDonnees.Lien(v),
        IReadOnlyDictionary<string, object?> o => new Objet(o.Select(p => KeyValuePair.Create(p.Key, Servir(p.Value)))),
        IReadOnlyList<object?> l => l.Select(Servir).ToList(),
        _ => valeur,
    };

    // ------------------------------------------------------------------ journaux du mode essai

    public Objet Journal(JournalEssai journal, long depuis) => moteur.Executer(Session.Systeme, op =>
    {
        var (table, colonnes, construire) = journal switch
        {
            JournalEssai.Evenements => (TableEvenements, "\"id\"::text, \"evenement\", \"version\", \"entite\", \"enregistrement\", \"charge\"::text, \"emis_le\"",
                (Func<object?[], Objet>)(l => new Objet
                {
                    ["id"] = l[0], ["event"] = l[1], ["version"] = l[2], ["entity"] = l[3], ["record"] = l[4],
                    ["payload"] = Valeurs.Lire((string)l[5]!), ["at"] = Instant(l[6]),
                })),
            JournalEssai.Notifications => (NomsSql.Guillemets(SchemaSql.TableNotifications), ColonnesNotification, l => NotificationServie(l, journal: true)),
            _ => (TableEchecs, "\"id\"::text, \"abonnement\", \"evenement\", \"evenement_id\"::text, \"survenu_le\", \"code\", \"message\", \"erreurs\"::text",
                l => new Objet
                {
                    ["id"] = l[0], ["subscription"] = l[1], ["event"] = l[2], ["eventId"] = l[3], ["at"] = Instant(l[4]),
                    ["code"] = l[5], ["message"] = l[6], ["errors"] = Valeurs.Lire((string)l[7]!),
                }),
        };
        var total = (decimal)op.Magasin.Lignes($"SELECT count(*) FROM {table}")[0][0]!;
        var items = op.Magasin.Lignes($"SELECT {colonnes} FROM {table} ORDER BY \"rang\" OFFSET @depuis",
            [new ParametreSql("depuis", Math.Max(0, depuis), NpgsqlDbType.Bigint)]).Select(l => (object?)construire(l)).ToList();
        return new Objet { ["items"] = items, ["total"] = total };
    });

    private static string? Instant(object? valeur) =>
        valeur is string s && Temps.LireInstant(s, DateTimeZone.Utc) is { } i ? Temps.EcrireInstantServi(i) : null;
}
