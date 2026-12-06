package defar.socle.moteur;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.json.Json;
import defar.socle.modele.Entite;
import defar.socle.modele.JeuDeDonnees;
import defar.socle.modele.Membre;
import defar.socle.moteur.Ecriture.Options;

/**
 * Chargement de jeux de données : données de référence du modèle à la mise en service, jeu d'essai et
 * données d'un scénario en mode essai (portage de {@code charger}, {@code installer} et
 * {@code reinitialiser} du moteur de référence). Les identifiants se déduisent des données, comme sur
 * le moteur de référence : un même jeu donne les mêmes identifiants sur toutes les cibles.
 */
public final class Chargement {

    private final Moteur moteur;
    private final Ecriture ecriture;

    /** Ligne à charger, et l'identifiant qu'aura son enregistrement. */
    private record EnAttente(Entite entite, Map<String, Object> ligne, String id) {
    }

    Chargement(Moteur moteur, Ecriture ecriture) {
        this.moteur = moteur;
        this.ecriture = ecriture;
    }

    /** Mise en service : charge les données de référence du modèle. */
    public Map<String, Map<String, Object>> installer() {
        return moteur.transaction(() -> charger(moteur.modele.donneesDeReference(), new LinkedHashMap<>()));
    }

    /**
     * Mode essai : repart de tables vides, fige l'horloge et recharge les données de référence, le jeu
     * d'essai et les données supplémentaires. Rend la table des noms ({@code _ref}) → {@code { entity, id }}.
     *
     * @param horloge instant sur lequel figer l'horloge, ou {@code null} pour celui du jeu d'essai
     */
    public Map<String, Map<String, Object>> reinitialiser(Object horloge, List<JeuDeDonnees> donnees) {
        if (!moteur.modeEssai()) {
            throw Probleme.introuvable("le mode essai n'est pas actif");
        }
        Object instant = horloge != null ? horloge : moteur.essai().horloge();
        return moteur.transaction(() -> {
            moteur.magasin.vider();
            moteur.nonImplementes().clear();
            moteur.figerHorloge(instant);
            Map<String, Map<String, Object>> noms = new LinkedHashMap<>();
            charger(moteur.modele.donneesDeReference(), noms);
            charger(moteur.essai().donnees(), noms);
            charger(donnees, noms);
            return noms;
        });
    }

    /**
     * Charge des jeux de données sans contrôle, dans la transaction en cours : les relations se désignent
     * par la clé métier de la cible ou par {@code { ref: nom }}. Complète et rend la table des noms.
     */
    Map<String, Map<String, Object>> charger(List<JeuDeDonnees> jeux, Map<String, Map<String, Object>> noms) {
        // Première passe : identifiants et noms ; seconde : valeurs (les relations se résolvent alors toutes).
        List<EnAttente> attente = new ArrayList<>();
        Map<String, Long> rangs = new HashMap<>();
        for (JeuDeDonnees jeu : jeux) {
            Entite e = moteur.entite(jeu.entite());
            for (Map<String, Object> ligne : jeu.lignes()) {
                String id = identifiant(e, ligne, rangs);
                if (ligne.get("_ref") instanceof String nom) {
                    Map<String, Object> designe = new LinkedHashMap<>();
                    designe.put("entity", e.ref());
                    designe.put("id", id);
                    noms.put(nom, designe);
                }
                attente.add(new EnAttente(e, ligne, id));
            }
        }
        for (EnAttente a : attente) {
            Map<String, Object> valeurs = valeursDeLigne(a.entite(), a.ligne(), attente, noms);
            // Une ligne déjà chargée (même clé métier) est mise à jour : c'est ainsi que se rechargent les données de référence.
            Map<String, Object> existant = moteur.magasin.lire(a.entite(), a.id());
            if (existant != null) {
                Map<String, Object> remplace = new LinkedHashMap<>(existant);
                remplace.putAll(ecriture.normaliser(a.entite(), valeurs, false));
                remplace.put(Magasin.SUPPRIME, false);
                remplace.put(Magasin.VERSION, ((Number) existant.get(Magasin.VERSION)).intValue() + 1);
                moteur.magasin.remplacer(a.entite(), remplace);
            } else {
                ecriture.creer(Session.SYSTEME, a.entite(), valeurs, new Options(true, false, true, a.id()));
            }
        }
        // Les enregistrements chargés dans un état en attente d'approbation ouvrent leur circuit, sans notification.
        for (EnAttente a : attente) {
            moteur.processus().ouvrirCircuits(a.entite().ref(), a.id(), Session.SYSTEME, true);
        }
        return noms;
    }

