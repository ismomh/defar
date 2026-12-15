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
import defar.socle.modele.Ressources;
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

    /** Ligne de données de référence prise en compte par {@link #installerManquantes} : créée, ou trouvée déjà là. */
    public record LigneInstallee(String entite, String identite, String id, boolean creee) {
    }

    /**
     * Production : installe, dans la transaction en cours, les lignes des données de référence qui ne l'ont
     * jamais été ({@code installees} : « entité/identité » des lignes déjà prises en compte). L'identité d'une
     * ligne est sa clé métier ({@code cle:…}), son nom ({@code ref:…}) ou son rang dans le jeu ({@code rang:…}) :
     * elle survit au renommage de l'entité (l'identifiant de l'enregistrement, lui, dérive de sa référence) ;
     * l'identifiant d'un enregistrement créé est celui du moteur de référence installé dans une base vide. Une ligne dont l'enregistrement existe déjà (même identifiant,
     * ou même clé métier : saisi à la main avant cette installation) n'est pas réécrite, seulement prise en
     * compte. Une ligne qui désigne un enregistrement introuvable est laissée de côté (journal), et retentée
     * au démarrage suivant. Rend les lignes prises en compte, à consigner par l'appelant.
     */
    public List<LigneInstallee> installerManquantes(java.util.Set<String> installees, java.util.function.Consumer<String> journal) {
        return moteur.pendantUnChargement(() -> installerLesManquantes(installees, journal));
    }

    private List<LigneInstallee> installerLesManquantes(java.util.Set<String> installees, java.util.function.Consumer<String> journal) {
        List<EnAttente> toutes = new ArrayList<>();
        Map<EnAttente, String> identites = new HashMap<>();
        Map<String, Long> rangs = new HashMap<>();
        for (JeuDeDonnees jeu : moteur.modele.donneesDeReference()) {
            Entite e = moteur.entite(jeu.entite());
            for (Map<String, Object> ligne : jeu.lignes()) {
                String id;
                String identite;
                if (ligne.get("_ref") instanceof String nom && !nom.isEmpty()) {
                    id = identifiant(e, ligne, rangs);
                    identite = "ref:" + nom;
                } else if (e.cle() != null && ligne.containsKey(e.cle())) {
                    id = identifiant(e, ligne, rangs);
                    String cle = Cles.de(e, ligne.get(e.cle()));
                    identite = "cle:" + (cle != null ? cle : Moteur.texte(ligne.get(e.cle())));
                } else {
                    // Rang dans le jeu, pas dans la table : une base en service a déjà d'autres enregistrements.
                    long rang = rangs.merge(e.ref(), 1L, Long::sum) - 1;
                    id = Identifiants.deTexte(e.ref() + "/rang:" + rang);
                    identite = "rang:" + rang;
                }
                EnAttente a = new EnAttente(e, ligne, id);
                toutes.add(a);
                identites.put(a, identite);
            }
        }
        List<LigneInstallee> prises = new ArrayList<>();
        List<EnAttente> aCreer = new ArrayList<>();
        Map<String, Map<String, Object>> noms = new LinkedHashMap<>();
        for (EnAttente a : toutes) {
            String identite = identites.get(a);
            boolean dejaPrise = installees.contains(a.entite().ref() + "/" + identite);
            String reel = existant(a);
            if (dejaPrise || reel != null) {
                if (!dejaPrise) {
                    prises.add(new LigneInstallee(a.entite().ref(), identite, reel, false));
                }
                if (reel != null && a.ligne().get("_ref") instanceof String nom) {
                    noms.put(nom, Map.of("entity", a.entite().ref(), "id", reel));
                }
                continue;
            }
            if (a.ligne().get("_ref") instanceof String nom) {
                noms.put(nom, Map.of("entity", a.entite().ref(), "id", a.id()));
            }
            aCreer.add(a);
        }
        List<EnAttente> creees = new ArrayList<>();
        for (EnAttente a : aCreer) {
            Map<String, Object> valeurs;
            try {
                valeurs = valeursDeLigne(a.entite(), a.ligne(), a.id(), aCreer, noms);
            } catch (Probleme probleme) {
                journal.accept("donnée de référence de « " + a.entite().ref() + " » laissée de côté : " + probleme.getMessage());
                continue;
            }
            ecriture.creer(Session.SYSTEME, a.entite(), valeurs, new Options(true, false, true, a.id()));
            creees.add(a);
            prises.add(new LigneInstallee(a.entite().ref(), identites.get(a), a.id(), true));
        }
        for (EnAttente a : creees) {
            Map<String, Object> enr = moteur.magasin.lire(a.entite(), a.id());
            if (enr != null) {
                moteur.porterCompteurs(a.entite(), enr);
            }
        }
        for (EnAttente a : creees) {
            moteur.processus().ouvrirCircuits(a.entite().ref(), a.id(), Session.SYSTEME, true);
        }
        return prises;
    }

    /** Identifiant de l'enregistrement déjà là pour une ligne de référence (même identifiant, ou même clé métier), ou {@code null}. */
    private String existant(EnAttente a) {
        if (moteur.magasin.lire(a.entite(), a.id()) != null) {
            return a.id();
        }
        Entite e = a.entite();
        if (e.cle() == null || !a.ligne().containsKey(e.cle()) || Cles.de(e, a.ligne().get(e.cle())) == null) {
            return null;
        }
        Requete requete = new Requete(moteur.modele, e);
        Map<String, Object> trouve = moteur.magasin.premier(requete.si(moteur.magasin.vaut(requete, e.membre(e.cle()), Cles.pourRequete(e, a.ligne().get(e.cle())))));
        return trouve == null ? null : (String) trouve.get(Magasin.ID);
    }

    /**
     * Mode essai : repart de tables vides, fige l'horloge et recharge les données de référence, le jeu
     * d'essai et les données supplémentaires. Rend la table des noms ({@code _ref}) → {@code { entity, id }}.
     *
     * @param horloge instant sur lequel figer l'horloge, ou {@code null} pour celui du jeu d'essai
     */
    public Map<String, Map<String, Object>> reinitialiser(Object horloge, List<JeuDeDonnees> donnees) {
        return reinitialiser(horloge, donnees, Map.of());
    }

    /**
     * Réinitialisation de l'essai avec des simulations de services ({@code services} du corps, par service puis
     * par opération, par-dessus celles du jeu d'essai) ; puis les minuteurs sont initialisés à l'instant de
     * l'horloge, sans exécution.
     */
    public Map<String, Map<String, Object>> reinitialiser(Object horloge, List<JeuDeDonnees> donnees, Map<String, Map<String, Object>> services) {
        return reinitialiser(horloge, donnees, services, null);
    }

    /**
     * Réinitialisation de l'essai avec, en plus, les valeurs de paramètres applicatifs d'un scénario
     * ({@code settings} du corps : {@code { "module:nom": valeur }}), contrôlées avant tout changement (400),
     * posées après le chargement des données, avant l'initialisation des minuteurs, en version 1 et sans
     * journal ; les autres paramètres partent de leur défaut.
     */
    public Map<String, Map<String, Object>> reinitialiser(Object horloge, List<JeuDeDonnees> donnees, Map<String, Map<String, Object>> services,
            Object parametres) {
        if (!moteur.modeEssai()) {
            throw Probleme.introuvable("le mode essai n'est pas actif");
        }
        moteur.parametres().controlerValeursDEssai(parametres);
        Object instant = horloge != null ? horloge : moteur.essai().horloge();
        return moteur.transaction(() -> {
            moteur.magasin.vider();
            moteur.nonImplementes().clear();
            moteur.figerHorloge(instant);
            Map<String, Map<String, Object>> noms = new LinkedHashMap<>();
            charger(moteur.modele.donneesDeReference(), noms);
            charger(moteur.essai().donnees(), noms);
            charger(donnees, noms);
            moteur.parametres().poserValeursDEssai(parametres);
            moteur.processus().reinitialiserProcessus(services);
            return noms;
        });
    }

    /**
     * Charge des jeux de données sans contrôle, dans la transaction en cours : les relations se désignent
     * par la clé métier de la cible ou par {@code { ref: nom }}. Complète et rend la table des noms.
     */
    Map<String, Map<String, Object>> charger(List<JeuDeDonnees> jeux, Map<String, Map<String, Object>> noms) {
        // Un chargement de données n'écrit rien à l'historique (docs/execution.md, « Historique »).
        return moteur.pendantUnChargement(() -> chargerSansHistorique(jeux, noms));
    }

    private Map<String, Map<String, Object>> chargerSansHistorique(List<JeuDeDonnees> jeux, Map<String, Map<String, Object>> noms) {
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
            Map<String, Object> valeurs = valeursDeLigne(a.entite(), a.ligne(), a.id(), attente, noms);
            // Une ligne déjà chargée (même clé métier) est mise à jour : c'est ainsi que se rechargent les données de référence.
            Map<String, Object> existant = moteur.magasin.lire(a.entite(), a.id());
            if (existant != null) {
                Map<String, Object> remplace = new LinkedHashMap<>(existant);
                remplace.putAll(ecriture.normaliser(a.entite(), valeurs, false, new Ecriture.Attache(Session.SYSTEME, a.entite(), a.id())));
                remplace.put(Magasin.SUPPRIME, false);
                remplace.put(Magasin.VERSION, ((Number) existant.get(Magasin.VERSION)).intValue() + 1);
                moteur.magasin.remplacer(a.entite(), remplace);
            } else {
                ecriture.creer(Session.SYSTEME, a.entite(), valeurs, new Options(true, false, true, a.id()));
            }
        }
        // Références séquentielles : les compteurs sont portés au plus grand rang des lignes chargées, avant les circuits
        // (un circuit qui aboutit au chargement peut franchir une transition qui attribue un numéro).
        for (EnAttente a : attente) {
            Map<String, Object> enr = moteur.magasin.lire(a.entite(), a.id());
            if (enr != null) {
                moteur.porterCompteurs(a.entite(), enr);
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

    /**
     * Valeurs d'une ligne : relations résolues ; composition : lignes des enfants, résolues de même, chacune avec un
     * identifiant déterministe dérivé de son parent, de la composition et de son rang (docs/execution.md,
     * « Données » : les enregistrements des jeux de données ont un identifiant déterministe : le même à chaque réinitialisation).
     */
    private Map<String, Object> valeursDeLigne(Entite e, Map<String, Object> ligne, String id, List<EnAttente> attente, Map<String, Map<String, Object>> noms) {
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
            valeurs.put(nom, valeurDeLigne(m, donnee.getValue(), id, attente, noms));
        }
        return valeurs;
    }

    @SuppressWarnings("unchecked")
    private Object valeurDeLigne(Membre m, Object v, String parent, List<EnAttente> attente, Map<String, Map<String, Object>> noms) {
        if (m.estAttribut() && m.type().estFichier() && v instanceof Map<?, ?> citation && citation.get("resource") instanceof String) {
            return fichierDEssai(citation);
        }
        if (!m.estRelation()) {
            return v;
        }
        Entite cible = moteur.modele.entite(m.cible());
        List<?> liste = v instanceof List<?> donnee ? donnee : null;
        if (!m.composition()) {
            return liste != null ? liste.stream().map(x -> resoudre(cible, x, attente, noms)).toList() : resoudre(cible, v, attente, noms);
        }
        List<Object> enfants = new ArrayList<>();
        int rang = 0;
        for (Object enfant : liste == null ? List.of() : liste) {
            String id = Identifiants.deTexte(parent + "#" + m.nom() + ":" + rang++);
            Map<String, Object> valeurs = new LinkedHashMap<>();
            valeurs.put(Magasin.ID, id);
            valeurs.putAll(valeursDeLigne(cible, (Map<String, Object>) enfant, id, attente, noms));
            enfants.add(valeurs);
        }
        return enfants;
    }

    /**
     * Fichier d'essai cité par une ligne ({@code { "resource": <empreinte>, "name", "mediaType" }}) : déposé
     * depuis les ressources transportées, sous un identifiant déduit de l'empreinte et du nom (le même que
     * sur le moteur de référence), une seule fois s'il est cité plusieurs fois. Rend son identifiant.
     */
    private String fichierDEssai(Map<?, ?> citation) {
        String empreinte = (String) citation.get("resource");
        String nom = citation.get("name") instanceof String n ? n : empreinte;
        Ressources.Ressource ressource = moteur.essai() == null ? null : moteur.essai().ressources().ressource(empreinte);
        if (ressource == null || !Ressources.empreinte(ressource.octets()).equals(empreinte)) {
            throw Probleme.mauvaiseRequete("jeu de données : le fichier d'essai « " + nom + " » (" + empreinte
                    + ") manque aux ressources reçues avec le modèle, ou il a été altéré");
        }
        String id = Identifiants.deTexte("fichier-d-essai:" + empreinte + ":" + nom);
        if (moteur.magasin.fichier(id) == null) {
            String type = citation.get("mediaType") instanceof String t ? t : ressource.typeDeContenu();
            moteur.magasin.deposerFichier(new Magasin.Fichier(id, nom, type, ressource.octets().length, ressource.octets(), null), moteur.maintenant());
        }
        return id;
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
