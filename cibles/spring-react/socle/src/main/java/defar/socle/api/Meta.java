package defar.socle.api;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import defar.socle.donnees.Magasin;
import defar.socle.modele.Application;
import defar.socle.modele.Entite;
import defar.socle.modele.Membre;
import defar.socle.modele.Modele;
import defar.socle.modele.NiveauAcces;
import defar.socle.modele.RoleModule.Droits;
import defar.socle.moteur.Ecrans;
import defar.socle.moteur.Exports;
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
            sortie.put("designSystem", apparence(app.designSystem()));
        }
        return sortie;
    }

    /** Chemin anonyme d'une ressource du système de design (docs/contrat-api.md, « Métadonnées »). */
    static String cheminDeRessourceDuTheme(String empreinte) {
        return "/api/meta/assets/" + empreinte;
    }

    /**
     * Réglages d'apparence servis : le logo et la police, ressources du modèle ({@code { resource, mediaType }}), le sont
     * comme chemins {@code /api/meta/assets/<empreinte>} ; le reste tel quel.
     */
    private static Map<String, Object> apparence(Map<String, Object> design) {
        Map<String, Object> sortie = new LinkedHashMap<>();
        design.forEach((cle, valeur) -> sortie.put(cle,
                ("logo".equals(cle) || "font".equals(cle)) && valeur instanceof Map<?, ?> r && r.get("resource") instanceof String empreinte
                        ? cheminDeRessourceDuTheme(empreinte) : valeur));
        return sortie;
    }

    /** Anonyme : de quoi afficher la page de connexion. */
    Map<String, Object> publique() {
        Map<String, Object> sortie = application();
        // Thème de l'organisation : réglage de l'installation, pas du modèle.
        mettre(sortie, "theme", moteur.theme());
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
        // Reprise de données (docs/contrat-api.md, « Métadonnées ») : seulement quand le modèle déclare une reprise ; vrai
        // si l'utilisateur peut en lancer une.
        if (moteur.reprises().presentes()) {
            sortie.put("imports", !moteur.reprises().permises(session).isEmpty());
        }
        return sortie;
    }

    private Map<String, Object> entite(Session session, Entite e, List<Droits> droits) {
        Map<String, Object> sortie = entite(e, m -> moteur.niveauEntite(session, e.ref(), m.nom()));
        sortie.put("access", droits.stream().anyMatch(d -> d.acces() == NiveauAcces.WRITE) ? "write" : "read");
        sortie.put("create", droits.stream().anyMatch(Droits::creer));
        sortie.put("update", droits.stream().anyMatch(Droits::modifier));
        sortie.put("delete", droits.stream().anyMatch(Droits::supprimer));
        sortie.put("workflows", e.workflows());
        // Journal des modifications (docs/contrat-api.md) : présent si un rôle de la session le lit.
        if (moteur.journal().lecteur(session, e.ref())) {
            sortie.put("changes", true);
        }
        if (moteur.journal().lecteurDeLEntite(session, e.ref())) {
            sortie.put("entityChanges", true);
        }
        // Documents de l'entité (docs/contrat-api.md, « Documents ») : nom et libellé ; ce que la session peut obtenir
        // sur un enregistrement se lit dans son _allowed.documents.
        List<Map<String, Object>> documents = new java.util.ArrayList<>();
        moteur.modele().documentsDe(e.ref()).values().forEach(d -> {
            Map<String, Object> document = new LinkedHashMap<>();
            document.put("name", d.get("name"));
            document.put("label", d.get("label"));
            documents.add(document);
        });
        if (!documents.isEmpty()) {
            sortie.put("documents", documents);
        }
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
            membre.remove("historyValues");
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
        Map<String, Object> comportements = new LinkedHashMap<>();
        comportements.put("audit", e.comportements().audit());
        comportements.put("softDelete", e.comportements().suppressionLogique());
        comportements.put("optimisticLock", e.comportements().verrouOptimiste());
        comportements.put("history", e.comportements().historique());
        // Cloisonnement (dataScope/1) : servi tel que le modèle résolu l'écrit, comme le moteur de référence.
        if (e.cloisonnement() != null) {
            comportements.put("dataScope", e.cloisonnement());
        }
        sortie.put("behaviors", comportements);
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
                for (String cle : List.of("id", "label", "from", "to", "requires", "approval", "bulk")) {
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
        // Puis celles des paramètres applicatifs, que tout utilisateur connecté lit : la page /parametres du
        // client écrit leurs libellés et propose leurs codes, même si aucun membre servi ne les cite.
        for (Map<String, Object> definition : modele.parametres().values()) {
            if (definition.get("enum") instanceof String ref && modele.enumerations().containsKey(ref)) {
                enumerations.putIfAbsent(ref, modele.enumerations().get(ref).definition());
            }
        }

        Map<String, Object> ecrans = new LinkedHashMap<>();
        modele.ecrans().forEach((ref, ecran) -> {
            if (fonctionnalites.contains(ecran.get("feature"))) {
                Map<String, Object> servi = new LinkedHashMap<>(ecran);
                servi.put("content", Ecrans.filtrer(ecran.get("content"), roles,
                        corps -> moteur.agregation().calculable(session, corps.get("entity") instanceof String entite ? entite : (String) ecran.get("entity"), corps),
                        corps -> moteur.agregation().placable(session, corps.get("entity") instanceof String entite ? entite : (String) ecran.get("entity"), corps)));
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
        sortie.put("exports", Exports.FORMATS);
        sortie.put("app", application());
        sortie.put("modules", modules);
        sortie.put("menu", menu);
        sortie.put("features", servies);
        sortie.put("screens", ecrans);
        sortie.put("entities", entites);
        sortie.put("enums", enumerations);
        sortie.put("workflows", modele.workflows().stream().filter(w -> entites.containsKey(w.get("entity"))).map(Meta::workflow).toList());
        // Dessins des icônes de l'application (docs/icones.md) : les mêmes pour tous, sans dire où ils servent.
        if (!modele.icones().isEmpty()) {
            sortie.put("icons", modele.icones());
        }
        // Paramètres applicatifs que l'utilisateur peut modifier (entrée de menu /parametres) : clé absente si le
        // modèle n'en déclare aucun, pour qu'un modèle sans paramètre serve les mêmes métadonnées.
        if (moteur.parametres().presents()) {
            sortie.put("settings", moteur.parametres().modifiables(session));
        }
        // Remplacements (page /remplacements du client) : clé absente si aucun circuit n'admet de remplaçant.
        if (moteur.processus().avecRemplacements()) {
            sortie.put("replacements", moteur.processus().metaRemplacements(session));
        }
        return sortie;
    }
}
