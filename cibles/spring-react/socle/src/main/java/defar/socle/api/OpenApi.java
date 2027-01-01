package defar.socle.api;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

/**
 * Document OpenAPI 3.1 de l'application ({@code GET /api/openapi.json}, docs/contrat-api.md) : le contrat
 * d'API décrit pour l'utilisateur courant, déduit de ce que lui sert {@code /api/meta/app} et des API
 * déclarées des fonctionnalités qui lui sont ouvertes. Portage de {@code src/execution/openapi.js} :
 * même entrée, même document.
 */
final class OpenApi {

    private OpenApi() {
    }

    // ---------------------------------------------------------------- petits constructeurs

    /** Table ordonnée, à partir de paires clé, valeur. */
    static Map<String, Object> o(Object... paires) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        for (int i = 0; i < paires.length; i += 2) {
            sortie.put((String) paires[i], paires[i + 1]);
        }
        return sortie;
    }

    private static Map<String, Object> ref(String nom) {
        return o("$ref", "#/components/schemas/" + nom);
    }

    private static Map<String, Object> parametre(String nom) {
        return o("$ref", "#/components/parameters/" + nom);
    }

    private static final Map<String, Object> PROBLEME = o("$ref", "#/components/responses/Probleme");
    private static final List<Object> LISTE = List.of(parametre("page"), parametre("size"), parametre("sort"), parametre("q"),
            parametre("filter"), parametre("fields"), parametre("screen"));
    private static final List<Object> PAGINATION = List.of(parametre("page"), parametre("size"));

    private static Map<String, Object> nul() {
        return o("type", "null");
    }

    private static Map<String, Object> nullable(Map<String, Object> schema) {
        if (!schema.containsKey("type")) {
            return o("anyOf", List.of(schema, nul()));
        }
        Map<String, Object> s = new LinkedHashMap<>(schema);
        s.put("type", List.of(schema.get("type"), "null"));
        if (s.get("enum") instanceof List<?> valeurs) {
            List<Object> avecNul = new ArrayList<>(valeurs);
            avecNul.add(null);
            s.put("enum", avecNul);
        }
        return s;
    }

    private static String nomDe(String ref) {
        return ref.replaceFirst(":", ".");
    }

    private static Map<String, Object> json(Object schema) {
        return o("application/json", o("schema", schema));
    }

    private static Map<String, Object> reponse(String description, Object schema) {
        return schema != null ? o("description", description, "content", json(schema)) : o("description", description);
    }

    private static Map<String, Object> reponses(Object code, Map<String, Object> reussite) {
        return o(String.valueOf(code), reussite, "default", PROBLEME);
    }

    private static Map<String, Object> operation(String id, String resume, String module, Consumer<Map<String, Object>> plus) {
        Map<String, Object> op = o("operationId", id, "summary", resume, "tags", List.of(module));
        plus.accept(op);
        return op;
    }

    private static Map<String, Object> page(Object items) {
        return o("type", "object",
                "required", List.of("items", "page", "size", "total"),
                "properties", o("items", o("type", "array", "items", items), "page", o("type", "integer"), "size", o("type", "integer"),
                        "total", o("type", "integer")));
    }

    private static Map<?, ?> table(Object valeur) {
        return valeur instanceof Map<?, ?> table ? table : Map.of();
    }

    private static String texte(Object valeur, String defaut) {
        return valeur instanceof String texte ? texte : defaut;
    }

    // ---------------------------------------------------------------- schémas

    private static Map<String, Object> schemaAttribut(Map<?, ?> meta, Map<?, ?> m, boolean ecriture) {
        Map<String, Object> s;
        switch (texte(m.get("type"), "")) {
            case "text", "phone" -> s = o("type", "string");
            case "email" -> s = o("type", "string", "format", "email");
            case "url" -> s = o("type", "string", "format", "uri");
            case "enum" -> {
                List<Object> codes = new ArrayList<>();
                if (table(table(meta.get("enums")).get(m.get("enum"))).get("values") instanceof List<?> valeurs) {
                    valeurs.forEach(v -> codes.add(table(v).get("code")));
                }
                s = o("type", "string", "enum", codes);
            }
            case "integer" -> s = o("type", "integer");
            case "decimal", "amount" -> s = o("type", "number");
            case "boolean" -> s = o("type", "boolean");
            case "date" -> s = o("type", "string", "format", "date");
            case "datetime" -> s = o("type", "string", "format", "date-time");
            case "time" -> s = o("type", "string", "pattern", "^\\d{2}:\\d{2}(:\\d{2})?$");
            case "file", "image" -> {
                // En écriture, un fichier déposé se désigne par son identifiant (ou { id }), comme un lien. Un spécimen de
                // signature (renderOnly) est servi sans identifiant : il n'est servi à personne (FichierRenduSeul).
                return nullable(ref(ecriture ? "LienEcrit" : m.get("renderOnly") != null ? "FichierRenduSeul" : "Fichier"));
            }
            default -> s = o();
        }
        if (m.get("maxLength") instanceof Number n) {
            s.put("maxLength", n);
        }
        if (m.get("pattern") instanceof String motif) {
            s.put("pattern", "^(?:" + motif + ")$");
        }
        if (m.get("min") instanceof Number n && !"string".equals(s.get("type"))) {
            s.put("minimum", n);
        }
        if (m.get("max") instanceof Number n && !"string".equals(s.get("type"))) {
            s.put("maximum", n);
        }
        return s.containsKey("type") ? nullable(s) : s;
    }

    /** Schéma d'un membre, ou {@code null} s'il ne figure pas dans l'enregistrement (oneToMany sans composition). */
    private static Map<String, Object> schemaMembre(Map<?, ?> meta, Map<?, ?> m, boolean ecriture) {
        Map<String, Object> s;
        if ("relation".equals(m.get("kind"))) {
            Map<String, Object> lien = ecriture ? ref("LienEcrit") : ref("Lien");
            String relation = texte(m.get("relation"), "");
            if (Boolean.TRUE.equals(m.get("composition"))) {
                s = o("type", "array", "items", ref(nomDe((String) m.get("target")) + (ecriture ? ".ecriture" : "")));
                if (ecriture && m.get("maxItems") instanceof Number maximum) {
                    s.put("maxItems", maximum);
                }
            } else if (relation.equals("manyToOne") || relation.equals("oneToOne")) {
                s = nullable(lien);
            } else if (relation.equals("manyToMany")) {
                s = o("type", "array", "items", lien);
            } else {
                return null;
            }
        } else {
            s = schemaAttribut(meta, m, ecriture);
        }
        Map<String, Object> plus = o("title", m.get("label"));
        if (m.get("description") instanceof String description) {
            plus.put("description", description);
        }
        if (!ecriture && "read".equals(m.get("access"))) {
            plus.put("readOnly", true);
        }
        Map<String, Object> sortie;
        if (s.containsKey("$ref")) {
            sortie = o("allOf", List.of(s));
        } else {
            sortie = new LinkedHashMap<>(s);
        }
        sortie.putAll(plus);
        return sortie;
    }

    private static void schemasEntite(Map<?, ?> meta, String ref, Map<?, ?> e, Map<String, Object> schemas) {
        boolean enfant = e.get("compositionOf") != null;
        Map<?, ?> comportements = table(e.get("behaviors"));
        Map<String, Object> lu = o("id", o("type", "string"), "_display", o("type", "string"));
        if (Boolean.TRUE.equals(comportements.get("optimisticLock"))) {
            lu.put("_version", o("type", "integer"));
        }
        if (Boolean.TRUE.equals(comportements.get("audit"))) {
            lu.put("_audit", ref("Audit"));
        }
        if (!enfant) {
            lu.put("_allowed", ref("Permissions"));
            lu.put("_approval", nullable(ref("Approbation")));
        }
        Map<String, Object> ecrit = o();
        if (enfant) {
            ecrit.put("id", o("type", "string"));
        }
        if (Boolean.TRUE.equals(comportements.get("optimisticLock")) && !enfant) {
            ecrit.put("_version", o("type", "integer"));
        }
        table(e.get("members")).forEach((nom, membre) -> {
            Map<?, ?> m = table(membre);
            Map<String, Object> s = schemaMembre(meta, m, false);
            if (s == null) {
                return;
            }
            lu.put((String) nom, s);
            if ("write".equals(m.get("access")) && !Boolean.TRUE.equals(m.get("computed"))) {
                ecrit.put((String) nom, schemaMembre(meta, m, true));
            }
        });
        Object titre = table(e.get("label")).get("singular") != null ? table(e.get("label")).get("singular") : e.get("name");
        Map<String, Object> lecture = o("type", "object", "title", titre);
        if (e.get("description") instanceof String description) {
            lecture.put("description", description);
        }
        lecture.put("required", List.of("id", "_display"));
        lecture.put("properties", lu);
        schemas.put(nomDe(ref), lecture);
        schemas.put(nomDe(ref) + ".ecriture", o("type", "object", "title", titre + " (écriture)", "properties", ecrit,
                "patternProperties", o("^_", o()), "additionalProperties", false));
    }

    // ---------------------------------------------------------------- chemins

    /**
     * Paramètres d'un agrégat sur une entité : les descriptions de group et measure énumèrent les membres
     * directs admis (vus par l'utilisateur ; la règle « lisible partout » s'applique en plus).
     */
    private static List<Object> parametresAgregat(Map<?, ?> e, boolean avecCircuit) {
        List<String> admisGroupe = new ArrayList<>();
        List<String> nombres = new ArrayList<>();
        List<String> temps = new ArrayList<>();
        for (Map.Entry<?, ?> entree : table(e.get("members")).entrySet()) {
            String nom = (String) entree.getKey();
            Map<?, ?> m = table(entree.getValue());
            if ("relation".equals(m.get("kind"))) {
                if ("manyToOne".equals(m.get("relation")) || "oneToOne".equals(m.get("relation"))) {
                    admisGroupe.add(nom);
                }
                continue;
            }
            Object type = m.get("type");
            if ("date".equals(type)) {
                admisGroupe.add(nom + " (day:, month:, year:)");
            } else if ("datetime".equals(type)) {
                admisGroupe.add("day:" + nom + ", month:" + nom + ", year:" + nom);
            } else if (List.of("enum", "boolean", "integer", "email").contains(type) || ("text".equals(type) && !Boolean.TRUE.equals(m.get("multiline")))) {
                admisGroupe.add(nom);
            }
            if (List.of("integer", "decimal", "amount").contains(type)) {
                nombres.add(nom);
            }
            if (List.of("date", "datetime", "time").contains(type)) {
                temps.add(nom);
            }
        }
        Map<String, Object> chaine = o("type", "string");
        List<Object> parametres = new ArrayList<>(List.of(
                o("name", "group", "in", "query", "schema", chaine, "description",
                        "Regroupements séparés par des virgules (0 à 2) : un chemin, ou day:, month:, year: devant une date. Membres directs admis : " + enumerer(admisGroupe) + "."),
                o("name", "measure", "in", "query", "required", true, "schema", chaine, "description",
                        "Mesures séparées par des virgules (1 à 8) : count, ou countDistinct:, sum:, avg:, min:, max: devant un chemin. Nombres (sum, avg, min, max) : "
                                + enumerer(nombres) + " ; dates et heures (min, max) : " + enumerer(temps) + ".")));
        if (avecCircuit) {
            parametres.add(o("name", "source", "in", "query", "schema", o("enum", List.of("steps")), "description",
                    "steps : compter les étapes décidées des circuits, avec leur délai, au lieu des enregistrements. group, measure et filter citent alors aussi step, circuit, outcome, round, openedAt, decidedAt et duration (heures)"));
        }
        parametres.addAll(List.of(
                parametre("filter"),
                o("name", "sort", "in", "query", "schema", chaine, "description",
                        "Colonnes de group ou de measure séparées par des virgules, - devant pour décroissant (défaut : les regroupements)"),
                o("name", "limit", "in", "query", "schema", o("type", "integer", "minimum", 1, "maximum", 500, "default", 500), "description",
                        "Nombre de groupes rendus, après le tri")));
        return parametres;
    }

    private static String enumerer(List<String> noms) {
        return noms.isEmpty() ? "aucun" : String.join(", ", noms);
    }

    private static void cheminsEntite(Map<?, ?> meta, String ref, Map<?, ?> e, Map<String, Object> chemins) {
        String module = (String) e.get("module");
        String base = "/api/data/" + module + "/" + e.get("name");
        Map<String, Object> lu = ref(nomDe(ref));
        Map<String, Object> corps = o("required", true, "content", json(ref(nomDe(ref) + ".ecriture")));
        String n = nomDe(ref);
        String libelle = texte(table(e.get("label")).get("plural"), (String) e.get("name"));
        Map<String, Object> id = parametre("id");
        boolean creer = Boolean.TRUE.equals(e.get("create"));
        boolean modifier = Boolean.TRUE.equals(e.get("update"));
        boolean supprimer = Boolean.TRUE.equals(e.get("delete"));

        // Création suivie d'une transition (docs/contrat-api.md, « Création suivie d'une transition »).
        Set<String> transitionsDeLEntite = new LinkedHashSet<>();
        if (meta.get("workflows") instanceof List<?> workflows) {
            for (Object workflow : workflows) {
                Map<?, ?> w = table(workflow);
                if (ref.equals(w.get("entity")) && w.get("transitions") instanceof List<?> transitions) {
                    transitions.forEach(t -> transitionsDeLEntite.add((String) table(t).get("id")));
                }
            }
        }
        List<Object> parametreTransition = transitionsDeLEntite.isEmpty() ? List.of()
                : List.of(o("name", "transition", "in", "query", "schema", o("type", "string", "enum", List.copyOf(transitionsDeLEntite)),
                        "description", "Transition déclenchée sur l'enregistrement créé, dans la même transaction (création seulement)"));
        Map<String, Object> liste = o("get", operation("lister." + n, "Liste : " + libelle, module, op -> {
            op.put("parameters", LISTE);
            op.put("responses", reponses(200, reponse("Liste paginée", page(lu))));
        }));
        if (creer) {
            liste.put("post", operation("creer." + n, "Création : " + libelle, module, op -> {
                if (!parametreTransition.isEmpty()) {
                    op.put("parameters", parametreTransition);
                }
                op.put("requestBody", corps);
                op.put("responses", parametreTransition.isEmpty() ? reponses(201, reponse("Enregistrement créé", lu))
                        : reponses(201, reponse("Enregistrement créé, ou { id } s'il n'est plus visible après la transition",
                                o("anyOf", List.of(lu, o("type", "object", "required", List.of("id"), "properties", o("id", o("type", "string"))))))));
            }));
        }
        chemins.put(base, liste);
        if (creer) {
            chemins.put(base + "/defaults", o("get", operation("defauts." + n, "Valeurs par défaut : " + libelle, module,
                    op -> op.put("responses", reponses(200, reponse("Valeurs par défaut (sans id) et permissions d'un enregistrement neuf",
                            o("type", "object", "required", List.of("_allowed"), "properties", o("_allowed", ref("PermissionsCreation")))))))));
        }
        if (creer || modifier) {
            chemins.put(base + "/validate", o("post", operation("valider." + n, "Validation sans enregistrement : " + libelle, module, op -> {
                if (creer && !parametreTransition.isEmpty()) {
                    op.put("parameters", parametreTransition);
                }
                op.put("requestBody", corps);
                op.put("responses", reponses(200, reponse("Erreurs de validation", ref("Erreurs"))));
            })));
        }
        chemins.put(base + "/aggregate", o("get", operation("agreger." + n, "Agrégat : " + libelle, module, op -> {
            op.put("parameters", parametresAgregat(e, meta.get("workflows") instanceof List<?> tous && tous.stream().map(w -> table(w)).anyMatch(w -> ref.equals(w.get("entity"))
                    && w.get("transitions") instanceof List<?> ts && ts.stream().anyMatch(t -> table(t).get("approval") != null))));
            op.put("responses", reponses(200, reponse("Groupes et mesures", ref("Agregat"))));
        })));
        Map<String, Object> un = o("parameters", List.of(id), "get", operation("lire." + n, "Lecture : " + libelle, module,
                op -> op.put("responses", reponses(200, reponse("Enregistrement", lu)))));
        if (modifier) {
            un.put("patch", operation("modifier." + n, "Modification : " + libelle, module, op -> {
                op.put("requestBody", corps);
                op.put("responses", reponses(200, reponse("Enregistrement modifié", lu)));
            }));
        }
        if (supprimer) {
            un.put("delete", operation("supprimer." + n, "Suppression : " + libelle, module, op -> op.put("responses", reponses(204, reponse("Supprimé", null)))));
        }
        chemins.put(base + "/{id}", un);

        table(e.get("members")).forEach((nom, membre) -> {
            Map<?, ?> m = table(membre);
            String relation = texte(m.get("relation"), "");
            if (!"relation".equals(m.get("kind")) || Boolean.TRUE.equals(m.get("composition")) || !(relation.equals("oneToMany") || relation.equals("manyToMany"))) {
                return;
            }
            Object cible = table(meta.get("entities")).containsKey(m.get("target")) ? ref(nomDe((String) m.get("target"))) : o("type", "object");
            chemins.put(base + "/{id}/" + nom, o("parameters", List.of(id),
                    "get", operation("lies." + n + "." + nom, m.get("label") + " (enregistrements liés)", module, op -> {
                        op.put("parameters", LISTE);
                        op.put("responses", reponses(200, reponse("Liste paginée", page(cible))));
                    })));
        });

        // Historique d'un enregistrement d'une entité qui a un cycle de vie (docs/contrat-api.md, « Historique »).
        if (meta.get("workflows") instanceof List<?> tous && tous.stream().anyMatch(w -> ref.equals(table(w).get("entity")))) {
            chemins.put(base + "/{id}/_history", o("parameters", List.of(id),
                    "get", operation("historique." + n, "Historique : " + libelle, module, op -> {
                        op.put("parameters", List.of(parametre("page"), parametre("tailleHistorique"), parametre("ordreHistorique"), parametre("sortesHistorique")));
                        op.put("responses", reponses(200, reponse("Entrées du journal, dans l'ordre demandé (la plus ancienne d'abord par défaut)",
                                page(ref("EntreeHistorique")))));
                    })));
        }

        // Journal des modifications (docs/contrat-api.md, « Journal des modifications ») : décrit à qui le lit.
        if (Boolean.TRUE.equals(e.get("changes"))) {
            Map<String, Object> entrees = page(ref("EntreeModification"));
            chemins.put(base + "/{id}/_changes", o("parameters", List.of(id),
                    "get", operation("modifications." + n, "Modifications : " + libelle, module, op -> {
                        op.put("parameters", List.of(parametre("page"), parametre("tailleHistorique"), parametre("ordreHistorique"),
                                sortesDeModifications(false, "Sortes retenues, séparées par des virgules : created, updated, deleted")));
                        op.put("responses", reponses(200, reponse("Entrées du journal de l'enregistrement et de ceux qu'il contient", entrees)));
                    })));
            chemins.put(base + "/_changes", o(
                    "get", operation("suppressions." + n, "Suppressions et exports : " + libelle, module, op -> {
                        op.put("parameters", List.of(parametre("page"), parametre("tailleHistorique"), parametre("ordreHistorique"),
                                sortesDeModifications(true, "deleted, exported, ou les deux séparées par une virgule")));
                        op.put("responses", reponses(200, reponse("Entrées du journal de l'entité", entrees)));
                    })));
        }

        // Documents à la demande de l'entité (docs/contrat-api.md, « Documents ») : le PDF, ou ses valeurs canoniques.
        if (e.get("documents") instanceof List<?> documents) {
            for (Object document : documents) {
                Map<?, ?> d = table(document);
                chemins.put(base + "/{id}/_documents/" + d.get("name"), o("parameters", List.of(id),
                        "get", operation("document." + n + "." + d.get("name"), "Document à la demande : " + d.get("label"), module, op -> {
                            op.put("parameters", List.of(o("name", "format", "in", "query", "required", false, "schema", o("type", "string", "enum", List.of("values")),
                                    "description", "values : les valeurs canoniques au lieu du PDF")));
                            Map<String, Object> contenu = o("application/pdf", o("schema", o("type", "string", "format", "binary")));
                            contenu.putAll(json(ref("ValeursDeDocument")));
                            op.put("responses", o("200", o("description", "Le PDF marqué « Document non définitif », ou ses valeurs canoniques", "content", contenu),
                                    "default", PROBLEME));
                        })));
            }
        }

        if (meta.get("workflows") instanceof List<?> workflows) {
            for (Object workflow : workflows) {
                Map<?, ?> w = table(workflow);
                if (!ref.equals(w.get("entity")) || !(w.get("transitions") instanceof List<?> transitions)) {
                    continue;
                }
                for (Object transition : transitions) {
                    Map<?, ?> t = table(transition);
                    String tid = (String) t.get("id");
                    String tLibelle = texte(t.get("label"), tid);
                    Map<String, Object> corpsTransition = o("content", json(ref("CorpsTransition")));
                    Map<String, Object> seulementId = o("type", "object", "required", List.of("id"), "properties", o("id", o("type", "string")));
                    chemins.put(base + "/{id}/transitions/" + tid, o("parameters", List.of(id),
                            "post", operation("transition." + n + "." + tid, "Transition : " + tLibelle, module, op -> {
                                op.put("requestBody", corpsTransition);
                                op.put("responses", reponses(200, reponse("L'enregistrement, ou { id } s'il n'est plus visible", o("anyOf", List.of(lu, seulementId)))));
                            })));
                    chemins.put(base + "/{id}/transitions/" + tid + "/validate", o("parameters", List.of(id),
                            "post", operation("validerTransition." + n + "." + tid, "Validation à blanc : " + tLibelle, module, op -> {
                                op.put("requestBody", corpsTransition);
                                op.put("responses", reponses(200, reponse("Erreurs de validation", ref("Erreurs"))));
                            })));
                }
            }
        }
    }

    /** Validation d'une étape de chaque assistant servi à l'utilisateur (docs/contrat-api.md, « Validation d'une étape »). */
    private static void cheminsAssistants(Map<?, ?> meta, Map<String, Object> chemins) {
        table(meta.get("screens")).forEach((refEcran, ecran) -> {
            Map<?, ?> s = table(ecran);
            if (!"wizard".equals(s.get("template")) || !(s.get("entity") instanceof String entite) || !table(meta.get("entities")).containsKey(entite)) {
                return;
            }
            int[] etapes = {0};
            compterEtapes(s.get("content"), etapes);
            String ref = (String) refEcran;
            String module = ref.substring(0, ref.indexOf(':'));
            String id = ref.substring(ref.indexOf(':') + 1);
            chemins.put("/api/screens/" + module + "/" + id + "/validate", o("post", operation("validerEtape." + nomDe(ref),
                    "Validation d'une étape : " + texte(s.get("title"), id), module, op -> {
                        op.put("parameters", List.of(o("name", "step", "in", "query", "required", true,
                                "schema", o("type", "integer", "minimum", 1, "maximum", etapes[0]),
                                "description", "Numéro de l'étape, à partir de 1 (étapes masquées comprises)")));
                        op.put("requestBody", o("required", true, "content", json(ref(nomDe(entite) + ".ecriture"))));
                        op.put("responses", reponses(200, reponse("Erreurs jugeables à cette étape, chacune avec son étape", ref("ErreursEtape"))));
                    })));
        });
    }

    /** Schémas des paramètres applicatifs : un paramètre tel que le sert l'API, un changement de son journal. */
    private static void composantsParametres(Map<String, Object> schemas) {
        schemas.put("Parametre", o("type", "object",
                "required", List.of("id", "module", "name", "label", "type", "default", "value", "isDefault", "editable", "_version"),
                "properties", o("id", o("type", "string", "description", "module:nom"), "module", o("type", "string"), "name", o("type", "string"),
                        "label", o("type", "string"), "description", o("type", "string"),
                        "type", o("enum", List.of("integer", "decimal", "amount", "boolean", "date", "enum")), "default", o(), "min", o(), "max", o(),
                        "enum", o("type", "string"), "unit", o("type", "string"),
                        "value", o(), "isDefault", o("type", "boolean"), "editable", o("type", "boolean"), "_version", o("type", "integer", "minimum", 0))));
        schemas.put("ChangementDeParametre", o("type", "object",
                "required", List.of("at", "by", "before", "after", "reset"),
                "properties", o("at", o("type", "string", "format", "date-time"), "by", ref("Utilisateur"), "before", o(), "after", o(),
                        "reset", o("type", "boolean"))));
    }

    /**
     * Valeurs canoniques d'un document ({@code defar-document-valeurs/1}) et réponse de la vérification d'un code ;
     * {@code _allowed.documents}, décrit seulement ici (un modèle sans document garde le schéma Permissions qu'il avait).
     */
    @SuppressWarnings("unchecked")
    private static void composantsDocuments(Map<String, Object> schemas) {
        Map<String, Object> chaine = o("type", "string");
        Map<String, Object> instant = o("type", "string", "format", "date-time");
        schemas.put("ValeursDeDocument", o("type", "object",
                "required", List.of("format", "document", "template", "record", "definitive", "producedAt", "fields"),
                "properties", o("format", o("const", "defar-document-valeurs/1"), "document", chaine,
                        "template", o("type", "string", "description", "Empreinte sha256 du gabarit"), "record", chaine,
                        "definitive", o("type", "boolean"), "producedAt", instant, "fields", o("type", "object", "additionalProperties", true))));
        schemas.put("VerificationDeDocument", o("type", "object",
                "required", List.of("document", "label", "producedAt", "sha256"),
                "properties", o("document", chaine, "label", o("type", "string", "description", "Libellé du document"), "producedAt", instant,
                        "sha256", chaine, "record", o("type", "object", "required", List.of("id", "label"), "properties", o("id", chaine, "label", chaine),
                                "description", "Présent si l'utilisateur lit l'enregistrement"))));
        Map<String, Object> permissions = new LinkedHashMap<>((Map<String, Object>) schemas.get("Permissions"));
        Map<String, Object> proprietes = new LinkedHashMap<>((Map<String, Object>) permissions.get("properties"));
        proprietes.put("documents", o("type", "array", "items", chaine, "description",
                "Documents que l'utilisateur peut obtenir à la demande sur cet enregistrement (noms courts) ; seulement sur une entité qui a des documents."));
        permissions.put("properties", proprietes);
        schemas.put("Permissions", permissions);
    }

    /** Vérification d'un document figé par son code (docs/contrat-api.md, « Documents »). */
    private static void cheminsDocuments(Map<String, Object> chemins) {
        chemins.put("/api/documents/verification/{code}", o(
                "parameters", List.of(o("name", "code", "in", "path", "required", true, "schema", o("type", "string"),
                        "description", "Code de vérification (douze caractères, groupés par quatre)")),
                "get", operation("verifierDocument", "Vérifie un document produit par son code (ouvert à tout utilisateur connecté)", "application",
                        op -> op.put("responses", reponses(200, reponse("Le document, et son enregistrement si vous le lisez", ref("VerificationDeDocument")))))));
    }

    /** Logo et police du système de design (docs/contrat-api.md, « Métadonnées ») : route anonyme, décrite si le modèle en cite. */
    private static void cheminsRessourcesDuTheme(Map<String, Object> chemins) {
        chemins.put("/api/meta/assets/{resource}", o(
                "parameters", List.of(o("name", "resource", "in", "path", "required", true, "schema", o("type", "string", "pattern", "^[0-9a-f]{64}$"),
                        "description", "Empreinte SHA-256 de la ressource, citée par designSystem.logo ou designSystem.font")),
                "get", operation("ressourceDuTheme", "Logo ou police du système de design (anonyme, immuable)", "application", op -> {
                    op.put("security", List.of());
                    // Types qu'admettent le logo et la police, dans l'ordre de la référence (openapi.js).
                    Map<String, Object> contenu = new LinkedHashMap<>();
                    for (String type : List.of("image/png", "image/jpeg", "font/ttf", "font/otf")) {
                        contenu.put(type, o("schema", o("type", "string", "format", "binary")));
                    }
                    op.put("responses", reponses(200, o("description", "Les octets de la ressource, avec son type", "content", contenu)));
                })));
    }

    // ---------------------------------------------------------------- reprise de données

    private static Map<String, Object> personne() {
        return o("type", "object", "required", List.of("login", "label"),
                "properties", o("login", o("type", List.of("string", "null")), "label", o("type", "string")));
    }

    private static Map<String, Object> remarquesDeLigne() {
        return o("type", "array", "items", o("type", "object", "required", List.of("path", "code", "message"),
                "properties", o("column", o("type", "string"), "path", o("type", "string"), "code", o("type", "string"), "message", o("type", "string"))));
    }

    /**
     * Schémas de la reprise de données, ajoutés seulement pour un utilisateur à qui une reprise est permise : les mêmes
     * que ceux du moteur de référence ({@code COMPOSANTS_REPRISE} de {@code src/execution/openapi.js}).
     */
    private static void composantsReprise(Map<String, Object> schemas) {
        schemas.put("Reprise", o("type", "object", "required", List.of("id", "label", "entity", "source", "after", "lastApplied"),
                "properties", o("id", o("type", "string", "description", "module:nom"), "label", o("type", "string"), "description", o("type", "string"),
                        "entity", o("type", "string"),
                        "source", o("type", "object", "description", "Format (csv), encodage, séparateur, ligne d'en-tête"),
                        "columns", o("type", "array", "description", "Colonnes que le fichier doit porter, avec le membre rempli et la conversion déclarée",
                                "items", o("type", "object", "required", List.of("header", "member", "label", "type", "required"),
                                        "properties", o("header", o("type", "string"), "member", o("type", "string"), "label", o("type", "string"),
                                                "type", o("type", "string"), "required", o("type", "boolean"), "dateFormat", o("type", "string"),
                                                "decimal", o("type", "string"), "thousands", o("type", "string"),
                                                "true", o("type", "array", "items", o("type", "string")), "false", o("type", "array", "items", o("type", "string")),
                                                "values", o("type", "object", "additionalProperties", o("type", "string")), "split", o("type", "string")))),
                        "exemptions", o("type", "array", "items", ref("ExemptionDeReprise")),
                        "after", o("type", "array", "items", o("type", "string"), "description", "Reprises à appliquer avant (indication)"),
                        "lastApplied", o("type", List.of("object", "null"), "properties", o("at", o("type", "string"), "run", o("type", "string"),
                                "counts", o("type", "object"))))));
        schemas.put("ExemptionDeReprise", o("type", "object", "required", List.of("kind"),
                "properties", o("kind", o("enum", List.of("notInPast", "rule")), "member", o("type", "string"), "rule", o("type", "string"),
                        "label", o("type", "string"))));
        schemas.put("LigneDeLot", o("type", "object", "required", List.of("line", "outcome"),
                "properties", o("line", o("type", "integer"), "outcome", o("enum", List.of("created", "updated", "unchanged", "rejected")),
                        "record", o("type", "string"), "closedCorrection", o("type", "boolean"), "errors", remarquesDeLigne(), "warnings", remarquesDeLigne())));
        schemas.put("LotDeReprise", o("type", "object", "required", List.of("id", "import", "label", "status", "by", "checkedAt", "file", "plan", "counts"),
                "properties", o("id", o("type", "string"), "import", o("type", "string"), "label", o("type", "string"), "entity", o("type", "string"),
                        "status", o("enum", List.of("checked", "applied", "rejected")), "by", personne(),
                        "checkedAt", o("type", "string"), "appliedAt", o("type", List.of("string", "null")), "rejectedAt", o("type", "string"),
                        "windowUntil", o("type", List.of("string", "null")),
                        "file", o("type", "object", "properties", o("sha256", o("type", "string"), "size", o("type", "integer"), "lines", o("type", "integer"))),
                        "model", o("type", "string"), "declaration", o("type", "string"), "plan", o("type", "object", "properties", o("sha256", o("type", "string"))),
                        "counts", o("type", "object", "properties", o("created", o("type", "integer"), "updated", o("type", "integer"), "unchanged", o("type", "integer"),
                                "rejected", o("type", "integer"), "warnings", o("type", "integer"))),
                        "ignoredColumns", o("type", "array", "items", o("type", "string")), "exemptions", o("type", "array", "items", ref("ExemptionDeReprise")),
                        "columns", o("type", "object", "description",
                                "Par en-tête : lignes qui portent au moins une erreur (errors) ou un avertissement (warnings) sur la colonne",
                                "additionalProperties", o("type", "object", "properties", o("errors", o("type", "integer"), "warnings", o("type", "integer")))),
                        "items", o("type", "array", "items", ref("LigneDeLot")), "page", o("type", "integer"), "size", o("type", "integer"),
                        "total", o("type", "integer"))));
    }

    /** Marque d'un enregistrement écrit par une reprise (membre _import de la lecture d'une entité visée). */
    private static Map<String, Object> marqueDeReprise() {
        return o("type", "object",
                "description", "Dernier lot de reprise qui a écrit cet enregistrement ; servi sur la fiche seulement, jamais dans les listes.",
                "required", List.of("import", "label", "run", "outcome", "at", "by"),
                "properties", o("import", o("type", "string"), "label", o("type", "string"), "run", o("type", "string"),
                        "outcome", o("enum", List.of("created", "updated", "corrected")), "at", o("type", "string"), "by", personne()));
    }

    private static Map<String, Object> fichierDeReprise(boolean plan) {
        Map<String, Object> proprietes = o("file", o("type", "string", "format", "binary"));
        if (plan) {
            proprietes.put("plan", o("type", "string", "description", "Empreinte du plan confirmé (plan.sha256 du lot contrôlé)"));
        }
        return o("required", true, "content", o("multipart/form-data", o("schema", o("type", "object",
                "required", plan ? List.of("file", "plan") : List.of("file"), "properties", proprietes))));
    }

    /** Reprise de données (docs/contrat-api.md, « Reprise de données ») : les chemins de {@code cheminsReprise} de la référence. */
    private static void cheminsReprises(Map<String, Object> chemins) {
        List<Object> chemin = List.of(o("name", "module", "in", "path", "required", true, "schema", o("type", "string")),
                o("name", "name", "in", "path", "required", true, "schema", o("type", "string")));
        List<Object> cheminDuLot = new ArrayList<>(chemin);
        cheminDuLot.add(o("name", "run", "in", "path", "required", true, "schema", o("type", "string")));
        chemins.put("/api/imports", o("get", operation("reprises", "Reprises de données que l'utilisateur peut lancer, et la fenêtre", "application",
                op -> op.put("responses", reponses(200, reponse("Fenêtre et reprises", o("type", "object", "required", List.of("window", "items"),
                        "properties", o("window", o("type", "object", "properties", o("open", o("type", "boolean"), "until", o("type", List.of("string", "null")),
                                "reason", o("type", List.of("string", "null"), "description", "Motif donné par l'exploitant à l'ouverture"))),
                                "items", o("type", "array", "items", ref("Reprise"))))))))));
        chemins.put("/api/imports/{module}/{name}/check", o("parameters", chemin,
                "post", operation("controlerReprise", "Contrôle à blanc d'un fichier : rien n'est écrit", "application", op -> {
                    op.put("requestBody", fichierDeReprise(false));
                    op.put("responses", reponses(201, reponse("Lot contrôlé", ref("LotDeReprise"))));
                })));
        chemins.put("/api/imports/{module}/{name}/runs", o("parameters", chemin,
                "get", operation("lotsDeReprise", "Journal des lots, le plus récent d'abord", "application", op -> {
                    op.put("parameters", PAGINATION);
                    op.put("responses", reponses(200, reponse("Lots", page(ref("LotDeReprise")))));
                })));
        List<Object> parametresDuLot = new ArrayList<>(PAGINATION);
        parametresDuLot.add(o("name", "outcome", "in", "query", "schema", o("enum", List.of("rejected", "warnings", "created", "updated", "unchanged", "all"))));
        parametresDuLot.add(o("name", "column", "in", "query",
                "description", "Seulement les lignes qui portent une erreur ou un avertissement sur cette colonne (son en-tête)", "schema", o("type", "string")));
        chemins.put("/api/imports/{module}/{name}/runs/{run}", o("parameters", cheminDuLot,
                "get", operation("lotDeReprise", "Un lot et son compte rendu", "application", op -> {
                    op.put("parameters", parametresDuLot);
                    op.put("responses", reponses(200, reponse("Lot", ref("LotDeReprise"))));
                })));
        chemins.put("/api/imports/{module}/{name}/runs/{run}/apply", o("parameters", cheminDuLot,
                "post", operation("appliquerReprise", "Application tout ou rien du lot contrôlé, sur le même fichier et le plan confirmé", "application", op -> {
                    op.put("requestBody", fichierDeReprise(true));
                    op.put("responses", reponses(200, reponse("Lot appliqué", ref("LotDeReprise"))));
                })));
        chemins.put("/api/imports/{module}/{name}/runs/{run}/report", o("parameters", cheminDuLot,
                "get", operation("compteRenduDeReprise", "Compte rendu du lot en CSV, sans valeur du fichier", "application",
                        op -> op.put("responses", o("200", o("description", "CSV", "content", o("text/csv", o("schema", o("type", "string")))),
                                "default", PROBLEME)))));
    }

    /** Paramètres applicatifs (docs/contrat-api.md, « Paramètres applicatifs ») : lecture, modification, retour au défaut, journal. */
    private static void cheminsParametres(Map<String, Object> chemins) {
        List<Object> chemin = List.of(o("name", "module", "in", "path", "required", true, "schema", o("type", "string")),
                o("name", "name", "in", "path", "required", true, "schema", o("type", "string")));
        chemins.put("/api/settings", o("get", operation("parametres", "Paramètres applicatifs : définition, valeur courante, droit de modification", "application",
                op -> op.put("responses", reponses(200, reponse("Paramètres applicatifs",
                        o("type", "object", "required", List.of("items"), "properties", o("items", o("type", "array", "items", ref("Parametre"))))))))));
        chemins.put("/api/settings/{module}/{name}", o(
                "parameters", chemin,
                "put", operation("modifierParametre", "Modifie la valeur d'un paramètre", "application", op -> {
                    op.put("requestBody", o("required", true, "content", json(o("type", "object", "required", List.of("value"),
                            "properties", o("value", o(), "_version", o("type", "integer", "minimum", 0))))));
                    op.put("responses", reponses(200, reponse("Paramètre modifié", ref("Parametre"))));
                }),
                "delete", operation("revenirAuDefaut", "Ramène un paramètre à sa valeur par défaut", "application", op -> {
                    op.put("requestBody", o("content", json(o("type", "object", "properties", o("_version", o("type", "integer", "minimum", 0))))));
                    op.put("responses", reponses(200, reponse("Paramètre revenu au défaut", ref("Parametre"))));
                })));
        chemins.put("/api/settings/{module}/{name}/history", o(
                "parameters", chemin,
                "get", operation("journalDuParametre", "Journal des changements d'un paramètre (droit de modification requis)", "application", op -> {
                    op.put("parameters", PAGINATION);
                    op.put("responses", reponses(200, reponse("Changements, le plus récent d'abord", page(ref("ChangementDeParametre")))));
                })));
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> proprietesDe(Object schema) {
        return (Map<String, Object>) ((Map<String, Object>) schema).get("properties");
    }

    /** Remplacement d'un approbateur absent (docs/contrat-api.md, « Remplacements ») : schémas propres et champs ajoutés. */
    private static void composantsRemplacements(Map<String, Object> s) {
        Map<String, Object> chaine = o("type", "string");
        Map<String, Object> instant = o("type", "string", "format", "date-time");
        Map<String, Object> date = o("type", "string", "format", "date");
        Map<String, Object> etape = proprietesDe(table(proprietesDe(s.get("Approbation")).get("steps")).get("items"));
        etape.put("onBehalfOf", ref("Utilisateur"));
        etape.put("approvers", o("type", "array", "items", o("type", "object", "required", List.of("login", "label"),
                "properties", o("login", chaine, "label", chaine, "replacedBy", o("type", "array", "items", ref("Utilisateur"))))));
        proprietesDe(s.get("EntreeHistorique")).put("onBehalfOf", ref("Utilisateur"));
        proprietesDe(s.get("Tache")).put("onBehalfOf", ref("Utilisateur"));
        s.put("Remplacement", o("type", "object",
                "required", List.of("id", "absent", "replacement", "from", "to", "modules", "status", "replacementAbsent", "createdBy", "createdAt", "canStop"),
                "properties", o(
                        "id", chaine, "absent", ref("Utilisateur"), "replacement", ref("Utilisateur"), "from", date, "to", date,
                        "modules", o("type", List.of("array", "null"), "items", chaine, "description", "Modules concernés ; null : tous"),
                        "status", o("enum", List.of("upcoming", "active", "ended", "stopped")),
                        "replacementAbsent", o("type", "boolean", "description", "Le remplaçant est lui-même remplacé sur une partie de la période"),
                        "createdBy", ref("Utilisateur"), "createdAt", instant, "stoppedBy", ref("Utilisateur"), "stoppedAt", instant,
                        "canStop", o("type", "boolean"))));
        s.put("NouveauRemplacement", o("type", "object",
                "required", List.of("replacement", "from", "to"),
                "properties", o(
                        "absent", o("type", "string", "description", "Personne absente ; réservé à qui gère les remplacements, sinon soi-même"),
                        "replacement", chaine, "from", date, "to", date, "modules", o("type", "array", "items", chaine, "minItems", 1)),
                "additionalProperties", false));
    }

    private static Map<String, Object> sortesDeModifications(boolean obligatoire, String description) {
        Map<String, Object> parametre = o("name", "kind", "in", "query");
        if (obligatoire) {
            parametre.put("required", true);
        }
        parametre.put("schema", o("type", "string"));
        parametre.put("description", description);
        return parametre;
    }

    private static void cheminsRemplacements(Map<String, Object> chemins) {
        List<Object> parametresDeListe = new ArrayList<>(List.of(parametreTexte("scope", "managed : ceux qui touchent les modules dont il gère les remplacements",
                List.of("managed"))));
        parametresDeListe.addAll(PAGINATION);
        chemins.put("/api/replacements", o(
                "get", operation("remplacements", "Remplacements donnés et reçus par l'utilisateur", "remplacements", op -> {
                    op.put("parameters", parametresDeListe);
                    op.put("responses", reponses(200, reponse("Remplacements, le début le plus récent d'abord", page(ref("Remplacement")))));
                }),
                "post", operation("declarerRemplacement", "Nomme un remplaçant pour une période", "remplacements", op -> {
                    op.put("requestBody", o("required", true, "content", json(ref("NouveauRemplacement"))));
                    op.put("responses", reponses(201, reponse("Remplacement déclaré", ref("Remplacement"))));
                })));
        chemins.put("/api/replacements/candidates", o(
                "get", operation("candidatsAuRemplacement", "Personnes de l'annuaire qu'un circuit admettrait comme remplaçant", "remplacements", op -> {
                    op.put("parameters", List.of(
                            parametreTexte("q", "Nom ou identifiant cherché, deux lettres au moins", null),
                            parametreTexte("modules", "Modules visés, séparés par des virgules ; tous par défaut", null),
                            parametreTexte("role", "replacement (par défaut), ou absent : la personne à remplacer, réservé à qui gère les remplacements",
                                    List.of("replacement", "absent"))));
                    op.put("responses", reponses(200, reponse("Personnes trouvées, vingt au plus", o("type", "object", "required", List.of("items"),
                            "properties", o("items", o("type", "array", "items", ref("Utilisateur")))))));
                })));
        chemins.put("/api/replacements/{id}/stop", o(
                "parameters", List.of(o("name", "id", "in", "path", "required", true, "schema", o("type", "string"))),
                "post", operation("arreterRemplacement", "Met fin à un remplacement en cours ou à venir", "remplacements",
                        op -> op.put("responses", reponses(200, reponse("Remplacement arrêté", ref("Remplacement")))))));
    }

    private static Map<String, Object> parametreTexte(String nom, String description, List<String> valeurs) {
        Map<String, Object> schema = o("type", "string");
        if (valeurs != null) {
            schema.put("enum", valeurs);
        }
        return o("name", nom, "in", "query", "schema", schema, "description", description);
    }

    /** Nombre d'étapes du composant {@code wizard} (le dernier rencontré, en suivant les {@code content}). */
    private static void compterEtapes(Object noeud, int[] etapes) {
        if (noeud instanceof List<?> liste) {
            liste.forEach(n -> compterEtapes(n, etapes));
            return;
        }
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return;
        }
        Map.Entry<?, ?> composant = objet.entrySet().iterator().next();
        if (!(composant.getValue() instanceof Map<?, ?> corps)) {
            compterEtapes(composant.getValue(), etapes);
            return;
        }
        if ("wizard".equals(composant.getKey())) {
            Object enfants = corps.get("content");
            etapes[0] = (int) (enfants instanceof List<?> liste ? liste : enfants == null ? List.of() : List.of(enfants)).stream()
                    .filter(x -> x instanceof Map<?, ?> m && !m.isEmpty() && "step".equals(m.keySet().iterator().next())).count();
            return;
        }
        compterEtapes(corps.get("content"), etapes);
    }

    private static void cheminsApis(Map<?, ?> meta, List<Map<String, Object>> apis, Map<String, Object> chemins) {
        Map<?, ?> entites = table(meta.get("entities"));
        for (Map<String, Object> def : apis) {
            String[] parties = ((String) def.get("id")).split(":", 2);
            String module = parties[0];
            String nom = parties[1];
            String version = def.get("version") == null ? "1" : defar.socle.moteur.Moteur.texte(def.get("version"));
            String base = "external".equals(def.get("visibility")) ? "/api/external/v" + version + "/" + module + "/" + nom : "/api/services/" + module + "/" + nom;
            boolean connue = def.get("entity") != null && entites.containsKey(def.get("entity"));
            Object lu = connue ? ref(nomDe((String) def.get("entity"))) : o("type", "object");
            Object ecrit = connue ? ref(nomDe((String) def.get("entity")) + ".ecriture") : o("type", "object");
            String operationApi = texte(def.get("operation"), "");
            String methode = switch (operationApi) {
                case "list", "read" -> "get";
                case "create", "transition", "custom" -> "post";
                case "update" -> "patch";
                case "delete" -> "delete";
                default -> null;
            };
            if (methode == null) {
                continue;
            }
            boolean surEnregistrement = List.of("read", "update", "delete", "transition").contains(operationApi);
            Object[] reussite = switch (operationApi) {
                case "list" -> new Object[] {200, reponse("Liste paginée", page(lu))};
                case "read" -> new Object[] {200, reponse("Enregistrement", lu)};
                case "create" -> new Object[] {201, reponse("Enregistrement créé", lu)};
                case "update" -> new Object[] {200, reponse("Enregistrement modifié", lu)};
                case "delete" -> new Object[] {204, reponse("Supprimé", null)};
                case "transition" -> new Object[] {200, reponse("Enregistrement", lu)};
                default -> new Object[] {200, reponse("Résultat", o())};
            };
            Map<String, Object> op = operation("api." + nomDe((String) def.get("id")), texte(def.get("label"), (String) def.get("id")), module, plus -> {
                switch (operationApi) {
                    case "list" -> plus.put("parameters", LISTE);
                    case "create", "update" -> plus.put("requestBody", o("required", true, "content", json(ecrit)));
                    case "transition" -> plus.put("requestBody", o("content", json(ref("CorpsTransition"))));
                    case "custom" -> plus.put("requestBody", o("content", json(o("type", "object"))));
                    default -> { }
                }
                @SuppressWarnings("unchecked")
                Map<String, Object> succes = (Map<String, Object>) reussite[1];
                plus.put("responses", reponses(reussite[0], succes));
            });
            if (def.get("description") instanceof String description) {
                op.put("description", description);
            }
            if (def.get("fields") instanceof List<?> champs) {
                // Seulement les attributs que l'utilisateur voit (rien de plus que /api/meta/app).
                Map<?, ?> membres = table(table(entites.get(def.get("entity"))).get("members"));
                op.put("x-defar-fields", champs.stream().filter(membres::containsKey).toList());
            }
            if (surEnregistrement) {
                chemins.put(base + "/{recordId}", o("parameters", List.of(parametre("recordId")), methode, op));
            } else {
                chemins.put(base, o(methode, op));
            }
        }
    }

    // ---------------------------------------------------------------- objets communs

    private static Map<String, Object> composants() {
        Map<String, Object> s = new LinkedHashMap<>();
        Map<String, Object> chaine = o("type", "string");
        s.put("Probleme", o("type", "object",
                "required", List.of("type", "title", "status", "code"),
                "properties", o("type", chaine, "title", chaine, "status", o("type", "integer"), "code", chaine, "detail", chaine,
                        "errors", o("type", "array", "items", ref("Erreur")))));
        s.put("Erreur", o("type", "object",
                "required", List.of("path", "code", "message"),
                "properties", o("path", chaine, "code", chaine, "message", chaine, "rule", chaine)));
        s.put("Erreurs", o("type", "object", "required", List.of("errors"), "properties", o("errors", o("type", "array", "items", ref("Erreur")))));
        s.put("Lien", o("type", "object", "required", List.of("id", "_display"), "properties", o("id", chaine, "_display", chaine)));
        s.put("LienEcrit", o("anyOf", List.of(chaine, o("type", "object", "required", List.of("id"), "properties", o("id", chaine)))));
        s.put("Fichier", o("type", "object",
                "required", List.of("id", "name", "size", "contentType"),
                "properties", o("id", chaine, "name", chaine, "size", o("type", "integer"), "contentType", chaine)));
        s.put("Utilisateur", o("type", "object", "required", List.of("login", "label"),
                "properties", o("login", o("type", List.of("string", "null")), "label", chaine)));
        Map<String, Object> instant = o("type", "string", "format", "date-time");
        s.put("Audit", o("type", "object",
                "properties", o("createdBy", ref("Utilisateur"), "createdAt", instant, "updatedBy", ref("Utilisateur"), "updatedAt", instant)));
        s.put("Permissions", o("type", "object",
                "required", List.of("update", "delete", "transitions", "unavailable"),
                "properties", o(
                        "update", o("type", "boolean"), "delete", o("type", "boolean"), "transitions", o("type", "array", "items", chaine),
                        "unavailable", o("type", "object",
                                "additionalProperties", o("type", "object", "required", List.of("code", "message"),
                                        "properties", o("code", o("enum", List.of("state", "approval", "forbidden", "condition")), "message", chaine, "rule", chaine))))));
        s.put("Approbation", o("type", "object",
                "properties", o(
                        "transition", chaine, "transitionLabel", chaine, "circuit", chaine, "label", chaine,
                        "run", chaine, "round", o("type", "integer", "minimum", 1),
                        "since", instant, "canDecide", o("type", "boolean"), "declaredAuthor", ref("Utilisateur"),
                        "steps", o("type", "array",
                                "items", o("type", "object", "required", List.of("label", "status"),
                                        "properties", o(
                                                "label", chaine, "status", o("enum", List.of("waiting", "pending", "approved", "skipped", "rejected", "cancelled")), "expected", o("const", false),
                                                "by", ref("Utilisateur"), "at", chaine, "since", chaine,
                                                "dueAt", instant, "late", o("type", "boolean"), "approvers", o("type", "array", "items", ref("Utilisateur"))))))));
        s.put("PermissionsCreation", o("type", "object",
                "required", List.of("create", "transitions", "unavailable"),
                "properties", o(
                        "create", o("const", true), "transitions", o("type", "array", "items", o("type", "string")),
                        "unavailable", o("type", "object",
                                "additionalProperties", o("type", "object", "required", List.of("code", "message"),
                                        "properties", o("code", o("enum", List.of("state", "forbidden")), "message", o("type", "string")))))));
        s.put("ErreursEtape", o("type", "object",
                "required", List.of("errors"),
                "properties", o("errors", o("type", "array",
                        "items", o("type", "object", "required", List.of("path", "code", "message", "step"),
                                "properties", o("path", o("type", "string"), "code", o("type", "string"), "message", o("type", "string"),
                                        "rule", o("type", "string"), "step", o("type", List.of("integer", "null"), "minimum", 1)))))));
        // Entrée de l'historique (docs/contrat-api.md, « Historique ») : les champs présents dépendent de kind.
        Map<String, Object> nomme = o("type", "array", "items", o("type", "object", "required", List.of("name", "label"), "properties", o("name", chaine, "label", chaine)));
        Map<String, Object> texteOuVide = o("type", List.of("string", "null"));
        s.put("EntreeModification", o("type", "object",
                "required", List.of("kind", "entity", "at", "by", "source"),
                "properties", o(
                        "kind", o("type", "string", "enum", List.of("created", "updated", "deleted", "exported")),
                        "entity", chaine,
                        "record", o("type", "object", "required", List.of("id", "key", "label"), "properties", o("id", chaine, "key", o(), "label", texteOuVide)),
                        "parent", o("type", "object", "required", List.of("entity", "id", "label"), "properties", o("entity", chaine, "id", chaine, "label", texteOuVide)),
                        "transition", chaine, "transitionLabel", chaine, "roles", nomme,
                        "values", o("type", "array", "items", o("type", "object", "required", List.of("name", "label"), "properties", o(
                                "name", chaine, "label", chaine, "before", o(), "after", o(),
                                "concealed", o("type", "boolean", "description", "La valeur a changé, sans être gardée")))),
                        "screen", chaine, "screenLabel", chaine, "format", chaine, "lines", o("type", "integer"), "search", o("type", "boolean"), "filters", nomme,
                        "at", chaine, "by", ref("Utilisateur"), "onBehalfOf", ref("Utilisateur"),
                        "source", o("type", "string", "enum", List.of("user", "import", "reaction", "system")),
                        "import", chaine, "importLabel", chaine, "run", chaine, "subscription", chaine,
                        "request", o("type", "string", "description", "Référence de la requête, qui mène au journal technique de l'application"))));
        s.put("EntreeHistorique", o("type", "object",
                "required", List.of("kind", "at", "by", "source"),
                "properties", o(
                        "kind", o("type", "string", "enum", List.of("created", "transition", "step", "closed", "migrated")),
                        "transition", chaine, "transitionLabel", chaine, "from", chaine, "fromLabel", chaine, "to", chaine, "toLabel", chaine,
                        "circuit", chaine, "circuitLabel", chaine, "run", chaine, "round", o("type", "integer", "minimum", 1), "step", chaine, "rank", o("type", "integer", "minimum", 1),
                        "stepLabel", chaine, "openedAt", o("type", List.of("string", "null")),
                        "outcome", o("type", "string", "enum", List.of("approved", "rejected", "skipped", "cancelled")),
                        "closedBy", chaine,
                        "roles", o("type", "array", "items", o("type", "object", "required", List.of("name", "label"), "properties", o("name", chaine, "label", chaine))),
                        "values", o("type", "object"),
                        "at", chaine, "by", ref("Utilisateur"), "source", o("type", "string", "enum", List.of("engine", "reconstitue", "import", "update")))));
        s.put("CorpsTransition", o("type", "object", "properties", o("values", o("type", "object"), "_version", o("type", "integer"))));
        Map<String, Object> chaineOuNul = o("type", List.of("string", "null"));
        s.put("Tache", o("type", "object",
                "required", List.of("id", "entity", "record", "transition", "transitionLabel", "reject", "step", "since", "late", "screen"),
                "properties", o(
                        "id", chaine, "entity", chaine, "record", ref("Lien"), "transition", chaine, "transitionLabel", chaine,
                        "reject", chaineOuNul, "step", chaine, "since", instant, "dueAt", instant, "late", o("type", "boolean"), "screen", chaineOuNul,
                        "structure", o("anyOf", List.of(ref("Lien"), o("type", "null"))))));
        s.put("Notification", o("type", "object",
                "properties", o(
                        "id", chaine, "template", chaine, "label", chaine, "channels", o("type", "array", "items", chaine),
                        "subject", chaineOuNul, "body", chaineOuNul, "entity", chaineOuNul, "record", chaineOuNul,
                        "screen", chaineOuNul, "at", instant, "read", o("type", "boolean"))));
        s.put("Compte", o("type", "object", "required", List.of("count"), "properties", o("count", o("type", "integer"))));
        s.put("Agregat", o("type", "object",
                "required", List.of("entity", "columns", "rows", "total", "truncated"),
                "properties", o(
                        "entity", chaine, "columns", o("type", "array", "items", ref("ColonneDAgregat")),
                        "rows", o("type", "array", "items", o("type", "object", "description", "Un groupe : valeur de chaque colonne, indexée par sa clé")),
                        "total", o("type", "integer", "description", "Nombre de groupes avant limit"), "truncated", o("type", "boolean"))));
        s.put("ColonneDAgregat", o("type", "object",
                "required", List.of("key", "kind", "label", "type"),
                "properties", o(
                        "key", chaine, "kind", o("enum", List.of("group", "measure")),
                        "function", o("enum", List.of("count", "countDistinct", "sum", "avg", "min", "max")),
                        "granularity", o("enum", List.of("day", "month", "year")), "path", chaine, "label", chaine, "type", chaine,
                        "target", chaine, "enum", chaine, "currency", chaine, "scale", o("type", "integer"), "unit", o("enum", List.of("hours")))));
        Map<String, Object> entier = o("type", "integer");
        s.put("TableauExporte", o("type", "object",
                "required", List.of("format", "screen", "title", "table", "columns", "rows", "total", "filters"),
                "properties", o(
                        "format", o("const", "defar-tableau/1"), "screen", chaine, "title", chaine, "table", o("type", List.of("string", "null")),
                        "columns", o("type", "array", "items", o("type", "object",
                                "required", List.of("key", "label", "type"),
                                "properties", o("key", chaine, "label", chaine,
                                        "type", o("enum", List.of("text", "integer", "decimal", "amount", "date", "datetime", "time", "boolean")),
                                        "scale", entier, "currency", chaine, "kind", o("enum", List.of("group"))))),
                        "rows", o("type", "array", "items", o("type", "array", "items", o("type", List.of("string", "number", "boolean", "null"))),
                                "description", "Une valeur par colonne"),
                        "total", entier, "limit", o("type", "integer", "description", "Présent quand l'écran limite la synthèse à ses premières lignes"),
                        "filters", o("type", "array", "items", chaine, "description", "Filtres appliqués, en clair"))));
        return s;
    }

    private static Map<String, Object> parametres() {
        Map<String, Object> chaine = o("type", "string");
        return o(
                "id", o("name", "id", "in", "path", "required", true, "schema", chaine, "description", "Identifiant de l'enregistrement"),
                "recordId", o("name", "recordId", "in", "path", "required", true, "schema", chaine, "description", "Identifiant de l'enregistrement"),
                "page", o("name", "page", "in", "query", "schema", o("type", "integer", "minimum", 1, "default", 1), "description", "Page, à partir de 1"),
                "size", o("name", "size", "in", "query", "schema", o("type", "integer", "minimum", 1, "maximum", 200, "default", 20), "description", "Taille de la page"),
                "tailleHistorique", o("name", "size", "in", "query", "schema", o("type", "integer", "minimum", 1, "maximum", 200, "default", 50),
                        "description", "Taille de la page de l'historique"),
                "ordreHistorique", o("name", "order", "in", "query", "schema", o("type", "string", "enum", List.of("asc", "desc"), "default", "asc"),
                        "description", "Ordre des entrées : asc, la plus ancienne d'abord ; desc, la plus récente d'abord"),
                "sortesHistorique", o("name", "kind", "in", "query", "schema", chaine,
                        "description", "Sortes retenues, séparées par des virgules : created, transition, step, closed"),
                "sort", o("name", "sort", "in", "query", "schema", chaine, "description", "Attributs séparés par des virgules, - devant pour décroissant"),
                "q", o("name", "q", "in", "query", "schema", chaine, "description", "Recherche simple"),
                "filter", o("name", "filter", "in", "query", "schema", chaine, "description", "Expression JSON Logic (sous-ensemble traduisible en requête)"),
                "fields", o("name", "fields", "in", "query", "schema", chaine, "description", "Attributs à renvoyer, séparés par des virgules"),
                "screen", o("name", "screen", "in", "query", "schema", chaine, "description", "Référence d'un écran dont la liste reprend filtre, tri et recherche"));
    }

    private static Map<String, Object> cheminsCommuns() {
        Map<String, Object> objet = o("type", "object");
        Map<String, Object> chaine = o("type", "string");
        java.util.function.BiFunction<String, String, Map<String, Object>> op = (id, resume) -> o("operationId", id, "summary", resume, "tags", List.of("application"));
        java.util.function.Function<Object[], Map<String, Object>> lire = a -> {
            Map<String, Object> get = op.apply((String) a[0], (String) a[1]);
            if (a.length > 3) {
                get.put("parameters", a[3]);
            }
            get.put("responses", reponses(200, reponse((String) a[1], a[2])));
            return o("get", get);
        };
        Map<String, Object> chemins = new LinkedHashMap<>();
        chemins.put("/api/openapi.json", lire.apply(new Object[] {"openapi", "Document OpenAPI de l'application (vu par l'utilisateur courant)", objet}));
        Map<String, Object> publique = op.apply("metaPublique", "Métadonnées publiques");
        publique.put("security", List.of());
        publique.put("responses", reponses(200, reponse("Métadonnées publiques", objet)));
        chemins.put("/api/meta/public", o("get", publique));
        chemins.put("/api/meta/session", lire.apply(new Object[] {"metaSession", "Utilisateur courant", objet}));
        chemins.put("/api/meta/app", lire.apply(new Object[] {"metaApplication", "Le modèle vu par l'utilisateur courant (defar-meta/1)", objet}));
        chemins.put("/api/tasks", lire.apply(new Object[] {"taches", "Étapes d'approbation en attente", page(ref("Tache")), PAGINATION}));
        chemins.put("/api/tasks/count", lire.apply(new Object[] {"nombreDeTaches", "Nombre de tâches", ref("Compte")}));
        List<Object> parametresNotifications = new ArrayList<>(PAGINATION);
        parametresNotifications.add(o("name", "unread", "in", "query", "schema", o("type", "boolean"), "description", "Seulement les non lues"));
        chemins.put("/api/notifications", lire.apply(new Object[] {"notifications", "Notifications", page(ref("Notification")), parametresNotifications}));
        chemins.put("/api/notifications/count", lire.apply(new Object[] {"nombreDeNotifications", "Notifications non lues", ref("Compte")}));
        Map<String, Object> uneNotification = op.apply("notification", "Une notification de l'utilisateur");
        uneNotification.put("responses", reponses(200, reponse("Une notification de l'utilisateur", ref("Notification"))));
        chemins.put("/api/notifications/{id}", o("parameters", List.of(o("name", "id", "in", "path", "required", true, "schema", chaine)), "get", uneNotification));
        Map<String, Object> marquer = op.apply("lireNotification", "Marque une notification comme lue");
        marquer.put("responses", reponses(204, reponse("Lue", null)));
        chemins.put("/api/notifications/{id}/read", o("parameters", List.of(o("name", "id", "in", "path", "required", true, "schema", chaine)), "post", marquer));
        Map<String, Object> deposer = op.apply("deposerFichier", "Dépose un fichier");
        deposer.put("requestBody", o("required", true, "content", o("multipart/form-data", o("schema", o("type", "object", "required", List.of("file"),
                "properties", o("file", o("type", "string", "contentMediaType", "application/octet-stream"), "entity", chaine, "attribute", chaine))))));
        deposer.put("responses", reponses(201, reponse("Fichier déposé", ref("Fichier"))));
        chemins.put("/api/files", o("post", deposer));
        Map<String, Object> telecharger = op.apply("lireFichier", "Télécharge un fichier");
        telecharger.put("responses", reponses(200, o("description", "Contenu du fichier", "content", o("application/octet-stream", o()))));
        chemins.put("/api/files/{id}", o("parameters", List.of(o("name", "id", "in", "path", "required", true, "schema", chaine)), "get", telecharger));
        Map<String, Object> conditions = op.apply("conditions", "Conditions d'affichage d'un écran");
        conditions.put("requestBody", o("content", json(objet)));
        conditions.put("responses", reponses(200, reponse("Valeur de chaque règle citée par un when, et des membres calculés que montre l'écran", o("type", "object", "required", List.of("conditions"),
                "properties", o("conditions", o("type", "object", "additionalProperties", o("type", "boolean")), "computed", o("type", "object", "additionalProperties", true))))));
        chemins.put("/api/screens/{module}/{screen}/conditions", o(
                "parameters", List.of(o("name", "module", "in", "path", "required", true, "schema", chaine), o("name", "screen", "in", "path", "required", true, "schema", chaine)),
                "post", conditions));
        Map<String, Object> binaire = o("schema", o("type", "string", "format", "binary"));
        Map<String, Object> contenus = o("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", binaire, "text/csv", o("schema", chaine));
        contenus.putAll(json(ref("TableauExporte")));
        Map<String, Object> exporter = op.apply("exporterTableau", "Export d'un tableau d'un écran (docs/contrat-api.md, « Export d'un tableau »)");
        exporter.put("parameters", List.of(
                o("name", "format", "in", "query", "schema", o("type", "string", "enum", List.of("xlsx", "csv", "values"), "default", "xlsx"),
                        "description", "xlsx, csv, ou values : les valeurs canoniques au lieu du fichier"),
                o("name", "table", "in", "query", "schema", chaine,
                        "description", "Attribut id du tableau (défaut : la première liste de l'écran, sinon sa première synthèse)"),
                parametre("filter"), parametre("q"), parametre("sort")));
        exporter.put("responses", reponses(200, o("description", "Le fichier, ou ses valeurs canoniques", "content", contenus)));
        chemins.put("/api/screens/{module}/{screen}/export", o(
                "parameters", List.of(o("name", "module", "in", "path", "required", true, "schema", chaine), o("name", "screen", "in", "path", "required", true, "schema", chaine)),
                "get", exporter));
        return chemins;
    }

    // ---------------------------------------------------------------- document

    /**
     * Document OpenAPI 3.1.
     *
     * @param meta  le document {@code /api/meta/app} de l'utilisateur
     * @param apis  les API déclarées des fonctionnalités qui lui sont ouvertes (modèle résolu, rubrique {@code api})
     * @param essai mode essai (authentification HTTP Basic) ou production (jeton porteur OIDC)
     */
    static Map<String, Object> document(Map<String, Object> meta, List<Map<String, Object>> apis, boolean essai) {
        return document(meta, apis, essai, null);
    }

    /**
     * @param reprises reprise de données, si le modèle en déclare : {@code permises} (l'utilisateur peut en lancer une) et
     *                 {@code entites} (entités visées) ; {@code null} sinon
     */
    static Map<String, Object> document(Map<String, Object> meta, List<Map<String, Object>> apis, boolean essai, Map<String, Object> reprises) {
        Map<String, Object> schemas = composants();
        Map<String, Object> chemins = cheminsCommuns();
        table(meta.get("entities")).forEach((ref, entite) -> {
            Map<?, ?> e = table(entite);
            schemasEntite(meta, (String) ref, e, schemas);
            if (e.get("compositionOf") == null) {
                cheminsEntite(meta, (String) ref, e, chemins);
            }
        });
        cheminsApis(meta, apis, chemins);
        cheminsAssistants(meta, chemins);
        // Documents : schémas des valeurs canoniques et route de vérification, si une entité servie a des documents.
        if (table(meta.get("entities")).values().stream().anyMatch(e -> table(e).get("documents") instanceof List<?> l && !l.isEmpty())) {
            composantsDocuments(schemas);
            cheminsDocuments(chemins);
        }
        // Spécimens de signature servis (attribut renderOnly) : leur forme sans identifiant.
        if (table(meta.get("entities")).values().stream().anyMatch(e -> table(table(e).get("members")).values().stream().anyMatch(m -> table(m).get("renderOnly") != null))) {
            schemas.put("FichierRenduSeul", o("type", "object",
                    "description", "Spécimen de signature (attribut image renderOnly) : son nom, sa taille et son type, jamais son identifiant ; seul le rendu d'un document le lit.",
                    "required", List.of("name", "size", "contentType"),
                    "properties", o("name", o("type", "string"), "size", o("type", "integer"), "contentType", o("type", "string"))));
        }
        // Logo et police : la route anonyme qui les sert, seulement si le système de design en cite.
        if (table(meta.get("app")).get("designSystem") instanceof Map<?, ?> design && (design.get("logo") != null || design.get("font") != null)) {
            cheminsRessourcesDuTheme(chemins);
        }
        // Paramètres applicatifs : chemins et schémas seulement si le modèle en déclare (clé settings de meta).
        if (meta.containsKey("settings")) {
            composantsParametres(schemas);
            cheminsParametres(chemins);
        }
        // Remplacement d'un approbateur : chemins, schémas et champs onBehalfOf et replacedBy, seulement si un circuit en admet.
        if (meta.containsKey("replacements")) {
            composantsRemplacements(schemas);
            cheminsRemplacements(chemins);
        }
        // Reprise de données : la marque _import au schéma de lecture de chaque entité visée servie ; chemins et schémas des
        // lots seulement pour un utilisateur à qui une reprise est permise.
        if (reprises != null && reprises.get("entites") instanceof List<?> visees && !visees.isEmpty()) {
            boolean marque = false;
            for (Object ref : visees) {
                if (schemas.get(nomDe((String) ref)) instanceof Map<?, ?> lu && lu.get("properties") instanceof Map<?, ?> proprietes) {
                    // Pas de marque au schéma d'un enfant de composition (il n'a pas de fiche à lui).
                    if (table(table(meta.get("entities")).get(ref)).get("compositionOf") == null) {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> p = (Map<String, Object>) proprietes;
                        p.put("_import", nullable(ref("MarqueDeReprise")));
                    }
                    marque = true;
                }
            }
            if (marque) {
                schemas.put("MarqueDeReprise", marqueDeReprise());
            }
        }
        if (reprises != null && Boolean.TRUE.equals(reprises.get("permises"))) {
            composantsReprise(schemas);
            cheminsReprises(chemins);
        }
        Map<?, ?> app = table(meta.get("app"));
        Map<String, Object> info = o("title", app.get("label") != null ? app.get("label") : app.get("name"), "version", app.get("version") != null ? app.get("version") : "0.0.0");
        Map<String, Object> authentification = essai
                ? o("essai", o("type", "http", "scheme", "basic", "description", "Mode essai : identifiant d'un persona, mot de passe ignoré"))
                : o("oidc", o("type", "http", "scheme", "bearer", "bearerFormat", "JWT", "description", "Jeton porteur OIDC"));
        List<Object> etiquettes = new ArrayList<>();
        etiquettes.add(o("name", "application"));
        table(meta.get("modules")).forEach((nom, module) -> etiquettes.add(table(module).get("label") instanceof String libelle
                ? o("name", nom, "description", libelle) : o("name", nom)));
        return o(
                "openapi", "3.1.0",
                "info", info,
                "tags", etiquettes,
                "security", List.of(o(authentification.keySet().iterator().next(), List.of())),
                "paths", chemins,
                "components", o(
                        "schemas", schemas,
                        "parameters", parametres(),
                        "responses", o("Probleme", o("description", "Erreur (RFC 9457)", "content", o("application/problem+json", o("schema", ref("Probleme"))))),
                        "securitySchemes", authentification));
    }
}
