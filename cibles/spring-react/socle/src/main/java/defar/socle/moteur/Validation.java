package defar.socle.moteur;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

import defar.socle.donnees.Fragment;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Operateurs;
import defar.socle.expressions.Temps;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Blancs;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Enumeration;
import defar.socle.modele.Membre;
import defar.socle.modele.Regle;
import defar.socle.modele.TypeAttribut;

/**
 * Contrôles d'un enregistrement déjà écrit dans le magasin : options des attributs, contraintes du
 * domaine et règles de validation de l'entité (portage de {@code valider} du moteur de référence : mêmes
 * codes, mêmes messages, même ordre).
 */
final class Validation {

    /** Marque, parmi les variables d'une expression, qu'elle appelle une règle : ce que lit la règle n'est pas connu ici. */
    static final String TOUT = "*";

    private static final Pattern COURRIEL = Pattern.compile("^[^@" + Blancs.CLASSE + "]+@[^@" + Blancs.CLASSE + "]+\\.[^@" + Blancs.CLASSE + "]+\\z");
    private static final Pattern TELEPHONE = Pattern.compile("^\\+?[0-9][0-9 ().-]{2,}\\z");
    private static final Pattern ADRESSE_WEB = Pattern.compile("^https?://[^" + Blancs.CLASSE + "]+\\z");
    private static final Map<String, String> SENS = Map.of("after", "après", "greaterThan", "supérieur à", "before", "avant", "lessThan", "inférieur à");

    private final Moteur moteur;

    /**
     * Erreur de validation qui garde, hors de sa forme JSON, les membres enregistrés qu'elle cite
     * (docs/contrat-api.md, « Validation d'une étape ») : une liste, ou {@code null} s'ils sont inconnus
     * (règle appelée, calcul ou règle à implémenter). Une erreur qui n'est pas de cette classe (valeur mal
     * formée, erreur d'une ligne de composition) cite le premier segment de son chemin.
     */
    static final class ErreurCitee extends java.util.LinkedHashMap<String, Object> {
        private static final long serialVersionUID = 1L;
        private final transient List<String> cites;

        ErreurCitee(Map<String, Object> erreur, List<String> cites) {
            super(erreur);
            this.cites = cites;
        }

        List<String> cites() {
            return cites;
        }
    }

    Validation(Moteur moteur) {
        this.moteur = moteur;
    }

    /** Variables (premier segment) lues par une expression ; {@link #TOUT} si elle appelle une règle. */
    static Set<String> variablesDe(Object expr) {
        Set<String> vues = new LinkedHashSet<>();
        variablesDe(expr, vues);
        return vues;
    }

    /** Chemins complets lus par une expression ({@code fournisseur.evaluation}), sans doublon ; les appels de règle ne comptent pas. */
    static Set<String> cheminsDe(Object expr) {
        Set<String> vus = new LinkedHashSet<>();
        cheminsDe(expr, vus, false);
        return vus;
    }

    /** Dans la condition d'une mesure, seul « self » lit l'enregistrement. */
    private static void cheminsDe(Object expr, Set<String> vus, boolean dansMesure) {
        if (expr instanceof List<?> liste) {
            liste.forEach(element -> cheminsDe(element, vus, dansMesure));
        } else if (expr instanceof Map<?, ?> objet) {
            objet.forEach((op, args) -> {
                if ("var".equals(op) && dansMesure) {
                    return;
                }
                if ("var".equals(op) || (Operateurs.SOI.equals(op) && dansMesure)) {
                    Object nom = args instanceof List<?> liste ? (liste.isEmpty() ? null : liste.get(0)) : args;
                    if (nom instanceof String texte && !texte.isEmpty()) {
                        vus.add(texte);
                    }
                } else {
                    cheminsDe(args, vus, dansMesure || Operateurs.MESURE.equals(op));
                }
            });
        }
    }

