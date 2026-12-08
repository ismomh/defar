package defar.socle.processus;

import static defar.socle.donnees.Nommage.citer;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Nommage;
import defar.socle.expressions.Temps;
import defar.socle.modele.Entite;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Probleme;
import defar.socle.primitives.Echeances;

/**
 * Minuteurs (docs/execution.md, « Minuteurs » ; portage du branchement de {@code src/execution/minuteurs.js}).
 * État dans {@code defar_minuteur} : initialisé par {@code INSERT … ON CONFLICT DO NOTHING}, hors du passage ;
 * à chaque passage, chaque minuteur dans sa propre transaction, sa ligne relue {@code FOR UPDATE SKIP LOCKED}
 * (tenue par une autre instance : minuteur suivant). Les événements d'une exécution sont écrits dans la
 * transaction qui avance {@code derniere} : une échéance produit ses événements exactement une fois, même
 * avec plusieurs instances. Horloge : celle de l'application à l'essai, celle de la base en production.
 */
final class Minuteurs {

    private static final Logger JOURNAL = LoggerFactory.getLogger(Minuteurs.class);
    /** Enregistrements retenus au plus par un minuteur forEach ; au-delà, l'exécution échoue. */
    static final int MAX_ENREGISTREMENTS_PAR_MINUTEUR = 10_000;
    private static final String TABLE = citer(Nommage.TABLE_MINUTEURS);

    private final Moteur moteur;
    private final JdbcTemplate jdbc;
    private final Evenements evenements;
    private final ZoneId fuseau;

    Minuteurs(Moteur moteur, Evenements evenements) {
        this.moteur = moteur;
        this.jdbc = moteur.magasin().jdbc();
        this.evenements = evenements;
        this.fuseau = moteur.modele().app().fuseau();
    }

