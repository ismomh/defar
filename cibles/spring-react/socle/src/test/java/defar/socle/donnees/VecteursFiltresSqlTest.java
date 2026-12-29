package defar.socle.donnees;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;

import java.nio.charset.StandardCharsets;
import java.sql.SQLException;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.TestFactory;

import defar.socle.expressions.Contexte;
import defar.socle.expressions.Expression;
import defar.socle.expressions.Temps;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.Modeles;
import defar.socle.vecteurs.Vecteurs;

/**
 * Conformité de la traduction des filtres : chaque cas de {@code tests/vecteurs/filtres.json} (et les filtres de
 * {@code tests/vecteurs/parametres.json}) est chargé
 * dans une vraie base PostgreSQL (schéma du modèle des cas), son filtre est traduit puis exécuté, et les
 * identifiants obtenus sont comparés aux attendus. Un test par cas, aucun n'est écarté.
 *
 * <p>Les identifiants des cas (« r1 », « s1 ») ne sont pas des UUID, que demande la base : chacun est
 * remplacé par un UUID déduit de lui, dans les enregistrements, le contexte et le filtre. Le sens du cas
 * ne change pas : un identifiant est opaque.
 */
class VecteursFiltresSqlTest {

    private static final Modele MODELE = Modeles.vecteurs();
    private static final Entite RESERVATION = MODELE.entite("vecteurs:Reservation");
    private static final TraducteurFiltres TRADUCTEUR = new TraducteurFiltres(new FiltresDeRegle(MODELE, (element, params, contexte) -> Filtre.RIEN));

    private static BaseDeTest base;

    @BeforeAll
    static void creerLeSchema() throws SQLException {
        base = BaseDeTest.avecSchema(MODELE);
    }

    @AfterAll
    static void supprimerLeSchema() throws SQLException {
        if (base != null) {
            base.close();
        }
    }

    @TestFactory
    Stream<DynamicTest> filtresEnBase() {
        return Vecteurs.lire("filtres.json").stream().map(cas -> DynamicTest.dynamicTest((String) cas.get("nom"), () -> rejouer(cas)));
    }

    /**
     * Filtres de {@code parametres.json} (opérateur {@code setting}, capacité {@code settings/1}) : la valeur du
     * paramètre applicatif, lue dans le contexte, est liée avant la requête comme celle de {@code currentUser}.
     */
    @TestFactory
    Stream<DynamicTest> filtresDesParametresApplicatifsEnBase() {
        return Vecteurs.lire("parametres.json", "filtres").stream().map(cas -> DynamicTest.dynamicTest((String) cas.get("nom"), () -> rejouer(cas)));
    }

    /** Filtres de {@code mesures.json} (capacité {@code expressions/2}) : une date calculée est liée avant la requête. */
    @TestFactory
    Stream<DynamicTest> filtresDesDatesCalculeesEnBase() {
        return Vecteurs.lire("mesures.json", "filtres").stream().map(cas -> DynamicTest.dynamicTest((String) cas.get("nom"), () -> rejouer(cas)));
    }

    @SuppressWarnings("unchecked")
    private static void rejouer(Map<String, Object> casDuDepot) throws SQLException {
        Map<String, Object> cas = (Map<String, Object>) avecDesUuid(casDuDepot);
        Contexte contexte = Vecteurs.contexte(cas, Map.of());
        charger(base, MODELE, RESERVATION, (List<Map<String, Object>>) cas.get("enregistrements"), contexte.fuseau());

        Jointures jointures = new Jointures(MODELE, RESERVATION);
        Fragment condition = TRADUCTEUR.traduire(Filtre.de(Expression.de(cas.get("filtre")), Map.of()), jointures, contexte);
        String requete = "SELECT " + jointures.racine().colonne(Nommage.ID) + " FROM " + jointures.origine() + jointures.sql() + " WHERE " + condition.sql();
        Set<Object> obtenus = Set.copyOf(base.lire(requete, condition.parametres()));

        Set<Object> attendus = ((List<String>) cas.get("attendus")).stream().map(UUID::fromString).collect(Collectors.toSet());
        assertEquals(attendus, obtenus, requete);
    }

    // ---------------------------------------------------------------- identifiants

    private static String uuid(String identifiant) {
        return UUID.nameUUIDFromBytes(identifiant.getBytes(StandardCharsets.UTF_8)).toString();
    }

