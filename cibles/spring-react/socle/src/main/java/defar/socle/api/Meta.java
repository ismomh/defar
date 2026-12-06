package defar.socle.api;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;

import defar.socle.donnees.Magasin;
import defar.socle.modele.Application;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.RoleModule.Droits;
import defar.socle.moteur.Moteur;
import defar.socle.moteur.Session;

/**
 * Métadonnées servies aux interfaces (docs/contrat-api.md, « Métadonnées ») : le modèle vu par
 * l'utilisateur courant, dont on a retiré ce à quoi il n'a pas droit. Portage de
 * {@code src/execution/meta.js}.
 */
final class Meta {

    static final String FORMAT = "defar-meta/1";

    private final Moteur moteur;
    private final Modele modele;
    private final Map<String, Object> oidc;

    /**
     * @param oidc ce qu'une interface doit savoir pour ouvrir une session en production
     *             ({@code issuer}, {@code clientId}, {@code scope}) : la configuration du serveur, pas le modèle
     */
    Meta(Moteur moteur, Map<String, Object> oidc) {
        this.moteur = moteur;
        this.modele = moteur.modele();
        this.oidc = oidc;
    }

    private static void mettre(Map<String, Object> objet, String cle, Object valeur) {
        if (valeur != null) {
            objet.put(cle, valeur);
        }
    }

    private Map<String, Object> application() {
        Application app = modele.app();
        Map<String, Object> locale = new LinkedHashMap<>();
        locale.put("language", app.langue());
        locale.put("timezone", app.fuseau().getId());
        mettre(locale, "currency", app.devise());
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("name", app.nom());
        mettre(sortie, "label", app.libelle());
        mettre(sortie, "version", app.version());
        sortie.put("locale", locale);
        if (!app.designSystem().isEmpty()) {
            sortie.put("designSystem", app.designSystem());
        }
        return sortie;
    }

    /** Anonyme : de quoi afficher la page de connexion. */
    Map<String, Object> publique() {
        Map<String, Object> sortie = application();
        if (moteur.modeEssai()) {
            sortie.put("auth", Map.of("mode", "essai"));
            sortie.put("trial", true);
        } else {
            Map<String, Object> auth = new LinkedHashMap<>();
            auth.put("mode", "oidc");
            auth.putAll(oidc);
            sortie.put("auth", auth);
            sortie.put("trial", false);
        }
        return sortie;
    }

    /** Utilisateur courant : identité, rôles, enregistrement lié. */
    Map<String, Object> session(Session session) {
        Application.Utilisateurs utilisateurs = modele.app().utilisateurs();
        Map<String, Object> enr = moteur.enregistrementUtilisateur(session.login());
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("id", session.id());
        sortie.put("login", session.login());
        sortie.put("label", moteur.nomDe(session.login()));
        sortie.put("description", session.label());
        sortie.put("roles", session.appRoles());
        sortie.put("moduleRoles", session.roles());
        sortie.put("userEntity", utilisateurs == null ? null : utilisateurs.entite());
        Map<String, Object> lien = null;
        if (enr != null) {
            lien = new LinkedHashMap<>();
            lien.put("id", enr.get(Magasin.ID));
            lien.put("_display", moteur.affichage(modele.entite(utilisateurs.entite()), enr));
        }
        sortie.put("record", lien);
        return sortie;
    }

    /**
     * Contenu d'un écran sans les composants réservés à des rôles que l'utilisateur n'a pas, ni les
     * composants agrégés qu'il ne pourrait pas calculer (entité sans accès, attribut cité non lisible partout).
     */
    private static Object filtrerContenu(Object contenu, Set<String> roles, Predicate<Map<?, ?>> agregeable) {
        if (contenu instanceof List<?> liste) {
            List<Object> gardes = new ArrayList<>();
            for (Object noeud : liste) {
                Object filtre = filtrerNoeud(noeud, roles, agregeable);
                if (filtre != null) {
                    gardes.add(filtre);
                }
            }
            return gardes;
        }
        return filtrerNoeud(contenu, roles, agregeable);
    }