    private static void variablesDe(Object expr, Set<String> vues) {
        if (expr instanceof List<?> liste) {
            liste.forEach(element -> variablesDe(element, vues));
        } else if (expr instanceof Map<?, ?> objet) {
            objet.forEach((op, args) -> {
                if ("var".equals(op)) {
                    Object nom = args instanceof List<?> liste ? (liste.isEmpty() ? null : liste.get(0)) : args;
                    if (nom instanceof String texte && !texte.isEmpty()) {
                        vues.add(texte.split("\\.", -1)[0]);
                    }
                } else if (Operateurs.MESURE.equals(op)) {
                    // Une mesure lit d'autres enregistrements : ce qui la change n'est pas connu ici.
                    vues.add(TOUT);
                } else {
                    if ("rule".equals(op)) {
                        vues.add(TOUT);
                    }
                    variablesDe(args, vues);
                }
            });
        }
    }

    /** Membres dont la valeur enregistrée diffère entre deux états d'un enregistrement. */
    static Set<String> changements(Entite entite, Map<String, Object> avant, Map<String, Object> apres) {
        Set<String> change = new HashSet<>();
        for (Membre membre : entite.membres().values()) {
            if (!membre.estCalcule() && !Moteur.memeJson(avant == null ? null : avant.get(membre.nom()), apres.get(membre.nom()))) {
                change.add(membre.nom());
            }
        }
        return change;
    }

    /**
     * Membres enregistrés dont dépend un membre : lui-même, ou, pour un attribut calculé, ceux que lit
     * son expression (de proche en proche) ; {@link #TOUT} si le calcul est à implémenter ou appelle une règle.
     */
    private static List<String> dependances(Entite entite, String nom, Set<String> vus) {
        Membre membre = entite.membre(nom);
        if (nom.equals(TOUT) || membre == null || !membre.estCalcule()) {
            return List.of(nom);
        }
        if (!vus.add(nom)) {
            return List.of();
        }
        if (membre.calcul().aImplementer()) {
            return List.of(TOUT);
        }
        List<String> toutes = new ArrayList<>();
        variablesDe(membre.calcul().expr().arbre()).forEach(variable -> toutes.addAll(dependances(entite, variable, vus)));
        return toutes;
    }

    /** Membres enregistrés dont dépend un membre (voir ci-dessus) ; un nom qui n'est pas un membre vaut pour tous. */
    static List<String> dependances(Entite entite, String nom) {
        return dependances(entite, nom, new HashSet<>());
    }

    /**
     * Erreurs d'un enregistrement. Un contrôle n'est évalué qu'à la création ({@code avant} est
     * {@code null}) ou quand un membre qu'il cite a changé ; une règle à implémenter l'est toujours.
     *
     * @param ecrites compositions reçues avec la modification : elles comptent comme changées
     */
    List<Map<String, Object>> valider(Entite entite, Map<String, Object> avant, Map<String, Object> apres, Session session, Set<String> ecrites) {
        return valider(entite, avant, apres, session, ecrites, null);
    }

    /** @param auteur qui écrit vraiment un enfant de composition (écrit au nom du système), pour juger les cibles de ses relations (décision 9a) */
    List<Map<String, Object>> valider(Entite entite, Map<String, Object> avant, Map<String, Object> apres, Session session, Set<String> ecrites, Session auteur) {
        return valider(entite, avant, apres, session, ecrites, auteur, Exemptions.AUCUNE);
    }

    /**
     * @param parLaListe l'enregistrement est écrit par la liste de son parent, qui juge elle-même son nombre de lignes
     *                   (docs/conception-rapports.md, décision R7)
     */
    List<Map<String, Object>> valider(Entite entite, Map<String, Object> avant, Map<String, Object> apres, Session session, Set<String> ecrites, Session auteur,
            boolean parLaListe) {
        return valider(entite, avant, apres, session, ecrites, auteur, Exemptions.AUCUNE, parLaListe);
    }

