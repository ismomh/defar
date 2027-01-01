package defar.socle.moteur;

import java.math.BigDecimal;
import java.text.Collator;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.function.BiPredicate;
import java.util.function.Function;
import java.util.function.LongConsumer;

import defar.socle.donnees.ErreurFiltre;
import defar.socle.donnees.Filtre;
import defar.socle.donnees.Fragment;
import defar.socle.donnees.Identifiants;
import defar.socle.donnees.Jointures;
import defar.socle.donnees.Magasin;
import defar.socle.donnees.Nommage;
import defar.socle.donnees.Requete;
import defar.socle.donnees.TexteCalcule;
import defar.socle.donnees.TraducteurFiltres;
import defar.socle.donnees.TypeSql.Nature;
import defar.socle.expressions.Contexte;
import defar.socle.expressions.ErreurEvaluation;
import defar.socle.expressions.Expression;
import defar.socle.expressions.SousEnsembleTraduisible;
import defar.socle.expressions.Valeurs;
import defar.socle.json.Blancs;
import defar.socle.json.Nombres;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.RoleModule.Droits;
import defar.socle.modele.SorteRelation;
import defar.socle.modele.TypeAttribut;
import defar.socle.moteur.Acces.RoleSur;

/**
 * Lecture : enregistrement tel que le voit une session, listes filtrées, triées et paginées dans la
 * base, conditions d'affichage, fichiers (portage de {@code visible}, {@code presenter}, {@code lister},
 * {@code tableauDe}, {@code conditions} et {@code lireFichier} du moteur de référence).
 */
public final class Lecture {

    private static final int TAILLE_PAR_DEFAUT = 20;
    private static final int TAILLE_MAXIMALE = 200;
    /**
     * Au plus autant d'enregistrements candidats pour une liste filtrée ou triée sur un attribut calculé :
     * un tel attribut n'a pas de colonne, la liste est alors filtrée et triée en mémoire, comme le fait le
     * moteur de référence, après les conditions que la base sait appliquer (droits, écran, recherche).
     */
    static final int LIMITE_EN_MEMOIRE = 10_000;

    private final Moteur moteur;

    /** Enregistrement visible par une session, et l'accès qu'elle y a. */
    public record Visible(Map<String, Object> enr, Acces acces) {
    }

    Lecture(Moteur moteur) {
        this.moteur = moteur;
    }

    // ---------------------------------------------------------------- un enregistrement

    /**
     * Enregistrement visible par la session : par un de ses rôles, ou parce qu'elle est (ou a été)
     * approbateur désigné d'un de ses circuits, même sans rôle sur l'entité. Sinon refus : 403 sans
     * aucun droit sur l'entité (que l'enregistrement existe ou non), 404 avec.
     */
    public Visible visible(Session session, Entite e, String id) {
        Map<String, Object> enr = moteur.magasin.lire(e, id);
        Acces acces = enr != null && !Moteur.supprime(enr) ? moteur.acces(session, e, enr) : null;
        if (acces == null || !acces.visible()) {
            throw !session.systeme() && moteur.rolesSur(session, e.ref()).isEmpty() ? moteur.sansAcces(e) : Probleme.introuvable();
        }
        return new Visible(enr, acces);
    }

    public Map<String, Object> lire(Session session, String ref, String id) {
        Entite e = moteur.entite(ref);
        return moteur.transaction(() -> {
            Visible visible = visible(session, e, id);
            Map<String, Object> sortie = presenter(session, e, visible.enr(), visible.acces(), null, false);
            // Marque de reprise (docs/contrat-api.md, « Reprise de données ») : à la lecture d'un enregistrement seulement,
            // pour une entité visée par une reprise, après _approval.
            if (moteur.reprises().entiteVisee(ref)) {
                Map<String, Object> marquee = new LinkedHashMap<>();
                sortie.forEach((cle, valeur) -> {
                    marquee.put(cle, valeur);
                    if ("_approval".equals(cle)) {
                        marquee.put("_import", moteur.reprises().marqueDe(ref, visible.enr().get(Magasin.ID)));
                    }
                });
                return marquee;
            }
            return sortie;
        });
    }

    /** Désignation d'un enregistrement lié : {@code { id, _display }}. */
    Map<String, Object> lien(Entite cible, Map<String, Object> enr) {
        Map<String, Object> lien = new LinkedHashMap<>();
        lien.put("id", enr.get(Magasin.ID));
        lien.put("_display", moteur.affichage(cible, enr));
        return lien;
    }

    private static Map<String, Object> lien(Map<?, ?> vue) {
        Map<String, Object> lien = new LinkedHashMap<>();
        lien.put("id", vue.get("id"));
        lien.put("_display", vue.get("_display"));
        return lien;
    }

    Map<String, Object> presenter(Session session, Entite e, Map<String, Object> enr) {
        return presenter(session, e, enr, moteur.acces(session, e, enr), null, false);
    }

    /**
     * Enregistrement tel que le voit la session (docs/contrat-api.md, « Enregistrement »).
     *
     * @param champs membres à renvoyer et chemins à ajouter dans les relations, ou {@code null} pour tout
     * @param enfant enfant d'une composition : complet, sans {@code _allowed} ni {@code _approval}
     */
    Map<String, Object> presenter(Session session, Entite e, Map<String, Object> enr, Acces acces, List<String> champs, boolean enfant) {
        return presenter(session, e, enr, acces, champs, enfant, false);
    }

    /** @param valeurs les valeurs seules, sans {@code _allowed} ni {@code _approval} (export) */
    private Map<String, Object> presenter(Session session, Entite e, Map<String, Object> enr, Acces acces, List<String> champs, boolean enfant, boolean valeurs) {
        String ref = e.ref();
        Vue vue = moteur.vue(e, enr, session);
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("id", enr.get(Magasin.ID));
        sortie.put("_display", moteur.affichage(e, enr));
        if (e.comportements().verrouOptimiste()) {
            sortie.put("_version", enr.get(Magasin.VERSION));
        }
        if (e.comportements().audit() && enr.get(Magasin.AUDIT) instanceof Map<?, ?> audit) {
            Map<String, Object> presente = new LinkedHashMap<>();
            presente.put("createdBy", auteur((String) audit.get("createdBy")));
            presente.put("createdAt", audit.get("createdAt"));
            presente.put("updatedBy", auteur((String) audit.get("updatedBy")));
            presente.put("updatedAt", audit.get("updatedAt"));
            sortie.put("_audit", presente);
        }
        if (!enfant && !valeurs) {
            boolean modifiable = moteur.modifiable(ref, enr);
            Map<String, Object> permis = new LinkedHashMap<>();
            permis.put("update", acces.modification() && modifiable);
            permis.put("delete", acces.suppression() && modifiable);
            permis.putAll(moteur.processus().transitionsPermises(session, ref, enr, acces));
            // Documents à la demande (docs/contrat-api.md, « Documents ») : seulement pour une entité qui en a.
            if (!moteur.modele.documentsDe(ref).isEmpty()) {
                permis.put("documents", moteur.processus().documentsPermis(session, ref, acces));
            }
            sortie.put("_allowed", permis);
            sortie.put("_approval", moteur.processus().approbationEnCours(session, ref, enr));
        }
        Set<String> voulus = champs == null ? null : new HashSet<>(champs.stream().map(c -> c.split("\\.", -1)[0]).toList());
        for (Membre m : e.membres().values()) {
            String nom = m.nom();
            if (m.cache() || (voulus != null && !voulus.contains(nom)) || (!enfant && acces.niveau(nom) == NiveauAcces.NONE)) {
                continue;
            }
            if (m.estAttribut()) {
                Object valeur = vue.get(nom);
                if (m.option("renderOnly") != null && valeur instanceof Map<?, ?> fichier) {
                    // Spécimen de signature (renderOnly) : le nom du fichier, jamais son identifiant (il n'est servi à personne).
                    Map<String, Object> specimen = new LinkedHashMap<>();
                    specimen.put("name", fichier.get("name"));
                    specimen.put("size", fichier.get("size"));
                    specimen.put("contentType", fichier.get("contentType"));
                    valeur = specimen;
                }
                sortie.put(nom, valeur);
            } else if (m.versUn()) {
                sortie.put(nom, vue.get(nom) instanceof Map<?, ?> cible ? lien(cible) : null);
            } else if (m.composition()) {
                Entite cible = moteur.modele.entite(m.cible());
                sortie.put(nom, moteur.lies(e, enr, m).stream().map(x -> presenter(session, cible, x, acces, null, true)).toList());
            } else if (m.relation() == SorteRelation.MANY_TO_MANY && moteur.modele.porteLaRelation(e, m)) {
                Entite cible = moteur.modele.entite(m.cible());
                // Cibles visibles seulement (décision 9d) : la portée des rôles qui donnent accès à l'enregistrement.
                sortie.put(nom, moteur.lies(e, enr, m).stream().filter(x -> moteur.cibleVisible(session, cible, x, acces.roles())).map(x -> lien(cible, x)).toList());
            }
        }
        // Chemins demandés à travers les relations (fields=salle.nom) : ajoutés dans l'objet de la relation.
        for (String chemin : champs == null ? List.<String>of() : champs) {
            String[] segments = chemin.split("\\.", -1);
            if (segments.length < 2 || !(sortie.get(segments[0]) instanceof Map<?, ?>)) {
                continue;
            }
            Moteur.RefusDeChemin refus = moteur.suiteIllisible(session, ref, chemin, false);
            if (refus != null && !refus.inconnu()) {
                continue; // membre illisible au-delà de la relation : omis, comme un membre illisible de l'enregistrement
            }
            Object v = vue.get(segments[0]);
            for (int i = 1; i < segments.length; i++) {
                v = v instanceof Map<?, ?> objet ? objet.get(segments[i]) : null;
            }
            if (v instanceof List<?>) {
                // Un chemin qui mène à plusieurs enregistrements est omis : la liste citerait des enregistrements que
                // l'utilisateur ne voit pas.
                continue;
            }
            @SuppressWarnings("unchecked")
            Map<String, Object> relation = (Map<String, Object>) sortie.get(segments[0]);
            relation.put(String.join(".", Arrays.copyOfRange(segments, 1, segments.length)),
                    v instanceof Map<?, ?> objet && objet.get("id") != null && !"".equals(objet.get("id")) ? lien(objet) : v);
        }
        return sortie;
    }

