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