    /**
     * Contrôles levés par une reprise de données (docs/conception-reprise.md, décision 12) : {@code notInPast} des
     * membres nommés, règles {@code validation} nommées. Sans elles, la validation est inchangée.
     */
    record Exemptions(Set<String> notInPast, Set<String> regles) {
        static final Exemptions AUCUNE = new Exemptions(Set.of(), Set.of());
    }

    /** @param exemptions contrôles levés par une reprise de données */
    List<Map<String, Object>> valider(Entite entite, Map<String, Object> avant, Map<String, Object> apres, Session session, Set<String> ecrites, Session auteur,
            Exemptions exemptions) {
        return valider(entite, avant, apres, session, ecrites, auteur, exemptions, false);
    }

    private List<Map<String, Object>> valider(Entite entite, Map<String, Object> avant, Map<String, Object> apres, Session session, Set<String> ecrites,
            Session auteur, Exemptions exemptions, boolean parLaListe) {
        Set<String> change = changements(entite, avant, apres);
        change.addAll(ecrites);
        Controle controle = new Controle(entite, avant, change, apres, session, auteur, exemptions, parLaListe);
        return moteur.enControle(() -> {
            entite.membres().values().forEach(controle::membre);
            controle.organisation();
            entite.contraintes().forEach(controle::contrainte);
            entite.validations().forEach(controle::regle);
            return controle.erreurs;
        });
    }

    /** Contrôle d'un enregistrement : porte ce qui a changé et les erreurs trouvées. */
    private final class Controle {

        private final Entite entite;
        private final boolean creation;
        private final Set<String> change;
        private final Map<String, Object> apres;
        private final Session session;
        private final Vue vue;
        private final Map<String, Object> avant;
        private final Session auteur;
        private final Exemptions exemptions;
        private final boolean parLaListe;
        private final List<Map<String, Object>> erreurs = new ArrayList<>();

        Controle(Entite entite, Map<String, Object> avant, Set<String> change, Map<String, Object> apres, Session session, Session auteur,
                Exemptions exemptions, boolean parLaListe) {
            this.exemptions = exemptions;
            this.parLaListe = parLaListe;
            this.entite = entite;
            this.creation = avant == null;
            this.avant = avant;
            this.auteur = auteur;
            this.change = change;
            this.apres = apres;
            this.session = session;
            this.vue = moteur.vue(entite, apres, session);
        }

        private boolean touche(Iterable<String> noms) {
            if (creation) {
                return true;
            }
            for (String nom : noms) {
                if (dependances(entite, nom, new HashSet<>()).stream().anyMatch(d -> d.equals(TOUT) || change.contains(d))) {
                    return true;
                }
            }
            return false;
        }

        /** Organisation (décision 5) : une structure ne dépend pas d'elle-même, de proche en proche. */
        void organisation() {
            Rattachements r = moteur.rattachements();
            String parent = moteur.modele.organisation() == null ? null : moteur.modele.organisation().parent();
            if (parent == null || !r.estLeParent(entite, entite.membre(parent)) || !touche(List.of(parent)) || Moteur.vide(apres.get(parent))
                    || !moteur.formeUneBoucle(apres)) {
                return;
            }
            refus(parent, "cycle", "« " + entite.membre(parent).libelle() + " » : " + moteur.affichage(entite, apres) + " dépendrait d'elle-même");
        }

        private void refus(String chemin, String code, String message) {
            refus(chemin, code, message, chemin == null || chemin.isEmpty() ? List.of() : List.of(chemin));
        }

        private void refus(String chemin, String code, String message, List<String> cites) {
            erreurs.add(new ErreurCitee(Probleme.erreur(chemin, code, message), cites));
        }

        /** Membres enregistrés que lisent des noms cités (un attribut calculé est remplacé par ce qu'il lit) ; {@code null} si inconnus. */
        private List<String> citer(Iterable<String> noms) {
            Set<String> lus = new LinkedHashSet<>();
            for (String nom : noms) {
                lus.addAll(dependances(entite, nom, new HashSet<>()));
            }
            return lus.contains(TOUT) ? null : List.copyOf(lus);
        }

