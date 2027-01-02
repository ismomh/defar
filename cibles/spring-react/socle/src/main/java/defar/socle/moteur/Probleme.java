package defar.socle.moteur;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.MDC;

import defar.socle.expressions.ErreurCodee;

/**
 * Erreur du contrat d'API (docs/contrat-api.md, « Erreurs ») : forme RFC 9457, messages en français.
 * Portage de {@code src/execution/probleme.js} : mêmes statuts, mêmes codes, mêmes titres.
 */
public final class Probleme extends RuntimeException implements ErreurCodee {

    public static final String VALIDATION = "validation";

    /** Référence de la requête dans le contexte des journaux (champ ECS), posée par {@code SuiviDesRequetes}. */
    public static final String CLE_DE_REQUETE = "http.request.id";

    private static final long serialVersionUID = 1L;

    private static final Map<String, String> TITRES = Map.ofEntries(
            Map.entry("bad-request", "Requête invalide"),
            Map.entry("unauthenticated", "Authentification requise"),
            Map.entry("forbidden", "Action non autorisée"),
            Map.entry("attribute-not-writable", "Attribut non modifiable"),
            Map.entry("transition-forbidden", "Transition non autorisée"),
            Map.entry("not-found", "Introuvable"),
            Map.entry("conflict", "Enregistrement modifié entre-temps"),
            Map.entry("transition-not-available", "Transition impossible dans cet état"),
            Map.entry("not-editable", "Enregistrement non modifiable dans cet état"),
            Map.entry("in-use", "Enregistrement utilisé ailleurs"),
            Map.entry("action-refused", "Refusé par une action"),
            Map.entry(VALIDATION, "Données invalides"),
            Map.entry("export-too-large", "Export trop volumineux"),
            Map.entry("not-implemented", "Partie à implémenter absente"),
            Map.entry("internal", "Erreur inattendue"),
            Map.entry("identity-unavailable", "Connexion momentanément indisponible"));

    private final int statut;
    private final String code;
    private final transient List<Map<String, Object>> erreurs;
    private final transient Map<String, Object> plus;

    public Probleme(int statut, String code, String detail, List<Map<String, Object>> erreurs) {
        this(statut, code, detail, erreurs, Map.of());
    }

    /** @param plus membres ajoutés au corps de la réponse (le lot refusé d'une reprise, sous {@code run}) */
    public Probleme(int statut, String code, String detail, List<Map<String, Object>> erreurs, Map<String, Object> plus) {
        super(detail);
        this.statut = statut;
        this.code = code;
        this.erreurs = List.copyOf(erreurs);
        this.plus = plus;
    }

    public Probleme(int statut, String code, String detail) {
        this(statut, code, detail, List.of());
    }

    public int statut() {
        return statut;
    }

    @Override
    public String code() {
        return code;
    }

    /** Erreurs de détail : {@code path}, {@code code}, {@code message} et, pour une règle, {@code rule}. */
    public List<Map<String, Object>> erreurs() {
        return erreurs;
    }

    /** Corps de la réponse ({@code application/problem+json}). */
    public Map<String, Object> enJson() {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("type", "https://fabrique.local/problems/" + code);
        json.put("title", TITRES.getOrDefault(code, "Erreur"));
        json.put("status", statut);
        json.put("code", code);
        json.put("detail", getMessage());
        json.put("errors", erreurs);
        json.putAll(plus);
        String reference = statut >= 500 ? MDC.get(CLE_DE_REQUETE) : null;
        if (reference != null) {
            json.put("requestId", reference);
        }
        return json;
    }

    public static Probleme interdit(String detail) {
        return new Probleme(403, "forbidden", detail);
    }

    public static Probleme nonModifiable(String detail) {
        return new Probleme(403, "attribute-not-writable", detail);
    }

    public static Probleme introuvable(String detail) {
        return new Probleme(404, "not-found", detail);
    }

    /** L'enregistrement est absent, ou invisible pour l'utilisateur : la réponse ne dit pas lequel. */
    public static Probleme introuvable() {
        return introuvable("L'enregistrement n'existe pas ou ne vous est pas visible");
    }

    public static Probleme invalide(List<Map<String, Object>> erreurs) {
        String detail = erreurs.size() == 1 ? String.valueOf(erreurs.get(0).get("message")) : erreurs.size() + " erreurs";
        return new Probleme(422, VALIDATION, detail, erreurs);
    }

    public static Probleme mauvaiseRequete(String detail) {
        return new Probleme(400, "bad-request", detail);
    }

    /** Erreur de détail d'une validation. */
    public static Map<String, Object> erreur(String chemin, String code, String message) {
        Map<String, Object> erreur = new LinkedHashMap<>();
        erreur.put("path", chemin);
        erreur.put("code", code);
        erreur.put("message", message);
        return erreur;
    }
}