    private Map<String, Object> auteur(String login) {
        Map<String, Object> auteur = new LinkedHashMap<>();
        boolean systeme = Moteur.AUTEUR_SYSTEME.equals(login);
        auteur.put("login", systeme ? null : login);
        auteur.put("label", systeme ? "Système" : moteur.nomDe(login));
        return auteur;
    }

    // ---------------------------------------------------------------- listes

    /** Liste paginée des enregistrements d'une entité que voit la session. */
    public Map<String, Object> lister(Session session, String ref, ParametresDeListe params) {
        return lister(session, moteur.entite(ref), params, null, null);
    }

    /**
     * Liste entière d'un export (docs/conception-rapports.md, décision R3) : mêmes droits, mêmes filtres et même tri qu'une
     * liste, sans page, ni actions permises ni circuit en cours sur chaque enregistrement.
     *
     * @param recherche attributs où chercher {@code q}, d'après l'écran, ou {@code null}
     * @param nombre    reçoit le nombre d'enregistrements avant leur lecture, et refuse s'il est trop grand
     */
    Map<String, Object> listerTout(Session session, String ref, ParametresDeListe params, List<String> recherche, LongConsumer nombre) {
        return lister(session, moteur.entite(ref), params, null, new Export(recherche, nombre));
    }

    private record Export(List<String> recherche, LongConsumer nombre) {
    }

    /** Liste des enregistrements liés à un enregistrement par une relation vers plusieurs éléments. */
    public Map<String, Object> listerLies(Session session, String ref, String id, String relation, ParametresDeListe params) {
        Entite e = moteur.entite(ref);
        return moteur.transaction(() -> {
            Visible visible = visible(session, e, id);
            Membre m = e.membre(relation);
            if (m == null || m.cache() || !m.estRelation() || m.versUn()) {
                throw Probleme.introuvable("« " + relation + " » n'est pas une relation vers plusieurs éléments de « " + e.nom() + " »");
            }
            if (visible.acces().niveau(relation) == NiveauAcces.NONE) {
                throw Probleme.interdit("vous n'avez pas accès à « " + m.libelle() + " »");
            }
            Entite cible = moteur.modele.entite(m.cible());
            return lister(session, cible, params, requete -> {
                if (m.relation() == SorteRelation.MANY_TO_MANY && moteur.modele.porteLaRelation(e, m)) {
                    return moteur.magasin.designePar(requete, e, m, id);
                }
                Membre inverse = m.inverse() == null ? null : cible.membre(m.inverse());
                return inverse == null ? Fragment.FAUX : moteur.magasin.designe(requete, inverse, id);
            }, null);
        });
    }

