package defar.socle.donnees;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Identifiants des enregistrements : des UUID, écrits en minuscules. */
public final class Identifiants {

    private static final long FNV_BASE = 0xcbf29ce484222325L;
    private static final long FNV_PREMIER = 0x100000001b3L;
    private static final long SECONDE_GRAINE = 0x9e3779b97f4a7c15L;

    private Identifiants() {
    }

    /** Identifiant d'un nouvel enregistrement. */
    public static String nouveau() {
        return UUID.randomUUID().toString();
    }

    /**
     * UUID d'un texte s'il en a l'écriture canonique, sinon {@code null} : aucun enregistrement ne porte un
     * autre identifiant (en mémoire, les identifiants se comparent comme des textes).
     */
    public static UUID uuid(Object valeur) {
        if (!(valeur instanceof String texte)) {
            return null;
        }
        try {
            UUID uuid = UUID.fromString(texte);
            return uuid.toString().equals(texte) ? uuid : null;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    /** Littéral d'un tableau d'identifiants, à lier à {@code CAST(? AS uuid[])} : un seul paramètre, quel que soit leur nombre. */
    public static String tableau(java.util.Collection<String> ids) {
        return ids.stream().map(id -> UUID.fromString(id).toString()).collect(java.util.stream.Collectors.joining(",", "{", "}"));
    }

    /**
     * UUID déterministe déduit d'un texte : les mêmes données d'essai ont les mêmes identifiants, et les
     * mêmes que sur le moteur de référence ({@code identifiantDe} de {@code magasin.js} : deux hachages
     * FNV-1a de 64 bits, mis en forme d'UUID).
     */
    public static String deTexte(String texte) {
        byte[] octets = texte.getBytes(StandardCharsets.UTF_8);
        String hex = hacher(octets, 0L) + hacher(octets, SECONDE_GRAINE);
        return hex.substring(0, 8) + "-" + hex.substring(8, 12) + "-5" + hex.substring(13, 16) + "-8" + hex.substring(17, 20)
                + "-" + hex.substring(20, 32);
    }

    private static String hacher(byte[] octets, long graine) {
        long h = FNV_BASE ^ graine;
        for (byte octet : octets) {
            h ^= octet & 0xffL;
            h *= FNV_PREMIER; // modulo 2^64 : c'est l'arithmétique des entiers longs
        }
        return String.format("%016x", h);
    }
}
