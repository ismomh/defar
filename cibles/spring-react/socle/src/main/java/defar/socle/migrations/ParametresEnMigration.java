package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import defar.socle.donnees.Nommage;
import defar.socle.donnees.SchemaSql;
import defar.socle.json.Json;
import defar.socle.json.Nombres;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Modele;

/**
 * Paramètres applicatifs d'une version du modèle à la suivante (docs/conception-parametres.md, section 12 et
 * décision 9). Les valeurs en service vivent dans {@code defar_parametre} : la base ne change pas de forme,
 * mais certaines valeurs changent de sens. Rien n'y demande de décision (aucun « À DÉCIDER ») :
 * <ul>
 * <li>un renommage tracé ({@link Correspondance#parametres()}) renomme la clé de la valeur et de son journal
 * ({@code UPDATE}, écrit tel quel) ;</li>
 * <li>un code renommé de la liste d'un paramètre ({@link Correspondance#codes()}) renomme la valeur en service et
 * celles de son journal ;</li>
 * <li>une définition resserrée (bornes resserrées, code d'énumération retiré, type changé) ramène au défaut une
 * valeur en service qui ne lui convient plus : la ligne du journal est écrite d'abord (auteur vide : « Système »,
 * avant : la valeur, après : le nouveau défaut), puis la valeur est vidée, {@code est_defaut} posé et la version
 * incrémentée ; écrit tel quel, et annoncé « À SAVOIR » ;</li>
 * <li>un défaut changé, un paramètre retiré (sa ligne reste, ignorée) : « À SAVOIR » seulement ;</li>
 * <li>un paramètre ajouté : une valeur laissée sous son nom par un paramètre retiré d'une version antérieure
 * revient au défaut, de la même façon, sans condition, et c'est annoncé « À SAVOIR » ; avant un renommage tracé,
 * une telle ligne sous le nom d'arrivée est effacée (relecture de l'étape 3).</li>
 * </ul>
 *
 * @param instructions instructions écrites telles quelles, à exécuter après celles du schéma
 * @param remarques    remarques « À SAVOIR » : le texte, et des requêtes utiles écrites en commentaire
 */
record ParametresEnMigration(List<String> instructions, List<Remarque> remarques) {

    /** Remarque « À SAVOIR ». */
    record Remarque(String texte, List<String> sql) {
    }

    private static final String TABLE = citer(Nommage.TABLE_PARAMETRES);
    private static final String JOURNAL = citer(Nommage.TABLE_JOURNAL_PARAMETRES);
    /** Types dont les valeurs restent valides dans le second (élargissement). */
    private static final Set<String> NUMERIQUES = Set.of("decimal", "amount");

    static ParametresEnMigration de(Modele ancien, Modele nouveau, Correspondance c) {
        List<String> instructions = new ArrayList<>();
        List<Remarque> remarques = new ArrayList<>();
        c.parametres().forEach((avant, apres) -> {
            String[] a = cle(avant);
            String[] b = cle(apres);
            // Une ligne laissée sous le nom d'arrivée par un paramètre retiré d'une version antérieure (gardée, section
            // 12) est effacée d'abord : sans quoi la clé primaire (module, nom) refuse le renommage au déploiement.
            instructions.add("DELETE FROM " + TABLE + " WHERE " + designe(b));
            for (String table : List.of(TABLE, JOURNAL)) {
                instructions.add("UPDATE " + table + " SET \"module\" = " + SchemaSql.litteral(b[0]) + ", \"nom\" = " + SchemaSql.litteral(b[1])
                        + " WHERE " + designe(a));
            }
        });
        ancien.parametres().forEach((refAncienne, defAncienne) -> {
            String ref = c.parametres().getOrDefault(refAncienne, refAncienne);
            Map<String, Object> def = nouveau.parametres().get(ref);
            if (def == null) {
                remarques.add(new Remarque("paramètre applicatif « " + refAncienne + " » retiré : sa valeur en service, s'il en a une, reste dans la base ("
                        + Nommage.TABLE_PARAMETRES + ") et n'est plus lue", List.of()));
                return;
            }
            Map<String, String> codes = Objects.equals(defAncienne.get("enum"), def.get("enum")) ? c.codesDe((String) def.get("enum")) : Map.of();
            if (!codes.isEmpty()) {
                String[] k = cle(ref);
                instructions.add(codesRenommes(TABLE, "valeur", codes, k));
                instructions.add(codesRenommes(JOURNAL, "avant", codes, k));
                instructions.add(codesRenommes(JOURNAL, "apres", codes, k));
            }
            Object defaut = defAncienne.get("default");
            String defautAvant = Json.ecrire(defaut instanceof String code ? codes.getOrDefault(code, code) : defaut);
            String defautApres = Json.ecrire(def.get("default"));
            if (!defautAvant.equals(defautApres)) {
                remarques.add(new Remarque("défaut du paramètre applicatif « " + ref + " » passé de " + defautAvant + " à " + defautApres
                        + " : la valeur change en service s'il est à son défaut", List.of()));
            }
            if (resserre(ancien, defAncienne, nouveau, def, codes)) {
                String[] k = cle(ref);
                ramenerAuDefaut(instructions, k, defautApres, valide(nouveau, def));
                remarques.add(new Remarque("paramètre applicatif « " + ref + " » : définition resserrée (" + definition(nouveau, def)
                        + ") ; une valeur en service qui ne lui convient plus revient au défaut (" + defautApres + "), journalisé « Système »",
                        List.of("SELECT \"avant\", \"apres\" FROM " + JOURNAL + " WHERE " + designe(k) + " AND \"modifie_par\" IS NULL ORDER BY \"rang\" DESC")));
            }
        });
        // Paramètre ajouté (ni dans l'ancien modèle, ni arrivée d'un renommage) : une valeur laissée sous ce nom par un
        // paramètre retiré d'une version antérieure, de définition inconnue, ne doit pas reparaître (décision 9). Elle
        // revient au défaut, journalisé « Système », comme une valeur devenue invalide.
        Set<String> arrivees = Set.copyOf(c.parametres().values());
        nouveau.parametres().forEach((ref, def) -> {
            if (ancien.parametres().containsKey(ref) || arrivees.contains(ref)) {
                return;
            }
            String defaut = Json.ecrire(def.get("default"));
            ramenerAuDefaut(instructions, cle(ref), defaut, "");
            remarques.add(new Remarque("paramètre applicatif « " + ref + " » ajouté : une valeur laissée sous ce nom par une version antérieure du modèle,"
                    + " s'il en reste une, revient au défaut (" + defaut + "), journalisé « Système »", List.of()));
        });
        return new ParametresEnMigration(List.copyOf(instructions), List.copyOf(remarques));
    }

