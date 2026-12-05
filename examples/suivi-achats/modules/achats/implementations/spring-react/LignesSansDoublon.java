package defar.ilots.achats;

import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import defar.socle.ilots.ContexteIlot;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotValidation;

/**
 * Règle achats:lignesSansDoublon (validation de DemandeAchat) — « Deux lignes d'une même demande ne
 * portent pas la même désignation. La comparaison ne tient compte ni de la casse, ni des espaces en
 * début, en fin ou répétés (« Ramette  A4 » et « ramette a4 » sont la même désignation). Une demande
 * sans ligne est valide. »
 */
@Ilot("achats:rules.lignesSansDoublon")
public class LignesSansDoublon implements IlotValidation {

    private static final Locale FRANCAIS = Locale.forLanguageTag("fr");

    @Override
    public boolean valider(ContexteIlot contexte) {
        if (!(contexte.enregistrement().get("lignes") instanceof Iterable<?> lignes)) {
            return true;
        }
        Set<String> vues = new HashSet<>();
        for (Object ligne : lignes) {
            Object designation = ligne instanceof Map<?, ?> l ? l.get("designation") : null;
            if (!vues.add(normaliser(designation))) {
                return false;
            }
        }
        return true;
    }

    private static String normaliser(Object designation) {
        return (designation == null ? "" : designation.toString()).strip().replaceAll("\\s+", " ").toLowerCase(FRANCAIS);
    }
}