    /**
     * @param parmi  condition qui limite la liste à un ensemble d'enregistrements (ceux d'une relation), ou {@code null}
     * @param export liste entière d'un export ; {@code null} pour une page
     */
    private Map<String, Object> lister(Session session, Entite e, ParametresDeListe params, Function<Requete, Fragment> parmi, Export export) {
        String ref = e.ref();
        List<RoleSur> roles = moteur.rolesSur(session, ref);
        if (!session.systeme() && roles.isEmpty()) {
            throw moteur.sansAcces(e);
        }
        List<String> tri = params.sort();
        String regle = params.rule();
        // Règle d'un filtre du client (décision 9b) : refusée si son expression traverse une relation vers une entité cloisonnée.
        // Celle d'un export vient de l'écran.
        if (regle != null && export == null && moteur.avecCloisonnement()) {
            controlerRegleCloisonnee(regle, ref, new HashSet<>());
        }
        List<String> recherche = export == null ? null : export.recherche();
        if (params.screen() != null) {
            Map<?, ?> tableau = tableauDe(session, params.screen(), ref);
            if (tableau.get("filter") instanceof String filtre && !filtre.isEmpty()) {
                regle = filtre;
            }
            if (tri.isEmpty() && tableau.get("sort") != null) {
                tri = textes(tableau.get("sort"));
            }
            recherche = tableau.get("search") == null ? null : textes(tableau.get("search"));
        }
        List<String> cles = tri;
        String filtreDeLEcran = regle;
        List<String> cheminsDeRecherche = recherche;
        return moteur.transaction(() -> {
            Requete requete = new Requete(moteur.modele, e);
            Jointures jointures = requete.jointures();
            TraducteurFiltres traducteur = moteur.traducteur(session);
            Contexte contexte = moteur.contexte(session, Map.of(), null);

            // Visibilité : les enregistrements que montre au moins un rôle, ou dont l'utilisateur est approbateur.
            // Cloisonnement (décision 1) : la portée de chaque rôle (condition SQL) se compose par un « et » avec son filtre.
            List<Fragment> conditionsDesRoles = roles.stream().map(r -> moteur.cloisonnement().avecLaPortee(
                    traducteur.traduire(moteur.filtreDuRole(r.droits().filtre(), session), jointures, contexte), r, session, e, jointures)).toList();
            Fragment approbateur = session.systeme() ? null : moteur.processus().conditionApprobateur(session, requete);
            if (!session.systeme()) {
                List<Fragment> visibles = new ArrayList<>(conditionsDesRoles);
                if (approbateur != null) {
                    visibles.add(approbateur);
                }
                List<Fragment> ligneALigne = new ArrayList<>(conditionsDesRoles);
                if (approbateur != null) {
                    ligneALigne.add(moteur.processus().conditionApprobateurLigneALigne(session, requete));
                }
                requete.si(Fragment.ou(visibles), Fragment.ou(ligneALigne));
                visibles.forEach(requete::drapeau);
            }
            if (parmi != null) {
                requete.si(parmi.apply(requete));
            }
            Lisibilite lisibilite = new Lisibilite(session, e, roles, conditionsDesRoles, approbateur, parmi);

            // Filtres sur un attribut calculé : appliqués en mémoire, après la requête (voir enMemoire).
            List<Filtre> enMemoire = new ArrayList<>();
            if (filtreDeLEcran != null) {
                Filtre filtre = moteur.filtreDeRegle(filtreDeLEcran, Map.of(), session);
                try {
                    requete.si(traducteur.traduire(filtre, jointures, contexte));
                } catch (ErreurFiltre erreur) {
                    if (!erreur.surAttributCalcule()) {
                        throw erreur;
                    }
                    enMemoire.add(filtre);
                }
            }
            if (params.filter() != null) {
                verifierFiltreDeLAppelant(e, params.filter(), lisibilite);
                controlerReglesCloisonnees(params.filter(), ref);
                Filtre filtre = Filtre.de(Expression.de(params.filter()), Map.of());
                try {
                    requete.si(filtreDeLAppelant(filtre, traducteur, jointures, contexte));
                } catch (ErreurFiltre erreur) {
                    if (!erreur.surAttributCalcule()) {
                        throw Probleme.mauvaiseRequete("filtre : " + erreur.getMessage());
                    }
                    enMemoire.add(filtre);
                }
            }
            boolean triEnMemoire = cles.stream().anyMatch(cle -> calcule(e, cle.replaceFirst("^-", "")));
            Recherche simple = null;
            if (params.q() != null && !params.q().isEmpty()) {
                simple = rechercheSimple(e, params.q(), cheminsDeRecherche, lisibilite, traducteur, jointures);
                if (!simple.enMemoire()) {
                    requete.si(simple.condition());
                }
            }
            for (String cle : cles) {
                String premier = cle.replaceFirst("^-", "").split("\\.", -1)[0];
                if (e.membre(premier) == null) {
                    throw Probleme.mauvaiseRequete("tri : « " + premier + " » n'est pas un attribut de « " + e.nom() + " »");
                }
                if (!lisibilite.lisible(premier)) {
                    throw Probleme.interdit("tri sur un attribut que vous ne pouvez pas lire : " + premier);
                }
                Moteur.RefusDeChemin refus = moteur.suiteIllisible(session, ref, cle.replaceFirst("^-", ""), false);
                if (refus != null && !refus.inconnu()) {
                    throw Probleme.interdit("tri sur un attribut que vous ne pouvez pas lire : " + refus.chemin());
                }
            }
            if (!triEnMemoire) {
                trier(requete, traducteur, cles);
            }

            int taille = Math.min(Math.max(nombre(params.size(), TAILLE_PAR_DEFAUT), 1), TAILLE_MAXIMALE);
            int page = Math.max(nombre(params.page(), 1), 1);
            List<Magasin.Ligne> tranche;
            long total;
            boolean rechercheEnMemoire = simple != null && simple.enMemoire();
            if (!enMemoire.isEmpty() || triEnMemoire || rechercheEnMemoire) {
                Recherche aFaire = rechercheEnMemoire ? simple : null;
                List<Magasin.Ligne> retenues = enMemoire(session, e, requete, enMemoire, triEnMemoire ? cles : List.of(),
                        aFaire == null ? null : (ligne, vue) -> aFaire.retient(vue, accesDeLigne(session, roles, approbateur != null, ligne.drapeaux())));
                total = retenues.size();
                if (export != null) {
                    export.nombre().accept(total);
                }
                tranche = export != null ? retenues : retenues.subList((int) Math.min(total, (long) (page - 1) * taille), (int) Math.min(total, (long) page * taille));
            } else if (simple != null && export == null) {
                Magasin.Page trouvee = moteur.magasin.chercher(requete, taille, (long) (page - 1) * taille);
                total = trouvee.total();
                tranche = trouvee.lignes();
            } else {
                total = moteur.magasin.compter(requete);
                if (export == null) {
                    requete.page(taille, (long) (page - 1) * taille, total);
                } else {
                    export.nombre().accept(total);
                }
                tranche = moteur.magasin.lignes(requete);
            }
            List<Map<String, Object>> enrs = tranche.stream().map(Magasin.Ligne::enr).toList();
            moteur.prechargerLesLiens(e, enrs, params.fields());
            if (export == null) {
                moteur.processus().prechargerLesCircuits(enrs.stream().map(enr -> (String) enr.get(Magasin.ID)).toList());
            }
            List<Map<String, Object>> items = new ArrayList<>();
            for (Magasin.Ligne ligne : tranche) {
                items.add(presenter(session, e, ligne.enr(), accesDeLigne(session, roles, approbateur != null, ligne.drapeaux()), params.fields(), false, export != null));
            }
            Map<String, Object> sortie = new LinkedHashMap<>();
            sortie.put("items", items);
            sortie.put("page", page);
            sortie.put("size", taille);
            sortie.put("total", total);
            return sortie;
        });
    }

    // ---------------------------------------------------------------- enregistrements d'un agrégat

    /**
     * Enregistrements retenus par un agrégat : ceux d'une liste de l'entité (rôles, approbateur), puis le
     * filtre de l'appelant, traduit en SQL ou, s'il lit un attribut calculé, gardé pour la mémoire.
     *
     * @param requete   la requête des candidats (sa partie traduisible)
     * @param enMemoire filtres à appliquer aux vues des candidats
     */
    record Candidats(Requete requete, List<Filtre> enMemoire) {
    }

    /** Candidats d'un agrégat (à appeler dans une transaction) ; le filtre de l'appelant a déjà été contrôlé. */
    Candidats candidats(Session session, Entite e, Object filtreAppelant) {
        return candidats(session, e, filtreAppelant, null);
    }

    /** Mêmes candidats, comptés une fois par élément rattaché que l'on joint ({@code null} : une fois chacun). */
    Candidats candidats(Session session, Entite e, Object filtreAppelant, Jointures.Elements elements) {
        Requete requete = new Requete(moteur.modele, e);
        Jointures jointures = requete.jointures();
        jointures.joindre(elements);
        TraducteurFiltres traducteur = moteur.traducteur(session);
        Contexte contexte = moteur.contexte(session, Map.of(), null);
        if (!session.systeme()) {
            List<Fragment> visibles = new ArrayList<>();
            for (RoleSur r : moteur.rolesSur(session, e.ref())) {
                visibles.add(moteur.cloisonnement().avecLaPortee(traducteur.traduire(moteur.filtreDuRole(r.droits().filtre(), session), jointures, contexte),
                        r, session, e, jointures));
            }
            Fragment approbateur = moteur.processus().conditionApprobateur(session, requete);
            if (approbateur != null) {
                visibles.add(approbateur);
            }
            requete.si(Fragment.ou(visibles));
        }
        List<Filtre> enMemoire = new ArrayList<>();
        if (filtreAppelant != null) {
            Filtre filtre = Filtre.de(Expression.de(filtreAppelant), Map.of());
            try {
                requete.si(filtreDeLAppelant(filtre, traducteur, jointures, contexte));
            } catch (ErreurFiltre erreur) {
                if (!erreur.surAttributCalcule()) {
                    throw Probleme.mauvaiseRequete("filtre : " + erreur.getMessage());
                }
                enMemoire.add(filtre);
            }
        }
        return new Candidats(requete, enMemoire);
    }

    /** Vues des candidats retenus par les filtres en mémoire (au plus {@link #LIMITE_EN_MEMOIRE} candidats). */
    List<Vue> vues(Session session, Entite e, Candidats candidats) {
        return enMemoire(session, e, candidats.requete(), candidats.enMemoire(), List.of(), null).stream()
                .map(ligne -> moteur.vue(e, ligne.enr(), session)).toList();
    }

