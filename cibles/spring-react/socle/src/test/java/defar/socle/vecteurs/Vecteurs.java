package defar.socle.vecteurs;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;

import defar.socle.expressions.Contexte;
import defar.socle.expressions.Enregistrements;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Utilisateur;
import defar.socle.json.Json;

/**
 * Vecteurs de conformité du dépôt ({@code tests/vecteurs/}), lus par un chemin relatif au module : ce
 * sont les mêmes fichiers que rejoue l'évaluateur de référence. Règles du jeu : tests/vecteurs/README.md.
 */
public final class Vecteurs {

    private static final Path DOSSIER = Path.of("..", "..", "..", "tests", "vecteurs");

    private Vecteurs() {
    }

    /** Vecteurs d'un fichier du dossier ; échoue si le fichier manque (aucun vecteur n'est écarté en silence). */
    @SuppressWarnings("unchecked")
    public static List<Map<String, Object>> lire(String fichier) {
        Path chemin = DOSSIER.resolve(fichier);
        if (!Files.isRegularFile(chemin)) {
            throw new IllegalStateException("vecteurs introuvables : " + chemin.toAbsolutePath().normalize());
        }
        return (List<Map<String, Object>>) Json.lire(chemin);
    }

    /**
     * Contexte d'un vecteur : sans fuseau, UTC ; sans utilisateur, personne n'est connecté ; sans
     * {@code parametresApplicatifs} (vecteurs de {@code parametres.json}), aucun paramètre applicatif.
     */
    @SuppressWarnings("unchecked")
    public static Contexte contexte(Map<String, Object> vecteur, Object donnees) {
        Map<String, Object> decrit = (Map<String, Object>) vecteur.getOrDefault("contexte", Map.of());
        ZoneId fuseau = decrit.containsKey("fuseau") ? Temps.fuseau((String) decrit.get("fuseau")) : ZoneOffset.UTC;
        Instant horloge = null;
        if (decrit.containsKey("horloge")) {
            horloge = Temps.lireInstant(decrit.get("horloge"), fuseau);
            if (horloge == null) {
                throw new IllegalArgumentException("horloge illisible : " + decrit.get("horloge"));
            }
        }
        Map<String, Object> utilisateur = (Map<String, Object>) decrit.get("utilisateur");
        return new Contexte(donnees, (Map<String, Object>) vecteur.get("params"), horloge, fuseau,
                utilisateur == null ? null
                        : new Utilisateur((Map<String, Object>) utilisateur.get("enregistrement"), (List<String>) utilisateur.get("roles")),
                null, null, (Map<String, Object>) decrit.get("parametresApplicatifs"))
                .avecEnregistrements(enregistrements((Map<String, Object>) decrit.get("enregistrements")))
                .avecAction(action((Map<String, Object>) decrit.get("action")));
    }

    /** Action en cours que décrit un vecteur de {@code actions.json} ; sans elle, « found » échoue. */
    @SuppressWarnings("unchecked")
    private static Contexte.ActionEnCours action(Map<String, Object> decrite) {
        return decrite == null ? null : new Contexte.ActionEnCours(decrite.get("depart"), (Map<String, Object>) decrite.get("trouvees"));
    }

    /** Enregistrements que décrit un vecteur de {@code mesures.json} (entité → liste) ; sans eux, « measure » échoue. */
    private static Enregistrements enregistrements(Map<String, Object> decrits) {
        return decrits == null ? null : (entite, condition, contexte) -> {
            if (!(decrits.get(entite) instanceof List<?> lignes)) {
                throw new IllegalArgumentException("entité inconnue : " + entite);
            }
            return lignes;
        };
    }

    /**
     * Fichier de vecteurs fait d'objets nommés ({@code parametres.json} : listes {@code expressions} et
     * {@code filtres}) ; échoue si le fichier ou la liste manque.
     */
    @SuppressWarnings("unchecked")
    public static List<Map<String, Object>> lire(String fichier, String liste) {
        Path chemin = DOSSIER.resolve(fichier);
        if (!Files.isRegularFile(chemin)) {
            throw new IllegalStateException("vecteurs introuvables : " + chemin.toAbsolutePath().normalize());
        }
        Object lus = ((Map<String, Object>) Json.lire(chemin)).get(liste);
        if (!(lus instanceof List<?>)) {
            throw new IllegalStateException(chemin.toAbsolutePath().normalize() + " : liste « " + liste + " » absente");
        }
        return (List<Map<String, Object>>) lus;
    }

    /**
     * Égalité de deux valeurs JSON : même type, listes dans le même ordre, objets aux mêmes clés ; deux
     * nombres sont égaux s'ils ont la même valeur (4 et 4.0).
     */
    public static boolean memeJson(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y) {
            return new BigDecimal(x.toString()).compareTo(new BigDecimal(y.toString())) == 0;
        }
        if (a instanceof List<?> x && b instanceof List<?> y) {
            if (x.size() != y.size()) {
                return false;
            }
            for (int i = 0; i < x.size(); i++) {
                if (!memeJson(x.get(i), y.get(i))) {
                    return false;
                }
            }
            return true;
        }
        if (a instanceof Map<?, ?> x && b instanceof Map<?, ?> y) {
            return x.keySet().equals(y.keySet()) && x.keySet().stream().allMatch(cle -> memeJson(x.get(cle), y.get(cle)));
        }
        return a == null ? b == null : a.equals(b);
    }
}
