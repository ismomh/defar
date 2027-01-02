package defar.socle.moteur;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Requete;
import defar.socle.expressions.Temps;
import defar.socle.json.Blancs;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.SorteRelation;
import defar.socle.modele.TypeAttribut;

/**
 * Écriture des enregistrements : conversion des valeurs reçues, valeurs par défaut, création,
 * modification, suppression, compositions, dépôt de fichiers (portage des méthodes de même nom du
 * moteur de référence, dans le même ordre de contrôles : docs/contrat-api.md, « Ordre des contrôles en
 * écriture »).
 */
public final class Ecriture {

    /** Valeur non reçue, ou valeur par défaut qui n'existe pas (le « undefined » du moteur de référence). */
    static final Object ABSENT = new Object();
    private static final Pattern TAILLE = Pattern.compile("^(\\d+(?:\\.\\d+)?)[" + Blancs.CLASSE + "]*(B|KB|MB|GB)?$", Pattern.CASE_INSENSITIVE);
    private static final Map<String, Long> UNITES = Map.of("B", 1L, "KB", 1024L, "MB", 1024L * 1024, "GB", 1024L * 1024 * 1024);

    private final Moteur moteur;
    private final Validation validation;

    /**
     * Façon d'écrire.
     *
     * @param interne      valeurs écrites par le système (réaction, composition, chargement) : les membres
     *                     en lecture seule sont renseignables
     * @param technique    le lien masqué d'un enfant vers son parent se reçoit
     * @param sansControle chargement de jeux de données : ni validation ni événement
     * @param id           identifiant imposé au nouvel enregistrement, ou {@code null}
     * @param auteur       qui écrit vraiment un enfant de composition, ou {@code null}
     * @param roles        rôles qui lui permettent d'écrire le parent, pour le journal des modifications, ou {@code null}
     * @param parLaListe   ligne écrite par la liste de son parent, qui juge elle-même son nombre de lignes
     */
    record Options(boolean interne, boolean technique, boolean sansControle, String id, Session auteur, List<String> roles, boolean parLaListe) {
        static final Options UTILISATEUR = new Options(false, false, false, null);
        static final Options INTERNE = new Options(true, false, false, null);

        Options(boolean interne, boolean technique, boolean sansControle, String id) {
            this(interne, technique, sansControle, id, null, null, false);
        }
    }

    /**
     * Qui écrit une valeur, et dans quel enregistrement (docs/execution.md, « Spécimens de signature ») : la garde
     * d'un spécimen en dépend. {@code session} est la personne qui écrit vraiment (l'auteur d'un enfant de
     * composition, écrit au nom du système), ou le système (chargement, réaction) ; {@code enregistrement} est
     * {@code null} pour un enregistrement nouveau. {@code confiance} : valeur calculée par le modèle (action
     * {@code set}), et non reçue de la personne.
     */
    record Attache(Session session, Entite entite, String enregistrement, boolean confiance) {

        Attache(Session session, Entite entite, String enregistrement) {
            this(session, entite, enregistrement, false);
        }
    }

    Ecriture(Moteur moteur, Validation validation) {
        this.moteur = moteur;
        this.validation = validation;
    }

    // ---------------------------------------------------------------- valeurs reçues

    /**
     * Convertit une valeur reçue (JSON de l'API) en valeur enregistrée ; signale les valeurs mal formées ({@link #ABSENT}).
     * {@code attache} : qui écrit, et où ; {@code null} pour un brouillon (conditions d'affichage), où un spécimen de
     * signature n'est jamais reçu ni marqué.
     */
    Object convertir(Membre m, Object valeur, List<Map<String, Object>> erreurs, Attache attache) {
        if (m.estRelation()) {
            if (m.versUn()) {
                if (valeur == null || "".equals(valeur)) {
                    return null;
                }
                Object id = valeur instanceof Map<?, ?> objet ? objet.get(Magasin.ID) : valeur;
                return id instanceof String ? id : erreur(m, "un enregistrement se désigne par son identifiant", erreurs);
            }
            if (!(valeur instanceof List<?> liste)) {
                return valeur == null ? List.of() : erreur(m, "une liste est attendue", erreurs);
            }
            if (m.composition()) {
                return liste.stream().allMatch(x -> x instanceof Map) ? liste : erreur(m, "une liste d'enregistrements est attendue", erreurs);
            }
            List<Object> ids = new ArrayList<>();
            liste.forEach(x -> ids.add(x instanceof Map<?, ?> objet ? objet.get(Magasin.ID) : x));
            // Une relation à plusieurs-plusieurs est un ensemble : un identifiant répété ne compte qu'une fois.
            return ids.stream().allMatch(x -> x instanceof String) ? new ArrayList<>(new java.util.LinkedHashSet<>(ids))
                    : erreur(m, "une liste d'identifiants est attendue", erreurs);
        }
        if (valeur == null || "".equals(valeur)) {
            return null;
        }
        return switch (m.type()) {
            case TEXT, EMAIL, PHONE, URL, ENUM -> !(valeur instanceof String texte) ? erreur(m, "un texte est attendu", erreurs)
                    // PostgreSQL ne peut pas ranger U+0000 (docs/execution.md, « Écriture ») ; la référence ne le contrôle pas.
                    : texte.indexOf('\u0000') >= 0 ? erreur(m, "le caractère U+0000 n'est pas admis", erreurs) : texte;
            case INTEGER, DECIMAL, AMOUNT -> {
                BigDecimal nombre = valeur instanceof Number ? Nombres.decimal(valeur) : null;
                if (nombre == null) {
                    yield erreur(m, "un nombre est attendu", erreurs);
                }
                yield m.type() == TypeAttribut.INTEGER && !Nombres.estEntier(nombre) ? erreur(m, "un nombre entier est attendu", erreurs) : nombre;
            }
            case BOOLEAN -> valeur instanceof Boolean ? valeur : erreur(m, "vrai ou faux est attendu", erreurs);
            case DATE -> Temps.lireDate(valeur) != null ? valeur : erreur(m, "une date AAAA-MM-JJ est attendue", erreurs);
            case DATETIME -> {
                Instant instant = Temps.lireInstant(valeur, moteur.fuseau);
                yield instant == null ? erreur(m, "une date et une heure sont attendues (ex. 2027-01-11T09:00)", erreurs) : Temps.iso(instant.truncatedTo(ChronoUnit.MILLIS));
            }
            case TIME -> {
                if (Temps.lireHeure(valeur) == null) {
                    yield erreur(m, "une heure HH:MM est attendue", erreurs);
                }
                String heure = (String) valeur;
                yield heure.length() == 5 ? heure + ":00" : heure;
            }
            case FILE, IMAGE -> {
                Object id = valeur instanceof Map<?, ?> objet ? objet.get(Magasin.ID) : valeur;
                Magasin.Fichier fichier = moteur.magasin.descriptionDuFichier(id);
                if (fichier == null) {
                    yield erreur(m, "fichier inconnu", erreurs);
                }
                // Spécimen de signature (docs/execution.md, « Spécimens de signature ») : la marque specimen, posée dès que
                // le fichier devient la valeur d'un attribut renderOnly (dans la transaction de l'écriture ou du
                // chargement), ne s'enlève jamais : remplacé, l'ancien spécimen reste caché à tous, et il ne peut pas
                // devenir la valeur d'un attribut ordinaire, qui le servirait à ses lecteurs ou le placerait dans un
                // bouton de document. Seul un fichier que la personne vient de déposer pour cela devient un spécimen.
                if (m.option("renderOnly") != null) {
                    if (attache == null || !specimenAdmis(fichier, m, attache)) {
                        yield erreur(m, "fichier inconnu", erreurs);
                    }
                    if (!fichier.specimen()) {
                        moteur.magasin.marquerSpecimen(fichier.id());
                    }
                } else if (fichier.specimen()) {
                    yield erreur(m, "fichier inconnu", erreurs);
                }
                // Attacher un fichier le fait lire à qui lit l'enregistrement : la personne doit le lire elle-même (même
                // refus qu'un fichier absent), et les limites de l'attribut (accept, maxSize) valent aussi pour un fichier
                // déposé sans le nommer. Le fichier que porte déjà l'attribut n'est pas rejugé (docs/execution.md, « API »).
                if (attache != null && !attache.session().systeme() && !attache.confiance() && !porteDeja(attache, m, fichier)) {
                    if (m.option("renderOnly") == null && !moteur.lecture().fichierLisible(attache.session(), fichier)) {
                        yield erreur(m, "fichier inconnu", erreurs);
                    }
                    List<Map<String, Object>> refus = refusDeFichier(m, fichier.nom(), fichier.typeDeContenu(), fichier.taille());
                    if (!refus.isEmpty()) {
                        erreurs.addAll(refus);
                        yield ABSENT;
                    }
                }
                yield Magasin.valeurDeFichier(fichier);
            }
        };
    }