    /**
     * Les deux instructions d'un retour au défaut du système : la ligne du journal d'abord (auteur vide, avant : la
     * valeur, après : le défaut), puis la valeur vidée, {@code est_defaut} posé, la version incrémentée. Seulement
     * pour une valeur posée ({@code NOT est_defaut}) qui remplit {@code condition} (vide : toute valeur posée).
     */
    private static void ramenerAuDefaut(List<String> instructions, String[] k, String defaut, String condition) {
        String visee = designe(k) + " AND NOT \"est_defaut\"" + (condition.isEmpty() ? "" : " AND NOT (" + condition + ")");
        instructions.add("INSERT INTO " + JOURNAL + " (\"id\", \"module\", \"nom\", \"modifie_le\", \"modifie_par\", \"avant\", \"apres\", \"retour_au_defaut\")"
                + " SELECT gen_random_uuid(), \"module\", \"nom\", now(), NULL, \"valeur\", " + SchemaSql.litteral(defaut) + "::jsonb, true FROM "
                + TABLE + " WHERE " + visee);
        instructions.add("UPDATE " + TABLE + " SET \"valeur\" = NULL, \"est_defaut\" = true, \"version\" = \"version\" + 1, \"modifie_par\" = NULL,"
                + " \"modifie_le\" = now() WHERE " + visee);
    }

    /** Valeur {@code jsonb} d'un paramètre de liste dont des codes changent de nom, en une instruction par colonne. */
    private static String codesRenommes(String table, String colonne, Map<String, String> codes, String[] k) {
        String valeur = "(" + citer(colonne) + " #>> '{}')";
        return "UPDATE " + table + " SET " + citer(colonne) + " = to_jsonb(" + SchemaSql.codesRenommes(valeur, codes) + ") WHERE " + designe(k)
                + " AND " + valeur + " IN (" + SchemaSql.litteraux(codes.keySet()) + ")";
    }

    private static String[] cle(String ref) {
        int deuxPoints = ref.indexOf(':');
        return new String[] {ref.substring(0, deuxPoints), ref.substring(deuxPoints + 1)};
    }

    private static String designe(String[] cle) {
        return "\"module\" = " + SchemaSql.litteral(cle[0]) + " AND \"nom\" = " + SchemaSql.litteral(cle[1]);
    }

