package defar.socle.migrations;

import static defar.socle.donnees.Nommage.citer;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import defar.socle.donnees.Jointures;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.SchemaSql;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.SorteRelation;

/**
 * Décisions de l'analyste pour une mise à jour ({@code releases/<version>/update.json}, {@code defar-decisions/1} ;
 * docs/conception-mise-a-jour.md, M6), rapportées aux tables et aux colonnes de la base. L'outillage les a contrôlées ;
 * {@link Migration} les traduit. Une question que la comparaison des schémas pose et à laquelle aucune décision ne répond
 * reste « À DÉCIDER » : la base ne perd jamais rien parce que le plan de l'outillage aurait oublié une ligne.
 *
 * <p>Ce que l'analyste confie à un développeur n'est pas traduit ici : la question reste posée. Un circuit modifié ne se
 * voit pas dans le schéma : l'outillage passe sa question même sans réponse ({@code pending}).
 *
 * @param tables       tables retirées : nom → vrai pour supprimer, faux pour garder
 * @param colonnes     colonnes retirées : « table.colonne » → vrai pour supprimer, faux pour garder
 * @param codes        codes retirés : « table.colonne » → (code → son remplaçant, ou {@code null} pour vider)
 * @param conversions  colonnes dont les valeurs se convertissent au nouveau type
 * @param uniques      colonnes dont les doublons sont corrigés avant la mise à jour
 * @param suppressions suppression logique retirée : table → vrai pour supprimer pour de bon, faux pour rendre visibles
 * @param remplis      membres (« module:Entité.membre ») qui reçoivent une même valeur partout où ils sont vides
 * @param valeurs      instructions qui donnent leur valeur aux enregistrements existants, ou leur suite aux circuits ouverts
 * @param annonces     ce que l'analyste a tranché pour les circuits, en clair
 * @param questions    questions sur les circuits encore sans réponse
 */