    /**
     * Valeur convertie, ou {@code null} si elle est mal formée : une saisie en cours est tenue pour vide. Brouillon :
     * rien n'est marqué, et un spécimen de signature n'est pas reçu.
     */
    Object convertirOuVide(Membre m, Object valeur) {
        Object convertie = convertir(m, valeur, new ArrayList<>(), null);
        return convertie == ABSENT ? null : convertie;
    }

    /**
     * Un fichier peut-il devenir la valeur de l'attribut renderOnly {@code m} ? Non s'il est un document figé (marque
     * produced), s'il n'a pas été déposé par la personne qui écrit (sauf pour le système : chargement du jeu d'essai
     * ou des données), ou s'il est déjà la valeur d'un autre attribut fichier ou image (d'un autre enregistrement, ou
     * d'un autre attribut) : sans quoi quiconque écrit dans le registre cacherait pour toujours un fichier qu'il lit.
     */
    private boolean specimenAdmis(Magasin.Fichier fichier, Membre m, Attache attache) {
        if (fichier.production() != null) {
            return false;
        }
        Session session = attache.session();
        if (!session.systeme() && (session.login() == null || !session.login().equals(fichier.deposePar()))) {
            return false;
        }
        return !moteur.magasin.fichierPorteAilleurs(fichier.id(), attache.entite(), m, attache.enregistrement());
    }

    /** L'attribut de l'enregistrement modifié porte-t-il déjà ce fichier ? */
    private boolean porteDeja(Attache attache, Membre m, Magasin.Fichier fichier) {
        if (attache.enregistrement() == null) {
            return false;
        }
        Map<String, Object> avant = moteur.magasin.lire(attache.entite(), attache.enregistrement());
        return avant != null && avant.get(m.nom()) instanceof Map<?, ?> valeur && fichier.id().equals(valeur.get(Magasin.ID));
    }

    private static Object erreur(Membre m, String message, List<Map<String, Object>> erreurs) {
        erreurs.add(Probleme.erreur(m.nom(), "format", "« " + m.libelle() + " » : " + message));
        return ABSENT;
    }

    /**
     * Valeurs reçues → valeurs enregistrées, membre par membre. Les propriétés techniques (_…) sont
     * ignorées, sauf, pour le moteur lui-même (technique), le lien masqué d'un enfant vers son parent.
     * Un attribut inconnu est refusé (400). Une valeur mal formée ({@code format}) est refusée (422), sauf
     * si l'appelant fournit la liste {@code formats} : l'erreur y est alors ajoutée et la valeur omise, pour
     * être rendue avec les autres erreurs de validation (docs/contrat-api.md, « Ordre des contrôles en écriture »).
     */
    Map<String, Object> normaliser(Entite e, Object entree, boolean technique, Attache attache) {
        return normaliser(e, entree, technique, null, attache);
    }

    private Map<String, Object> normaliser(Entite e, Object entree, boolean technique, List<Map<String, Object>> formats, Attache attache) {
        if (!(entree instanceof Map<?, ?> objet)) {
            throw Probleme.mauvaiseRequete("un objet est attendu");
        }
        List<Map<String, Object>> erreurs = formats != null ? formats : new ArrayList<>();
        Map<String, Object> valeurs = new LinkedHashMap<>();
        for (Map.Entry<?, ?> recue : objet.entrySet()) {
            String nom = String.valueOf(recue.getKey());
            Membre m = e.membre(nom);
            if (technique && m != null && m.cache()) {
                valeurs.put(nom, recue.getValue());
                continue;
            }
            if (nom.equals(Magasin.ID) || nom.startsWith("_")) {
                continue;
            }
            if (m == null || m.cache()) {
                throw Probleme.mauvaiseRequete("« " + nom + " » n'est ni un attribut ni une relation de « " + e.nom() + " »");
            }
            Object valeur = convertir(m, recue.getValue(), erreurs, attache);
            if (valeur != ABSENT) {
                valeurs.put(nom, valeur);
            }
        }
        if (formats == null && !erreurs.isEmpty()) {
            throw Probleme.invalide(erreurs);
        }
        return valeurs;
    }

    /** Membres dont la valeur reçue est mal formée. */
    private static Set<String> malformes(List<Map<String, Object>> formats) {
        Set<String> noms = new java.util.LinkedHashSet<>();
        formats.forEach(x -> noms.add((String) x.get("path")));
        return noms;
    }

    /**
     * Erreurs de validation rendues ensemble : valeurs mal formées, puis celles du parent (sauf celles qui
     * portent sur un membre mal formé), puis celles des enfants des compositions.
     */
    private static List<Map<String, Object>> ensemble(List<Map<String, Object>> formats, List<Map<String, Object>> erreurs, List<Map<String, Object>> erreursEnfants) {
        Set<String> malformes = malformes(formats);
        List<Map<String, Object>> toutes = new ArrayList<>(formats);
        erreurs.stream().filter(x -> !malformes.contains(x.get("path"))).forEach(toutes::add);
        toutes.addAll(erreursEnfants);
        return toutes;
    }

