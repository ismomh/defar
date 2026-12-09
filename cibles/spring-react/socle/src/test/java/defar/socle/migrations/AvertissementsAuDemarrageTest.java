package defar.socle.migrations;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;

import java.lang.reflect.Method;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.condition.ConditionalOnBooleanProperty;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Profile;

import defar.socle.configuration.SocleMoteurAutoConfiguration;
import defar.socle.moteur.Moteur;

/**
 * Avertissements de démarrage en production (docs/conception-cloisonnement.md, décision 8 ; section 9) : « le rôle
 * … ne vaut pour personne » se journalise une fois le contexte prêt, y compris quand l'installation des données
 * de référence est coupée ({@code defar.donnees-de-reference.installer=false}).
 */
class AvertissementsAuDemarrageTest {

    @Test
    void lesAvertissementsSontJournalisesUneFoisLeContextePret() {
        AtomicInteger appels = new AtomicInteger();
        List<String> lignes = List.of("le rôle acces:demandeur-nord est réservé à la structure « SITE-NORD », absente des données : le rôle ne vaut pour personne");
        new ApplicationContextRunner()
                .withBean(AvertissementsAuDemarrage.class, () -> new AvertissementsAuDemarrage(() -> { appels.incrementAndGet(); return lignes; }))
                .run(contexte -> {
                    assertEquals(1, appels.get(), "journalisés une fois, au rafraîchissement du contexte");
                    assertEquals(lignes, contexte.getBean(AvertissementsAuDemarrage.class).journaliser());
                });
    }

    @Test
    void unControleImpossibleEstUnAvertissementEtNonUnEchecDuDemarrage() {
        AvertissementsAuDemarrage a = new AvertissementsAuDemarrage(() -> { throw new IllegalStateException("table absente"); });
        assertEquals(List.of("contrôle des rôles réservés à une structure impossible : table absente"), a.journaliser());
    }

    @Test
    void leComposantNeDependPasDeLInstallationDesDonneesDeReference() throws NoSuchMethodException {
        Method avertissements = SocleMoteurAutoConfiguration.class.getDeclaredMethod("avertissementsAuDemarrage", Moteur.class);
        assertNull(avertissements.getAnnotation(ConditionalOnBooleanProperty.class), "présent même avec defar.donnees-de-reference.installer=false");
        assertArrayEquals(new String[] {"!essai"}, avertissements.getAnnotation(Profile.class).value());
        Method donnees = SocleMoteurAutoConfiguration.class.getDeclaredMethod("donneesDeReferenceAuDemarrage", Moteur.class,
                org.springframework.jdbc.core.JdbcTemplate.class, org.springframework.beans.factory.ObjectProvider.class);
        assertNotNull(donnees.getAnnotation(ConditionalOnBooleanProperty.class), "l'installation des données de référence se coupe, elle");
    }
}