    /** Accès à une ligne de liste, d'après les drapeaux de la requête : un par rôle, puis celui de l'approbateur. */
    private static Acces accesDeLigne(Session session, List<RoleSur> roles, boolean avecApprobateur, List<Boolean> drapeaux) {
        if (session.systeme()) {
            return Acces.SYSTEME;
        }
        List<RoleSur> montrent = new ArrayList<>();
        for (int i = 0; i < roles.size(); i++) {
            if (drapeaux.get(i)) {
                montrent.add(roles.get(i));
            }
        }
        return new Acces(montrent, avecApprobateur && drapeaux.get(roles.size()), false);
    }

    /** Ce que la session peut lire, sur l'entité entière et ligne par ligne. */
    private final class Lisibilite {

        private final Session session;
        private final Entite e;
        private final List<RoleSur> roles;
        private final List<Fragment> conditionsDesRoles;
        private final Fragment approbateur;
        private final Function<Requete, Fragment> parmi;
        private Boolean approbateurDUneLigne;

        Lisibilite(Session session, Entite e, List<RoleSur> roles, List<Fragment> conditionsDesRoles, Fragment approbateur, Function<Requete, Fragment> parmi) {
            this.session = session;
            this.e = e;
            this.roles = roles;
            this.conditionsDesRoles = conditionsDesRoles;
            this.approbateur = approbateur;
            this.parmi = parmi;
        }

        /** Le membre est-il lisible sur l'entité, ou la session est-elle approbatrice d'une ligne (elle la lit alors en entier) ? */
        boolean lisible(String membre) {
            if (moteur.niveauEntite(session, e.ref(), membre) != NiveauAcces.NONE) {
                return true;
            }
            if (approbateurDUneLigne == null) {
                Requete requete = new Requete(moteur.modele, e);
                Fragment condition = session.systeme() ? null : moteur.processus().conditionApprobateur(session, requete);
                if (condition != null && parmi != null) {
                    requete.si(parmi.apply(requete));
                }
                approbateurDUneLigne = condition != null && moteur.magasin.existe(requete.si(condition));
            }
            return approbateurDUneLigne;
        }

        /** Condition « la session peut lire ce membre sur cette ligne ». */
        Fragment surLaLigne(String membre) {
            if (session.systeme()) {
                return Fragment.VRAI;
            }
            List<Fragment> conditions = new ArrayList<>();
            for (int i = 0; i < roles.size(); i++) {
                if (Acces.niveauDe(roles.get(i).droits(), membre) != NiveauAcces.NONE) {
                    conditions.add(conditionsDesRoles.get(i));
                }
            }
            if (approbateur != null) {
                conditions.add(approbateur);
            }
            return Fragment.ou(conditions);
        }
    }

    /** Contrôles du filtre de l'appelant, avant toute évaluation : attributs connus et lisibles, opérateurs du sous-ensemble traduisible. */
    private void verifierFiltreDeLAppelant(Entite e, Object filtre, Lisibilite lisibilite) {
        List<String> cites = Validation.variablesDe(filtre).stream().filter(nom -> !nom.equals(Validation.TOUT) && !nom.equals(Magasin.ID)).toList();
        for (String nom : cites) {
            if (e.membre(nom) == null || e.membre(nom).cache()) {
                throw Probleme.mauvaiseRequete("filtre : « " + nom + " » n'est pas un attribut de « " + e.nom() + " »");
            }
        }
        for (String nom : cites) {
            if (!lisibilite.lisible(nom)) {
                throw Probleme.interdit("filtre sur un attribut que vous ne pouvez pas lire : " + nom);
            }
        }
        for (String chemin : Validation.cheminsDe(filtre)) {
            Moteur.RefusDeChemin refus = moteur.suiteIllisible(lisibilite.session, e.ref(), chemin, false);
            if (refus != null && refus.inconnu()) {
                throw Probleme.mauvaiseRequete("filtre : « " + refus.membre() + " » n'est pas un attribut de « " + refus.entite() + " »");
            }
            if (refus != null) {
                throw Probleme.interdit("filtre sur un attribut que vous ne pouvez pas lire : " + refus.chemin());
            }
        }
        List<SousEnsembleTraduisible.Hors> hors = SousEnsembleTraduisible.operateursNonTraduisibles(filtre);
        if (!hors.isEmpty()) {
            throw Probleme.mauvaiseRequete("filtre : « " + hors.get(0).op() + " » ne peut pas servir dans le filtre d'une liste (docs/expressions.md)");
        }
    }

    /**
     * Règles qu'appelle un filtre du client, de proche en proche (décision 9b) : refus {@code 400} si l'expression de
     * l'une d'elles lit au-delà d'une relation vers une entité cloisonnée. Portage du contrôle de
     * {@code controlerReglesDuFiltre} du moteur de référence (avec l'entité listée).
     */
    void controlerReglesCloisonnees(Object filtre, String ref) {
        if (!moteur.avecCloisonnement() || filtre == null) {
            return;
        }
        Set<String> vues = new HashSet<>();
        for (String appel : reglesAppelees(filtre)) {
            controlerRegleCloisonnee(appel, ref, vues);
        }
    }

    /** Règle demandée par le client ({@code ?rule=}, ou appelée par son filtre) : voir {@link #controlerReglesCloisonnees}. */
    private void controlerRegleCloisonnee(String refRegle, String ref, Set<String> vues) {
        defar.socle.modele.Regle r = moteur.modele.regles().get(refRegle);
        if (r == null || !vues.add(refRegle)) {
            return;
        }
        if (r.sorte() == defar.socle.modele.Regle.Sorte.EXPRESSION) {
            Object arbre = r.expr().arbre();
            for (String chemin : Validation.cheminsDe(arbre)) {
                if (moteur.traverseCloisonnement(ref, chemin)) {
                    throw Probleme.mauvaiseRequete("filtre : la règle « " + refRegle + " » lit « " + chemin + " », au-delà d'une relation vers une entité cloisonnée");
                }
            }
            for (String appel : reglesAppelees(arbre)) {
                controlerRegleCloisonnee(appel, ref, vues);
            }
        }
        if (r.sorte() == defar.socle.modele.Regle.Sorte.APPEL) {
            controlerRegleCloisonnee(r.regleAppelee(), ref, vues);
        }
    }

    /** Règles appelées par une expression ({@code { "rule": … }}), sans doublon, dans l'ordre. */
    private static Set<String> reglesAppelees(Object expr) {
        Set<String> vues = new LinkedHashSet<>();
        reglesAppelees(expr, vues);
        return vues;
    }

    private static void reglesAppelees(Object expr, Set<String> vues) {
        if (expr instanceof List<?> liste) {
            liste.forEach(x -> reglesAppelees(x, vues));
        } else if (expr instanceof Map<?, ?> objet) {
            objet.forEach((op, args) -> {
                if ("rule".equals(op)) {
                    List<?> liste = args instanceof List<?> l ? l : java.util.Arrays.asList(args);
                    if (!liste.isEmpty() && liste.get(0) instanceof String regle) {
                        vues.add(regle);
                    }
                    if (liste.size() > 1) {
                        reglesAppelees(liste.get(1), vues);
                    }
                } else {
                    reglesAppelees(args, vues);
                }
            });
        }
    }

    /** Filtre de l'appelant traduit en SQL ; une {@link ErreurFiltre} est laissée à l'appelant (repli en mémoire possible). */
    private Fragment filtreDeLAppelant(Filtre filtre, TraducteurFiltres traducteur, Jointures jointures, Contexte contexte) {
        try {
            return traducteur.traduire(filtre, jointures, contexte);
        } catch (ErreurEvaluation erreur) {
            throw erreurDeFiltre(erreur);
        }
    }

    static Probleme erreurDeFiltre(ErreurEvaluation erreur) {
        return erreur.getCause() instanceof Probleme probleme ? probleme : Probleme.mauvaiseRequete("filtre : " + erreur.getMessage());
    }

    // ---------------------------------------------------------------- attributs calculés : filtre et tri en mémoire