    private static Object filtrerNoeud(Object noeud, Set<String> roles, Predicate<Map<?, ?>> agregeable) {
        if (!(noeud instanceof Map<?, ?> objet) || objet.isEmpty()) {
            return noeud;
        }
        Map.Entry<?, ?> composant = objet.entrySet().iterator().next();
        Object corps = composant.getValue();
        Map<String, Object> sortie = new LinkedHashMap<>();
        if (corps instanceof List<?> liste) {
            sortie.put((String) composant.getKey(), filtrerContenu(liste, roles, agregeable));
            return sortie;
        }
        if (!(corps instanceof Map<?, ?> attributs)) {
            return noeud;
        }
        if (attributs.get("roles") instanceof List<?> reserves && reserves.stream().noneMatch(roles::contains)) {
            return null;
        }
        if (attributs.containsKey("measure") && !agregeable.test(attributs)) {
            return null;
        }
        Map<String, Object> copie = new LinkedHashMap<>();
        attributs.forEach((cle, valeur) -> copie.put((String) cle, valeur));
        if (copie.containsKey("content")) {
            copie.put("content", filtrerContenu(copie.get("content"), roles, agregeable));
        }
        if (copie.get("slots") instanceof Map<?, ?> emplacements) {
            Map<String, Object> filtres = new LinkedHashMap<>();
            emplacements.forEach((nom, contenu) -> filtres.put((String) nom, filtrerContenu(contenu, roles, agregeable)));
            copie.put("slots", filtres);
        }
        sortie.put((String) composant.getKey(), copie);
        return sortie;
    }

    private Map<String, Object> entite(Session session, Entite e, List<Droits> droits) {
        Map<String, Object> sortie = entite(e, m -> moteur.niveauEntite(session, e.ref(), m.nom()));
        sortie.put("access", droits.stream().anyMatch(d -> d.acces() == NiveauAcces.WRITE) ? "write" : "read");
        sortie.put("create", droits.stream().anyMatch(Droits::creer));
        sortie.put("update", droits.stream().anyMatch(Droits::modifier));
        sortie.put("delete", droits.stream().anyMatch(Droits::supprimer));
        sortie.put("workflows", e.workflows());
        return sortie;
    }

    /**
     * Entité des lignes d'une composition, servie avec son parent au niveau d'accès de la composition
     * (docs/contrat-api.md) ; le lien vers le parent n'y figure pas.
     */
    private Map<String, Object> entiteDeComposition(Entite parent, Membre composition, Entite e, boolean ecriture) {
        NiveauAcces niveau = ecriture ? NiveauAcces.WRITE : NiveauAcces.READ;
        Map<String, Object> sortie = entite(e, m -> m.estRelation() && parent.ref().equals(m.cible())
                && (composition.nom().equals(m.inverse()) || m.nom().equals(composition.inverse())) ? NiveauAcces.NONE : niveau);
        sortie.remove("referenceList");
        sortie.put("access", ecriture ? "write" : "read");
        sortie.put("create", ecriture);
        sortie.put("update", ecriture);
        sortie.put("delete", ecriture);
        sortie.put("compositionOf", parent.ref() + "." + composition.nom());
        return sortie;
    }

    private Map<String, Object> entite(Entite e, java.util.function.Function<Membre, NiveauAcces> niveauDe) {
        Map<String, Object> membres = new LinkedHashMap<>();
        for (Membre m : e.membres().values()) {
            NiveauAcces acces = niveauDe.apply(m);
            if (m.cache() || acces == NiveauAcces.NONE) {
                continue;
            }
            Map<String, Object> membre = new LinkedHashMap<>(m.definition());
            membre.remove("computed");
            membre.remove("hidden");
            if (m.estCalcule()) {
                membre.put("computed", true);
            }
            // Une valeur par défaut calculée n'est pas servie : on la demande à /defaults.
            if (membre.get("default") instanceof Map) {
                membre.remove("default");
            }
            // Lecture seule pour l'utilisateur : droit de lecture, attribut calculé, en lecture seule ou état du workflow.
            membre.put("access", acces == NiveauAcces.WRITE && !m.estCalcule() && !m.lectureSeule() && !m.etat() ? "write" : "read");
            membres.put(m.nom(), membre);
        }
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("module", e.module());
        sortie.put("name", e.nom());
        sortie.put("label", Map.of("singular", e.singulier(), "plural", e.pluriel()));
        mettre(sortie, "description", e.description());
        // Le modèle résolu écrit toujours l'attribut d'affichage et la clé métier, null compris : ils sont servis de même.
        sortie.put("display", e.affichage());
        sortie.put("key", e.cle());
        if (e.listeDeReference()) {
            sortie.put("referenceList", true);
        }
        sortie.put("behaviors", Map.of("audit", e.comportements().audit(), "softDelete", e.comportements().suppressionLogique(),
                "optimisticLock", e.comportements().verrouOptimiste(), "history", e.comportements().historique()));
        sortie.put("members", membres);
        return sortie;
    }