    private String identifiant(Entite e, Map<String, Object> ligne, Map<String, Long> rangs) {
        if (ligne.get("_ref") instanceof String nom && !nom.isEmpty()) {
            return Identifiants.deTexte(e.ref() + "/ref:" + nom);
        }
        if (e.cle() != null && ligne.containsKey(e.cle())) {
            String cle = Cles.de(e, ligne.get(e.cle()));
            return Identifiants.deTexte(e.ref() + "/cle:" + (cle != null ? cle : Moteur.texte(ligne.get(e.cle()))));
        }
        long rang = rangs.computeIfAbsent(e.ref(), ref -> moteur.magasin.nombreDeLignes(e));
        rangs.put(e.ref(), rang + 1);
        return Identifiants.deTexte(e.ref() + "/rang:" + rang);
    }

    /** Valeurs d'une ligne : relations résolues ; composition : lignes des enfants, résolues de même. */
    private Map<String, Object> valeursDeLigne(Entite e, Map<String, Object> ligne, List<EnAttente> attente, Map<String, Map<String, Object>> noms) {
        Map<String, Object> valeurs = new LinkedHashMap<>();
        for (Map.Entry<String, Object> donnee : ligne.entrySet()) {
            String nom = donnee.getKey();
            if (nom.equals("_ref")) {
                continue;
            }
            Membre m = e.membre(nom);
            if (m == null || m.cache()) {
                throw Probleme.mauvaiseRequete("jeu de données : « " + nom + " » n'est ni un attribut ni une relation de « " + e.nom() + " »");
            }
            valeurs.put(nom, valeurDeLigne(m, donnee.getValue(), attente, noms));
        }
        return valeurs;
    }

    @SuppressWarnings("unchecked")
    private Object valeurDeLigne(Membre m, Object v, List<EnAttente> attente, Map<String, Map<String, Object>> noms) {
        if (!m.estRelation()) {
            return v;
        }
        Entite cible = moteur.modele.entite(m.cible());
        List<?> liste = v instanceof List<?> donnee ? donnee : null;
        if (!m.composition()) {
            return liste != null ? liste.stream().map(x -> resoudre(cible, x, attente, noms)).toList() : resoudre(cible, v, attente, noms);
        }
        List<Object> enfants = new ArrayList<>();
        for (Object enfant : liste == null ? List.of() : liste) {
            enfants.add(valeursDeLigne(cible, (Map<String, Object>) enfant, attente, noms));
        }
        return enfants;
    }

    /** Identifiant de l'enregistrement que désigne une valeur de relation d'un jeu de données. */
    private String resoudre(Entite cible, Object valeur, List<EnAttente> attente, Map<String, Map<String, Object>> noms) {
        if (valeur == null) {
            return null;
        }
        boolean parNom = valeur instanceof Map<?, ?> objet && objet.size() == 1 && objet.get("ref") instanceof String;
        String id = parNom
                ? (noms.get(((Map<?, ?>) valeur).get("ref")) == null ? null : (String) noms.get(((Map<?, ?>) valeur).get("ref")).get("id"))
                : parCle(cible, valeur, attente);
        if (id == null) {
            throw Probleme.mauvaiseRequete("jeu de données : " + Json.ecrire(valeur) + " ne désigne aucun enregistrement de " + cible.ref());
        }
        return id;
    }

    private String parCle(Entite cible, Object cle, List<EnAttente> attente) {
        if (cible.cle() == null) {
            return null;
        }
        String voulue = Cles.de(cible, cle);
        if (voulue == null) {
            return null;
        }
        for (EnAttente a : attente) {
            if (a.entite() == cible && a.ligne().containsKey(cible.cle()) && voulue.equals(Cles.de(cible, a.ligne().get(cible.cle())))) {
                return a.id();
            }
        }
        Requete requete = new Requete(moteur.modele, cible);
        Map<String, Object> trouve = moteur.magasin.premier(requete.si(moteur.magasin.vaut(requete, cible.membre(cible.cle()), Cles.pourRequete(cible, cle))));
        return trouve == null ? null : (String) trouve.get(Magasin.ID);
    }
}
