/** Octets d'un fichier choisi, en base64, pour une route qui le lit sans le garder. */
export const enBase64 = (f: File) => new Promise<string>((dire, rater) => { const l = new FileReader(); l.onload = () => dire(String(l.result).split(',')[1] ?? ''); l.onerror = () => rater(new Error('ce fichier ne se lit pas')); l.readAsDataURL(f); });
