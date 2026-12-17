package defar.ilots.achats;

import java.util.LinkedHashMap;
import java.util.Map;

import defar.socle.ilots.ContexteApi;
import defar.socle.ilots.Ilot;
import defar.socle.ilots.IlotApi;

/**
 * API achats:solder-demande (opération à implémenter) — « Solde la demande désignée par son identifiant :
 * si elle est commandée, elle passe à l'état « Reçue » ; dans tout autre état, ou si la demande n'existe
 * pas, rien ne change. Rend l'identifiant reçu, le statut de la demande après l'appel (vide si elle
 * n'existe pas) et « soldee » (vrai si l'appel l'a fait passer à « Reçue »). »
 *
 * <p>entrée : {@code demande} ; sortie : {@code demande}, {@code statut}, {@code soldee}.
 */
@Ilot("achats:api.solder-demande")
public class SolderDemande implements IlotApi {

    @Override
    public Object executer(ContexteApi contexte) {
        String identifiant = contexte.entree() != null && contexte.entree().get("demande") instanceof String texte ? texte : null;
        Map<String, Object> demande = identifiant == null ? null : contexte.donnees().lire("DemandeAchat", identifiant);
        if (demande == null) {
            return resultat(identifiant, null, false);
        }
        if (!"COMMANDEE".equals(demande.get("statut"))) {
            return resultat(identifiant, demande.get("statut"), false);
        }
        Map<String, Object> apres = contexte.donnees().transition("DemandeAchat", identifiant, "recevoir");
        return resultat(identifiant, apres.get("statut"), true);
    }

    private static Map<String, Object> resultat(String demande, Object statut, boolean soldee) {
        // Map.of refuse les valeurs nulles, et l'ordre des clés est celui du contrat.
        Map<String, Object> sortie = new LinkedHashMap<>();
        sortie.put("demande", demande);
        sortie.put("statut", statut);
        sortie.put("soldee", soldee);
        return sortie;
    }
}
