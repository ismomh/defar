package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Nommage;
import defar.socle.migrations.VerificationAuDemarrage;
import defar.socle.modele.Entite;
import defar.socle.modele.Modele;
import defar.socle.processus.Workflows.Circuit;
import defar.socle.processus.Workflows.TransitionDe;

/**
 * Hors essai : au démarrage, après la vérification de la base, tout circuit d'approbation ouvert doit retrouver sa
 * définition dans le modèle ; sinon l'application refuse de démarrer (docs/conception-mise-a-jour.md, M4).
 *
 * <p>Un circuit ouvert garde ses étapes par leur <b>rang</b>, et le moteur lit leur définition au même rang du modèle
 * courant. Un visa ajouté, retiré ou déplacé par une mise à jour ferait donc valider une étape par la personne d'une
 * autre, sans aucun signe. Sont comparés : l'entité, la transition, le circuit de la transition, le nombre et les
 * libellés des étapes, dans l'ordre, et l'état de l'enregistrement, d'où la transition doit encore partir.
 *
 * <p>Un circuit que la mise à jour laisse finir comme prévu se compare à la définition gardée de sa version
 * ({@code formerCircuits}, docs/conception-mise-a-jour.md, M7).
 *
 * <p>Un approbateur, une condition ou un délai changés à libellés égaux ne se voient pas ici : le circuit enregistré
 * ne les garde pas. Un enregistrement supprimé ne compte pas : plus personne ne peut le viser.
 *
 * <p>Ce contrôle ne se désactive pas ({@code defar.base.verifier} ne le concerne pas) : passer outre donnerait des
 * visas faux.
 */
public final class CircuitsAuDemarrage implements SmartInitializingSingleton {

    private final JdbcTemplate jdbc;
    private final Modele modele;
    private final VerificationAuDemarrage verification;

    /** @param verification la vérification de la base, à faire avant (ou {@code null}) */
    public CircuitsAuDemarrage(JdbcTemplate jdbc, Modele modele, VerificationAuDemarrage verification) {
        this.jdbc = jdbc;
        this.modele = modele;
        this.verification = verification;
    }

    @Override
    public void afterSingletonsInstantiated() {
        if (verification != null) {
            verification.verifier();
        }
        Map<String, Integer> ecarts = ecarts(jdbc, modele);
        if (ecarts.isEmpty()) {
            return;
        }
        int total = ecarts.values().stream().mapToInt(Integer::intValue).sum();
        throw new IllegalStateException(total + " demande(s) en cours d'approbation ne correspondent plus au modèle « " + modele.app().nom()
                + " » version " + modele.app().version() + " : l'application ne démarre pas, car une étape pourrait être validée par la mauvaise "
                + "personne. Remettez en service la version précédente (en restaurant la sauvegarde si une migration a changé la base), laissez "
                + "finir ces demandes, puis livrez cette version (docs/cibles/spring-react.md, « Demandes en cours et mise à jour »).\n  - "
                + ecarts.entrySet().stream().map(e -> e.getValue() + " × " + e.getKey()).collect(Collectors.joining("\n  - ")));
    }

    /** Écarts entre les circuits ouverts et le modèle : une phrase, sans aucune valeur saisie, et le nombre de circuits. */
    static Map<String, Integer> ecarts(JdbcTemplate jdbc, Modele modele) {
        Workflows workflows = new Workflows(modele);
        Map<String, List<Approbation>> parEntite = new Approbations(jdbc).toutesOuvertes().stream()
                .collect(Collectors.groupingBy(a -> a.entite, LinkedHashMap::new, Collectors.toList()));
        Map<String, Integer> ecarts = new LinkedHashMap<>();
        parEntite.forEach((ref, circuits) -> {
            Entite e = modele.entites().get(ref);
            if (e == null) {
                ecarts.merge("« " + ref + " » : l'entité n'est plus dans le modèle", circuits.size(), Integer::sum);
                return;
            }
            Map<String, Map<String, Object>> vivants = vivants(jdbc, e, workflows);
            for (Approbation a : circuits) {
                Map<String, Object> etats = vivants.get(a.enregistrement);
                String ecart = etats == null ? null : ecart(a, workflows.transitionDe(a), etats);
                if (ecart != null) {
                    ecarts.merge("« " + ref + " », transition « " + a.transition + " », circuit « " + a.circuit + " » : " + ecart, 1, Integer::sum);
                }
            }
        });
        return ecarts;
    }

    private static String ecart(Approbation a, TransitionDe td, Map<String, Object> etats) {
        if (td == null && a.definition != null) {
            return "le circuit de la version " + a.definition + ", que ces demandes suivent encore, n'est pas dans le modèle";
        }
        if (td == null) {
            return "la transition n'est plus dans le modèle";
        }
        Circuit circuit = td.workflow().circuits().get(a.circuit);
        if (circuit == null || !a.circuit.equals(td.transition().circuit())) {
            return "la transition ne passe plus par ce circuit";
        }
        List<String> ouvertes = a.etapes.stream().map(s -> s.libelle).toList();
        List<String> attendues = circuit.etapes().stream().map(Workflows.Etape::libelle).toList();
        if (!ouvertes.equals(attendues)) {
            return "étapes " + citees(ouvertes) + " à l'ouverture, " + citees(attendues) + " dans le modèle";
        }
        Object etat = etats.get(td.workflow().champEtat());
        return td.transition().depuis().contains(etat) ? null : "la transition ne part plus de l'état « " + etat + " »";
    }

    private static String citees(List<String> libelles) {
        return libelles.isEmpty() ? "(aucune)" : libelles.stream().map(l -> "« " + l + " »").collect(Collectors.joining(", "));
    }

    /** États (par champ d'état) des enregistrements non supprimés de l'entité qui ont un circuit ouvert, par identifiant. */
    private static Map<String, Map<String, Object>> vivants(JdbcTemplate jdbc, Entite e, Workflows workflows) {
        List<String> champs = workflows.de(e.ref()).stream().map(Workflows.Workflow::champEtat).distinct().toList();
        List<String> colonnes = new ArrayList<>(List.of("CAST(t." + citer(Nommage.ID) + " AS text)"));
        champs.forEach(champ -> colonnes.add("t." + citer(Nommage.colonne(e.membre(champ)))));
        Map<String, Map<String, Object>> vivants = new LinkedHashMap<>();
        jdbc.query("SELECT " + String.join(", ", colonnes) + " FROM " + citer(Nommage.table(e)) + " t WHERE "
                + (e.comportements().suppressionLogique() ? "NOT t." + citer(Nommage.SUPPRIME) + " AND " : "")
                + "EXISTS (SELECT 1 FROM " + citer(Nommage.TABLE_APPROBATIONS) + " a WHERE a.\"statut\" = '" + Approbation.OUVERTE
                + "' AND a.\"entite\" = ? AND a.\"enregistrement\" = t." + citer(Nommage.ID) + ")", ligne -> {
                    Map<String, Object> etats = new LinkedHashMap<>();
                    for (int i = 0; i < champs.size(); i++) {
                        etats.put(champs.get(i), ligne.getString(i + 2));
                    }
                    vivants.put(ligne.getString(1), etats);
                }, e.ref());
        return vivants;
    }
}
