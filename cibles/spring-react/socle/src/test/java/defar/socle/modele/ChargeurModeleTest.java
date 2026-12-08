package defar.socle.modele;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;

import defar.socle.json.Json;

class ChargeurModeleTest {

    private final Modele modele = Modeles.gestionSalles();

    private static Modele charger(String json) {
        return ChargeurModele.charger(new ByteArrayInputStream(json.getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    void application() {
        Application app = modele.app();
        assertEquals("gestion-salles", app.nom());
        assertEquals("Gestion des salles", app.libelle());
        assertEquals(ZoneId.of("Africa/Dakar"), app.fuseau());
        assertEquals("XOF", app.devise());
        assertEquals("keycloak", app.fournisseurIdentite());
        assertEquals(new Application.Utilisateurs("rh-socle:Agent", "matricule", "email", null), app.utilisateurs());
    }

    @Test
    void entitesEtMembres() {
        assertEquals(List.of("reservations:TypeSalle", "reservations:Salle", "reservations:Reservation", "rh-socle:Structure", "rh-socle:Agent"),
                List.copyOf(modele.entites().keySet()));
        Entite reservation = modele.entite("reservations:Reservation");
        assertEquals("Réservation", reservation.singulier());
        assertEquals("objet", reservation.affichage());
        assertTrue(reservation.comportements().suppressionLogique());
        assertEquals(List.of("reservations:pasDeChevauchement"), reservation.validations());
        assertEquals(2, reservation.contraintes().size());
        assertEquals(List.of("objet", "debut", "fin", "participants", "statut", "commentaire", "duree", "salle", "demandeur"),
                List.copyOf(reservation.membres().keySet()));

        Membre statut = reservation.membre("statut");
        assertEquals(TypeAttribut.ENUM, statut.type());
        assertEquals("reservations:StatutReservation", statut.enumeration());
        assertEquals("BROUILLON", statut.defaut());
        assertTrue(statut.etat());
        assertTrue(statut.lectureSeule());

        Membre duree = reservation.membre("duree");
        assertTrue(duree.estCalcule());
        assertEquals(Json.lire("{\"hoursBetween\":[{\"var\":\"debut\"},{\"var\":\"fin\"}]}"), duree.calcul().expr().arbre());

        Membre demandeur = reservation.membre("demandeur");
        assertEquals(SorteRelation.MANY_TO_ONE, demandeur.relation());
        assertEquals("rh-socle:Agent", demandeur.cible());
        assertNull(demandeur.defaut());
        assertEquals(Json.lire("{\"currentUser\":[]}"), demandeur.defautCalcule().arbre());

        Membre type = modele.entite("reservations:Salle").membre("type");
        assertTrue(type.reference());
        assertTrue(type.versUn());
        assertEquals(Json.lire("1"), modele.entite("reservations:Salle").membre("capacite").option("min"));
        assertEquals(List.of("BROUILLON", "SOUMISE", "VALIDEE", "REJETEE", "ANNULEE"), modele.enumerations().get("reservations:StatutReservation").codes());
    }

    @Test
    void cotePorteurDUneRelation() {
        Entite salle = modele.entite("reservations:Salle");
        Entite reservation = modele.entite("reservations:Reservation");
        assertTrue(modele.porteLaRelation(reservation, reservation.membre("salle")));
        assertFalse(modele.porteLaRelation(salle, salle.membre("reservations")));
    }

    @Test
    void reglesRolesEtPartiesAImplementer() {
        assertEquals(Regle.Sorte.PLATEFORME, modele.regles().get("currentUser").sorte());
        Regle chevauchement = modele.regles().get("reservations:pasDeChevauchement");
        assertEquals(Regle.Sorte.A_IMPLEMENTER, chevauchement.sorte());
        assertEquals(Usage.VALIDATION, chevauchement.usage());
        assertEquals("reservations:rules.pasDeChevauchement", chevauchement.element());
        assertEquals("La salle est déjà réservée sur ce créneau", chevauchement.message());
        assertTrue(modele.regles().values().stream().anyMatch(regle -> regle.sorte() == Regle.Sorte.EXPRESSION && regle.expr() != null));

        RoleModule.Droits droits = modele.rolesDeModule().get("reservations:demandeur").entites().get("reservations:Reservation");
        assertEquals(NiveauAcces.WRITE, droits.acces());
        assertTrue(droits.creer());
        assertEquals("currentUser", droits.filtre().regle());
        assertEquals(Map.of("field", "demandeur"), droits.filtre().avec());
        assertEquals(NiveauAcces.NONE, modele.rolesDeModule().get("rh-socle:lecteur").entites().get("rh-socle:Agent").attributs().get("email"));

        assertEquals(Set.of("reservations:rules.pasDeChevauchement", "reservations:subscriptions.liberer-salles-agent-parti",
                "rh-socle:rules.managerOf", "rh-socle:rules.sameStructureAs", "business-lifecycle:rules.awaitingDecision"),
                Set.copyOf(modele.aImplementer().stream().map(PartieAImplementer::element).toList()));
        assertEquals(1, modele.donneesDeReference().size());
        assertEquals(3, modele.donneesDeReference().get(0).lignes().size());
    }

    @Test
    void rubriquesGardeesTellesQuelles() {
        assertEquals(9, modele.ecrans().size());
        assertNotNull(modele.workflows().get(0).get("transitions"));
        assertFalse(modele.fonctionnalites().isEmpty());
        assertFalse(modele.evenements().isEmpty());
        assertFalse(modele.abonnements().isEmpty());
        assertFalse(modele.roles().isEmpty());
        assertFalse(modele.menu().isEmpty());
    }

    @Test
    void leModeleEstImmuable() {
        assertThrows(UnsupportedOperationException.class, () -> modele.entites().clear());
        assertThrows(UnsupportedOperationException.class, () -> modele.entite("reservations:Salle").membres().clear());
        assertThrows(UnsupportedOperationException.class, () -> modele.ecrans().values().iterator().next().put("x", 1));
        assertThrows(UnsupportedOperationException.class, () -> modele.workflows().add(Map.of()));
    }

    @Test
    void formeInattendue() {
        assertEquals("modèle résolu (flux) : format « defar-modele/3 » inconnu, « defar-modele/1 » ou « defar-modele/2 » attendu",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/3\"}")).getMessage());
        assertEquals("modèle résolu (flux) : un modèle defar-modele/2 porte la liste « capabilities »",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/2\"}")).getMessage());
        assertEquals("modèle résolu (flux) : le socle ne sait pas exécuter element:x:y/1 : capacité requise par le modèle",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/2\",\"capabilities\":[\"timers/1\",\"element:x:y/1\"]}"))
                        .getMessage());
        assertEquals("modèle résolu (flux) : rubrique inconnue dans un modèle defar-modele/1 : timers",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/1\",\"timers\":[]}")).getMessage());
        assertEquals("modèle résolu (flux) : rubrique inconnue dans un modèle defar-modele/1 : settings",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/1\",\"settings\":{}}")).getMessage());
        assertEquals("modèle résolu (flux) : le socle ne sait pas exécuter settings/2 : capacité requise par le modèle",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/2\",\"capabilities\":[\"settings/2\"]}")).getMessage());
        assertEquals("modèle résolu (flux) : rubriques inconnues dans un modèle defar-modele/2 : jobs, extra",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/2\",\"capabilities\":[],\"jobs\":[],\"extra\":1}"))
                        .getMessage());
        assertEquals("modèle résolu (flux) : motif hors du sous-ensemble sans retour arrière : m:s op : ^(a|b)$",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/2\",\"capabilities\":[\"services/1\"],"
                        + "\"services\":{\"m:s\":{\"operations\":{\"op\":{\"body\":{\"type\":\"string\",\"pattern\":\"^(a|b)$\"}}}}}}")).getMessage());
        assertEquals("modèle résolu : « app » : objet exigé",
                assertThrows(ErreurModele.class, () -> charger("{\"format\":\"defar-modele/1\"}")).getMessage());
        String entite = "{\"format\":\"defar-modele/1\",\"app\":{\"name\":\"x\",\"locale\":{\"language\":\"fr\",\"timezone\":\"UTC\"}},"
                + "\"entities\":{\"m:E\":{\"module\":\"m\",\"name\":\"E\",\"label\":{\"singular\":\"E\",\"plural\":\"E\"},\"behaviors\":{},"
                + "\"members\":{\"a\":{\"kind\":\"attribute\",\"type\":\"couleur\"}}}}}";
        assertEquals("modèle résolu : « entities.m:E.members.a.type » : type d'attribut inconnu : couleur",
                assertThrows(ErreurModele.class, () -> charger(entite)).getMessage());
        assertTrue(assertThrows(ErreurModele.class, () -> charger("{")).getMessage().startsWith("modèle résolu illisible"));
    }
}