    /**
     * Valeurs reçues (ou calculées par le workflow) → valeurs enregistrées ; refus {@code 400} ou {@code 422} si elles
     * sont mal formées. {@code session} et {@code enregistrement} : qui écrit, et dans quel enregistrement (garde
     * d'un spécimen de signature).
     */
    public Map<String, Object> normaliser(Entite e, Object entree, Session session, String enregistrement) {
        return normaliser(e, entree, false, new Attache(session, e, enregistrement));
    }

    /** Comme {@link #normaliser(Entite, Object, Session, String)}, pour une valeur que calcule le modèle (action {@code set}). */
    public Map<String, Object> normaliserCalculee(Entite e, Object entree, Session session, String enregistrement) {
        return normaliser(e, entree, false, new Attache(session, e, enregistrement, true));
    }

    /** Sépare les compositions reçues (nom → lignes des enfants) des autres valeurs, qu'elle laisse dans la table donnée. */
    @SuppressWarnings("unchecked")
    private static Map<String, List<Map<String, Object>>> separerCompositions(Entite e, Map<String, Object> valeurs) {
        Map<String, List<Map<String, Object>>> enfants = new LinkedHashMap<>();
        valeurs.entrySet().removeIf(recue -> {
            Membre m = e.membre(recue.getKey());
            if (m.estRelation() && m.composition()) {
                enfants.put(recue.getKey(), (List<Map<String, Object>>) recue.getValue());
                return true;
            }
            return false;
        });
        return enfants;
    }

    // ---------------------------------------------------------------- valeurs par défaut et audit

    /** Valeur par défaut d'un membre à la création, ou {@link #ABSENT}. */
    Object defaut(Entite e, Membre m, Map<String, Object> brouillon, Session session) {
        if (m.etat()) {
            for (Map<String, Object> workflow : moteur.workflowsDe(e.ref())) {
                if (m.nom().equals(workflow.get("stateField")) && workflow.get("initial") != null) {
                    return workflow.get("initial");
                }
            }
            return m.definition().containsKey("default") ? m.defaut() : ABSENT;
        }
        // Cloisonnement par une relation directe (section 5) : à la création, la structure de l'utilisateur.
        List<String> chemin = moteur.cloisonnement().cheminDe(e.ref());
        if (!m.definition().containsKey("default") && chemin != null && chemin.size() == 1 && chemin.get(0).equals(m.nom()) && session != null && !session.systeme()) {
            String rattachement = moteur.rattachements().rattachementDe(session.login());
            return rattachement == null ? ABSENT : rattachement;
        }
        if (m.defautCalcule() != null) {
            Object valeur = moteur.evaluer(m.defautCalcule(), brouillon, session, null);
            return m.estRelation() && valeur instanceof Map<?, ?> objet ? objet.get(Magasin.ID) : valeur;
        }
        if (!m.definition().containsKey("default")) {
            return m.type() == TypeAttribut.BOOLEAN && m.obligatoire() ? Boolean.FALSE : ABSENT;
        }
        return m.defaut();
    }

    /** Valeur par défaut d'un membre pour un brouillon (conditions d'affichage) : {@code null} si elle n'existe pas ou échoue. */
    Object defautOuVide(Entite e, Membre m, Map<String, Object> brouillon, Session session) {
        try {
            Object d = defaut(e, m, brouillon, session);
            return d == ABSENT ? null : d;
        } catch (RuntimeException echec) {
            return null;
        }
    }

    void auditer(Map<String, Object> enr, Session session, boolean creation) {
        String qui = session.systeme() ? Moteur.AUTEUR_SYSTEME : session.login();
        String quand = moteur.instant();
        Map<String, Object> audit = new LinkedHashMap<>();
        if (!creation && enr.get(Magasin.AUDIT) instanceof Map<?, ?> precedent) {
            precedent.forEach((cle, valeur) -> audit.put((String) cle, valeur));
        } else {
            audit.put("createdBy", qui);
            audit.put("createdAt", quand);
        }
        audit.put("updatedBy", qui);
        audit.put("updatedAt", quand);
        enr.put(Magasin.AUDIT, audit);
    }

    // ---------------------------------------------------------------- création

    /** Crée un enregistrement et le rend tel que le voit son auteur. */
    public Map<String, Object> creer(Session session, String ref, Object entree) {
        return creer(session, ref, entree, null);
    }

    /**
     * Crée un enregistrement, puis, si {@code transition} est donnée (ni {@code null} ni vide), la déclenche
     * sur lui dans la même transaction ({@code POST …?transition=t}, docs/contrat-api.md, « Création suivie
     * d'une transition ») : au moindre refus, rien n'est créé. Rend l'enregistrement tel que le voit son
     * auteur, ou {@code { id }} s'il ne le voit plus après la transition.
     */
    public Map<String, Object> creer(Session session, String ref, Object entree, String transition) {
        Entite e = moteur.entite(ref);
        String t = transition == null || transition.isEmpty() ? null : transition;
        exigerTransition(e, t);
        Map<String, Object> cree = moteur.transactionRejouee(() -> creerPuisDeclencher(session, e, entree, t));
        moteur.processus().livrer();
        Object id = cree.get(Magasin.ID);
        return moteur.transaction(() -> {
            Map<String, Object> enr = moteur.magasin.lire(e, id);
            if (t == null) {
                return moteur.lecture().presenter(session, e, enr);
            }
            if (enr == null || Moteur.supprime(enr)) {
                return Map.<String, Object>of("id", id);
            }
            Acces acces = moteur.acces(session, e, enr);
            return acces.visible() ? moteur.lecture().presenter(session, e, enr, acces, null, false) : Map.<String, Object>of("id", id);
        });
    }

    /** Une transition enchaînée à une création doit appartenir à un workflow de l'entité ({@code 400}), avant le droit de créer. */
    private void exigerTransition(Entite e, String transition) {
        if (transition != null && !moteur.processus().estTransition(e.ref(), transition)) {
            throw Probleme.mauvaiseRequete("« " + transition + " » n'est pas une transition de « " + e.nom() + " »");
        }
    }

    /** Création, puis transition éventuelle, dans la transaction en cours. */
    private Map<String, Object> creerPuisDeclencher(Session session, Entite e, Object entree, String transition) {
        Map<String, Object> enr = creer(session, e, entree, Options.UTILISATEUR);
        if (transition != null) {
            moteur.processus().declencherALaCreation(session, e.ref(), enr, transition);
        }
        return enr;
    }