    /**
     * Le chemin passe-t-il par un attribut calculé (« disponible », « ligne.disponible ») ? Un chemin qui
     * s'arrête sur une relation se trie sur le texte d'affichage de la cible : il compte comme calculé
     * quand cet affichage l'est.
     */
    private boolean calcule(Entite e, String chemin) {
        Entite courante = e;
        Membre dernier = null;
        for (String segment : chemin.split("\\.", -1)) {
            Membre membre = courante == null ? null : courante.membre(segment);
            if (membre == null) {
                return false;
            }
            if (membre.estCalcule()) {
                return true;
            }
            dernier = membre;
            courante = membre.estRelation() && membre.versUn() ? moteur.modele.entite(membre.cible()) : null;
        }
        if (dernier != null && dernier.estRelation() && dernier.versUn() && courante != null && courante.affichage() != null) {
            Membre affichage = courante.membre(courante.affichage());
            return affichage != null && affichage.estCalcule();
        }
        return false;
    }

    /**
     * Lignes de la requête (droits, écran, recherche, filtre traduisible déjà appliqués par la base), puis
     * filtrées et triées en mémoire sur leurs vues, comme {@code lister} et {@code trier} du moteur de
     * référence. Refus au-delà de {@link #LIMITE_EN_MEMOIRE} candidats.
     *
     * @param recherche recherche simple à faire en mémoire (après les filtres), ou {@code null}
     */
    private List<Magasin.Ligne> enMemoire(Session session, Entite e, Requete requete, List<Filtre> filtres, List<String> tri,
            BiPredicate<Magasin.Ligne, Vue> recherche) {
        long candidats = moteur.magasin.compter(requete);
        if (candidats > LIMITE_EN_MEMOIRE) {
            throw Probleme.mauvaiseRequete("filtre, tri ou recherche sur un attribut calculé : " + candidats + " enregistrements à examiner, au plus "
                    + LIMITE_EN_MEMOIRE + " ; restreignez d'abord la liste sur des attributs enregistrés");
        }
        List<Map.Entry<Magasin.Ligne, Vue>> lignes = new ArrayList<>();
        for (Magasin.Ligne ligne : moteur.magasin.lignes(requete)) {
            Vue vue = moteur.vue(e, ligne.enr(), session);
            try {
                if (filtres.stream().allMatch(filtre -> moteur.satisfait(filtre, vue, session))
                        && (recherche == null || recherche.test(ligne, vue))) {
                    lignes.add(Map.entry(ligne, vue));
                }
            } catch (ErreurEvaluation erreur) {
                throw erreurDeFiltre(erreur);
            }
        }
        if (!tri.isEmpty()) {
            Collator collation = Collator.getInstance(Locale.forLanguageTag(moteur.modele.app().langue()));
            collation.setStrength(Collator.PRIMARY);
            lignes.sort((a, b) -> comparerVues(a.getValue(), b.getValue(), tri, collation));
        }
        return lignes.stream().map(Map.Entry::getKey).toList();
    }

    /** Ordre de deux vues selon des clés de tri ; les valeurs vides vont à la fin, quel que soit le sens. */
    private int comparerVues(Vue a, Vue b, List<String> tri, Collator collation) {
        for (String cle : tri) {
            int sens = cle.startsWith("-") ? -1 : 1;
            String chemin = sens < 0 ? cle.substring(1) : cle;
            Object x = valeurATrier(a, chemin);
            Object y = valeurATrier(b, chemin);
            if (x == null && y == null || x != null && y != null && memeValeur(x, y)) {
                continue;
            }
            if (x == null) {
                return 1;
            }
            if (y == null) {
                return -1;
            }
            int ordre;
            if (x instanceof String tx && y instanceof String ty) {
                ordre = collation.compare(tx, ty);
                if (ordre == 0) {
                    ordre = tx.compareTo(ty) < 0 ? -1 : 1;
                }
            } else {
                Integer compare = Valeurs.comparer(x, y, moteur.modele.app().fuseau());
                ordre = compare != null && compare < 0 ? -1 : 1;
            }
            return ordre * sens;
        }
        return 0;
    }

    /** Égalité stricte, comme {@code ===} en JavaScript : un nombre vaut un nombre égal quelle que soit son écriture. */
    private static boolean memeValeur(Object x, Object y) {
        return x instanceof BigDecimal nx && y instanceof BigDecimal ny ? nx.compareTo(ny) == 0 : x.equals(y);
    }

    /** Valeur d'un chemin dans une vue ; un enregistrement lié se trie sur son texte d'affichage. */
    private static Object valeurATrier(Vue vue, String chemin) {
        Object valeur = vue;
        for (String segment : chemin.split("\\.", -1)) {
            valeur = valeur instanceof Map<?, ?> objet ? objet.get(segment) : null;
        }
        return valeur instanceof Map<?, ?> objet ? objet.get("_display") : valeur;
    }

    /**
     * Recherche simple d'une liste : en SQL ({@code condition}) quand tous ses chemins se traduisent, sinon
     * en mémoire sur les vues des candidats ({@link #retient}), avec la même sémantique.
     *
     * @param condition condition SQL, ou {@code null} si la recherche se fait en mémoire
     * @param chemins   chemins où chercher (sans ceux qui s'arrêtent sur un enregistrement)
     * @param minuscules texte cherché, en minuscules
     */
    private record Recherche(Fragment condition, List<String> chemins, String minuscules) {

        boolean enMemoire() {
            return condition == null;
        }

        /**
         * La vue d'une ligne est-elle retenue ? Comme {@code lister} du moteur de référence : un chemin lisible
         * sur la ligne dont le texte ({@code String(valeur ?? '')}), en minuscules, contient le texte cherché.
         */
        boolean retient(Vue vue, Acces acces) {
            for (String chemin : chemins) {
                if (acces.niveau(chemin.split("\\.", -1)[0]) == NiveauAcces.NONE) {
                    continue;
                }
                Object valeur = vue;
                try {
                    for (String segment : chemin.split("\\.", -1)) {
                        valeur = valeur instanceof Map<?, ?> objet ? objet.get(segment) : null;
                    }
                } catch (ErreurEvaluation erreur) {
                    throw erreur.getCause() instanceof Probleme probleme ? probleme : Probleme.mauvaiseRequete("recherche : " + erreur.getMessage());
                }
                String texte = texteDeRecherche(valeur);
                if (texte != null && texte.toLowerCase(Locale.ROOT).contains(minuscules)) {
                    return true;
                }
            }
            return false;
        }
    }

    /**
     * Texte d'une valeur dans la recherche simple, comme {@code String(valeur ?? '')} en JavaScript ;
     * {@code null} pour un enregistrement, une liste ou un fichier, où rien n'est cherché (comme en SQL).
     */
    static String texteDeRecherche(Object valeur) {
        if (valeur == null) {
            return "";
        }
        if (valeur instanceof String texte) {
            return texte;
        }
        if (valeur instanceof Boolean booleen) {
            return booleen.toString();
        }
        if (valeur instanceof BigDecimal || valeur instanceof Number) {
            return nombreEnJavaScript(Nombres.decimal(valeur).doubleValue());
        }
        return null;
    }

