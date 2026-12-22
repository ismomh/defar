package defar.socle.migrations;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import defar.socle.modele.ChargeurModele;
import defar.socle.modele.Modele;
import tools.jackson.databind.json.JsonMapper;

/**
 * Versions successives d'un modèle résolu de test, comme un analyste les produit dans le studio : on part
 * du modèle d'une application d'exemple et on le modifie (attribut ajouté, entité renommée…). Un renommage
 * est fait comme le fait l'outillage : partout où le nom est cité (ici sur le texte du modèle résolu).
 */
final class Versions {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private Map<String, Object> modele;

    private Versions(Map<String, Object> modele) {
        this.modele = modele;
    }

    /** Modèle résolu d'une application d'exemple ({@code defar/<projet>/modele.json}). */
    @SuppressWarnings("unchecked")
    static Versions de(String projet) {
        try (InputStream flux = Versions.class.getResourceAsStream("/defar/" + projet + "/modele.json")) {
            return new Versions(JSON.readValue(flux, LinkedHashMap.class));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Copie indépendante (pour dériver une autre version). */
    @SuppressWarnings("unchecked")
    Versions copie() {
        return new Versions(JSON.readValue(JSON.writeValueAsString(modele), LinkedHashMap.class));
    }

    Versions version(String version) {
        objet(modele, "app").put("version", version);
        return this;
    }

    /** Modification libre du JSON. */
    Versions avec(Consumer<Map<String, Object>> modification) {
        modification.accept(modele);
        return this;
    }

    /** Membres d'une entité. */
    Map<String, Object> membres(String entite) {
        return objet(entite(entite), "members");
    }

    Map<String, Object> entite(String ref) {
        return objet(objet(modele, "entities"), ref);
    }

    /** Ajoute un attribut (ou une relation) à une entité. */
    Versions ajouterMembre(String entite, String nom, Map<String, Object> definition) {
        Map<String, Object> membre = new LinkedHashMap<>(definition);
        membre.putIfAbsent("kind", "attribute");
        membre.put("name", nom);
        membre.putIfAbsent("label", nom);
        membres(entite).put(nom, membre);
        return this;
    }

    Versions retirerMembre(String entite, String nom) {
        membres(entite).remove(nom);
        return this;
    }

    Versions modifierMembre(String entite, String nom, Map<String, Object> changements) {
        objet(membres(entite), nom).putAll(changements);
        return this;
    }

    Versions comportement(String entite, String nom, boolean valeur) {
        objet(entite(entite), "behaviors").put(nom, valeur);
        return this;
    }

    /** Liste des codes d'une énumération. */
    List<Object> codes(String enumeration) {
        Map<String, Object> e = objet(objet(modele, "enums"), enumeration);
        if (!(e.get("values") instanceof ArrayList<?>)) {
            e.put("values", new ArrayList<>((List<?>) e.get("values")));
        }
        @SuppressWarnings("unchecked")
        List<Object> codes = (List<Object>) e.get("values");
        return codes;
    }

    /** Ajoute une entité (sans écran ni droit : elle n'existe que dans le domaine). */
    Versions ajouterEntite(String ref, String cle, boolean listeDeReference, Map<String, Map<String, Object>> membres) {
        String[] parties = ref.split(":");
        Map<String, Object> entite = new LinkedHashMap<>();
        entite.put("module", parties[0]);
        entite.put("name", parties[1]);
        entite.put("label", new LinkedHashMap<>(Map.of("singular", parties[1], "plural", parties[1])));
        entite.put("display", cle);
        entite.put("key", cle);
        entite.put("referenceList", listeDeReference);
        entite.put("behaviors", new LinkedHashMap<>(Map.of("audit", true, "softDelete", true, "optimisticLock", true, "history", false)));
        Map<String, Object> m = new LinkedHashMap<>();
        membres.forEach((nom, definition) -> {
            Map<String, Object> membre = new LinkedHashMap<>(definition);
            membre.putIfAbsent("kind", "attribute");
            membre.put("name", nom);
            membre.putIfAbsent("label", nom);
            m.put(nom, membre);
        });
        entite.put("members", m);
        entite.put("constraints", List.of());
        entite.put("validations", List.of());
        entite.put("workflows", List.of());
        objet(modele, "entities").put(ref, entite);
        return this;
    }

    /** Données de référence d'une entité (ajoutées au jeu existant, ou nouveau jeu). */
    @SuppressWarnings("unchecked")
    Versions donneesDeReference(String entite, List<Map<String, Object>> lignes) {
        List<Object> jeux = new ArrayList<>((List<Object>) modele.get("seed"));
        Map<String, Object> jeu = (Map<String, Object>) jeux.stream().filter(j -> entite.equals(((Map<?, ?>) j).get("entity"))).findFirst().orElse(null);
        if (jeu == null) {
            jeu = new LinkedHashMap<>(Map.of("entity", entite, "rows", new ArrayList<>()));
            jeux.add(jeu);
        }
        List<Object> rangs = new ArrayList<>((List<Object>) jeu.get("rows"));
        lignes.forEach(ligne -> rangs.add(new LinkedHashMap<>(ligne)));
        jeu.put("rows", rangs);
        modele.put("seed", jeux);
        return this;
    }

    /**
     * Renomme partout un nom du modèle (mot entier) : entité ({@code module:Ancien}) ou membre, comme
     * l'opération « renommer » de l'outillage, qui met à jour toutes les références. Les liens cachés d'une
     * composition ({@code _Entite_relation}) suivent.
     */
    @SuppressWarnings("unchecked")
    Versions renommer(String ancien, String nouveau) {
        String texte = JSON.writeValueAsString(modele);
        texte = Pattern.compile("(?<![A-Za-z0-9])" + Pattern.quote(ancien) + "(?![A-Za-z0-9])").matcher(texte).replaceAll(Matcher.quoteReplacement(nouveau));
        if (ancien.contains(":")) {
            // _DemandeAchat_lignes : le lien caché porte le nom (non qualifié) de l'entité.
            String nomAncien = ancien.substring(ancien.indexOf(':') + 1);
            String nomNouveau = nouveau.substring(nouveau.indexOf(':') + 1);
            texte = texte.replace("\"_" + nomAncien + "_", "\"_" + nomNouveau + "_").replace("\"name\":\"" + nomAncien + "\"", "\"name\":\"" + nomNouveau + "\"");
        } else {
            texte = Pattern.compile("(_[A-Za-z0-9]+_)" + Pattern.quote(ancien) + "\"").matcher(texte).replaceAll("$1" + Matcher.quoteReplacement(nouveau) + "\"");
        }
        modele = JSON.readValue(texte, LinkedHashMap.class);
        return this;
    }

    Modele charger() {
        return ChargeurModele.charger(new ByteArrayInputStream(JSON.writeValueAsString(modele).getBytes(StandardCharsets.UTF_8)));
    }

    String json() {
        return JSON.writeValueAsString(modele);
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> objet(Map<String, Object> m, String cle) {
        return (Map<String, Object>) m.get(cle);
    }

    /** Trace de renommages : (genre, module, entité ou null, ancien, nouveau). */
    static Renommages trace(String... champs) {
        List<Renommages.Operation> operations = new ArrayList<>();
        for (int i = 0; i < champs.length; i += 5) {
            operations.add(new Renommages.Operation(champs[i], champs[i + 1], champs[i + 2], champs[i + 3], champs[i + 4], "test"));
        }
        return new Renommages(operations);
    }

    /** Trace d'un code renommé, d'une liste du module {@code reservations}. */
    static Renommages traceDuCode(String enumeration, String ancien, String nouveau) {
        return new Renommages(List.of(new Renommages.Operation("code", "reservations", null, enumeration, ancien, nouveau, "test")));
    }
}
