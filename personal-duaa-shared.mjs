export const PERSONAL_LABEL = "Invocation personnelle générée pour toi — cette formulation n’est pas une citation du Coran ou de la Sunna.";
export const QUICK_THEMES = ["stress", "tristesse", "mariage", "guerison", "guidance", "travail", "repentir", "rizq"];

function normalize(text) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[’‘]/g, "'");
}

export function detectsCrisis(text) {
  return /\b(?:je (?:ne )?veux plus vivre(?! (?:ici|la|dans|chez|avec|de cette facon|ainsi)\b)|j'ai envie de (?:mourir|me suicider|me tuer|me faire du mal|en finir)|je (?:veux|vais|compte|pourrais) (?:mourir|me suicider|me tuer|me faire du mal|en finir)|je pense (?:au suicide|a me (?:tuer|suicider|faire du mal))|mettre fin a mes jours|me donner la mort|je me suis (?:coupe|blesse) volontairement|j'ai (?:pris trop de medicaments|fait une overdose)|je n'arrive plus a respirer|je suis en danger|je me sens en danger|on (?:me menace de mort|va me tuer)|i (?:want to|will) (?:die|kill myself|hurt myself))\b/.test(normalize(text));
}

export function redactContactDetails(text) {
  return text
    .replace(/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, "[adresse e-mail retirée]")
    .replace(/(?<!\p{N})(?:\+|00)\d{1,3}(?:[ .()-]*\d){8,12}(?![ .()-]*\d)|(?<!\p{N})0[1-9](?:[ .()-]*\d{2}){4}(?!\p{N})/gu, "[numéro retiré]")
    .replace(/https?:\/\/[^\s]+/gi, "[lien retiré]");
}

export function sourceKind(dua) {
  if (!dua.source || !dua.arabic || !dua.french) return null;
  if (/^Coran(?:\s+\d+:|, sourate )/i.test(dua.source)) return "Invocation coranique";
  if (
    (dua.type === "Hadith" || dua.type === "Invocation prophétique" || /^Invocation (?:rapportée|prophétique|funéraire)/.test(dua.source)) &&
    (/\bSahih (?:al-Bukhari|Muslim)\b/i.test(dua.referenceDetails || dua.source) ||
      /\b(?:authentique|authentiquement|sahih|hasan|classé bon)\b/i.test([dua.authenticity, dua.source, dua.referenceDetails].join(" ")))
  ) return "Invocation prophétique";
  return null;
}

const THEME_HINTS = {
  stress: /\b(?:stress\w*|anxie\w*|inquiet\w*|angoiss\w*|epuise\w*|dormir|insomnie)\b/,
  travail: /\b(?:travail\w*|emploi|chomage|carriere)\b/,
  deces: /\b(?:deuil|deces|decede\w*|perdu (?:un proche|ma mere|mon pere|mon ami))\b/,
  tristesse: /\b(?:trist\w*|chagrin|seul\w*|deprime\w*|pas bien|va pas|mal en ce moment)\b/,
  mariage: /\b(?:mariage|marier|conjoint\w*|union)\b/,
  couple: /\b(?:couple|conjoint\w*|relation\w*|partenaire\w*|conjugal\w*|disput\w*|conflit\w*|separation|divorc\w*)\b/,
  repentir: /\b(?:peche\w*|repent\w*|pardon|revenir vers allah)\b/,
  guerison: /\b(?:malade\w*|maladie\w*|gueri\w*|sante|hopital)\b/,
  rizq: /\b(?:joindre les deux bouts|argent|financ\w*|subsistance|factur\w*|budget|loyer|revenu|payer|fin du mois|pauvret\w*)\b/,
  dettes: /\b(?:dettes?|endett\w*|financ\w*|argent|factur\w*|budget|loyer|revenu|payer|pauvret\w*)\b/,
  guidance: /\b(?:guidance|decision|choix|orientation)\b/,
  famille: /\b(?:famille|proches|enfants?)\b/,
  protection: /\b(?:protection|proteger)\b/,
  gratitude: /\b(?:gratitude|reconnaissant\w*|remercier)\b/
};

export function rankDuas(duas, message, categories = [], semanticThemes = []) {
  const text = normalize(message);
  const detected = Object.keys(THEME_HINTS).filter((theme) => THEME_HINTS[theme].test(text));
  const score = (dua) => dua.categories.reduce((total, theme) =>
    total + (categories.includes(theme) ? 5 : 0) + (detected.includes(theme) ? 3 : 0) +
    (semanticThemes.includes(theme) ? 4 : 0), 0);
  return duas.filter(sourceKind).map((dua) => ({ dua, score: score(dua) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || Number(sourceKind(b.dua) === "Invocation coranique") - Number(sourceKind(a.dua) === "Invocation coranique"))
    .map(({ dua }) => dua);
}