    /**
     * La nouvelle définition peut-elle refuser une valeur que l'ancienne acceptait ? Type changé (sauf d'entier
     * en nombre, ou entre décimal et montant), borne ajoutée ou resserrée, code d'énumération retiré.
     */
    static boolean resserre(Modele ancien, Map<String, Object> avant, Modele nouveau, Map<String, Object> apres, Map<String, String> renommes) {
        String type = (String) apres.get("type");
        String typeAvant = (String) avant.get("type");
        if (!type.equals(typeAvant) && !(NUMERIQUES.contains(type) && (NUMERIQUES.contains(typeAvant) || "integer".equals(typeAvant)))) {
            return true;
        }
        switch (type) {
            case "boolean" -> {
                return false;
            }
            case "enum" -> {
                List<String> codesAvant = codes(ancien, avant).stream().map(code -> renommes.getOrDefault(code, code)).toList();
                return !codes(nouveau, apres).containsAll(codesAvant);
            }
            default -> {
                // nombres et dates
                return plusHaut(apres.get("min"), avant.get("min"), true) || plusHaut(avant.get("max"), apres.get("max"), false);
            }
        }
    }

    /**
     * Borne resserrée : pour un minimum ({@code minimum} vrai), le nouveau ({@code a}) est posé et dépasse
     * l'ancien ({@code b}) ou l'ancien manquait ; pour un maximum, appelé à l'envers, l'ancien ({@code a}) dépasse
     * le nouveau ({@code b}), ou le nouveau ({@code b}) est posé et l'ancien manquait.
     */
    private static boolean plusHaut(Object a, Object b, boolean minimum) {
        if (minimum) {
            return a != null && (b == null || comparer(a, b) > 0);
        }
        return b != null && (a == null || comparer(a, b) > 0);
    }

    private static int comparer(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y) {
            return Nombres.decimal(x).compareTo(Nombres.decimal(y));
        }
        return String.valueOf(a).compareTo(String.valueOf(b)); // dates AAAA-MM-JJ : l'ordre du texte est celui des jours
    }

    private static List<String> codes(Modele modele, Map<String, Object> def) {
        Enumeration enumeration = modele.enumerations().get(def.get("enum"));
        return enumeration == null ? List.of() : enumeration.codes();
    }

    /** Condition SQL : la valeur ({@code valeur}, jsonb) convient-elle à la définition ? Gardée par le type JSON avant toute conversion. */
    static String valide(Modele modele, Map<String, Object> def) {
        String texte = "(\"valeur\" #>> '{}')";
        String nombre = texte + "::numeric";
        List<String> conditions = new ArrayList<>();
        switch ((String) def.get("type")) {
            case "boolean" -> {
                return "jsonb_typeof(\"valeur\") = 'boolean'";
            }
            case "enum" -> {
                List<String> codes = codes(modele, def);
                return codes.isEmpty() ? "false"
                        : "CASE WHEN jsonb_typeof(\"valeur\") = 'string' THEN " + texte + " IN ("
                                + String.join(", ", codes.stream().map(SchemaSql::litteral).toList()) + ") ELSE false END";
            }
            case "date" -> {
                conditions.add(texte + " ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'");
                if (def.get("min") != null) {
                    conditions.add(texte + " >= " + SchemaSql.litteral(String.valueOf(def.get("min"))) + " COLLATE \"C\"");
                }
                if (def.get("max") != null) {
                    conditions.add(texte + " <= " + SchemaSql.litteral(String.valueOf(def.get("max"))) + " COLLATE \"C\"");
                }
                return "CASE WHEN jsonb_typeof(\"valeur\") = 'string' THEN " + String.join(" AND ", conditions) + " ELSE false END";
            }
            case "integer" -> conditions.add(nombre + " = trunc(" + nombre + ")");
            default -> {
                // décimal, montant : tout nombre
            }
        }
        if (def.get("min") instanceof Number min) {
            conditions.add(nombre + " >= " + Nombres.ecrire(Nombres.decimal(min)));
        }
        if (def.get("max") instanceof Number max) {
            conditions.add(nombre + " <= " + Nombres.ecrire(Nombres.decimal(max)));
        }
        return "CASE WHEN jsonb_typeof(\"valeur\") = 'number' THEN " + (conditions.isEmpty() ? "true" : String.join(" AND ", conditions)) + " ELSE false END";
    }

    /** La définition en clair : type, bornes ou codes. */
    private static String definition(Modele modele, Map<String, Object> def) {
        String type = (String) def.get("type");
        if ("enum".equals(type)) {
            return "codes " + String.join(", ", codes(modele, def));
        }
        if ("boolean".equals(type)) {
            return "booléen";
        }
        List<String> morceaux = new ArrayList<>();
        morceaux.add(type);
        if (def.get("min") != null) {
            morceaux.add("au moins " + ecrire(def.get("min")));
        }
        if (def.get("max") != null) {
            morceaux.add("au plus " + ecrire(def.get("max")));
        }
        return String.join(", ", morceaux);
    }

    private static String ecrire(Object valeur) {
        return valeur instanceof Number n ? Nombres.ecrire(Nombres.decimal(n)) : Objects.toString(valeur);
    }
}