        private boolean compare(String op, Object a, Object b) {
            return Valeurs.estVrai(moteur.evaluer(Map.of(op, Arrays.asList(a, b)), Map.of(), session));
        }

        /** Un autre enregistrement vivant de l'entité a-t-il ces valeurs pour ces membres ? */
        private boolean autreAvec(List<String> noms) {
            Requete requete = new Requete(moteur.modele, entite);
            requete.si(moteur.magasin.autreQue(requete, apres.get(Magasin.ID)));
            for (String nom : noms) {
                Membre membre = entite.membre(nom);
                Fragment condition = membre.estAttribut() || moteur.modele.porteLaRelation(entite, membre)
                        ? moteur.magasin.vaut(requete, membre, apres.get(nom)) : Fragment.FAUX;
                requete.si(condition);
            }
            return moteur.magasin.existe(requete);
        }

        void membre(Membre m) {
            String nom = m.nom();
            if (!touche(List.of(nom)) || m.estCalcule()) {
                return;
            }
            Object v = apres.get(nom);
            String libelle = "« " + m.libelle() + " »";
            if (m.obligatoire() && Moteur.vide(v)) {
                refus(nom, "required", libelle + " est obligatoire");
                return;
            }
            // Nombre de lignes au plus (docs/conception-rapports.md, décision R7) : jugé quand la liste est écrite ; les
            // lignes sont déjà en base, et la valeur du membre est vide (le lien est porté par la ligne).
            lignesAuPlus(nom, entite, apres, m);
            if (Moteur.vide(v)) {
                return;
            }
            if (m.estRelation()) {
                if (!m.composition()) {
                    Entite cible = moteur.modele.entite(m.cible());
                    // Une ligne écrite pour elle-même (son lien vers le parent est visible) : la liste du parent garde sa borne.
                    if (!parLaListe && !(v instanceof List<?>)) {
                        Membre liste = listeDuParent(cible, nom);
                        Map<String, Object> parent = liste == null ? null : moteur.magasin.lire(cible, v);
                        if (parent != null) {
                            lignesAuPlus(nom, cible, parent, liste);
                        }
                    }
                    // Une cible nouvelle doit être visible de qui écrit (décision 9a) : sinon, même refus qu'une cible inexistante.
                    Object precedente = avant == null ? null : avant.get(nom);
                    Set<String> deja = new HashSet<>();
                    for (Object x : precedente instanceof List<?> l ? l : precedente == null ? List.of() : List.of(precedente)) {
                        deja.add(String.valueOf(x));
                    }
                    Session ecrivain = auteur != null ? auteur : session;
                    for (Object id : v instanceof List<?> liste ? liste : List.of(v)) {
                        Map<String, Object> designe = moteur.magasin.lire(cible, id);
                        if (designe == null || Moteur.supprime(designe)
                                || !deja.contains(String.valueOf(id)) && !moteur.cibleAdmise(ecrivain, entite, cible, designe)) {
                            refus(nom, "reference", libelle + " : l'enregistrement désigné n'existe pas");
                        }
                    }
                }
                return;
            }
            options(m, v, libelle);
        }

        /** Refuse, sur le membre cité, une composition bornée ({@code maxItems}) qui a trop de lignes. */
        private void lignesAuPlus(String cite, Entite parente, Map<String, Object> parent, Membre liste) {
            if (liste.option("maxItems") instanceof Number maximum) {
                int lignes = moteur.lies(parente, parent, liste).size();
                if (lignes > maximum.intValue()) {
                    refus(cite, "maxItems", "« " + liste.libelle() + " » compte " + lignes + " lignes : " + maximum.intValue() + " au plus");
                }
            }
        }