    /** Création dans la transaction en cours ; rend l'enregistrement tel qu'il est enregistré. */
    Map<String, Object> creer(Session session, Entite e, Object entree, Options options) {
        String ref = e.ref();
        if (!session.systeme() && moteur.rolesSur(session, ref).stream().noneMatch(r -> r.droits().creer())) {
            throw Probleme.interdit("vous ne pouvez pas créer de " + e.singulier().toLowerCase(Locale.ROOT));
        }
        moteur.processus().compter();
        // Les valeurs mal formées sont rendues avec les autres erreurs de validation, après le contrôle
        // des attributs non modifiables (sauf au chargement de données, qui ne valide pas).
        List<Map<String, Object>> formats = options.sansControle() ? null : new ArrayList<>();
        Map<String, Object> valeurs = normaliser(e, entree, options.technique(), formats,
                new Attache(options.auteur() != null ? options.auteur() : session, e, options.id()));
        Set<String> malformes = formats == null ? Set.of() : malformes(formats);
        Map<String, List<Map<String, Object>>> enfants = separerCompositions(e, valeurs);
        Map<String, Object> enr = new LinkedHashMap<>();
        enr.put(Magasin.ID, options.id() != null ? options.id() : Identifiants.nouveau());
        enr.put(Magasin.VERSION, 1);
        enr.put(Magasin.SUPPRIME, false);
        // Valeurs par défaut d'abord : un membre en lecture seule ne peut recevoir que sa valeur par défaut.
        Map<String, Object> brouillon = new LinkedHashMap<>(valeurs);
        for (Membre m : e.membres().values()) {
            if (m.estCalcule()) {
                continue;
            }
            String nom = m.nom();
            Object d = defaut(e, m, brouillon, session);
            boolean recu = valeurs.containsKey(nom);
            // Un attribut numéroté (sequence) n'est écrit que par le moteur, même par une écriture interne (enfant de
            // composition, réaction, partie à implémenter) : seuls le chargement et la numérotation le remplissent.
            boolean numerote = m.formatDeSequence() != null;
            if ((recu || malformes.contains(nom)) && !options.sansControle() && (numerote || !options.interne())) {
                boolean systeme = m.etat() || m.lectureSeule() || numerote;
                // Une valeur mal formée diffère toujours de la valeur par défaut.
                if ((systeme || moteur.niveauEntite(session, ref, nom, droits -> droits.creer()) != NiveauAcces.WRITE)
                        && (malformes.contains(nom) || !Moteur.memeJson(valeurs.get(nom), d == ABSENT ? null : d))) {
                    throw Probleme.nonModifiable("« " + m.libelle() + " » ne se saisit pas");
                }
            }
            boolean porte = !m.estRelation() || moteur.modele.porteLaRelation(e, m);
            if (!porte) {
                brouillon.remove(nom);
                continue;
            }
            Object valeur = recu ? valeurs.get(nom) : d != ABSENT && d != null ? d : m.relation() == SorteRelation.MANY_TO_MANY ? List.of() : null;
            enr.put(nom, valeur);
            brouillon.put(nom, valeur);
        }
        List<String> recus = new ArrayList<>(valeurs.keySet());
        recus.addAll(malformes);
        for (String nom : recus) {
            if (e.membre(nom).estCalcule() && !options.interne()) {
                throw Probleme.nonModifiable("« " + e.membre(nom).libelle() + " » est calculé");
            }
        }
        // Référence séquentielle attribuée à la création (aucune action assign ne la cite) ; jamais au chargement.
        if (!options.sansControle()) {
            for (String nom : moteur.numerotesALaCreation(ref)) {
                if (Moteur.vide(enr.get(nom))) {
                    enr.put(nom, moteur.prochainNumero(e, e.membre(nom)));
                }
            }
        }
        if (!session.systeme()) {
            moteur.garderOrganisation(session, e, "create", null, enr, moteur.rolesSur(session, ref).stream().filter(r -> r.droits().creer()).toList());
        }
        auditer(enr, session, true);
        moteur.magasin.inserer(e, enr);
        List<String> createurs = options.roles() != null ? options.roles()
                : moteur.rolesSur(session, ref).stream().filter(r -> r.droits().creer()).map(Acces.RoleSur::role).toList();
        Journal.Contenus<List<Map<String, Object>>> contenus = moteur.journal().differer(
                () -> ecrireCompositions(e, enr, enfants, options.sansControle(), auteurDes(session, options.auteur()), createurs));
        List<Map<String, Object>> erreursEnfants = contenus.resultat();
        if (options.sansControle()) {
            return enr;
        }
        // Toutes les erreurs ensemble : celles du parent (jugé avec ses enfants tels qu'ils ont été reçus), puis celles des enfants.
        List<Map<String, Object>> erreurs = ensemble(formats, validation.valider(e, null, enr, session, Set.of(), options.auteur(), options.parLaListe()), erreursEnfants);
        if (!erreurs.isEmpty()) {
            throw Probleme.invalide(erreurs);
        }
        List<String> rolesDeCreation = session.systeme() ? List.of() : rolesDeCreation(moteur.acces(session, e, enr));
        if (!session.systeme() && rolesDeCreation.isEmpty()) {
            throw Probleme.interdit("cet enregistrement sortirait de votre périmètre");
        }
        // Historique : la création, avant les circuits qu'elle ouvre et la transition qui la suit.
        moteur.processus().consignerCreation(ref, (String) enr.get(Magasin.ID), session, rolesDeCreation);
        moteur.journal().creation(e, enr, session, Journal.Acte.de(options.auteur(), options.roles() != null ? options.roles() : rolesDeCreation));
        moteur.journal().ecrireLesContenus(contenus);
        moteur.processus().cycleDeVie(ref, "created", null, enr, options.auteur() != null ? options.auteur() : session);
        moteur.processus().ouvrirCircuits(ref, (String) enr.get(Magasin.ID), session, false);
        return enr;
    }

    /**
     * Composition : la liste reçue remplace l'ensemble des enfants (avec id : modifié ; sans : créé ;
     * absent : supprimé). Rend les erreurs de validation des enfants, leur chemin préfixé par le nom de
     * la composition et le rang de l'enfant dans la liste reçue (« lignes.2.quantite »).
     */
    /** Qui écrit vraiment (le moteur écrit les enfants d'une composition au nom du système) : pour juger les cibles de leurs relations (décision 9a). */
    private static Session auteurDes(Session session, Session auteur) {
        return auteur != null ? auteur : session.systeme() ? null : session;
    }