    /** Écriture d'un nombre par {@code Number.prototype.toString} (ECMAScript, Number::toString) : « 12.5 », « 1e+21 », « 1e-7 ». */
    static String nombreEnJavaScript(double nombre) {
        if (nombre == 0) {
            return "0";
        }
        if (Double.isNaN(nombre)) {
            return "NaN";
        }
        if (Double.isInfinite(nombre)) {
            return nombre > 0 ? "Infinity" : "-Infinity";
        }
        // Double.toString donne les chiffres les plus courts qui relisent le même nombre (Java 19 et suivants),
        // mais au moins deux : « 4.9E-324 » là où un seul chiffre suffit (« 5e-324 » en JavaScript).
        double absolu = Math.abs(nombre);
        BigDecimal exact = new BigDecimal(Double.toString(absolu)).stripTrailingZeros();
        BigDecimal court = exact.round(new java.math.MathContext(1, java.math.RoundingMode.HALF_EVEN));
        if (court.doubleValue() == absolu) {
            exact = court.stripTrailingZeros();
        }
        String chiffres = exact.unscaledValue().toString();
        int k = chiffres.length();
        int n = k - exact.scale();
        String signe = nombre < 0 ? "-" : "";
        if (k <= n && n <= 21) {
            return signe + chiffres + "0".repeat(n - k);
        }
        if (0 < n && n <= 21) {
            return signe + chiffres.substring(0, n) + "." + chiffres.substring(n);
        }
        if (-6 < n && n <= 0) {
            return signe + "0." + "0".repeat(-n) + chiffres;
        }
        int exposant = n - 1;
        String mantisse = k == 1 ? chiffres : chiffres.charAt(0) + "." + chiffres.substring(1);
        return signe + mantisse + "e" + (exposant < 0 ? "-" : "+") + Math.abs(exposant);
    }

    /**
     * Recherche simple : « contient », sans tenir compte de la casse, sur les chemins donnés ou, à défaut,
     * sur l'attribut d'affichage (enregistré ou calculé) et les attributs de texte enregistrés ; un chemin
     * ne compte que sur les lignes où la session peut le lire (moteur de référence, {@code lister}).
     *
     * <p>Le texte d'un chemin est écrit en SQL par {@link TexteCalcule} : attribut enregistré, ou attribut
     * calculé fait de concaténations, d'attributs et de relations vers un enregistrement. Si un seul chemin
     * ne se traduit pas (calcul hors de ce sous-ensemble, décimal, date-heure, heure), toute la recherche
     * se fait en mémoire ; minuscules : {@link TexteCalcule#contient} en SQL, {@code toLowerCase(Locale.ROOT)}
     * en mémoire, les mêmes que {@code toLowerCase} de JavaScript.
     */
    private Recherche rechercheSimple(Entite e, String q, List<String> chemins, Lisibilite lisibilite, TraducteurFiltres traducteur, Jointures jointures) {
        Set<String> ou = new LinkedHashSet<>();
        if (chemins != null) {
            ou.addAll(chemins);
        } else {
            if (e.affichage() != null && e.membre(e.affichage()) != null) {
                ou.add(e.affichage());
            }
            e.membres().values().stream().filter(m -> m.estAttribut() && m.type() == TypeAttribut.TEXT && !m.estCalcule()).forEach(m -> ou.add(m.nom()));
        }
        List<String> retenus = new ArrayList<>();
        List<Fragment> termes = new ArrayList<>();
        boolean traduite = true;
        for (String chemin : ou) {
            // Un chemin qui traverse une relation vers une entité cloisonnée ne sert pas la recherche (décision 9b).
            if (moteur.traverseCloisonnement(e.ref(), chemin)) {
                continue;
            }
            if (!passeParUnCalcul(e, chemin)) {
                TraducteurFiltres.Colonne colonne;
                try {
                    colonne = traducteur.colonne(chemin, jointures);
                } catch (ErreurFiltre erreur) {
                    throw Probleme.mauvaiseRequete("recherche : " + erreur.getMessage());
                }
                if (colonne.nature() == Nature.REFERENCE) {
                    continue; // un enregistrement ou un fichier n'est pas un texte : rien n'y est cherché
                }
            }
            retenus.add(chemin);
            Fragment texte = traduite ? TexteCalcule.traduire(moteur.modele, jointures, chemin) : null;
            if (texte == null) {
                traduite = false;
                continue;
            }
            termes.add(Fragment.et(List.of(lisibilite.surLaLigne(chemin.split("\\.", -1)[0]),
                    TexteCalcule.contient(texte, Fragment.de("CAST(? AS text)").avec(q)))));
        }
        // Aucun texte enregistré ne contient NUL, que PostgreSQL refuse de lier : la recherche ne trouve rien.
        Fragment condition = !traduite ? null : TexteCalcule.avecNul(q) ? Fragment.FAUX : Fragment.ou(termes);
        return new Recherche(condition, retenus, q.toLowerCase(Locale.ROOT));
    }

    /** Le chemin lit-il un attribut calculé, au bout ou en chemin ? */
    private boolean passeParUnCalcul(Entite e, String chemin) {
        Entite courante = e;
        for (String segment : chemin.split("\\.", -1)) {
            Membre membre = courante == null ? null : courante.membre(segment);
            if (membre == null) {
                return false;
            }
            if (membre.estCalcule()) {
                return true;
            }
            courante = membre.estRelation() && membre.versUn() ? moteur.modele.entite(membre.cible()) : null;
        }
        return false;
    }

    /**
     * Tri d'une requête : chemins d'attributs, « - » devant pour décroissant ; les valeurs vides vont à la
     * fin ; un texte se trie dans l'ordre de la langue sans tenir compte de la casse ni des accents ; une
     * relation se trie sur son texte d'affichage.
     */
    void trier(Requete requete, TraducteurFiltres traducteur, List<String> tri) {
        for (String cle : tri) {
            boolean decroissant = cle.startsWith("-");
            String chemin = decroissant ? cle.substring(1) : cle;
            TraducteurFiltres.Colonne colonne;
            try {
                colonne = traducteur.colonne(chemin, requete.jointures());
            } catch (ErreurFiltre erreur) {
                throw Probleme.mauvaiseRequete("tri : " + erreur.getMessage());
            }
            boolean identifiant = chemin.equals(Magasin.ID) || chemin.endsWith("." + Magasin.ID);
            if (colonne.nature() == Nature.REFERENCE && !identifiant && colonne.relation() == null) {
                // Un fichier n'a pas de texte d'affichage : le moteur de référence le trie comme une valeur vide.
                continue;
            }
            boolean enregistrement = colonne.nature() == Nature.REFERENCE && !identifiant;
            Fragment valeur = enregistrement
                    ? affichageSql(requete.jointures().suivre(colonne.depuis(), colonne.relation()))
                    : Fragment.de(colonne.sql());
            requete.trier(Fragment.assembler("(", valeur, " IS NULL)"), false);
            if (enregistrement || colonne.nature() == Nature.TEXTE) {
                requete.trier(Fragment.assembler(valeur, " COLLATE " + Nommage.citer(Nommage.COLLATION_TRI)), decroissant);
                requete.trier(Fragment.assembler(valeur, " COLLATE \"C\""), decroissant);
            } else {
                requete.trier(valeur, decroissant);
            }
        }
    }

    /** Texte d'affichage des enregistrements d'une table de la requête (vide si la relation l'est). */
    private static Fragment affichageSql(Jointures.Etape table) {
        Entite cible = table.entite();
        Membre affichage = cible.affichage() == null ? null : cible.membre(cible.affichage());
        String id = table.colonne(Nommage.ID);
        Fragment aDefaut = Fragment.de("CAST(? AS text) || right(CAST(" + id + " AS text), 6)").avec(cible.singulier() + " ");
        boolean enregistre = affichage != null && affichage.estAttribut() && !affichage.estCalcule() && !affichage.type().estFichier();
        Fragment texte = enregistre
                ? Fragment.assembler("COALESCE(CAST(" + table.colonne(Nommage.colonne(affichage)) + " AS text), ", aDefaut, ")")
                : aDefaut;
        return Fragment.assembler("(CASE WHEN " + id + " IS NULL THEN NULL ELSE ", texte, " END)");
    }

    /**
     * Écriture décimale de {@code Number()} (chiffres ASCII ; le {@code \d} de Java n'en prend pas d'autres) :
     * {@code BigDecimal} lit aussi les chiffres des autres écritures (« ١٢ », « ５ »), que la référence tient pour
     * illisibles.
     */
    private static final java.util.regex.Pattern DECIMAL_ASCII = java.util.regex.Pattern.compile("[+-]?(\\d+\\.?\\d*|\\.\\d+)([eE][+-]?\\d+)?");