    /** Copie d'un cas où chaque identifiant d'enregistrement est remplacé par un UUID. */
    private static Object avecDesUuid(Map<String, Object> cas) {
        Set<String> identifiants = new HashSet<>();
        Set<String> autresTextes = new HashSet<>();
        recenser(cas.get("enregistrements"), identifiants, autresTextes);
        recenser(cas.get("contexte"), identifiants, autresTextes);
        // Si un texte ordinaire valait un identifiant, le remplacement changerait le sens du cas.
        assertFalse(autresTextes.stream().anyMatch(identifiants::contains), "un texte du cas vaut un identifiant d'enregistrement");
        return remplacer(cas, identifiants);
    }

    private static void recenser(Object valeur, Set<String> identifiants, Set<String> autresTextes) {
        if (valeur instanceof List<?> liste) {
            liste.forEach(element -> recenser(element, identifiants, autresTextes));
        } else if (valeur instanceof Map<?, ?> objet) {
            objet.forEach((cle, v) -> {
                if (cle.equals("id")) {
                    identifiants.add((String) v);
                } else {
                    recenser(v, identifiants, autresTextes);
                }
            });
        } else if (valeur instanceof String texte) {
            autresTextes.add(texte);
        }
    }

    private static Object remplacer(Object valeur, Set<String> identifiants) {
        if (valeur instanceof List<?> liste) {
            List<Object> copie = new ArrayList<>();
            liste.forEach(element -> copie.add(remplacer(element, identifiants)));
            return copie;
        }
        if (valeur instanceof Map<?, ?> objet) {
            Map<String, Object> copie = new LinkedHashMap<>();
            // Le nom d'un cas peut citer un identifiant : il reste tel quel, comme le nom d'une variable.
            objet.forEach((cle, v) -> copie.put((String) cle, cle.equals("nom") || cle.equals("var") ? v : remplacer(v, identifiants)));
            return copie;
        }
        return valeur instanceof String texte && identifiants.contains(texte) ? uuid(texte) : valeur;
    }

    // ---------------------------------------------------------------- chargement

    /** Vide la base, puis y charge les enregistrements d'une entité et les enregistrements liés qu'ils imbriquent. */
    static void charger(BaseDeTest base, Modele modele, Entite entite, List<Map<String, Object>> enregistrements, ZoneId fuseau) throws SQLException {
        String tables = modele.entites().values().stream().map(e -> Nommage.citer(Nommage.table(e))).collect(Collectors.joining(", "));
        base.executer("TRUNCATE " + tables);
        for (Map<String, Object> enregistrement : enregistrements) {
            inserer(base, modele, entite, enregistrement, fuseau);
        }
    }

    @SuppressWarnings("unchecked")
    private static void inserer(BaseDeTest base, Modele modele, Entite entite, Map<String, Object> enregistrement, ZoneId fuseau) throws SQLException {
        List<String> colonnes = new ArrayList<>(List.of(Nommage.citer(Nommage.ID)));
        List<Object> valeurs = new ArrayList<>(List.of(UUID.fromString((String) enregistrement.get("id"))));
        for (Membre membre : entite.membres().values()) {
            Object valeur = enregistrement.get(membre.nom());
            if (valeur == null || membre.estCalcule() || (membre.estRelation() && !membre.versUn())) {
                continue;
            }
            if (membre.estRelation()) {
                Map<String, Object> lie = (Map<String, Object>) valeur;
                inserer(base, modele, modele.entite(membre.cible()), lie, fuseau);
                valeur = UUID.fromString((String) lie.get("id"));
            } else {
                valeur = switch (TypeSql.de(membre)) {
                    case DATE -> Temps.lireDate(valeur);
                    case INSTANT -> Temps.lireInstant(valeur, fuseau).atOffset(ZoneOffset.UTC);
                    case HEURE -> Temps.lireHeure(valeur);
                    default -> valeur;
                };
            }
            colonnes.add(Nommage.citer(Nommage.colonne(membre)));
            valeurs.add(valeur);
        }
        // Un même enregistrement lié est imbriqué dans plusieurs enregistrements du cas : il n'est chargé qu'une fois.
        base.executer("INSERT INTO " + Nommage.citer(Nommage.table(entite)) + " (" + String.join(", ", colonnes) + ") VALUES ("
                + colonnes.stream().map(colonne -> "?").collect(Collectors.joining(", ")) + ") ON CONFLICT (" + Nommage.citer(Nommage.ID) + ") DO NOTHING",
                valeurs.toArray());
    }
}