record Decisions(Map<String, Boolean> tables, Map<String, Boolean> colonnes, Map<String, Map<String, String>> codes, Set<String> conversions,
        Set<String> uniques, Map<String, Boolean> suppressions, Set<String> remplis, List<String> valeurs,
        List<String> annonces, List<String> questions) {

    static final String FORMAT = "defar-decisions/1";

    /** Aucune décision : tout ce qui en demande une reste « À DÉCIDER ». */
    static final Decisions AUCUNE = new Decisions(Map.of(), Map.of(), Map.of(), Set.of(), Set.of(), Map.of(), Set.of(), List.of(), List.of(), List.of());

    /** Une réponse de l'analyste, telle que l'outillage l'a enregistrée. */
    record Reponse(String code, String element, String choix, Object valeur) {
    }

    /** Lit un fichier de décisions ; erreur claire s'il n'a pas la forme attendue. */
    static List<Reponse> lire(Path fichier) throws IOException {
        Object lu = Json.lire(Files.readString(fichier, StandardCharsets.UTF_8));
        if (!(lu instanceof Map<?, ?> racine) || !FORMAT.equals(racine.get("format")) || !(racine.get("decisions") instanceof List<?> liste)) {
            throw new IllegalArgumentException(fichier + " : décisions attendues (« format » : « " + FORMAT + " », « decisions » : [...])");
        }
        List<Reponse> reponses = new ArrayList<>();
        for (Object element : liste) {
            if (!(element instanceof Map<?, ?> d) || !(d.get("code") instanceof String code) || !(d.get("element") instanceof String sur)
                    || !(d.get("choice") instanceof String choix)) {
                throw new IllegalArgumentException(fichier + " : décision incomplète (code, element, choice) : " + Json.ecrire(element));
            }
            reponses.add(new Reponse(code, sur, choix, d.get("value")));
        }
        return reponses;
    }

    /** Rapporte les réponses à la base : les éléments retirés portent leur ancien nom, les autres leur nom d'aujourd'hui. */
    static Decisions de(List<Reponse> reponses, Modele ancien, Modele nouveau, Correspondance c) {
        Decisions d = new Decisions(new HashMap<>(), new HashMap<>(), new HashMap<>(), new HashSet<>(), new HashSet<>(), new HashMap<>(), new HashSet<>(),
                new ArrayList<>(), new ArrayList<>(), new ArrayList<>());
        for (Reponse r : reponses) {
            boolean supprimer = "delete".equals(r.choix());
            switch (r.code()) {
                case "entite-retiree" -> d.entiteRetiree(ancien.entites().get(r.element()), supprimer);
                case "membre-retire" -> d.membreRetire(ancien, nouveau, c, r.element(), supprimer);
                case "calcul-ajoute" -> membre(nouveau, r.element(), (e, m) -> d.colonnes.put(cle(e, m), supprimer));
                case "membre-obligatoire-ajoute", "devenu-obligatoire", "calcul-retire" -> membre(nouveau, r.element(), (e, m) -> {
                    if ("fixed".equals(r.choix())) {
                        d.remplis.add(r.element());
                        d.valeurs.add("UPDATE " + citer(Nommage.table(e)) + " SET " + citer(Nommage.colonne(m)) + " = " + litteral(r.valeur())
                                + " WHERE " + citer(Nommage.colonne(m)) + " IS NULL");
                    }
                });
                case "code-retire" -> d.codeRetire(nouveau, r);
                case "etat-retire" -> d.etatRetire(ancien, nouveau, r);
                case "circuit-change", "circuit-garde-bloque" -> d.circuit(ancien, nouveau, r);
                case "type-change" -> membre(nouveau, r.element(), (e, m) -> {
                    if ("convert".equals(r.choix())) {
                        d.conversions.add(cle(e, m));
                    }
                });
                case "devenu-unique" -> membre(nouveau, r.element(), (e, m) -> d.uniques.add(cle(e, m)));
                case "suppression-logique-retiree" -> d.suppressions.put(Nommage.table(entite(nouveau, r.element())), supprimer);
                case "entite-cloisonnee" -> d.cloisonner(nouveau, entite(nouveau, r.element()), r);
                default -> {
                    // Rien à écrire en base, ou une question que la comparaison des schémas repose.
                }
            }
        }
        return d;
    }

    /** Clé d'une colonne dans les décisions. */
    static String cle(String table, String colonne) {
        return table + "." + colonne;
    }

    private static String cle(Entite e, Membre m) {
        return cle(Nommage.table(e), Nommage.colonne(m));
    }

    private void entiteRetiree(Entite e, boolean supprimer) {
        if (e == null) {
            return;
        }
        tables.put(Nommage.table(e), supprimer);
        for (Membre m : e.membres().values()) {
            if (m.relation() == SorteRelation.MANY_TO_MANY) {
                tables.put(Nommage.tableDeLiaison(e, m), supprimer);
            }
        }
    }

    private void membreRetire(Modele ancien, Modele nouveau, Correspondance c, String element, boolean supprimer) {
        int point = element.lastIndexOf('.');
        Entite e = ancien.entites().get(element.substring(0, point));
        Membre m = e == null ? null : e.membre(element.substring(point + 1));
        if (m == null) {
            return;
        }
        if (m.estAttribut() || (m.versUn() && ancien.porteLaRelation(e, m))) {
            colonnes.put(cle(tableActuelle(e, nouveau, c), Nommage.colonne(m)), supprimer);
        } else if (m.relation() == SorteRelation.MANY_TO_MANY) {
            tables.put(c.tables().getOrDefault(Nommage.tableDeLiaison(e, m), Nommage.tableDeLiaison(e, m)), supprimer);
        } else if (m.inverse() != null && ancien.entites().get(m.cible()) instanceof Entite enfant && enfant.membre(m.inverse()) instanceof Membre lien && lien.cache()) {
            // Composition retirée : ce qui part est le lien de la ligne vers son parent.
            colonnes.put(cle(tableActuelle(enfant, nouveau, c), Nommage.colonne(lien)), supprimer);
        }
    }

    private static String tableActuelle(Entite ancienne, Modele nouveau, Correspondance c) {
        Entite e = nouveau.entites().get(c.entites().getOrDefault(ancienne.ref(), ancienne.ref()));
        return Nommage.table(e == null ? ancienne : e);
    }

    private void codeRetire(Modele nouveau, Reponse r) {
        int point = r.element().lastIndexOf('.');
        String liste = r.element().substring(0, point);
        String remplacant = "clear".equals(r.choix()) ? null : String.valueOf(r.valeur());
        for (Entite e : nouveau.entites().values()) {
            for (Membre m : e.membres().values()) {
                if (liste.equals(m.enumeration()) && !m.estCalcule()) {
                    codes.computeIfAbsent(cle(e, m), k -> new LinkedHashMap<>()).put(r.element().substring(point + 1), remplacant);
                }
            }
        }
    }

    /** État retiré : ses enregistrements changent d'état comme d'une valeur, avec la trace et les circuits que cela demande. */
    private void etatRetire(Modele ancien, Modele nouveau, Reponse r) {
        int point = r.element().lastIndexOf('.');
        for (Entite e : nouveau.entites().values()) {
            for (Membre m : e.membres().values()) {
                if (r.element().substring(0, point).equals(m.enumeration()) && !m.estCalcule()) {
                    valeurs.addAll(EtatsDeplaces.instructions(ancien, nouveau, e, m, r.element().substring(point + 1), String.valueOf(r.valeur())));
                }
            }
        }
        codeRetire(nouveau, r);
    }

    /**
     * Demandes en cours d'un circuit modifié (M7), sous l'identifiant d'aujourd'hui de son cycle de vie et de son action :
     * elles suivent la définition gardée de la version de départ, ou recommencent. {@code …@version} : celles que gardait
     * déjà une version d'avant.
     */
    private void circuit(Modele ancien, Modele nouveau, Reponse r) {
        if ("pending".equals(r.choix())) {
            questions.add(String.valueOf(r.valeur()));
            return;
        }
        int arobase = "circuit-garde-bloque".equals(r.code()) ? r.element().lastIndexOf('@') : -1;
        String element = arobase < 0 ? r.element() : r.element().substring(0, arobase);
        int point = element.lastIndexOf('.');
        String cycle = element.substring(0, point);
        String ouverts = EtatsDeplaces.circuitsOuverts(cycle, element.substring(point + 1));
        String definition = "a." + citer("definition");
        if ("finish".equals(r.choix())) {
            valeurs.add("UPDATE " + citer(Nommage.TABLE_APPROBATIONS) + " a SET " + citer("definition") + " = " + litteral(ancien.app().version()) + " WHERE " + ouverts
                    + " AND " + definition + " IS NULL");
            annonces.add("« " + element + " » : les demandes en cours finissent selon le circuit de la version " + ancien.app().version());
        } else if ("restart".equals(r.choix())) {
            valeurs.addAll(EtatsDeplaces.recommencer(ancien, nouveau, cycle,
                    arobase < 0 ? ouverts : ouverts + " AND " + definition + " = " + litteral(r.element().substring(arobase + 1))));
            annonces.add("« " + r.element() + " » : les demandes en cours recommencent leur circuit");
        }
    }

    /** Structure des enregistrements qui n'en ont pas, quand l'entité porte elle-même la relation qui la donne. */
    private void cloisonner(Modele nouveau, Entite e, Reponse r) {
        List<String> chemin = e.cloisonnement();
        Membre relation = chemin == null || chemin.size() != 1 ? null : e.membre(chemin.get(0));
        if (relation == null || !relation.versUn() || !nouveau.porteLaRelation(e, relation)) {
            return;
        }
        String table = citer(Nommage.table(e));
        String colonne = citer(Nommage.colonne(relation));
        if ("path".equals(r.choix())) {
            Jointures jointures = new Jointures(nouveau, e);
            Jointures.Etape etape = jointures.racine();
            for (String nom : String.valueOf(r.valeur()).split("\\.")) {
                Membre m = etape.entite().membre(nom);
                if (m == null || !m.versUn()) {
                    throw new IllegalArgumentException("décision sur « " + r.element() + " » : « " + r.valeur() + " » n'est pas un chemin de relations");
                }
                etape = jointures.suivre(etape, m);
            }
            valeurs.add("UPDATE " + table + " AS \"cible\" SET " + colonne + " = \"source\".\"structure\" FROM (SELECT t0." + citer(Nommage.ID) + " AS \"id\", "
                    + etape.colonne(Nommage.ID) + " AS \"structure\" FROM " + jointures.origine() + jointures.sql() + ") AS \"source\" WHERE \"source\".\"id\" = \"cible\"."
                    + citer(Nommage.ID) + " AND \"cible\"." + colonne + " IS NULL AND \"source\".\"structure\" IS NOT NULL");
        } else if ("structure".equals(r.choix())) {
            Entite structures = nouveau.entite(relation.cible());
            String nommee = "FROM " + citer(Nommage.table(structures)) + " WHERE " + citer(Nommage.colonne(structures.membre(structures.cle()))) + " = "
                    + litteral(r.valeur());
            valeurs.add(garde("NOT EXISTS (SELECT 1 " + nommee + ")", "La structure « " + r.valeur() + " », retenue pour les enregistrements de « " + r.element()
                    + " » qui n'en ont pas, n'est pas dans la base : choisissez-en une autre, puis refabriquez."));
            valeurs.add("UPDATE " + table + " SET " + colonne + " = (SELECT " + citer(Nommage.ID) + " " + nommee + ") WHERE " + colonne + " IS NULL");
        }
    }

    /** Bloc qui arrête la mise à jour entière, avec un message clair, si la condition est vraie. */
    static String garde(String condition, String message) {
        return "DO $defar$ BEGIN IF " + condition + " THEN RAISE EXCEPTION '%', " + SchemaSql.litteral(message) + "; END IF; END $defar$";
    }

    /**
     * Instructions qui convertissent une colonne, précédées d'un contrôle : une seule valeur qui ne se convertit pas, ou qui
     * perdrait des décimales, arrête la mise à jour. Vide si la conversion n'est pas dans la table fermée.
     */
    static List<String> convertir(String table, String colonne, String avant, String apres) {
        String t = citer(table);
        String c = citer(colonne);
        boolean versNombre = apres.startsWith("numeric") || apres.equals("bigint") || apres.equals("integer");
        String expression;
        String refusee = null;
        if (apres.equals("text")) {
            expression = switch (avant) {
                case "date" -> "to_char(" + c + ", 'YYYY-MM-DD')";
                case "timestamptz" -> "to_char(" + c + " AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')";
                default -> c + "::text";
            };
        } else if (avant.equals("text") && (versNombre || apres.equals("date"))) {
            // Le format de la plateforme, pas celui que PostgreSQL devinerait selon ses réglages (« 01/02/2026 », « 1e5 »).
            String forme = apres.equals("date") ? "^\\d{4}-\\d{2}-\\d{2}$" : apres.startsWith("numeric") ? "^-?\\d+(\\.\\d+)?$" : "^-?\\d+$";
            refusee = "btrim(" + c + ") <> '' AND btrim(" + c + ") !~ " + SchemaSql.litteral(forme);
            expression = "NULLIF(btrim(" + c + "), '')::" + apres;
        } else if (versNombre && (avant.startsWith("numeric") || avant.equals("bigint") || avant.equals("integer"))) {
            refusee = c + " <> " + c + "::" + apres;
            expression = c + "::" + apres;
        } else {
            return List.of();
        }
        List<String> instructions = new ArrayList<>();
        if (refusee != null) {
            String requete = "SELECT " + c + " FROM " + t + " WHERE " + refusee;
            instructions.add(garde("EXISTS (" + requete + ")", "Conversion de « " + cle(table, colonne) + " » : des valeurs ne se convertissent pas ; corrigez-les dans la version "
                    + "en service (" + requete + "), puis recommencez la mise à jour."));
        }
        instructions.add("ALTER TABLE " + t + " ALTER COLUMN " + c + " TYPE " + apres + " USING " + expression);
        return Collections.unmodifiableList(instructions);
    }

    private static Entite entite(Modele modele, String ref) {
        Entite e = modele.entites().get(ref);
        if (e == null) {
            throw new IllegalArgumentException("décision sur « " + ref + " », qui n'est pas dans le modèle");
        }
        return e;
    }

    private static void membre(Modele modele, String element, java.util.function.BiConsumer<Entite, Membre> action) {
        int point = element.lastIndexOf('.');
        Entite e = entite(modele, element.substring(0, point));
        Membre m = e.membre(element.substring(point + 1));
        if (m == null) {
            throw new IllegalArgumentException("décision sur « " + element + " », qui n'est pas dans le modèle");
        }
        if (m.estAttribut() || (m.versUn() && modele.porteLaRelation(e, m))) {
            action.accept(e, m);
        }
    }

    private static String litteral(Object valeur) {
        return valeur instanceof Number || valeur instanceof Boolean ? String.valueOf(valeur) : SchemaSql.litteral(String.valueOf(valeur));
    }
}