    /** Plus grand nombre fini d'un double : au-delà, la référence lit une valeur infinie, illisible. */
    private static final BigDecimal FINI = new BigDecimal(Double.MAX_VALUE);

    /**
     * Nombre reçu dans la requête, tronqué ; la valeur par défaut s'il est absent, illisible, non fini
     * (au-delà des doubles, comme {@code 1e400}) ou nul une fois tronqué (docs/contrat-api.md, « Paramètres d'une liste »). Seule l'écriture décimale
     * ASCII est lue, comme {@code Number()} : des chiffres d'une autre écriture rendent la valeur illisible.
     */
    public static int nombre(String recu, int parDefaut) {
        String texte = Blancs.sansBlancsAutour(recu);
        if (texte != null && !texte.isEmpty() && !DECIMAL_ASCII.matcher(texte).matches()) {
            return parDefaut;
        }
        try {
            BigDecimal lu = Blancs.estVideOuBlanc(recu) ? BigDecimal.ZERO : new BigDecimal(texte);
            BigDecimal nombre = lu.abs().compareTo(FINI) > 0 ? BigDecimal.ZERO : lu.setScale(0, java.math.RoundingMode.DOWN);
            return nombre.signum() == 0 ? parDefaut : nombre.max(BigDecimal.valueOf(Integer.MIN_VALUE)).min(BigDecimal.valueOf(Integer.MAX_VALUE)).intValue();
        } catch (NumberFormatException e) {
            return parDefaut;
        }
    }

    private static List<String> textes(Object valeur) {
        return valeur instanceof List<?> liste ? liste.stream().map(String::valueOf).toList() : List.of(String.valueOf(valeur));
    }

    // ---------------------------------------------------------------- écrans

    Map<String, Object> ecran(Session session, String refEcran) {
        Map<String, Object> ecran = moteur.modele.ecrans().get(refEcran);
        if (ecran == null) {
            throw Probleme.introuvable("écran inconnu : " + refEcran);
        }
        if (!session.systeme() && !moteur.fonctionnalitesDe(session).contains(ecran.get("feature"))) {
            throw Probleme.interdit("vous n'avez pas accès à l'écran « " + ecran.get("title") + " »");
        }
        return ecran;
    }