    private List<Map<String, Object>> definitions() {
        return moteur.modele().minuteurs();
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> periodicite(Map<String, Object> t) {
        return (Map<String, Object>) t.get("schedule");
    }

    /** Instant de référence : l'horloge de l'application à l'essai, celle de la base en production (à la milliseconde). */
    Instant maintenant() {
        if (moteur.modeEssai()) {
            return moteur.maintenant();
        }
        return jdbc.queryForObject("SELECT now()", OffsetDateTime.class).toInstant().truncatedTo(ChronoUnit.MILLIS);
    }

    private static Timestamp horodatage(Instant instant) {
        return Timestamp.from(instant);
    }

    /** Initialise l'état des minuteurs qui n'en ont pas : dernière échéance passée, sans exécution. */
    void initialiser() {
        if (definitions().isEmpty()) {
            return;
        }
        moteur.transaction(() -> {
            Instant t = maintenant();
            for (Map<String, Object> m : definitions()) {
                Echeances.Etat etat = Echeances.initial((String) m.get("fingerprint"), periodicite(m), t, fuseau);
                inserer((String) m.get("id"), etat);
            }
            return null;
        });
    }

    private void inserer(String id, Echeances.Etat etat) {
        jdbc.update("INSERT INTO " + TABLE + " (\"id\", \"empreinte\", \"derniere\", \"executions\") VALUES (?, ?, ?, ?) ON CONFLICT (\"id\") DO NOTHING",
                id, etat.empreinte(), horodatage(etat.derniere()), etat.executions());
    }

    /** Ligne d'un minuteur relue sans attendre ; {@code null} si elle est absente ou tenue par une autre instance. */
    private Echeances.Etat lireVerrouille(String id) {
        List<Echeances.Etat> lignes = jdbc.query("SELECT \"empreinte\", \"derniere\", \"executions\" FROM " + TABLE
                + " WHERE \"id\" = ? FOR UPDATE SKIP LOCKED", (l, n) -> new Echeances.Etat(l.getString("empreinte"),
                        l.getObject("derniere", OffsetDateTime.class).toInstant(), l.getInt("executions")), id);
        return lignes.isEmpty() ? null : lignes.get(0);
    }

    private boolean existe(String id) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM " + TABLE + " WHERE \"id\" = ?)", Boolean.class, id));
    }

    private void ecrire(String id, Echeances.Etat etat) {
        jdbc.update("UPDATE " + TABLE + " SET \"empreinte\" = ?, \"derniere\" = ?, \"executions\" = ? WHERE \"id\" = ?", etat.empreinte(),
                horodatage(etat.derniere()), etat.executions(), id);
    }

    /**
     * Passage des minuteurs : chacun dans sa propre transaction. Une exécution en échec est annulée jusqu'à son
     * point de reprise, consignée ({@code minuteur}, code, message) et consomme quand même l'échéance ; une erreur
     * transitoire de la base annule tout, l'échéance sera reprise au passage suivant. Un minuteur en échec
     * n'empêche jamais les autres. Les événements émis sont livrés ensuite, par l'appelant.
     */
    void passer() {
        for (Map<String, Object> m : definitions()) {
            String id = (String) m.get("id");
            try {
                moteur.transaction(() -> {
                    passer(m, id);
                    return null;
                });
            } catch (RuntimeException e) {
                JOURNAL.warn("Minuteur {} : passage interrompu{}, repris au passage suivant", id,
                        ErreursTransitoires.est(e) ? " par une erreur transitoire de la base" : "", e);
                if (moteur.modeEssai() && !ErreursTransitoires.est(e)) {
                    throw e;
                }
            }
        }
    }

    private void passer(Map<String, Object> m, String id) {
        Instant t = maintenant();
        String empreinte = (String) m.get("fingerprint");
        Echeances.Etat avant = lireVerrouille(id);
        if (avant == null) {
            if (!existe(id)) {
                inserer(id, Echeances.initial(empreinte, periodicite(m), t, fuseau));
            }
            return; // absente : initialisée sans exécution ; tenue ailleurs : minuteur suivant
        }
        Echeances.Passage passage = Echeances.apresPassage(avant, empreinte, periodicite(m), t, fuseau);
        if (passage.executer()) {
            try {
                // À l'instant du passage (horloge de la base en production) : filtre, from et horodatage compris.
                moteur.magasin().pointDeReprise(() -> moteur.aLInstant(t, () -> {
                    executer(m);
                    return null;
                }));
            } catch (RuntimeException e) {
                if (ErreursTransitoires.est(e)) {
                    throw e;
                }
                Probleme probleme = e instanceof Probleme p ? p : null;
                if (probleme == null) {
                    JOURNAL.warn("Minuteur {} : exécution en échec, l'échéance est consommée", id, e);
                }
                evenements.consignerEchec(id, null, null, null, probleme != null ? probleme.code() : "internal", e.getMessage(),
                        probleme != null ? probleme.erreurs() : List.of());
            }
        }
        if (!passage.etat().equals(avant)) {
            ecrire(id, passage.etat());
        }
    }

    /**
     * Exécution d'un minuteur, à l'instant du passage ({@link Moteur#aLInstant}) : sans forEach, un événement sans enregistrement, chaque
     * champ à {@code null} ; avec forEach, un événement par enregistrement vivant que retient la règle (lu sans
     * droits, au plus {@link #MAX_ENREGISTREMENTS_PAR_MINUTEUR}). Profondeur 0.
     */
    private void executer(Map<String, Object> m) {
        String emit = (String) m.get("emit");
        if (!(m.get("forEach") instanceof Map<?, ?> pourChaque)) {
            evenements.emettre(emit, evenements.chargeVide(emit), null, 0);
            return;
        }
        Entite entite = moteur.modele().entite((String) pourChaque.get("entity"));
        List<Map<String, Object>> retenus = moteur.retenusParLaRegle(entite, (String) pourChaque.get("filter"), MAX_ENREGISTREMENTS_PAR_MINUTEUR + 1);
        if (retenus.size() > MAX_ENREGISTREMENTS_PAR_MINUTEUR) {
            throw new Probleme(500, "trop-d-enregistrements", "le minuteur retient plus que les " + MAX_ENREGISTREMENTS_PAR_MINUTEUR
                    + " enregistrements admis");
        }
        for (Map<String, Object> enr : retenus) {
            evenements.emettreDepuis(emit, entite, enr, 0);
        }
    }

    /** Horloge d'essai ramenée avant la dernière échéance traitée : celle-ci recule, sans exécution. */
    void recaler() {
        if (definitions().isEmpty()) {
            return;
        }
        moteur.transaction(() -> {
            Instant t = maintenant();
            for (Map<String, Object> m : definitions()) {
                String id = (String) m.get("id");
                Echeances.Etat etat = lireVerrouille(id);
                if (etat == null) {
                    continue;
                }
                Echeances.Etat recale = Echeances.recale(etat, periodicite(m), t, fuseau);
                if (!recale.equals(etat)) {
                    ecrire(id, recale);
                }
            }
            return null;
        });
    }

    /** État servi par {@code GET /api/essai/minuteurs} : {@code { id, last, next, runs }}, dans l'ordre du modèle. */
    List<Map<String, Object>> etat() {
        Instant t = maintenant();
        List<Map<String, Object>> items = new ArrayList<>();
        for (Map<String, Object> m : definitions()) {
            String id = (String) m.get("id");
            List<Map<String, Object>> lignes = jdbc.query("SELECT \"derniere\", \"executions\" FROM " + TABLE + " WHERE \"id\" = ?", (l, n) -> {
                Map<String, Object> ligne = new LinkedHashMap<>();
                ligne.put("last", Temps.iso(l.getObject("derniere", OffsetDateTime.class).toInstant()));
                ligne.put("runs", l.getInt("executions"));
                return ligne;
            }, id);
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", id);
            item.put("last", lignes.isEmpty() ? null : lignes.get(0).get("last"));
            item.put("next", Temps.iso(Echeances.prochaine(periodicite(m), t, fuseau)));
            item.put("runs", lignes.isEmpty() ? 0 : lignes.get(0).get("runs"));
            items.add(item);
        }
        return items;
    }

    /** Oublie l'état des minuteurs (horloge d'essai libérée : réinitialisation à l'heure réelle). */
    void oublier() {
        jdbc.update("DELETE FROM " + TABLE);
    }

    static ZoneOffset utc() {
        return ZoneOffset.UTC;
    }
}