    private List<Map<String, Object>> ecrireCompositions(Entite e, Map<String, Object> parent, Map<String, List<Map<String, Object>>> enfants, boolean sansControle,
            Session auteur, List<String> roles) {
        List<Map<String, Object>> erreurs = new ArrayList<>();
        for (Map.Entry<String, List<Map<String, Object>>> composition : enfants.entrySet()) {
            Membre m = e.membre(composition.getKey());
            Entite cible = moteur.modele.entite(m.cible());
            Map<Object, Map<String, Object>> existants = new LinkedHashMap<>();
            moteur.lies(e, parent, m).forEach(x -> existants.put(x.get(Magasin.ID), x));
            int rang = 0;
            for (Map<String, Object> enfant : composition.getValue()) {
                // Le lien vers le parent ne se reçoit pas : c'est la place de l'enfant dans la liste qui le fixe.
                Map<String, Object> valeurs = new LinkedHashMap<>(enfant);
                Object id = valeurs.remove(Magasin.ID);
                valeurs.remove(m.inverse());
                try {
                    if (id != null && existants.containsKey(id)) {
                        modifier(Session.SYSTEME, cible, (String) id, valeurs, true, auteur, roles, true);
                        existants.remove(id);
                    } else {
                        valeurs.put(m.inverse(), parent.get(Magasin.ID));
                        // Un identifiant reçu ne se garde que pour un jeu de données (chargement sans contrôle, identifiant
                        // déterministe dérivé du parent par Chargement) : un client de l'API ne choisit jamais le sien.
                        String impose = sansControle && id instanceof String texte ? texte : null;
                        creer(Session.SYSTEME, cible, valeurs, new Options(true, true, sansControle, impose, auteur, roles, true));
                    }
                } catch (Probleme probleme) {
                    if (!probleme.code().equals(Probleme.VALIDATION)) {
                        throw probleme;
                    }
                    for (Map<String, Object> erreur : probleme.erreurs()) {
                        Map<String, Object> situee = new LinkedHashMap<>(erreur);
                        String chemin = (String) erreur.get("path");
                        situee.put("path", composition.getKey() + "." + rang + (chemin.isEmpty() ? "" : "." + chemin));
                        erreurs.add(situee);
                    }
                }
                rang++;
            }
            for (Object id : existants.keySet()) {
                supprimer(Session.SYSTEME, cible, (String) id, true, auteur, roles);
            }
        }
        return erreurs;
    }

    // ---------------------------------------------------------------- modification

    /** Modifie un enregistrement et le rend tel que le voit son auteur. */
    public Map<String, Object> modifier(Session session, String ref, String id, Object entree) {
        Entite e = moteur.entite(ref);
        moteur.transactionRejouee(() -> modifier(session, e, id, entree, false));
        moteur.processus().livrer();
        return moteur.transaction(() -> moteur.lecture().presenter(session, e, moteur.magasin.lire(e, id)));
    }

    /** Refuse l'accès à un enregistrement que la session ne voit pas : 403 sans aucun droit sur l'entité, 404 sinon. */
    private Acces accesExige(Session session, Entite e, Map<String, Object> enr) {
        // Le droit sur l'entité d'abord : sans lui, 403 que l'enregistrement existe ou non (comme la lecture).
        if (!session.systeme() && moteur.rolesSur(session, e.ref()).isEmpty()) {
            throw moteur.sansAcces(e);
        }
        if (enr == null || Moteur.supprime(enr)) {
            throw Probleme.introuvable();
        }
        Acces acces = moteur.acces(session, e, enr);
        if (!acces.visible()) {
            throw Probleme.introuvable();
        }
        return acces;
    }

    /** Modification dans la transaction en cours ; rend l'enregistrement tel qu'il est enregistré. */
    Map<String, Object> modifier(Session session, Entite e, String id, Object entree, boolean interne) {
        return modifier(session, e, id, entree, interne, null, null, false);
    }

    /**
     * @param auteur       qui écrit vraiment un enfant de composition (écrit au nom du système), ou {@code null}
     * @param rolesDuParent rôles qui lui permettent de modifier le parent, ou {@code null}
     */
    Map<String, Object> modifier(Session session, Entite e, String id, Object entree, boolean interne, Session auteur, List<String> rolesDuParent, boolean parLaListe) {
        String ref = e.ref();
        moteur.processus().compter();
        Map<String, Object> avant = moteur.magasin.lire(e, id);
        Acces acces = accesExige(session, e, avant);
        if (!acces.modification()) {
            throw Probleme.interdit("vous ne pouvez pas modifier " + moteur.affichage(e, avant));
        }
        if (!interne && !moteur.modifiable(ref, avant)) {
            throw new Probleme(409, "not-editable", "« " + moteur.affichage(e, avant) + " » ne se modifie plus dans son état actuel");
        }
        if (entree instanceof Map<?, ?> objet && objet.containsKey(Magasin.VERSION) && e.comportements().verrouOptimiste()
                && !Moteur.memeJson(objet.get(Magasin.VERSION), avant.get(Magasin.VERSION))) {
            throw new Probleme(409, "conflict", "cet enregistrement a été modifié entre-temps : rechargez-le");
        }
        List<Map<String, Object>> formats = new ArrayList<>();
        Map<String, Object> valeurs = normaliser(e, entree, false, formats, new Attache(auteur != null ? auteur : session, e, id));
        Map<String, List<Map<String, Object>>> enfants = separerCompositions(e, valeurs);
        // Une valeur mal formée change toujours : elle passe le contrôle des attributs non modifiables, puis
        // le membre garde sa valeur et l'erreur est rendue avec les autres erreurs de validation.
        for (String nom : malformes(formats)) {
            Membre m = e.membre(nom);
            if (interne && m.formatDeSequence() == null) {
                continue;
            }
            if (m.formatDeSequence() != null || m.etat() || m.lectureSeule() || m.estCalcule() || acces.niveau(nom) != NiveauAcces.WRITE) {
                throw Probleme.nonModifiable("« " + m.libelle() + " » ne se modifie pas");
            }
            // Une composition mal formée (« lignes »: "x") n'est pas le côté non porteur d'une relation : son
            // erreur format est rendue à la validation (422), comme à la création (docs/execution.md, « Compositions »).
            if (m.estRelation() && !m.composition() && !moteur.modele.porteLaRelation(e, m)) {
                throw Probleme.mauvaiseRequete("« " + nom + " » se renseigne depuis " + m.cible());
            }
        }
        Map<String, Object> apres = new LinkedHashMap<>(avant);
        Vue calcules = null; // valeurs calculées en cours, lues seulement si le client en renvoie
        for (Map.Entry<String, Object> recue : valeurs.entrySet()) {
            String nom = recue.getKey();
            Object v = recue.getValue();
            Membre m = e.membre(nom);
            if (m.estCalcule()) {
                // Un attribut calculé renvoyé tel qu'il a été lu n'est pas une modification (il n'est jamais stocké).
                calcules = calcules != null ? calcules : moteur.vue(e, avant, Session.SYSTEME);
                if (Moteur.memeJson(v, calcules.get(nom)) || interne) {
                    continue;
                }
                throw Probleme.nonModifiable("« " + m.libelle() + " » ne se modifie pas");
            }
            // Plusieurs-plusieurs vers une entité cloisonnée (décision 9d) : les cibles que la session ne voit pas, qu'elle
            // n'a donc pas reçues, restent liées.
            if (m.estRelation() && m.relation() == SorteRelation.MANY_TO_MANY && v instanceof List<?> recues && !session.systeme()
                    && moteur.estCloisonnee(m.cible())) {
                Entite cible = moteur.modele.entite(m.cible());
                Set<Object> gardees = new java.util.LinkedHashSet<>(recues);
                if (avant.get(nom) instanceof List<?> liees) {
                    for (Object x : liees) {
                        Map<String, Object> lie = moteur.magasin.lire(cible, x);
                        if (lie != null && !Moteur.supprime(lie) && !moteur.cibleVisible(session, cible, lie, acces.roles())) {
                            gardees.add(x);
                        }
                    }
                }
                v = new ArrayList<>(gardees);
            }
            if (Moteur.memeJson(v, avant.get(nom))) {
                continue;
            }
            // Un numéro attribué ne se remplace jamais, même par une écriture interne (décision 4).
            if (m.formatDeSequence() != null || !interne && (m.etat() || m.lectureSeule() || acces.niveau(nom) != NiveauAcces.WRITE)) {
                throw Probleme.nonModifiable("« " + m.libelle() + " » ne se modifie pas");
            }
            if (m.estRelation() && !moteur.modele.porteLaRelation(e, m)) {
                throw Probleme.mauvaiseRequete("« " + nom + " » se renseigne depuis " + m.cible());
            }
            apres.put(nom, v);
        }
        moteur.garderOrganisation(session, e, "update", avant, apres, acces.roles().stream().filter(r -> r.droits().modifier()).toList());
        apres.put(Magasin.VERSION, ((Number) avant.get(Magasin.VERSION)).intValue() + 1);
        auditer(apres, session, false);
        moteur.magasin.remplacer(e, apres);
        List<String> roles = rolesDuParent != null ? rolesDuParent
                : acces.roles().stream().filter(r -> r.droits().modifier()).map(Acces.RoleSur::role).toList();
        Journal.Contenus<List<Map<String, Object>>> contenus = moteur.journal().differer(
                () -> ecrireCompositions(e, apres, enfants, false, auteurDes(session, auteur), roles));
        List<Map<String, Object>> erreursEnfants = contenus.resultat();
        List<Map<String, Object>> erreurs = ensemble(formats, validation.valider(e, avant, apres, session, enfants.keySet(), auteur, parLaListe), erreursEnfants);
        if (!erreurs.isEmpty()) {
            throw Probleme.invalide(erreurs);
        }
        if (!session.systeme() && !moteur.acces(session, e, apres).modification()) {
            throw Probleme.interdit("cet enregistrement sortirait de votre périmètre");
        }
        moteur.journal().modification(e, avant, apres, session, Journal.Acte.de(auteur, roles));
        moteur.journal().ecrireLesContenus(contenus);
        moteur.processus().cycleDeVie(ref, "updated", avant, apres, auteur != null ? auteur : session);
        return apres;
    }