    /** Parcourt les composants d'un écran (nœud = objet à une clé) ; s'arrête dès que le visiteur rend {@code true}. */
    private static boolean parcourir(Object noeud, Function<Map<?, ?>, Boolean> visiteur) {
        if (noeud instanceof List<?> liste) {
            return liste.stream().anyMatch(n -> parcourir(n, visiteur));
        }
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return false;
        }
        Object corps = objet.values().iterator().next();
        if (!(corps instanceof Map<?, ?> composant)) {
            return parcourir(corps, visiteur);
        }
        if (visiteur.apply(composant) || parcourir(composant.get("content"), visiteur)) {
            return true;
        }
        return composant.get("slots") instanceof Map<?, ?> emplacements && emplacements.values().stream().anyMatch(c -> parcourir(c, visiteur));
    }

    /**
     * Tableau (ou liste) d'un écran qui affiche une entité : ses ajouts filter, sort, search. C'est le premier de l'écran
     * tel que l'utilisateur le reçoit : un tableau réservé à d'autres rôles n'impose pas son filtre au sien.
     */
    private Map<?, ?> tableauDe(Session session, String refEcran, String ref) {
        Map<String, Object> ecran = ecran(session, refEcran);
        Map<?, ?>[] trouve = {Map.of()};
        Object contenu = session.systeme() ? ecran.get("content") : Ecrans.filtrer(ecran.get("content"), new HashSet<>(session.roles()), c -> true, c -> true);
        parcourir(contenu, composant -> {
            Object entite = composant.get("entity") != null ? composant.get("entity") : ecran.get("entity");
            boolean tableau = composant.get("bind") instanceof List<?> && ref.equals(entite) && !Valeurs.estVrai(composant.get("relation"));
            if (tableau) {
                trouve[0] = composant;
            }
            return tableau;
        });
        return trouve[0];
    }

    /**
     * Conditions d'affichage d'un écran (attribut when de ses composants), évaluées sur un brouillon :
     * les valeurs en cours de saisie, posées sur l'enregistrement existant quand il y en a un. Une
     * valeur illisible est tenue pour vide : la saisie n'est pas finie. Rend {@code { conditions: { règle: booléen } }}, et
     * {@code computed} : la valeur, sur ce même brouillon, des membres calculés que l'écran montre (bind d'un composant)
     * et que la session lit.
     */
    public Map<String, Object> conditions(Session session, String refEcran, Object entree) {
        Map<String, Object> ecran = ecran(session, refEcran);
        if (!(entree instanceof Map<?, ?> saisie)) {
            throw Probleme.mauvaiseRequete("un objet est attendu");
        }
        Set<String> regles = new LinkedHashSet<>();
        Set<String> montres = new HashSet<>();
        if (ecran.get("header") instanceof Map<?, ?> enTete && enTete.get("values") instanceof List<?> valeurs) {
            valeurs.forEach(x -> montres.add(String.valueOf(x)));
        }
        parcourir(ecran.get("content"), composant -> {
            if (composant.get("when") instanceof String regle && !regle.isEmpty()) {
                regles.add(regle);
            }
            if (composant.get("bind") instanceof String membre) {
                montres.add(membre);
            }
            return false;
        });
        List<Membre> calcules = ecran.get("entity") instanceof String refEntite
                ? moteur.entite(refEntite).membres().values().stream().filter(m -> m.estCalcule() && !m.cache() && montres.contains(m.nom())).toList()
                : List.of();
        // Le brouillon est évalué derrière un point de reprise, annulé à la fin, comme le fait la référence : rien de
        // ce qu'une évaluation pourrait écrire ne survit à la lecture.
        return moteur.transaction(() -> moteur.magasin().essayer(() -> {
            Map<String, Object> donnees = Map.of();
            List<Membre> lisibles = List.of();
            if (ecran.get("entity") instanceof String refEntite && !(regles.isEmpty() && calcules.isEmpty())) {
                Entite e = moteur.entite(refEntite);
                Object id = saisie.get(Magasin.ID);
                Visible visible = id == null ? null : visible(session, e, String.valueOf(id));
                Map<String, Object> existant = visible == null ? null : visible.enr();
                List<Recu> recus = new ArrayList<>();
                donnees = brouillon(e, existant, saisie, session, recus);
                lisibles = calcules.stream().filter(m -> (visible == null ? moteur.niveauEntite(session, refEntite, m.nom(), Droits::creer)
                        : visible.acces().niveau(m.nom())) != NiveauAcces.NONE).toList();
                // Sinon un calcul dirait une valeur d'un enregistrement que l'écriture, elle, refuserait de citer.
                if (!lisibles.isEmpty() && !recus.stream().allMatch(x -> ciblesAdmises(session, x))) {
                    lisibles = List.of();
                }
            }
            Map<String, Object> conditions = new LinkedHashMap<>();
            for (String regle : regles) {
                conditions.put(regle, Valeurs.estVrai(moteur.appelerRegle(regle, Map.of(), donnees, session)));
            }
            Map<String, Object> sortie = new LinkedHashMap<>();
            sortie.put("conditions", conditions);
            if (!lisibles.isEmpty()) {
                Map<String, Object> valeurs = new LinkedHashMap<>();
                for (Membre m : lisibles) {
                    try {
                        valeurs.put(m.nom(), donnees.get(m.nom()));
                    } catch (RuntimeException e) {
                        // Un calcul que la saisie ne permet pas encore ne dit rien ; les autres se montrent.
                    }
                }
                sortie.put("computed", valeurs);
            }
            return sortie;
        }));
    }

    /** Enregistrement ou ligne d'un brouillon, avec ses valeurs d'avant ({@code null} pour un neuf) et l'inverse de sa composition. */
    private record Recu(Entite entite, Map<String, Object> enr, Map<String, Object> avant, String inverse) {
    }

    /** Les cibles nouvelles d'un enregistrement d'un brouillon sont-elles de celles que la session pourrait écrire ? */
    private boolean ciblesAdmises(Session session, Recu recu) {
        for (Membre m : recu.entite().membres().values()) {
            if (!m.estRelation() || m.composition() || m.nom().equals(recu.inverse()) || !moteur.modele.porteLaRelation(recu.entite(), m)) {
                continue;
            }
            Entite cible = moteur.modele.entite(m.cible());
            List<?> deja = ids(recu.avant() == null ? null : recu.avant().get(m.nom()));
            for (Object id : ids(recu.enr().get(m.nom()))) {
                Map<String, Object> designe = deja.contains(id) ? null : moteur.magasin.lire(cible, String.valueOf(id));
                if (designe != null && !moteur.cibleAdmise(session, recu.entite(), cible, designe)) {
                    return false;
                }
            }
        }
        return true;
    }

    private static List<?> ids(Object valeur) {
        return valeur == null ? List.of() : valeur instanceof List<?> liste ? liste : List.of(valeur);
    }

    /**
     * Vue d'un brouillon, pour évaluer des conditions d'affichage (docs/contrat-api.md, « Conditions
     * d'affichage ») : l'enregistrement existant, ou un neuf avec les valeurs par défaut des membres non
     * reçus, puis les valeurs reçues converties sans contrôle de droits (une valeur illisible, un membre
     * inconnu, caché ou calculé sont ignorés). Les lignes reçues d'une composition, avec les valeurs par
     * défaut de leurs membres non reçus, <strong>remplacent</strong> celles de l'enregistrement, et les
     * attributs calculés sont évalués sur elles. Rien n'est écrit : le brouillon et ses lignes ne vivent
     * qu'en mémoire (la référence les pose dans son magasin le temps de l'évaluation ; une base, elle,
     * refuserait une valeur unique ou une énumération en cours de saisie).
     */
    private Vue brouillon(Entite e, Map<String, Object> existant, Map<?, ?> saisie, Session session, List<Recu> recus) {
        Map<String, Object> brouillon = new LinkedHashMap<>();
        if (existant != null) {
            brouillon.putAll(existant);
        } else {
            brouillon.put(Magasin.ID, Identifiants.nouveau());
            parDefaut(e, brouillon, saisie, session);
        }
        Map<Membre, List<Map<?, ?>>> lignes = new LinkedHashMap<>();
        for (Map.Entry<?, ?> recue : saisie.entrySet()) {
            String nom = String.valueOf(recue.getKey());
            Membre m = e.membre(nom);
            // Un spécimen de signature (renderOnly) n'est lu par aucune condition (specimen-lu-hors-rendu) : il est ignoré.
            if (m == null || m.cache() || nom.startsWith("_") || m.estCalcule() || m.option("renderOnly") != null) {
                continue;
            }
            if (m.estRelation() && m.composition()) {
                if (recue.getValue() instanceof List<?> liste) {
                    lignes.put(m, liste.stream().filter(x -> x instanceof Map).<Map<?, ?>>map(x -> (Map<?, ?>) x).toList());
                }
                continue;
            }
            if (m.estRelation() && !moteur.modele.porteLaRelation(e, m)) {
                continue;
            }
            brouillon.put(nom, moteur.ecriture().convertirOuVide(m, recue.getValue()));
        }
        recus.add(new Recu(e, brouillon, existant, null));
        Vue vue = moteur.vue(e, brouillon, session);
        lignes.forEach((m, recues) -> {
            Entite enfant = moteur.modele.entite(m.cible());
            List<Object> vues = new ArrayList<>();
            for (Map<?, ?> ligne : recues) {
                Map<String, Object> enr = new LinkedHashMap<>();
                enr.put(Magasin.ID, Identifiants.nouveau());
                parDefaut(enfant, enr, ligne, session);
                for (Map.Entry<?, ?> recue : ligne.entrySet()) {
                    String n = String.valueOf(recue.getKey());
                    Membre x = enfant.membre(n);
                    if (x == null || x.cache() || n.startsWith("_") || n.equals(m.inverse()) || x.estCalcule() || (x.estRelation() && x.composition())
                            || (x.estRelation() && !moteur.modele.porteLaRelation(enfant, x))) {
                        continue;
                    }
                    enr.put(n, moteur.ecriture().convertirOuVide(x, recue.getValue()));
                }
                recus.add(new Recu(enfant, enr, null, m.inverse()));
                enr.put(m.inverse(), brouillon.get(Magasin.ID));
                Vue ligneVue = moteur.vue(enfant, enr, session);
                if (m.inverse() != null && enfant.membre(m.inverse()) != null) {
                    ligneVue.fixer(m.inverse(), vue);
                }
                vues.add(ligneVue);
            }
            vue.fixer(m.nom(), vues);
        });
        return vue;
    }

    /** Valeurs par défaut des membres absents de la saisie (une valeur par défaut en échec est tenue pour vide). */
    private void parDefaut(Entite e, Map<String, Object> enr, Map<?, ?> recus, Session session) {
        for (Membre m : e.membres().values()) {
            if (recus.containsKey(m.nom()) || m.estCalcule() || (m.estRelation() && !moteur.modele.porteLaRelation(e, m))) {
                continue;
            }
            Object d = moteur.ecriture().defautOuVide(e, m, enr, session);
            enr.put(m.nom(), d != null ? d : m.estRelation() && !m.versUn() ? List.of() : null);
        }
    }

    // ---------------------------------------------------------------- fichiers

    /**
     * Fichier que l'utilisateur a déposé, ou que porte un attribut file ou image qu'il lit sur un
     * enregistrement vivant : même règle que la lecture de cet enregistrement ({@link #visible}),
     * approbateur sans rôle sur l'entité compris. Sinon 404, comme un fichier absent.
     */
    public Magasin.Fichier lireFichier(Session session, String id) {
        return moteur.transaction(() -> {
            Magasin.Fichier fichier = moteur.magasin.contenuDuFichier(id);
            // Spécimen de signature, attaché ou l'ayant été (marque specimen, posée par convertir et jamais retirée) :
            // servi à personne, déposant et titulaire compris (docs/execution.md, « Spécimens de signature ») ; seul le
            // rendu d'un document le lit.
            if (fichier == null || fichier.specimen() || !fichierLisible(session, fichier)) {
                throw Probleme.introuvable("fichier inconnu");
            }
            return fichier;
        });
    }

    /**
     * La personne lit-elle ce fichier (hors spécimen, dans une transaction) ? Elle l'a déposé, ou lit un enregistrement
     * vivant qui le porte dans un attribut lisible.
     */
    boolean fichierLisible(Session session, Magasin.Fichier fichier) {
        String id = fichier.id();
        if (session.login() != null && session.login().equals(fichier.deposePar())) {
            return true;
        }
        // Un attribut renderOnly ne rend jamais son fichier lisible : sa valeur porte la marque specimen ; par prudence
        // (une base où la marque manquerait), il n'est pas compté parmi les porteurs.
        for (Entite e : moteur.modele.entites().values()) {
            List<Membre> attributs = e.membres().values().stream()
                    .filter(m -> m.estAttribut() && !m.estCalcule() && m.type().estFichier() && m.option("renderOnly") == null).toList();
            if (attributs.isEmpty()) {
                continue;
            }
            Requete requete = new Requete(moteur.modele, e);
            requete.si(Fragment.ou(attributs.stream().map(m -> moteur.magasin.vaut(requete, m, id)).toList()));
            for (Map<String, Object> enr : moteur.magasin.enregistrements(requete)) {
                Acces acces = moteur.acces(session, e, enr);
                boolean lisible = attributs.stream().anyMatch(m -> enr.get(m.nom()) instanceof Map<?, ?> valeur && id.equals(valeur.get("id"))
                        && acces.niveau(m.nom()) != NiveauAcces.NONE);
                if (acces.visible() && lisible) {
                    return true;
                }
            }
        }
        return false;
    }
}
