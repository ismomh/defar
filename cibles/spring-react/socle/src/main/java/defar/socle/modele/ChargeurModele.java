package defar.socle.modele;

import java.io.InputStream;
import java.nio.file.Path;
import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Supplier;

import defar.socle.expressions.Expression;
import defar.socle.expressions.Operateurs;
import defar.socle.json.ErreurJson;
import defar.socle.json.Json;
import defar.socle.modele.Entite.Comportements;
import defar.socle.modele.Membre.Calcul;
import defar.socle.modele.RoleModule.Droits;
import defar.socle.modele.RoleModule.FiltreDeRole;
import defar.socle.primitives.SchemaJson;

/**
 * Charge un modèle résolu « defar-modele/1 » (forme fixée par {@code src/resolution.js}) en objets
 * immuables. Le modèle a déjà été validé par la fabrique : le chargeur ne contrôle que sa forme, et dit
 * où elle n'est pas celle attendue.
 */
public final class ChargeurModele {

    private ChargeurModele() {
    }

    /** Charge le modèle d'un fichier {@code modele.json}. */
    public static Modele charger(Path fichier) {
        return charger(lire(() -> Json.lire(fichier)), fichier.toString());
    }

    /** Charge le modèle d'un flux (UTF-8), par exemple une ressource {@code defar/modele.json} ; le flux n'est pas fermé. */
    public static Modele charger(InputStream flux) {
        return charger(lire(() -> Json.lire(flux)), "flux");
    }

    private static Object lire(Supplier<Object> lecture) {
        try {
            return lecture.get();
        } catch (ErreurJson e) {
            throw new ErreurModele("modèle résolu illisible : " + e.getMessage(), e);
        }
    }