    // ---------------------------------------------------------------- écritures du système

    /** Création au nom du système (réaction, API), dans la transaction en cours ; rend l'enregistrement enregistré. */
    public Map<String, Object> creerParLeSysteme(Entite e, Map<String, Object> valeurs) {
        return moteur.transaction(() -> creer(Session.SYSTEME, e, valeurs, Options.INTERNE));
    }

    /** Modification au nom du système (réaction, API), dans la transaction en cours ; rend l'enregistrement enregistré. */
    public Map<String, Object> modifierParLeSysteme(Entite e, String id, Map<String, Object> valeurs) {
        return moteur.transaction(() -> modifier(Session.SYSTEME, e, id, valeurs, true));
    }

    /** Suppression au nom du système (action métier), dans la transaction en cours. */
    public void supprimerParLeSysteme(Entite e, String id) {
        supprimer(Session.SYSTEME, e, id, false, null, null);
    }

    /**
     * Écrit des changements décidés par le workflow (nouvel état, valeurs exigées par une transition,
     * action {@code set}, valeurs saisies avec un accord) dans la transaction en cours : nouvelle version,
     * audit au nom de la session, puis validation de l'enregistrement entier. Rend l'enregistrement écrit.
     */
    public Map<String, Object> ecrireParLeProcessus(Session session, Entite e, Map<String, Object> avant, Map<String, Object> changements) {
        Map<String, Object> apres = new LinkedHashMap<>(avant);
        apres.putAll(changements);
        apres.put(Magasin.VERSION, ((Number) avant.get(Magasin.VERSION)).intValue() + 1);
        auditer(apres, session, false);
        moteur.magasin.remplacer(e, apres);
        List<Map<String, Object>> erreurs = validation.valider(e, avant, apres, session, Set.of());
        if (!erreurs.isEmpty()) {
            throw Probleme.invalide(erreurs);
        }
        return apres;
    }

    // ---------------------------------------------------------------- suppression

    /** Rôles de la session qui permettent de créer cet enregistrement. */
    static List<String> rolesDeCreation(Acces acces) {
        return acces.roles().stream().filter(r -> r.droits().creer()).map(Acces.RoleSur::role).toList();
    }

    /** Supprime un enregistrement (logiquement si l'entité a la suppression logique). */
    public void supprimer(Session session, String ref, String id) {
        Entite e = moteur.entite(ref);
        moteur.transactionRejouee(() -> {
            supprimer(session, e, id, false, null, null);
            return null;
        });
        if (!session.systeme()) {
            moteur.processus().livrer();
        }
    }

    /**
     * Suppression dans la transaction en cours. cascade : enfant d'une composition, supprimé avec son parent ;
     * {@code auteur} et {@code rolesDuParent} : qui supprime vraiment, et au titre de quels rôles.
     */
    private void supprimer(Session session, Entite e, String id, boolean cascade, Session auteur, List<String> rolesDuParent) {
        String ref = e.ref();
        moteur.processus().compter();
        Map<String, Object> enr = moteur.magasin.lire(e, id);
        Acces acces = accesExige(session, e, enr);
        if (!acces.suppression()) {
            throw Probleme.interdit("vous ne pouvez pas supprimer " + moteur.affichage(e, enr));
        }
        moteur.garderOrganisation(session, e, "delete", enr, null, acces.roles().stream().filter(r -> r.droits().supprimer()).toList());
        if (!session.systeme() && !moteur.modifiable(ref, enr)) {
            throw new Probleme(409, "not-editable", "« " + moteur.affichage(e, enr) + " » ne se supprime plus dans son état actuel");
        }
        // Un enregistrement désigné par d'autres ne se supprime pas (hors de ses propres compositions).
        if (!cascade) {
            refuserSiUtilise(e, enr);
        }
        Session qui = auteurDes(session, auteur);
        List<String> roles = rolesDuParent != null ? rolesDuParent
                : acces.roles().stream().filter(r -> r.droits().supprimer()).map(Acces.RoleSur::role).toList();
        Journal.Contenus<Void> contenus = moteur.journal().differer(() -> {
            for (Membre m : e.membres().values()) {
                if (m.estRelation() && m.composition()) {
                    Entite cible = moteur.modele.entite(m.cible());
                    for (Map<String, Object> enfant : moteur.lies(e, enr, m)) {
                        supprimer(Session.SYSTEME, cible, (String) enfant.get(Magasin.ID), true, qui, roles);
                    }
                }
            }
            return null;
        });
        // Historique : clôture des circuits ouverts, « deleted », au nom de qui supprime.
        moteur.processus().fermerCircuits(ref, id, "cancelled", session, roles);
        // Relu : une action lancée par la suppression d'un enregistrement contenu a pu le changer.
        Map<String, Object> aSupprimer = moteur.magasin.lire(e, id);
        if (((Number) aSupprimer.get(Magasin.VERSION)).intValue() != moteur.magasin.verrouiller(e, id)) {
            throw Magasin.conflit("enregistrement de " + ref + " changé pendant sa suppression : " + id);
        }
        if (e.comportements().suppressionLogique()) {
            Map<String, Object> supprime = new LinkedHashMap<>(aSupprimer);
            supprime.put(Magasin.SUPPRIME, true);
            supprime.put(Magasin.VERSION, ((Number) aSupprimer.get(Magasin.VERSION)).intValue() + 1);
            auditer(supprime, session, false);
            moteur.magasin.remplacer(e, supprime);
        } else {
            moteur.magasin.retirer(e, id);
        }
        moteur.journal().suppression(e, enr, session, Journal.Acte.de(qui, roles));
        moteur.journal().ecrireLesContenus(contenus);
        moteur.processus().cycleDeVie(ref, "deleted", enr, null, auteur != null ? auteur : session);
    }