    private static Map<String, Object> workflow(Map<String, Object> w) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        for (String cle : List.of("id", "label", "entity", "stateField", "initial", "final", "editableStates")) {
            mettre(sortie, cle, w.get(cle));
        }
        Set<Object> refus = new HashSet<>();
        if (w.get("approvals") instanceof Map<?, ?> circuits) {
            circuits.values().forEach(circuit -> refus.add(circuit instanceof Map<?, ?> c ? c.get("onReject") : null));
        }
        List<Object> transitions = new ArrayList<>();
        if (w.get("transitions") instanceof List<?> liste) {
            for (Object transition : liste) {
                Map<?, ?> t = (Map<?, ?>) transition;
                Map<String, Object> servie = new LinkedHashMap<>();
                for (String cle : List.of("id", "label", "from", "to", "requires", "approval")) {
                    mettre(servie, cle, t.get(cle));
                }
                if (refus.contains(t.get("id"))) {
                    servie.put("reject", true);
                }
                transitions.add(servie);
            }
        }
        sortie.put("transitions", transitions);
        return sortie;
    }

    /** Le modèle vu par l'utilisateur : menu, écrans, entités, énumérations, workflows. */
    Map<String, Object> application(Session session) {
        Set<String> fonctionnalites = moteur.fonctionnalitesDe(session);
        Set<String> roles = new HashSet<>(session.roles());

        Map<String, Object> entites = new LinkedHashMap<>();
        Map<String, Object> enumerations = new LinkedHashMap<>();
        for (Entite e : modele.entites().values()) {
            List<Droits> droits = moteur.rolesSur(session, e.ref()).stream().map(r -> r.droits()).toList();
            if (droits.isEmpty()) {
                continue;
            }
            entites.put(e.ref(), entite(session, e, droits));
        }
        // Les lignes d'une composition se servent avec leur parent, de proche en proche.
        java.util.ArrayDeque<String> aServir = new java.util.ArrayDeque<>(entites.keySet());
        while (!aServir.isEmpty()) {
            Entite parent = modele.entites().get(aServir.poll());
            Map<?, ?> membresServis = (Map<?, ?>) ((Map<?, ?>) entites.get(parent.ref())).get("members");
            for (Membre m : parent.membres().values()) {
                if (!m.estRelation() || !m.composition() || entites.containsKey(m.cible()) || !(membresServis.get(m.nom()) instanceof Map<?, ?> servi)) {
                    continue;
                }
                entites.put(m.cible(), entiteDeComposition(parent, m, modele.entites().get(m.cible()), "write".equals(servi.get("access"))));
                aServir.add(m.cible());
            }
        }
        for (Object servie : entites.values()) {
            for (Object membre : ((Map<?, ?>) ((Map<?, ?>) servie).get("members")).values()) {
                if (((Map<?, ?>) membre).get("enum") instanceof String ref && modele.enumerations().containsKey(ref)) {
                    enumerations.put(ref, modele.enumerations().get(ref).definition());
                }
            }
        }

        Map<String, Object> ecrans = new LinkedHashMap<>();
        modele.ecrans().forEach((ref, ecran) -> {
            if (fonctionnalites.contains(ecran.get("feature"))) {
                Map<String, Object> servi = new LinkedHashMap<>(ecran);
                servi.put("content", filtrerContenu(ecran.get("content"), roles, corps -> moteur.agregation().calculable(session,
                        corps.get("entity") instanceof String entite ? entite : (String) ecran.get("entity"), corps)));
                ecrans.put(ref, servi);
            }
        });

        List<Object> menu = new ArrayList<>();
        for (Map<String, Object> groupe : modele.menu()) {
            List<Object> items = new ArrayList<>();
            if (groupe.get("items") instanceof List<?> liste) {
                liste.stream().filter(i -> i instanceof Map<?, ?> item && fonctionnalites.contains(item.get("feature")) && ecrans.containsKey(item.get("screen")))
                        .forEach(items::add);
            }
            if (!items.isEmpty()) {
                Map<String, Object> servi = new LinkedHashMap<>(groupe);
                servi.put("items", items);
                menu.add(servi);
            }
        }

        Map<String, Object> servies = new LinkedHashMap<>();
        modele.fonctionnalites().forEach((ref, f) -> {
            if (fonctionnalites.contains(ref)) {
                Map<String, Object> servie = new LinkedHashMap<>();
                mettre(servie, "label", f.get("label"));
                mettre(servie, "description", f.get("description"));
                servie.put("screens", f.get("screens") instanceof List<?> liste ? liste.stream().filter(ecrans::containsKey).toList() : List.of());
                servies.put(ref, servie);
            }
        });

        Map<String, Object> modules = new LinkedHashMap<>();
        modele.modules().forEach((nom, m) -> {
            Map<String, Object> servi = new LinkedHashMap<>();
            mettre(servi, "label", m.get("label"));
            modules.put(nom, servi);
        });

        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("format", FORMAT);
        sortie.put("app", application());
        sortie.put("modules", modules);
        sortie.put("menu", menu);
        sortie.put("features", servies);
        sortie.put("screens", ecrans);
        sortie.put("entities", entites);
        sortie.put("enums", enumerations);
        sortie.put("workflows", modele.workflows().stream().filter(w -> entites.containsKey(w.get("entity"))).map(Meta::workflow).toList());
        return sortie;
    }
}