    @SuppressWarnings("unchecked")
    private static Modele charger(Object document, String origine) {
        if (!(document instanceof Map)) {
            throw new ErreurModele("modèle résolu (" + origine + ") : un objet JSON est attendu");
        }
        Lecture racine = new Lecture((Map<String, Object>) document, "");
        Object brut = ((Map<String, Object>) document).get("format");
        String format = brut instanceof String texte ? texte : null;
        if (!Modele.FORMAT.equals(format) && !Modele.FORMAT_2.equals(format)) {
            throw new ErreurModele("modèle résolu (" + origine + ") : format « " + brut + " » inconnu, « " + Modele.FORMAT + " » ou « "
                    + Modele.FORMAT_2 + " » attendu");
        }
        boolean v2 = Modele.FORMAT_2.equals(format);
        List<String> inconnues = ((Map<String, Object>) document).keySet().stream()
                .filter(cle -> !RUBRIQUES_1.contains(cle) && !(v2 && RUBRIQUES_2.contains(cle))).toList();
        if (!inconnues.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : rubrique" + (inconnues.size() > 1 ? "s" : "") + " inconnue"
                    + (inconnues.size() > 1 ? "s" : "") + " dans un modèle " + format + " : " + String.join(", ", inconnues));
        }
        List<String> capacites = List.of();
        if (v2) {
            if (!(((Map<String, Object>) document).get("capabilities") instanceof List<?>)) {
                throw new ErreurModele("modèle résolu (" + origine + ") : un modèle " + Modele.FORMAT_2 + " porte la liste « capabilities »");
            }
            capacites = racine.textes("capabilities");
            List<String> manquantes = capacites.stream().filter(c -> !Modele.CAPACITES.contains(c)).toList();
            if (!manquantes.isEmpty()) {
                throw new ErreurModele("modèle résolu (" + origine + ") : le socle ne sait pas exécuter " + String.join(", ", manquantes)
                        + " : capacité" + (manquantes.size() > 1 ? "s" : "") + " requise" + (manquantes.size() > 1 ? "s" : "") + " par le modèle");
            }
        }
        // Organisation et rôles réservés à une structure (docs/conception-cloisonnement.md, décision 11) : refusés sans
        // la capacité organization/1, y compris dans un modèle /1, où la clé serait sinon ignorée en silence ; la
        // capacité sans sa rubrique est refusée aussi.
        boolean avecOrganisation = capacites.contains("organization/1");
        if (!avecOrganisation) {
            List<String> reserves = racine.tableBrute("moduleRoles").entrySet().stream()
                    .filter(e -> e.getValue() != null && e.getValue().containsKey("for")).map(Map.Entry::getKey).toList();
            if (!reserves.isEmpty()) {
                throw new ErreurModele("modèle résolu (" + origine + ") : rôle" + (reserves.size() > 1 ? "s" : "") + " réservé" + (reserves.size() > 1 ? "s" : "")
                        + " à une structure (for) sans la capacité organization/1 : " + String.join(", ", reserves));
            }
            if (racine.a("organization")) {
                throw new ErreurModele("modèle résolu (" + origine + ") : rubrique « organization » sans la capacité organization/1");
            }
        } else if (!racine.a("organization")) {
            throw new ErreurModele("modèle résolu (" + origine + ") : la capacité organization/1 est requise, mais le modèle ne porte pas la rubrique « organization »");
        }
        // Cloisonnement des données (décision 11) : dataScope et scope sont refusés sans la capacité dataScope/1, y compris
        // dans un modèle /1, au lieu d'être retirés en silence ; dataScope/1 requiert organization/1 (étape 5 : le socle
        // l'exécute).
        if (capacites.contains("dataScope/1") && !avecOrganisation) {
            throw new ErreurModele("modèle résolu (" + origine + ") : la capacité dataScope/1 requiert organization/1");
        }
        if (!capacites.contains("dataScope/1")) {
            List<String> cloisonnees = racine.tableBrute("entities").entrySet().stream()
                    .filter(e -> e.getValue() != null && e.getValue().get("behaviors") instanceof Map<?, ?> b && b.containsKey("dataScope"))
                    .map(Map.Entry::getKey).toList();
            if (!cloisonnees.isEmpty()) {
                throw new ErreurModele("modèle résolu (" + origine + ") : entité" + (cloisonnees.size() > 1 ? "s" : "") + " cloisonnée" + (cloisonnees.size() > 1 ? "s" : "")
                        + " (dataScope) sans la capacité dataScope/1 : " + String.join(", ", cloisonnees));
            }
            List<String> portees = racine.tableBrute("moduleRoles").entrySet().stream()
                    .filter(e -> e.getValue() != null && e.getValue().containsKey("scope")).map(Map.Entry::getKey).toList();
            if (!portees.isEmpty()) {
                throw new ErreurModele("modèle résolu (" + origine + ") : rôle" + (portees.size() > 1 ? "s" : "") + " avec une portée (scope) sans la capacité dataScope/1 : "
                        + String.join(", ", portees));
            }
        }
        verifierDocuments((Map<String, Object>) document, capacites, origine);
        verifierExclusions((Map<String, Object>) document, capacites, origine);
        verifierRemplacements((Map<String, Object>) document, capacites, origine);
        verifierExports((Map<String, Object>) document, capacites, origine);
        verifierJournal((Map<String, Object>) document, capacites, origine);
        verifierDelais((Map<String, Object>) document, capacites, origine);
        verifierMots((Map<String, Object>) document, capacites, origine);
        verifierSequences((Map<String, Object>) document, capacites, origine);
        verifierImports((Map<String, Object>) document, capacites, origine);
        verifierActions((Map<String, Object>) document, capacites, origine);
        if (racine.a("formerCircuits") != capacites.contains("formerCircuits/1")) {
            throw new ErreurModele("modèle résolu (" + origine + ") : la rubrique « formerCircuits » et la capacité formerCircuits/1 vont ensemble");
        }
        Map<String, Map<String, Object>> services = racine.tableBrute("services");
        List<String> refuses = SchemaJson.motifsRefuses((Map<String, Object>) (Map<String, ?>) services);
        if (!refuses.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : motif hors du sous-ensemble sans retour arrière : " + String.join(" ; ", refuses));
        }
        return new Modele(
                application(racine.objet("app")),
                racine.tableBrute("modules"),
                racine.tableBrute("roles"),
                racine.objetsBruts("menu"),
                racine.table("enums", ChargeurModele::enumeration),
                racine.table("entities", ChargeurModele::entite),
                racine.table("rules", ChargeurModele::regle),
                racine.table("moduleRoles", ChargeurModele::roleDeModule),
                racine.tableBrute("features"),
                racine.tableBrute("screens"),
                racine.objetsBruts("workflows"),
                racine.tableBrute("events"),
                racine.objetsBruts("subscriptions"),
                racine.tableBrute("notifications"),
                racine.objetsBruts("elements"),
                racine.elements("seed", jeu -> new JeuDeDonnees(jeu.texte("entity"), jeu.objetsBruts("rows"))),
                racine.elements("toImplement", ChargeurModele::partieAImplementer),
                format, capacites, racine.objetsBruts("timers"), services, racine.tableBrute("settings"),
                avecOrganisation ? organisation(racine.objet("organization")) : null, racine.tableBrute("documents"),
                racine.tableBrute("imports"), racine.tableBrute("actions"), racine.objetsBruts("formerCircuits"), racine.tableBrute("icons"), empreinte(document));
    }

    /** Empreinte SHA-256 du document lu (ordre des clés du fichier), en hexadécimal minuscule. */
    private static String empreinte(Object document) {
        try {
            return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                    .digest(Json.ecrire(document).getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Documents (docs/conception-documents.md, décision 19) : rubrique documents, rubrique documents des rôles,
     * spécimens renderOnly et action produce refusés sans la capacité documents/1, y compris dans un modèle /1 (un socle
     * qui les ignorerait servirait le spécimen ou ne produirait rien). Même message que le moteur de référence.
     */
    @SuppressWarnings("unchecked")
    private static void verifierDocuments(Map<String, Object> document, List<String> capacites, String origine) {
        verifierLesListesBornees(document, capacites, origine);
        if (capacites.contains("documents/1")) {
            return;
        }
        List<String> usages = new ArrayList<>();
        if (document.get("documents") instanceof Map<?, ?> docs && !docs.isEmpty()) {
            usages.add("rubrique documents");
        }
        if (document.get("moduleRoles") instanceof Map<?, ?> roles) {
            roles.forEach((ref, r) -> {
                if (r instanceof Map<?, ?> role && role.containsKey("documents")) {
                    usages.add("documents du rôle " + ref);
                }
            });
        }
        if (document.get("entities") instanceof Map<?, ?> entites) {
            entites.forEach((ref, e) -> {
                if (e instanceof Map<?, ?> entite && entite.get("members") instanceof Map<?, ?> membres) {
                    membres.forEach((nom, m) -> {
                        if (m instanceof Map<?, ?> membre && membre.get("renderOnly") != null && !Boolean.FALSE.equals(membre.get("renderOnly"))) {
                            usages.add("spécimen " + ref + "." + nom);
                        }
                    });
                }
            });
        }
        if (document.get("workflows") instanceof List<?> workflows) {
            for (Object w : workflows) {
                if (!(w instanceof Map<?, ?> workflow) || !(workflow.get("transitions") instanceof List<?> transitions)) {
                    continue;
                }
                for (Object t : transitions) {
                    if (t instanceof Map<?, ?> transition && transition.get("onComplete") instanceof List<?> actions
                            && actions.stream().anyMatch(a -> a instanceof Map<?, ?> action && action.containsKey("produce"))) {
                        usages.add("action produce de " + workflow.get("id") + "/" + transition.get("id"));
                    }
                }
            }
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : documents sans la capacité documents/1 : " + String.join(", ", usages));
        }
    }

    /**
     * Nombre de lignes au plus et lignes répétées d'un document (docs/conception-rapports.md, décision R7) : refusés
     * sans leur capacité, comme le fait le moteur de référence. Un socle qui les ignorerait laisserait passer une liste
     * trop longue, ou des rangées vides.
     */
    private static void verifierLesListesBornees(Map<String, Object> document, List<String> capacites, String origine) {
        List<String> bornees = new ArrayList<>();
        if (document.get("entities") instanceof Map<?, ?> entites) {
            entites.forEach((ref, e) -> {
                if (e instanceof Map<?, ?> entite && entite.get("members") instanceof Map<?, ?> membres) {
                    membres.forEach((nom, m) -> {
                        if (m instanceof Map<?, ?> membre && membre.get("maxItems") != null) {
                            bornees.add(ref + "." + nom);
                        }
                    });
                }
            });
        }
        if (!capacites.contains("maxItems/1") && !bornees.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : nombre de lignes au plus (maxItems) sans la capacité maxItems/1 : " + String.join(", ", bornees));
        }
        List<String> repetees = new ArrayList<>();
        if (document.get("documents") instanceof Map<?, ?> documents) {
            documents.forEach((ref, d) -> {
                if (d instanceof Map<?, ?> definition && definition.get("rows") != null) {
                    repetees.add(String.valueOf(ref));
                }
            });
        }
        if (!capacites.contains("documentRows/1") && !repetees.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : lignes répétées d'un document (rows) sans la capacité documentRows/1 : " + String.join(", ", repetees));
        }
    }

    /**
     * Personnes écartées des approbateurs (docs/conception-exclusion-approbateurs.md, décision 11) : {@code excludeApprovers}
     * d'un circuit refusé sans la capacité {@code excludedApprovers/1}, y compris dans un modèle /1. Même message que le
     * moteur de référence.
     */
    private static void verifierExclusions(Map<String, Object> document, List<String> capacites, String origine) {
        List<String> usages = new ArrayList<>();
        if (!capacites.contains("excludedApprovers/1") && document.get("workflows") instanceof List<?> workflows) {
            for (Object w : workflows) {
                if (w instanceof Map<?, ?> workflow && workflow.get("approvals") instanceof Map<?, ?> circuits) {
                    circuits.forEach((id, c) -> {
                        if (c instanceof Map<?, ?> circuit && circuit.containsKey("excludeApprovers")) {
                            usages.add("circuit " + workflow.get("id") + "/" + id);
                        }
                    });
                }
            }
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : personnes écartées des approbateurs (excludeApprovers) sans la capacité excludedApprovers/1 : "
                    + String.join(", ", usages));
        }
    }

    /**
     * Remplacement d'un approbateur (docs/conception-remplacements.md, D14) : {@code delegation} d'un circuit, gardé d'une
     * version précédente compris, et {@code replacements} d'un rôle refusés sans la capacité {@code delegation/1}. Même
     * message que le moteur de référence.
     */
    private static void verifierRemplacements(Map<String, Object> document, List<String> capacites, String origine) {
        if (capacites.contains("delegation/1")) {
            return;
        }
        List<String> usages = new ArrayList<>();
        if (document.get("workflows") instanceof List<?> workflows) {
            for (Object w : workflows) {
                if (w instanceof Map<?, ?> workflow && workflow.get("approvals") instanceof Map<?, ?> circuits) {
                    circuits.forEach((id, c) -> {
                        if (c instanceof Map<?, ?> circuit && circuit.containsKey("delegation")) {
                            usages.add("circuit " + workflow.get("id") + "/" + id);
                        }
                    });
                }
            }
        }
        if (document.get("formerCircuits") instanceof List<?> gardes) {
            for (Object g : gardes) {
                if (g instanceof Map<?, ?> garde && garde.get("approval") instanceof Map<?, ?> circuit && circuit.containsKey("delegation")) {
                    usages.add("circuit gardé " + garde.get("workflow") + "/" + circuit.get("id"));
                }
            }
        }
        if (document.get("moduleRoles") instanceof Map<?, ?> roles) {
            roles.forEach((ref, r) -> {
                if (r instanceof Map<?, ?> role && role.containsKey("replacements")) {
                    usages.add("remplacements du rôle " + ref);
                }
            });
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : remplacement d'un approbateur (delegation) sans la capacité delegation/1 : "
                    + String.join(", ", usages));
        }
    }

    /**
     * Export d'un tableau désigné (docs/conception-rapports.md, décision R1) : {@code target} d'un bouton d'export refusé
     * sans la capacité {@code exports/1} (un socle qui l'ignorerait exporterait un autre tableau). Même message que le
     * moteur de référence.
     */
    private static void verifierExports(Map<String, Object> document, List<String> capacites, String origine) {
        List<String> usages = new ArrayList<>();
        if (!capacites.contains("exports/1") && document.get("screens") instanceof Map<?, ?> ecrans) {
            ecrans.forEach((ref, ecran) -> {
                if (ecran instanceof Map<?, ?> e && Tableaux.designeUnTableauAExporter(e.get("content"))) {
                    usages.add("écran " + ref);
                }
            });
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : export d'un tableau désigné (target) sans la capacité exports/1 : " + String.join(", ", usages));
        }
    }

    /**
     * Journal des modifications (docs/conception-journal-probant.md, J2) : {@code behaviors.history} d'une entité refusé
     * sans la capacité {@code changes/1}, y compris dans un modèle /1 : une trace promise n'est jamais perdue en silence.
     * Même message que le moteur de référence.
     */
    private static void verifierJournal(Map<String, Object> document, List<String> capacites, String origine) {
        List<String> usages = new ArrayList<>();
        if (!capacites.contains("changes/1") && document.get("entities") instanceof Map<?, ?> entites) {
            entites.forEach((ref, e) -> {
                if (e instanceof Map<?, ?> entite && entite.get("behaviors") instanceof Map<?, ?> comportements && Boolean.TRUE.equals(comportements.get("history"))) {
                    usages.add("entité " + ref);
                }
            });
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : journal des modifications (behaviors.history) sans la capacité changes/1 : " + String.join(", ", usages));
        }
    }

    /**
     * Mots ajoutés aux expressions (docs/conception-regles-avancees.md, section 6) : refusés sans la capacité
     * {@code expressions/2}. Même message que le moteur de référence.
     */
    private static void verifierMots(Map<String, Object> document, List<String> capacites, String origine) {
        if (capacites.contains(Operateurs.CAPACITE_DES_MOTS)) {
            return;
        }
        Set<String> usages = Operateurs.motsDuModele(document);
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : expressions sans la capacité " + Operateurs.CAPACITE_DES_MOTS + " : " + String.join(", ", usages));
        }
    }

    /**
     * Délais par étape (docs/conception-rapports.md, décision R6) : source {@code steps} refusée sans la capacité
     * {@code stepDurations/1} (un socle qui l'ignorerait compterait les enregistrements). Même message que le moteur de
     * référence.
     */
    private static void verifierDelais(Map<String, Object> document, List<String> capacites, String origine) {
        List<String> usages = new ArrayList<>();
        if (!capacites.contains(SourceDesEtapes.CAPACITE) && document.get("screens") instanceof Map<?, ?> ecrans) {
            ecrans.forEach((ref, ecran) -> {
                if (ecran instanceof Map<?, ?> e && Tableaux.calculeDesDelais(e.get("content"))) {
                    usages.add("écran " + ref);
                }
            });
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : délais par étape (source « steps ») sans la capacité stepDurations/1 : " + String.join(", ", usages));
        }
    }

    /**
     * Références séquentielles (docs/conception-documents.md, décision 19) : propriété {@code sequence} d'un attribut et
     * action {@code assign} refusées sans la capacité {@code sequences/1}, y compris dans un modèle /1 (un socle qui les
     * ignorerait n'attribuerait aucun numéro) ; un format invalide est refusé. Mêmes messages que le moteur de référence.
     */
    private static void verifierSequences(Map<String, Object> document, List<String> capacites, String origine) {
        List<String> usages = new ArrayList<>();
        List<String> formats = new ArrayList<>();
        if (document.get("entities") instanceof Map<?, ?> entites) {
            entites.forEach((ref, e) -> {
                if (e instanceof Map<?, ?> entite && entite.get("members") instanceof Map<?, ?> membres) {
                    membres.forEach((nom, m) -> {
                        if (m instanceof Map<?, ?> membre && membre.get("sequence") != null) {
                            usages.add("référence séquentielle " + ref + "." + nom);
                            Object format = membre.get("sequence") instanceof Map<?, ?> sequence ? sequence.get("format") : null;
                            String probleme = format instanceof String texte ? defar.socle.moteur.Numerotation.analyser(texte).probleme() : "le format est un texte non vide";
                            if (probleme != null) {
                                formats.add("référence séquentielle " + ref + "." + nom + " : " + probleme);
                            }
                        }
                    });
                }
            });
        }
        if (document.get("workflows") instanceof List<?> workflows) {
            for (Object w : workflows) {
                if (!(w instanceof Map<?, ?> workflow) || !(workflow.get("transitions") instanceof List<?> transitions)) {
                    continue;
                }
                for (Object t : transitions) {
                    if (t instanceof Map<?, ?> transition && transition.get("onComplete") instanceof List<?> actions
                            && actions.stream().anyMatch(a -> a instanceof Map<?, ?> action && action.containsKey("assign"))) {
                        usages.add("action assign de " + workflow.get("id") + "/" + transition.get("id"));
                    }
                }
            }
        }
        if (!capacites.contains("sequences/1") && !usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : références séquentielles sans la capacité sequences/1 : " + String.join(", ", usages));
        }
        if (!formats.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : " + formats.get(0));
        }
    }

    /**
     * Reprises de données (docs/conception-reprise.md, décision 19) : rubrique {@code imports} et rubrique {@code imports}
     * des rôles refusées sans la capacité {@code import/1}, y compris dans un modèle /1 (un socle qui les ignorerait
     * servirait une application sans reprise). Même message que le moteur de référence.
     */
    private static void verifierImports(Map<String, Object> document, List<String> capacites, String origine) {
        if (capacites.contains("import/1")) {
            return;
        }
        List<String> usages = new ArrayList<>();
        if (document.get("imports") instanceof Map<?, ?> imports && !imports.isEmpty()) {
            usages.add("rubrique imports");
        }
        if (document.get("moduleRoles") instanceof Map<?, ?> roles) {
            roles.forEach((ref, r) -> {
                if (r instanceof Map<?, ?> role && role.containsKey("imports")) {
                    usages.add("imports du rôle " + ref);
                }
            });
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : reprises de données sans la capacité import/1 : " + String.join(", ", usages));
        }
    }

    /**
     * Actions métier (docs/conception-actions-metier.md) : un socle qui les ignorerait ne ferait qu'une partie de ce qui est
     * promis ; elles sont refusées sans la capacité {@code actions/1}. Même message que le moteur de référence.
     */
    private static void verifierActions(Map<String, Object> document, List<String> capacites, String origine) {
        if (capacites.contains("actions/1")) {
            return;
        }
        List<String> usages = new ArrayList<>();
        if (document.get("actions") instanceof Map<?, ?> actions) {
            actions.keySet().forEach(ref -> usages.add("action " + ref));
        }
        for (Map<?, ?> w : objets(document.get("workflows"))) {
            for (Map<?, ?> t : objets(w.get("transitions"))) {
                if (objets(t.get("onComplete")).stream().anyMatch(a -> a.containsKey("run"))) {
                    usages.add("action lancée par " + w.get("id") + "/" + t.get("id"));
                }
            }
        }
        for (Map<?, ?> a : objets(document.get("subscriptions"))) {
            if (Boolean.TRUE.equals(a.get("blocking")) || a.get("reaction") instanceof Map<?, ?> reaction && reaction.containsKey("run")) {
                usages.add("abonnement " + a.get("id"));
            }
        }
        if (!usages.isEmpty()) {
            throw new ErreurModele("modèle résolu (" + origine + ") : actions sans la capacité actions/1 : " + String.join(", ", usages));
        }
    }

    private static List<Map<?, ?>> objets(Object liste) {
        List<Map<?, ?>> trouves = new ArrayList<>();
        if (liste instanceof List<?> elements) {
            elements.forEach(x -> {
                if (x instanceof Map<?, ?> objet) {
                    trouves.add(objet);
                }
            });
        }
        return trouves;
    }

    /** Rubriques de premier niveau d'un modèle {@code defar-modele/1}. */
    private static final java.util.Set<String> RUBRIQUES_1 = java.util.Set.of("format", "app", "modules", "roles", "menu", "enums", "entities",
            "rules", "moduleRoles", "features", "screens", "workflows", "events", "subscriptions", "notifications", "elements", "seed", "toImplement", "icons");
    /** Rubriques ajoutées par {@code defar-modele/2}. */
    private static final java.util.Set<String> RUBRIQUES_2 = java.util.Set.of("capabilities", "organization", "timers", "services", "settings", "documents", "imports", "actions", "formerCircuits");

    /** Rubrique {@code organization} : l'arbre des structures et le rattachement des personnes. */
    private static Organisation organisation(Lecture o) {
        Lecture personnes = o.objet("members");
        return new Organisation(o.texte("module"), o.texte("entity"), o.texte("parent"), o.texteOuNull("level"), personnes.texte("entity"),
                personnes.texte("structure"));
    }

    private static Application application(Lecture app) {
        Lecture locale = app.objet("locale");
        Lecture auth = app.objetOuNull("auth");
        Lecture utilisateurs = auth == null ? null : auth.objetOuNull("user");
        return new Application(
                app.texte("name"),
                app.texteOuNull("label"),
                app.texteOuNull("description"),
                app.texteOuNull("version"),
                locale.texte("language"),
                fuseau(locale),
                locale.texteOuNull("currency"),
                app.objetBrut("designSystem"),
                app.objetBrut("target"),
                auth == null ? null : auth.texteOuNull("provider"),
                utilisateurs == null ? null
                        : new Application.Utilisateurs(utilisateurs.texte("entity"), utilisateurs.texte("login"), utilisateurs.texteOuNull("email"),
                                utilisateurs.texteOuNull("claim")),
                auth == null ? null : auth.texteOuNull("rolesClaim"),
                contenuTu(app.objetOuNull("email")));
    }

    /** {@code email.content} : {@code full} ou {@code notice} ; une autre valeur est refusée, plutôt que d'envoyer ce qu'elle voulait taire. */
    private static boolean contenuTu(Lecture email) {
        String contenu = email == null ? "full" : email.texte("content");
        if (!contenu.equals("full") && !contenu.equals("notice")) {
            throw email.erreur("content", "full ou notice attendu");
        }
        return contenu.equals("notice");
    }

    private static ZoneId fuseau(Lecture locale) {
        try {
            return ZoneId.of(locale.texte("timezone"));
        } catch (DateTimeException e) {
            throw new ErreurModele(locale.erreur("timezone", "nom de fuseau IANA attendu (ex. « Africa/Dakar »)").getMessage(), e);
        }
    }

    private static Enumeration enumeration(String ref, Lecture e) {
        return new Enumeration(ref, e.texteOuNull("label"), e.texteOuNull("description"),
                e.elements("values", v -> new Enumeration.Valeur(v.texte("code"), v.texteOuNull("label"))), e.brut());
    }

    private static Entite entite(String ref, Lecture e) {
        Lecture libelle = e.objet("label");
        Lecture comportements = e.objet("behaviors");
        return new Entite(ref, e.texte("module"), e.texte("name"), libelle.texte("singular"), libelle.texte("plural"),
                e.texteOuNull("description"), e.texteOuNull("display"), e.texteOuNull("key"), e.booleen("referenceList"),
                new Comportements(comportements.booleen("audit"), comportements.booleen("softDelete"),
                        comportements.booleen("optimisticLock"), comportements.booleen("history"),
                        comportements.a("dataScope") ? cheminDeCloisonnement(comportements) : null),
                e.table("members", ChargeurModele::membre), e.objetsBruts("constraints"), e.textes("validations"), e.textes("workflows"));
    }

    private static Membre membre(String nom, Lecture m) {
        boolean estRelation = switch (m.texte("kind")) {
            case "attribute" -> false;
            case "relation" -> true;
            default -> throw m.erreur("kind", "« attribute » ou « relation » attendu");
        };
        TypeAttribut type = estRelation ? null : TypeAttribut.deCode(m.texte("type"));
        SorteRelation relation = estRelation ? SorteRelation.deCode(m.texte("relation")) : null;
        if (!estRelation && type == null) {
            throw m.erreur("type", "type d'attribut inconnu : " + m.texte("type"));
        }
        if (estRelation && relation == null) {
            throw m.erreur("relation", "sorte de relation inconnue : " + m.texte("relation"));
        }
        // Une valeur par défaut calculée s'écrit { "expr": … } ; toute autre valeur est une constante.
        Object defaut = m.valeur("default");
        boolean defautCalcule = defaut instanceof Map<?, ?> objet && objet.size() == 1 && objet.containsKey("expr");
        return new Membre(nom, type, relation, estRelation ? m.texte("target") : null, m.booleen("reference"),
                m.texteOuNull("label"), m.booleen("required"), m.booleen("readOnly"), m.booleen("unique"), m.texteOuNull("enum"),
                calcul(m.objetOuNull("computed")), defautCalcule ? null : defaut,
                defautCalcule ? Expression.de(((Map<?, ?>) defaut).get("expr")) : null,
                m.booleen("composition"), m.texteOuNull("inverse"), m.booleen("hidden"), m.booleen("state"), m.brut());
    }

    private static Calcul calcul(Lecture c) {
        if (c == null) {
            return null;
        }
        return c.booleen("toImplement")
                ? new Calcul(null, c.texte("element"), c.texteOuNull("description"))
                : new Calcul(expression(c, "expr"), null, c.texteOuNull("description"));
    }

    private static Expression expression(Lecture objet, String cle) {
        if (!objet.a(cle)) {
            throw objet.erreur(cle, "expression exigée");
        }
        return Expression.de(objet.valeur(cle));
    }

    private static Regle regle(String ref, Lecture r) {
        Regle.Sorte sorte = switch (r.texte("kind")) {
            case "platform" -> Regle.Sorte.PLATEFORME;
            case "expr" -> Regle.Sorte.EXPRESSION;
            case "call" -> Regle.Sorte.APPEL;
            case "toImplement" -> Regle.Sorte.A_IMPLEMENTER;
            default -> throw r.erreur("kind", "sorte de règle inconnue : " + r.texte("kind"));
        };
        return new Regle(ref, sorte, usage(r), r.texteOuNull("module"), r.texteOuNull("feature"), r.texteOuNull("entity"),
                r.texteOuNull("label"), r.texteOuNull("description"), r.texteOuNull("message"), r.objetBrut("params"),
                sorte == Regle.Sorte.EXPRESSION ? expression(r, "expr") : null,
                sorte == Regle.Sorte.APPEL ? r.texte("rule") : null, r.objetBrut("with"),
                sorte == Regle.Sorte.A_IMPLEMENTER ? r.texte("element") : null);
    }

    private static Usage usage(Lecture objet) {
        Usage usage = Usage.deCode(objet.texte("usage"));
        if (usage == null) {
            throw objet.erreur("usage", "usage inconnu : " + objet.texte("usage"));
        }
        return usage;
    }

    private static RoleModule roleDeModule(String ref, Lecture r) {
        return new RoleModule(ref, r.texte("module"), r.texte("name"), r.texteOuNull("label"), r.texteOuNull("description"),
                r.textes("features"), r.table("entities", (entite, d) -> droits(d)), parametresDuRole(r), condition(r.objetOuNull("for")),
                r.a("scope") ? portee(r) : null, r.a("documents") ? List.copyOf(r.textes("documents")) : List.of(),
                r.a("imports") ? List.copyOf(r.textes("imports")) : List.of(), "write".equals(r.valeur("replacements")));
    }

    /** Chemin de cloisonnement ({@code behaviors.dataScope} : tableau non vide de noms de relations). */
    private static List<String> cheminDeCloisonnement(Lecture comportements) {
        List<String> chemin = comportements.textes("dataScope");
        if (chemin.isEmpty() || chemin.stream().anyMatch(s -> s == null || s.isEmpty())) {
            throw comportements.erreur("dataScope", "chemin de relations non vide attendu");
        }
        return List.copyOf(chemin);
    }

    /** Portée d'un rôle ({@code scope}) : « structure », « descendants », « all » ou {@code { "level": "<code>" }}. */
    private static RoleModule.Portee portee(Lecture r) {
        Object brut = r.valeur("scope");
        if (brut instanceof String forme && List.of("structure", "descendants", "all").contains(forme)) {
            return new RoleModule.Portee(forme, null);
        }
        if (brut instanceof Map<?, ?> objet && objet.size() == 1 && objet.get("level") instanceof String niveau && !niveau.isEmpty()) {
            return new RoleModule.Portee("level", niveau);
        }
        throw r.erreur("scope", "portée inconnue : « structure », « descendants », « all » ou { \"level\": \"<code>\" } attendu");
    }

    /** Condition de rattachement d'un rôle ({@code for} : clé de la structure, descendants compris ou non), ou {@code null}. */
    private static RoleModule.Condition condition(Lecture pour) {
        return pour == null ? null : new RoleModule.Condition(pour.texte("structure"), pour.booleen("includeDescendants"));
    }

    /** Droits d'un rôle sur les paramètres applicatifs ({@code settings} : « module:nom » → « write »). */
    private static Map<String, String> parametresDuRole(Lecture r) {
        Map<String, Object> brut = r.objetBrut("settings");
        Map<String, String> droits = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : brut.entrySet()) {
            if (!"write".equals(e.getValue())) {
                throw r.erreur("settings", "droit « write » attendu sur le paramètre " + e.getKey());
            }
            droits.put(e.getKey(), "write");
        }
        return Collections.unmodifiableMap(droits);
    }

    private static Droits droits(Lecture d) {
        Map<String, NiveauAcces> attributs = new LinkedHashMap<>();
        Lecture niveaux = d.objet("attributes");
        for (String attribut : niveaux.brut().keySet()) {
            attributs.put(attribut, niveau(niveaux, attribut));
        }
        return new Droits(niveau(d, "access"), d.booleen("create"), d.booleen("update"), d.booleen("delete"),
                Collections.unmodifiableMap(attributs), filtreDeRole(d.objetOuNull("filter")), d.booleen("history"));
    }

    private static NiveauAcces niveau(Lecture objet, String cle) {
        NiveauAcces niveau = NiveauAcces.deCode(objet.texte(cle));
        if (niveau == null) {
            throw objet.erreur(cle, "« none », « read » ou « write » attendu");
        }
        return niveau;
    }

    private static FiltreDeRole filtreDeRole(Lecture f) {
        if (f == null) {
            return null;
        }
        if (f.a("expr")) {
            return new FiltreDeRole(Expression.de(f.valeur("expr")), null, null, null, Map.of());
        }
        if (f.booleen("toImplement")) {
            return new FiltreDeRole(null, f.texte("element"), f.texteOuNull("description"), null, Map.of());
        }
        return new FiltreDeRole(null, null, null, f.texte("rule"), f.objetBrut("with"));
    }

    private static PartieAImplementer partieAImplementer(Lecture p) {
        return new PartieAImplementer(p.texte("element"), p.texte("module"), p.texte("kind"), usage(p),
                p.texteOuNull("entity"), p.texteOuNull("event"), p.texteOuNull("description"), p.brut());
    }
}