    private void refuserSiUtilise(Entite e, Map<String, Object> enr) {
        for (Entite source : moteur.modele.entites().values()) {
            for (Membre relation : source.membres().values()) {
                if (!relation.estRelation() || !e.ref().equals(relation.cible()) || relation.cache() || !moteur.modele.porteLaRelation(source, relation)) {
                    continue;
                }
                Membre inverse = relation.inverse() == null ? null : e.membre(relation.inverse());
                if (inverse != null && inverse.composition()) {
                    continue; // ses propres enfants : ils sont supprimés avec lui
                }
                Requete requete = new Requete(moteur.modele, source);
                if (moteur.magasin.existe(requete.si(moteur.magasin.designe(requete, relation, enr.get(Magasin.ID))))) {
                    throw new Probleme(409, "in-use", "« " + moteur.affichage(e, enr) + " » est utilisé par des " + source.pluriel().toLowerCase(Locale.ROOT));
                }
            }
        }
    }

    // ---------------------------------------------------------------- formulaires

    /**
     * Enregistrement vierge avec les valeurs par défaut, pour un formulaire de création, et les permissions
     * d'un enregistrement neuf à l'état initial ({@code _allowed} : {@code create}, {@code transitions},
     * {@code unavailable}) ; les gardes ne sont pas évaluées (docs/contrat-api.md, « Valeurs par défaut »).
     */
    public Map<String, Object> defauts(Session session, String ref) {
        Entite e = moteur.entite(ref);
        if (!session.systeme() && moteur.rolesSur(session, ref).stream().noneMatch(r -> r.droits().creer())) {
            throw Probleme.interdit("vous ne pouvez pas créer de " + e.singulier().toLowerCase(Locale.ROOT));
        }
        return moteur.transaction(() -> {
            Map<String, Object> brouillon = new LinkedHashMap<>();
            Map<String, Object> sortie = new LinkedHashMap<>();
            for (Membre m : e.membres().values()) {
                if (m.cache() || m.estCalcule() || (m.estRelation() && !moteur.modele.porteLaRelation(e, m))) {
                    continue;
                }
                Object d = defaut(e, m, brouillon, session);
                d = d == ABSENT ? null : d;
                brouillon.put(m.nom(), d);
                if (m.versUn()) {
                    Entite cible = moteur.modele.entite(m.cible());
                    Map<String, Object> designe = d == null ? null : moteur.magasin.lire(cible, d);
                    sortie.put(m.nom(), designe == null ? null : moteur.lecture().lien(cible, designe));
                } else {
                    sortie.put(m.nom(), d);
                }
            }
            Map<String, Object> permis = new LinkedHashMap<>();
            permis.put("create", true);
            permis.putAll(moteur.processus().transitionsALaCreation(session, ref));
            sortie.put("_allowed", permis);
            return sortie;
        });
    }

    /** Valide un enregistrement sans l'enregistrer : {@code { errors }}. Avec un {@code id} : une modification (404 s'il n'est pas visible). */
    public Map<String, Object> verifier(Session session, String ref, Object entree) {
        return verifier(session, ref, entree, null);
    }

    /**
     * Valide un enregistrement sans l'enregistrer : {@code { errors }}. Avec un {@code id} : une modification
     * (404 pour un enregistrement caché comme pour un identifiant inexistant). Avec {@code transition} : la création
     * suivie de cette transition, jouée à blanc ; un {@code id} visible est alors refusé ({@code 400}), un autre 404. Les refus autres que de validation restent des refus.
     */
    public Map<String, Object> verifier(Session session, String ref, Object entree, String transition) {
        Entite e = moteur.entite(ref);
        String t = transition == null || transition.isEmpty() ? null : transition;
        Object id = entree instanceof Map<?, ?> objet ? objet.get(Magasin.ID) : null;
        // Avec un id : une modification (docs/contrat-api.md), d'un enregistrement visible. Un enregistrement caché et un
        // identifiant inexistant reçoivent la même réponse (404, après le droit sur l'entité) : la validation à blanc ne
        // dit pas ce qui existe hors de la portée (décision 9a).
        boolean existant = id != null && !"".equals(id);
        exigerTransition(e, t);
        if (t != null && existant) {
            moteur.transaction(() -> moteur.lecture().visible(session, e, String.valueOf(id)));
            throw Probleme.mauvaiseRequete("une transition ne s'enchaîne qu'à la création : un enregistrement existant se modifie, puis sa transition se valide à part");
        }
        List<Map<String, Object>> erreurs = moteur.transactionRejouee(() -> moteur.magasin.essayer(() -> {
            try {
                if (existant) {
                    modifier(session, e, String.valueOf(id), entree, false);
                } else {
                    creerPuisDeclencher(session, e, entree, t);
                }
                return List.<Map<String, Object>>of();
            } catch (Probleme probleme) {
                if (!probleme.code().equals(Probleme.VALIDATION)) {
                    throw probleme;
                }
                return probleme.erreurs();
            }
        }));
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("errors", erreurs);
        return sortie;
    }

    // ---------------------------------------------------------------- assistants

