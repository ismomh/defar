package defar.socle.moteur;

import static defar.socle.donnees.Nommage.citer;

import java.util.Map;
import java.util.TreeMap;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.jdbc.core.JdbcTemplate;

import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;

/**
 * Hors essai : au démarrage, après la vérification de la base, chaque compteur des références séquentielles est porté
 * au plus grand numéro déjà en base qui suit le format, période par période ({@code valeur = max(valeur, n)}, la règle
 * du chargement ; docs/execution.md, « Références séquentielles » ; docs/conception-documents.md, section 5).
 *
 * <p>C'est ce qui rend sûr un attribut texte en service qui <em>devient</em> numéroté (definirReferenceSequentielle) :
 * ses valeurs saisies à la main qui suivent déjà le format (« DS-2027-0001 ») avancent le compteur, si bien que la
 * première attribution ne rend pas un numéro déjà pris, que l'unicité d'office refuserait à chaque fois (la transaction
 * annulée remettrait le compteur en arrière, sans fin). Une valeur qui ne suit pas le format n'avance rien. Les lignes
 * supprimées (logiquement) comptent : un numéro n'est jamais réutilisé. Le portage est idempotent ({@code GREATEST}) :
 * deux instances qui démarrent ensemble, ou un démarrage suivant, ne changent rien de plus. La reprise de données
 * (chantier 3) suivra le même chemin.
 */
public final class CompteursAuDemarrage implements SmartInitializingSingleton {

    private static final Logger JOURNAL = LoggerFactory.getLogger(CompteursAuDemarrage.class);

    private final JdbcTemplate jdbc;
    private final Modele modele;

    /** @param verification la vérification de la base, faite avant (ou {@code null}) */
    public CompteursAuDemarrage(JdbcTemplate jdbc, Modele modele, Object verification) {
        this.jdbc = jdbc;
        this.modele = modele;
    }

    @Override
    public void afterSingletonsInstantiated() {
        int portes = porter(jdbc, modele);
        if (portes > 0) {
            JOURNAL.info("Références séquentielles : {} compteur(s) porté(s) au plus grand numéro déjà en base", portes);
        }
    }

    /**
     * Porte les compteurs de chaque attribut numéroté du modèle depuis les valeurs en base ; rend le nombre de compteurs
     * (attribut, période) qu'une valeur au format a portés (au moins à leur valeur, peut-être sans les changer).
     */
    public static int porter(JdbcTemplate jdbc, Modele modele) {
        int portes = 0;
        for (Entite e : modele.entites().values()) {
            for (Membre m : e.membres().values()) {
                String format = m.estAttribut() ? m.formatDeSequence() : null;
                if (format == null) {
                    continue;
                }
                String colonne = citer(Nommage.colonne(m));
                Map<String, Long> rangs = new TreeMap<>();
                jdbc.query("SELECT DISTINCT " + colonne + " FROM " + citer(Nommage.table(e)) + " WHERE " + colonne + " IS NOT NULL", ligne -> {
                    Numerotation.Lu lu = Numerotation.relire(format, ligne.getString(1));
                    if (lu != null) {
                        rangs.merge(lu.periode(), lu.n(), Math::max);
                    }
                });
                for (Map.Entry<String, Long> rang : rangs.entrySet()) {
                    Magasin.porterCompteur(jdbc, Numerotation.attribut(e.ref(), m.nom()), rang.getKey(), rang.getValue());
                    portes++;
                }
            }
        }
        return portes;
    }
}