        /** Composition bornée de l'entité parente dont les lignes sont de cette entité et la désignent par ce membre, ou {@code null}. */
        private Membre listeDuParent(Entite parente, String inverse) {
            return parente.membres().values().stream()
                    .filter(x -> x.option("maxItems") != null && x.composition() && entite.ref().equals(x.cible()) && inverse.equals(x.inverse()))
                    .findFirst().orElse(null);
        }

        private void options(Membre m, Object v, String libelle) {
            String nom = m.nom();
            String texte = v instanceof String chaine ? chaine : null;
            if (m.option("maxLength") instanceof Number maximum && texte != null && texte.length() > maximum.intValue()) {
                refus(nom, "maxLength", libelle + " dépasse " + Moteur.texte(maximum) + " caractères");
            }
            if (m.option("pattern") instanceof String motif && texte != null && !Pattern.compile("^(?:" + motif + ")\\z").matcher(texte).find()) {
                refus(nom, "pattern", libelle + " n'a pas la forme attendue");
            }
            if (m.type() == TypeAttribut.EMAIL && !conforme(COURRIEL, v)) {
                refus(nom, "format", libelle + " n'est pas une adresse électronique");
            }
            if (m.type() == TypeAttribut.PHONE && !conforme(TELEPHONE, v)) {
                refus(nom, "format", libelle + " n'est pas un numéro de téléphone");
            }
            if (m.type() == TypeAttribut.URL && !conforme(ADRESSE_WEB, v)) {
                refus(nom, "format", libelle + " n'est pas une adresse web");
            }
            if (m.type() == TypeAttribut.ENUM) {
                Enumeration enumeration = moteur.modele.enumerations().get(m.enumeration());
                if (enumeration == null || !enumeration.codes().contains(v)) {
                    refus(nom, "format", libelle + " : « " + Moteur.texte(v) + " » n'est pas une valeur possible");
                }
            }
            BigDecimal nombre = Nombres.decimal(v);
            if (m.option("scale") instanceof Number echelle && nombre != null && nombre.stripTrailingZeros().scale() > echelle.intValue()) {
                refus(nom, "format", libelle + " admet au plus " + Moteur.texte(echelle) + " décimale(s)");
            }
            // precision : nombre total de chiffres, dont scale après la virgule (comme un numeric(precision, scale)).
            if (m.option("precision") instanceof Number precision && nombre != null) {
                BigDecimal entier = nombre.abs().setScale(0, java.math.RoundingMode.DOWN);
                int entiers = entier.signum() == 0 ? 0 : entier.precision();
                Object echelle = m.option("scale");
                int decimales = echelle instanceof Number n ? n.intValue() : Math.max(0, nombre.stripTrailingZeros().scale());
                if (entiers + decimales > precision.intValue()) {
                    refus(nom, "format", libelle + " admet au plus " + Moteur.texte(precision) + " chiffre(s)"
                            + (echelle instanceof Number ? " dont " + Moteur.texte(echelle) + " décimale(s)" : ""));
                }
            }
            Object minimum = m.option("min");
            if (minimum != null && compare("<", v, borne(m, minimum))) {
                refus(nom, "min", libelle + " doit être au moins " + Moteur.texte(minimum));
            }
            Object maximum = m.option("max");
            if (maximum != null && compare(">", v, borne(m, maximum))) {
                refus(nom, "max", libelle + " doit être au plus " + Moteur.texte(maximum));
            }
            if (Boolean.TRUE.equals(m.option("notInPast")) && !exemptions.notInPast().contains(nom) && compare("<", v, m.type() == TypeAttribut.DATE ? moteur.aujourdhui() : moteur.instant())) {
                refus(nom, "notInPast", libelle + " ne peut pas être dans le passé");
            }
            if (m.unique() && autreAvec(List.of(nom))) {
                refus(nom, "unique", libelle + " : la valeur « " + Moteur.texte(v) + " » est déjà utilisée");
            }
        }

        private static boolean conforme(Pattern motif, Object valeur) {
            return valeur instanceof String texte && motif.matcher(texte).find();
        }