    /**
     * Validation d'une étape d'un assistant ({@code POST /api/screens/{module}/{écran}/validate?step=n},
     * docs/contrat-api.md, « Validation d'une étape ») : la création (ou la modification) jouée à blanc comme
     * {@link #verifier}, puis les seules erreurs jugeables à l'étape {@code n}. Chaque erreur porte son étape
     * {@code step} : la plus grande étape parmi les membres qu'elle cite qui sont liés dans l'écran
     * ({@code null} s'ils sont inconnus ou qu'aucun n'est lié) ; rendues : {@code step ≤ n}, et à la dernière
     * étape celles dont {@code step} est {@code null}.
     */
    public Map<String, Object> validerEtape(Session session, String refEcran, String step, Object corps) {
        Map<String, Object> ecran = moteur.lecture().ecran(session, refEcran);
        if (!"wizard".equals(ecran.get("template")) || !(ecran.get("entity") instanceof String ref)) {
            throw Probleme.mauvaiseRequete("l'écran « " + ecran.get("title") + " » n'est pas un assistant : il n'a pas d'étapes");
        }
        List<Set<String>> etapes = Ecrans.etapesDeLAssistant(Ecrans.filtrerParRoles(ecran.get("content"), new java.util.HashSet<>(session.roles())));
        String texte = step == null ? "" : Blancs.sansBlancsAutour(step);
        int n = texte.matches("[0-9]{1,9}") ? Integer.parseInt(texte) : -1;
        if (n < 1 || n > etapes.size()) {
            throw Probleme.mauvaiseRequete("step : un numéro d'étape de 1 à " + etapes.size() + " est attendu");
        }
        if (!(corps instanceof Map<?, ?>)) {
            throw Probleme.mauvaiseRequete("le corps de la requête est un objet JSON");
        }
        Entite e = moteur.entite(ref);
        // Étape d'un membre : la première qui le lie.
        Map<String, Integer> etapeDe = new LinkedHashMap<>();
        for (int i = 0; i < etapes.size(); i++) {
            for (String nom : etapes.get(i)) {
                etapeDe.putIfAbsent(nom, i + 1);
            }
        }
        List<Object> sortie = new ArrayList<>();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> erreurs = (List<Map<String, Object>>) verifier(session, ref, corps).get("errors");
        for (Map<String, Object> erreur : erreurs) {
            List<String> cites;
            if (erreur instanceof Validation.ErreurCitee citee) {
                cites = citee.cites();
            } else {
                String chemin = erreur.get("path") instanceof String texteChemin ? texteChemin : "";
                cites = chemin.isEmpty() ? null : List.of(chemin.split("\\.", -1)[0]);
            }
            Integer etape = null;
            if (cites != null) {
                for (String nom : cites) {
                    Integer rang = e.membre(nom) == null ? null : etapeDe.get(nom);
                    if (rang != null && (etape == null || rang > etape)) {
                        etape = rang;
                    }
                }
            }
            if (etape == null ? n == etapes.size() : etape <= n) {
                Map<String, Object> rendue = new LinkedHashMap<>(erreur);
                rendue.put("step", etape);
                sortie.add(rendue);
            }
        }
        Map<String, Object> reponse = new LinkedHashMap<>();
        reponse.put("errors", sortie);
        return reponse;
    }

    // ---------------------------------------------------------------- fichiers

    /** Dépose un fichier : {@code { name, contentType, content (base64), entity, attribute }} → {@code { id, name, size, contentType }}. */
    public Map<String, Object> deposerFichier(Session session, Map<String, Object> depot) {
        if (!(depot.get("name") instanceof String nom) || nom.isEmpty() || !(depot.get("content") instanceof String contenu)) {
            throw Probleme.mauvaiseRequete("un fichier se dépose avec name, contentType et content (contenu en base64)");
        }
        String type = depot.get("contentType") instanceof String donne ? donne : "application/octet-stream";
        if (nom.indexOf('\u0000') >= 0 || type.indexOf('\u0000') >= 0) {
            throw Probleme.mauvaiseRequete("le caractère U+0000 n'est pas admis dans le nom ni dans le type d'un fichier");
        }
        byte[] octets;
        try {
            octets = Base64.getDecoder().decode(contenu);
        } catch (IllegalArgumentException e) {
            throw Probleme.mauvaiseRequete("un fichier se dépose avec name, contentType et content (contenu en base64)");
        }
        long tailleAdmise = moteur.magasin.fichiers().tailleMaximale();
        if (octets.length > tailleAdmise) {
            throw new Probleme(413, "bad-request", "fichier trop volumineux : " + octets.length + " octets, au plus " + tailleAdmise);
        }
        if (depot.containsKey("entity") || depot.containsKey("attribute")) {
            Entite e = moteur.entite(String.valueOf(depot.get("entity")));
            Membre m = e.membre(String.valueOf(depot.get("attribute")));
            if (m == null || !m.estAttribut() || !m.type().estFichier()) {
                throw Probleme.mauvaiseRequete("« " + depot.get("attribute") + " » n'est pas un attribut de type fichier de « " + depot.get("entity") + " »");
            }
            List<Map<String, Object>> erreurs = refusDeFichier(m, nom, type, octets.length);
            if (!erreurs.isEmpty()) {
                throw Probleme.invalide(erreurs);
            }
        }
        String id = Identifiants.nouveau();
        return moteur.transaction(() -> {
            moteur.magasin.deposerFichier(new Magasin.Fichier(id, nom, type, octets.length, octets, session.login()), moteur.maintenant());
            return moteur.magasin.fichier(id);
        });
    }

    /**
     * Erreurs de validation d'un fichier pour un attribut (codes {@code format} et {@code max}), les mêmes que
     * {@code refusDeFichier} de la référence ({@code src/fichiers-admis.js}).
     */
    private static List<Map<String, Object>> refusDeFichier(Membre m, String nom, String type, long octets) {
        List<Map<String, Object>> erreurs = new ArrayList<>();
        if (m.option("accept") instanceof List<?> admis && !admis.isEmpty() && admis.stream().map(String::valueOf).noneMatch(a -> typeAdmis(a, nom, type))) {
            erreurs.add(Probleme.erreur(m.nom(), "format", "« " + m.libelle() + " » : type de fichier non admis ("
                    + String.join(", ", admis.stream().map(String::valueOf).toList()) + ")"));
        }
        Matcher taille = TAILLE.matcher(m.option("maxSize") instanceof String maximum ? maximum : "");
        if (taille.matches()) {
            BigDecimal maximum = new BigDecimal(taille.group(1)).multiply(BigDecimal.valueOf(UNITES.get(taille.group(2) == null ? "B" : taille.group(2).toUpperCase(Locale.ROOT))));
            if (BigDecimal.valueOf(octets).compareTo(maximum) > 0) {
                erreurs.add(Probleme.erreur(m.nom(), "max", "« " + m.libelle() + " » : le fichier dépasse " + m.option("maxSize")));
            }
        }
        return erreurs;
    }

    /** Une entrée d'{@code accept} : type MIME comparé tel quel, famille ({@code image/*}) ou extension du nom ({@code .docx}, sans la casse). */
    private static boolean typeAdmis(String admis, String nom, String type) {
        if (admis.startsWith(".")) {
            return nom.toLowerCase(Locale.ROOT).endsWith(admis.toLowerCase(Locale.ROOT));
        }
        return admis.endsWith("/*") ? type.startsWith(admis.substring(0, admis.length() - 1)) : admis.equals(type);
    }
}
