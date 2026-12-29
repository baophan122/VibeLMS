export type VoiceAccent = "gb" | "us";

/**
 * General American (US) IPA transcriptions for the 20 seeded vocabulary cards.
 * Kept here so both the seed script (backfill) and tests share one source of truth.
 */
export const SEEDED_IPA_US: Record<string, string> = {
  mitigate: "/ˈmɪt̬.ə.ɡeɪt/",
  evapotranspiration: "/ɪˌvæp.oʊ.træn.spəˈreɪ.ʃən/",
  obsolescence: "/ˌɑːb.səˈles.əns/",
  resilient: "/rɪˈzɪl.jənt/",
  unprecedented: "/ʌnˈpres.ə.den.t̬ɪd/",
  compelling: "/kəmˈpel.ɪŋ/",
  equity: "/ˈek.wə.t̬i/",
  longitudinal: "/ˌlɑːn.dʒəˈtuː.dən.əl/",
  fragmented: "/ˈfræɡ.men.tɪd/",
  empirical: "/ɪmˈpɪr.ɪ.kəl/",
  feasible: "/ˈfiː.zə.bəl/",
  exacerbate: "/ɪɡˈzæs.ɚ.beɪt/",
  canopy: "/ˈkæn.ə.pi/",
  monoculture: "/ˈmɑː.noʊ.kʌl.tʃɚ/",
  infiltration: "/ˌɪn.fɪlˈtreɪ.ʃən/",
  corrosion: "/kəˈroʊ.ʒən/",
  "carbon footprint": "/ˈkɑːr.bən ˈfʊt.prɪnt/",
  subsidy: "/ˈsʌb.sə.di/",
  deforestation: "/diːˌfɔːr.ɪˈsteɪ.ʃən/",
  finite: "/ˈfaɪ.naɪt/",
};

/**
 * Parses either a single IPA string or a "UK | US" combined shorthand.
 */
export function parseIpaInput(
  rawIpa?: string | null,
  rawIpaUs?: string | null,
): { ipa: string | null; ipaUs: string | null } {
  const cleanUs = rawIpaUs?.trim() || null;
  const trimmed = rawIpa?.trim() || "";
  if (!trimmed) {
    return { ipa: null, ipaUs: cleanUs };
  }
  if (!cleanUs && trimmed.includes("|")) {
    const [uk, us] = trimmed.split("|", 2).map((s) => s.trim());
    return {
      ipa: uk || null,
      ipaUs: us || null,
    };
  }
  return {
    ipa: trimmed,
    ipaUs: cleanUs,
  };
}

/**
 * Selects the best IPA string for the active voice accent, tagging the actual variant
 * honestly so a UK-only card is never mislabeled as US (and vice versa).
 */
export function getDisplayIpa(
  card: { ipa?: string | null; ipaUs?: string | null },
  voice: VoiceAccent,
): { value: string | null; variant: "UK" | "US" } {
  const uk = card.ipa?.trim() || null;
  const us = card.ipaUs?.trim() || null;

  if (voice === "us") {
    if (us) return { value: us, variant: "US" };
    return { value: uk, variant: "UK" };
  }
  if (uk) return { value: uk, variant: "UK" };
  return { value: us, variant: "US" };
}

const IPA_VOWELS = "aeiouæɑɒɔəɚɛɜɪʊʌy";
const VOWEL_GROUP_RE = new RegExp(`[${IPA_VOWELS}]+[ː]?`, "gi");
const LEADING_ONSET_STRESS_RE = new RegExp(`^([^${IPA_VOWELS}ˈˌ\\s]{1,3})([ˈˌ])`, "u");
const MEDIAL_STRESS_RE = new RegExp(
  `([${IPA_VOWELS}ː])([^${IPA_VOWELS}ˈˌ\\s])([ˈˌ])([${IPA_VOWELS}])`,
  "gu",
);

/**
 * Formats raw eSpeak-ng IPA into clean dictionary-style IPA:
 * - Normalizes rare glyphs (`ᵻ` -> `ɪ`, `ɹ` -> `r`)
 * - Removes redundant primary stress on single-syllable words (`wˈʊd` -> `/wʊd/`)
 * - Places stress before syllable onset (`wˈɔːtə` -> `/ˈwɔːtə/`, `juːbˈɪkwɪtəs` -> `/juːˈbɪkwɪtəs/`)
 */
export function formatEspeakIpa(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^\/+|\/+$/g, "")
    .replace(/ᵻ/g, "ɪ")
    .replace(/ɹ/g, "r")
    .replace(/\s+/g, " ");
  if (!cleaned) return null;

  const words = cleaned.split(" ").map((word) => {
    const vowelMatches = word.match(VOWEL_GROUP_RE);
    const syllableCount = vowelMatches ? vowelMatches.length : 0;
    if (syllableCount <= 1) {
      return word.replace(/[ˈˌ]/g, "");
    }
    let formatted = word.replace(LEADING_ONSET_STRESS_RE, "$2$1");
    formatted = formatted.replace(MEDIAL_STRESS_RE, "$1$3$2$4");
    return formatted;
  });

  const joined = words.join(" ").trim();
  if (!joined) return null;
  return `/${joined.slice(0, 76)}/`;
}
