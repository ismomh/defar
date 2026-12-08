package defar.socle.primitives;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.expressions.Temps;
import defar.socle.json.Nombres;

/**
 * Construction d'une requête sortante (docs/execution.md, « Construction d'une requête sortante » ; port de
 * {@code src/execution/appels.js}, figé par {@code tests/vecteurs/services.json}, familles « encodages »,
 * « jonctions », « requetes » et « configuration »).
 */
public final class RequeteSortante {

    private RequeteSortante() {
    }

    /** Requête construite : méthode, chemin relatif à l'adresse de base (avec sa requête), corps ou {@code null}. */
    public record Requete(String methode, String chemin, Map<String, Object> corps) {
    }

    /** Résultat d'une construction : la requête, ou les problèmes qui la font refuser. */
    public record Construction(Requete requete, List<String> problemes) {
    }

    /** Texte mal formé (demi-paire de substitution) : il ne s'encode pas. */
    public static final class TexteMalForme extends IllegalArgumentException {
        private static final long serialVersionUID = 1L;

        TexteMalForme() {
            super("texte mal formé");
        }
    }

    /** Encodage RFC 3986 : seuls A-Z a-z 0-9 - . _ ~ restent tels quels, le reste en %XX des octets UTF-8. */
    public static String encoder(String texte) {
        StringBuilder sortie = new StringBuilder();
        for (int i = 0; i < texte.length(); i++) {
            char c = texte.charAt(i);
            if (Character.isHighSurrogate(c)) {
                if (i + 1 >= texte.length() || !Character.isLowSurrogate(texte.charAt(i + 1))) {
                    throw new TexteMalForme();
                }
                ajouterOctets(sortie, texte.substring(i, i + 2));
                i++;
            } else if (Character.isLowSurrogate(c)) {
                throw new TexteMalForme();
            } else if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '.' || c == '_' || c == '~') {
                sortie.append(c);
            } else {
                ajouterOctets(sortie, String.valueOf(c));
            }
        }
        return sortie.toString();
    }

    private static void ajouterOctets(StringBuilder sortie, String caractere) {
        for (byte b : caractere.getBytes(StandardCharsets.UTF_8)) {
            sortie.append('%').append(Character.toUpperCase(Character.forDigit((b >> 4) & 0xF, 16)))
                    .append(Character.toUpperCase(Character.forDigit(b & 0xF, 16)));
        }
    }

    /** Adresse de base et chemin joints par un seul « / ». */
    public static String joindre(String base, String chemin) {
        return base.replaceAll("/+$", "") + "/" + chemin.replaceAll("^/+", "");
    }

    /** Texte d'un nombre dans un chemin ou une requête : sans exposant ni zéro de fin. */
    public static String texteDeNombre(BigDecimal n) {
        return Nombres.ecrire(n);
    }

    /** Valeur sortante : un instant (format date-time) en UTC à la milliseconde, une liste élément par élément. */
    @SuppressWarnings("unchecked")
    public static Object valeurSortante(Object v, Object schema, ZoneId fuseau) {
        Map<String, Object> s = schema instanceof Map<?, ?> m ? (Map<String, Object>) m : null;
        if (v instanceof List<?> liste) {
            Object items = s == null ? null : s.get("items");
            List<Object> sortie = new ArrayList<>();
            liste.forEach(x -> sortie.add(valeurSortante(x, items, fuseau)));
            return sortie;
        }
        if (v instanceof String texte && s != null && "date-time".equals(s.get("format"))) {
            Instant instant = Temps.lireInstant(texte, fuseau);
            return instant == null ? texte : Temps.ecrireInstant(instant);
        }
        return v;
    }

    private static String texteDe(Object v) {
        if (v instanceof String s) {
            return s;
        }
        if (v instanceof Boolean b) {
            return b.toString();
        }
        BigDecimal d = Nombres.decimal(v);
        return d == null ? null : texteDeNombre(d);
    }

    /**
     * Requête d'une opération résolue à partir des valeurs de {@code with}, dans leur ordre : paramètres de
     * chemin encodés, paramètres de requête dans l'ordre (null omis, liste répétée), corps des autres valeurs
     * (null omis pour une propriété facultative qui refuse null).
     */
    @SuppressWarnings("unchecked")
    public static Construction construire(Map<String, Object> operation, Map<String, Object> valeurs, ZoneId fuseau) {
        List<String> problemes = new ArrayList<>();
        List<Map<String, Object>> pathParams = (List<Map<String, Object>>) operation.getOrDefault("pathParams", List.of());
        List<Map<String, Object>> queryParams = (List<Map<String, Object>>) operation.getOrDefault("queryParams", List.of());
        Map<String, Map<String, Object>> parChemin = new LinkedHashMap<>();
        pathParams.forEach(p -> parChemin.put((String) p.get("name"), p));
        Map<String, Map<String, Object>> parRequete = new LinkedHashMap<>();
        queryParams.forEach(p -> parRequete.put((String) p.get("name"), p));
        String chemin = (String) operation.get("path");
        for (Map<String, Object> p : pathParams) {
            String nom = (String) p.get("name");
            Object v = valeurSortante(valeurs.get(nom), p.get("schema"), fuseau);
            String texte = v == null ? null : texteDe(v);
            if (texte == null || texte.isEmpty() || texte.equals(".") || texte.equals("..")) {
                problemes.add("paramètre de chemin « " + nom + " » : "
                        + (texte == null ? "valeur absente ou non scalaire" : "valeur « " + texte + " » interdite"));
                continue;
            }
            problemes.addAll(SchemaJson.conforme(v, p.get("schema"), nom));
            String encode;
            try {
                encode = encoder(texte);
            } catch (TexteMalForme e) {
                problemes.add("paramètre de chemin « " + nom + " » : texte mal formé");
                continue;
            }
            chemin = chemin.replace("{" + nom + "}", encode);
        }
        List<String> requete = new ArrayList<>();
        Map<String, Object> corps = new LinkedHashMap<>();
        Map<String, Object> schemaCorps = operation.get("body") instanceof Map<?, ?> b ? (Map<String, Object>) b : null;
        for (Map.Entry<String, Object> e : valeurs.entrySet()) {
            String nom = e.getKey();
            Object brute = e.getValue();
            if (parChemin.containsKey(nom)) {
                continue;
            }
            Map<String, Object> p = parRequete.get(nom);
            if (p != null) {
                Object v = valeurSortante(brute, p.get("schema"), fuseau);
                if (v == null) {
                    continue;
                }
                problemes.addAll(SchemaJson.conforme(v, p.get("schema"), nom));
                for (Object x : v instanceof List<?> l ? l : List.of(v)) {
                    String texte = texteDe(x);
                    if (texte == null) {
                        problemes.add("paramètre de requête « " + nom + " » : valeur non scalaire");
                        continue;
                    }
                    try {
                        requete.add(encoder(nom) + "=" + encoder(texte));
                    } catch (TexteMalForme ex) {
                        problemes.add("paramètre de requête « " + nom + " » : texte mal formé");
                    }
                }
            } else {
                Object schema = null;
                if (schemaCorps != null) {
                    Map<String, Object> proprietes = schemaCorps.get("properties") instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of();
                    schema = proprietes.containsKey(nom) ? proprietes.get(nom)
                            : schemaCorps.get("additionalProperties") instanceof Map<?, ?> a ? a : null;
                }
                List<?> requis = schemaCorps != null && schemaCorps.get("required") instanceof List<?> r ? r : List.of();
                if (brute == null && schemaCorps != null && !requis.contains(nom) && !SchemaJson.conforme(null, schema, nom).isEmpty()) {
                    continue;
                }
                corps.put(nom, valeurSortante(brute, schema, fuseau));
            }
        }
        for (Map<String, Object> p : queryParams) {
            if (Boolean.TRUE.equals(p.get("required")) && valeurs.get(p.get("name")) == null) {
                problemes.add("paramètre de requête « " + p.get("name") + " » : obligatoire");
            }
        }
        Map<String, Object> body = null;
        if (schemaCorps != null) {
            body = corps;
            problemes.addAll(SchemaJson.conforme(body, schemaCorps, ""));
        } else if (!corps.isEmpty()) {
            problemes.add("l'opération n'a pas de corps : " + String.join(", ", corps.keySet()) + " ne sont pas des paramètres");
        }
        if (!problemes.isEmpty()) {
            return new Construction(null, problemes);
        }
        return new Construction(new Requete((String) operation.get("method"),
                requete.isEmpty() ? chemin : chemin + "?" + String.join("&", requete), body), null);
    }

    /** Préfixe des variables d'environnement d'un service : DEFAR_SERVICE__&lt;MODULE&gt;__&lt;SERVICE&gt;. */
    public static String nomDeConfig(String module, String service) {
        return "DEFAR_SERVICE__" + module.toUpperCase(java.util.Locale.ROOT).replace('-', '_') + "__"
                + service.toUpperCase(java.util.Locale.ROOT).replace('-', '_');
    }
}
