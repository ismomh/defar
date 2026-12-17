package defar.socle.moteur;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Annuaire tenu en mémoire, perdu à l'arrêt : celui du mode essai (les personas du jeu d'essai) et des
 * moteurs sans base partagée (tests). Les personnes y sont dans l'ordre de leur inscription.
 */
public final class AnnuaireEnMemoire implements Annuaire {

    private final Map<String, Personne> personnes = new LinkedHashMap<>();

    @Override
    public synchronized void inscrire(Personne personne) {
        personnes.put(personne.login(), personne);
    }

    @Override
    public synchronized Personne trouver(String login) {
        return personnes.get(login);
    }

    @Override
    public synchronized List<Personne> personnes() {
        return List.copyOf(personnes.values());
    }

    @Override
    public synchronized List<String> membres(Collection<String> rolesApplicatifs) {
        return personnes.values().stream().filter(p -> p.roles().stream().anyMatch(rolesApplicatifs::contains))
                .map(Personne::login).sorted().toList();
    }
}