        /** Borne d'un attribut : celle d'une date-heure, écrite sans décalage, est lue dans le fuseau de l'application. */
        private Object borne(Membre m, Object borne) {
            return m.type() == TypeAttribut.DATETIME ? Temps.iso(Temps.lireInstant(borne, moteur.fuseau)) : borne;
        }

        @SuppressWarnings("unchecked")
        void contrainte(Map<String, Object> c) {
            String champ = (String) c.get("field");
            String autre = (String) c.get("than");
            List<String> champs = c.get("fields") instanceof List<?> liste ? (List<String>) liste : List.of();
            List<String> cites = new ArrayList<>();
            if (champ != null) {
                cites.add(champ);
            }
            if (autre != null) {
                cites.add(autre);
            }
            cites.addAll(champs);
            cites.addAll(variablesDe(c.get("expr")));
            cites.addAll(variablesDe(c.get("when")));
            if (!touche(cites)) {
                return;
            }
            String regle = (String) c.get("rule");
            String message = (String) c.get("message");
            Object a = champ == null ? null : vue.get(champ);
            switch (regle == null ? "" : regle) {
                case "after", "greaterThan", "before", "lessThan" -> {
                    Object b = autre != null ? vue.get(autre) : c.get("value");
                    if (Moteur.vide(a) || Moteur.vide(b)) {
                        return;
                    }
                    String op = regle.equals("after") || regle.equals("greaterThan") ? ">" : "<";
                    if (!compare(op, a, b)) {
                        refus(champ, regle, message != null ? message
                                : libelle(champ) + " doit être " + SENS.get(regle) + " " + (autre != null ? libelle(autre) : Moteur.texte(c.get("value"))), citer(cites));
                    }
                }
                case "between" -> {
                    if (!Moteur.vide(a) && !Valeurs.estVrai(moteur.evaluer(Map.of("<=", Arrays.asList(c.get("min"), a, c.get("max"))), Map.of(), session))) {
                        refus(champ, "between", message != null ? message
                                : libelle(champ) + " doit être entre " + Moteur.texte(c.get("min")) + " et " + Moteur.texte(c.get("max")), citer(cites));
                    }
                }
                case "requiredIf" -> {
                    if (Moteur.vide(a) && Valeurs.estVrai(moteur.evaluer(c.get("when"), vue, session))) {
                        refus(champ, "requiredIf", message != null ? message : libelle(champ) + " est obligatoire", citer(cites));
                    }
                }
                case "unique" -> {
                    if (champs.stream().noneMatch(nom -> Moteur.vide(apres.get(nom))) && autreAvec(champs)) {
                        refus(champs.get(0), "unique", message, citer(cites));
                    }
                }
                default -> {
                    if (!Valeurs.estVrai(moteur.evaluer(c.get("expr"), vue, session))) {
                        refus("", "expr", message, citer(cites));
                    }
                }
            }
        }

        private String libelle(String nom) {
            Membre membre = entite.membre(nom);
            return "« " + (membre == null || membre.libelle() == null ? nom : membre.libelle()) + " »";
        }

        void regle(String ref) {
            if (exemptions.regles().contains(ref)) {
                return;
            }
            Regle regle = moteur.modele.regles().get(ref);
            if (regle.sorte() == Regle.Sorte.EXPRESSION && !touche(variablesDe(regle.expr().arbre()))) {
                return;
            }
            if (!Valeurs.estVrai(moteur.appelerRegle(ref, Map.of(), vue, session))) {
                Map<String, Object> erreur = Probleme.erreur("", "rule", regle.message() != null ? regle.message() : "la règle « " + regle.libelle() + " » n'est pas respectée");
                erreur.put("rule", ref);
                erreurs.add(new ErreurCitee(erreur, regle.sorte() == Regle.Sorte.EXPRESSION ? citer(variablesDe(regle.expr().arbre())) : null));
            }
        }
    }
}
