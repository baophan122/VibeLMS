import "dotenv/config";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import { SEEDED_IPA_US } from "../src/lib/vocab/ipa";

const dbUrl = process.env.DATABASE_URL ?? "file:./data/vibelms.db";
const adapter = new PrismaBetterSqlite3({ url: dbUrl });
const prisma = new PrismaClient({ adapter });

const DEMO_DECKS = [
  {
    title: "Academic IELTS Core Collocations (Band 7.0+)",
    description:
      "High-frequency academic verbs, adjectives, and nouns that elevate Writing Task 2 Lexical Resource and Reading speed.",
    levelLabel: "Band 7.0+",
    topicTag: "Academic",
    visibility: "CLASSROOM",
    cards: [
      {
        term: "mitigate",
        partOfSpeech: "verb",
        ipa: "/ˈmɪt.ɪ.ɡeɪt/",
        definition: "To make something less severe, serious, or harmful.",
        exampleSentence: "Urban canopies significantly mitigate the summer heat island effect.",
        collocations: ["mitigate the risk", "mitigate climate impact"],
        synonyms: ["alleviate", "lessen", "reduce"],
      },
      {
        term: "evapotranspiration",
        partOfSpeech: "noun",
        ipa: "/ɪˌvæp.əʊ.træn.spɪˈreɪ.ʃən/",
        definition: "The release of water vapour from soil and plants into the atmosphere.",
        exampleSentence: "Shading and evapotranspiration work together to lower street temperatures.",
        collocations: ["cooling evapotranspiration"],
        synonyms: ["transpiration"],
      },
      {
        term: "obsolescence",
        partOfSpeech: "noun",
        ipa: "/ˌɒb.səˈles.əns/",
        definition: "The state of becoming outdated and no longer useful.",
        exampleSentence: "Narrowly tailored technical degrees risk rapid obsolescence.",
        collocations: ["planned obsolescence", "technological obsolescence"],
        synonyms: ["redundancy", "outdatedness"],
      },
      {
        term: "resilient",
        partOfSpeech: "adjective",
        ipa: "/rɪˈzɪl.jənt/",
        definition: "Able to recover quickly and adapt effectively after difficulties.",
        exampleSentence: "Cities require resilient stormwater infrastructure to handle heavy rain.",
        collocations: ["resilient economy", "resilient community"],
        synonyms: ["adaptable", "robust", "flexible"],
      },
      {
        term: "unprecedented",
        partOfSpeech: "adjective",
        ipa: "/ʌnˈpres.ɪ.den.tɪd/",
        definition: "Never done or known before; without previous example.",
        exampleSentence: "Solar power generation recorded unprecedented growth after 2018.",
        collocations: ["unprecedented scale", "unprecedented rate"],
        synonyms: ["unparalleled", "novel"],
      },
      {
        term: "compelling",
        partOfSpeech: "adjective",
        ipa: "/kəmˈpel.ɪŋ/",
        definition: "Evoking strong interest or convincing agreement through evidence.",
        exampleSentence: "Municipal audits present a compelling financial case for street trees.",
        collocations: ["compelling argument", "compelling evidence"],
        synonyms: ["persuasive", "convincing"],
      },
      {
        term: "equity",
        partOfSpeech: "noun",
        ipa: "/ˈek.wɪ.ti/",
        definition: "Fairness and justice in how resources or opportunities are distributed.",
        exampleSentence: "Sociologists emphasize equity when prioritizing new park locations.",
        collocations: ["social equity", "health equity"],
        synonyms: ["fairness", "impartiality"],
      },
      {
        term: "longitudinal",
        partOfSpeech: "adjective",
        ipa: "/ˌlɒŋ.ɡɪˈtjuː.dɪ.nəl/",
        definition: "Conducted over an extended period of time to track change.",
        exampleSentence: "Researchers carried out a longitudinal survey of 500 households.",
        collocations: ["longitudinal study", "longitudinal data"],
        synonyms: ["long-term"],
      },
      {
        term: "fragmented",
        partOfSpeech: "adjective",
        ipa: "/ˈfræɡ.men.tɪd/",
        definition: "Broken into disconnected, smaller pieces rather than cohesive wholes.",
        exampleSentence: "Digital reading often arrives in fragmented bursts such as captions.",
        collocations: ["fragmented attention", "fragmented market"],
        synonyms: ["scattered", "disconnected"],
      },
      {
        term: "empirical",
        partOfSpeech: "adjective",
        ipa: "/ɪmˈpɪr.ɪ.kəl/",
        definition: "Based on observation or experiment rather than pure theory.",
        exampleSentence: "Policy decisions should rely on empirical findings rather than assumptions.",
        collocations: ["empirical evidence", "empirical research"],
        synonyms: ["observational", "evidence-based"],
      },
      {
        term: "feasible",
        partOfSpeech: "adjective",
        ipa: "/ˈfiː.zə.bəl/",
        definition: "Possible and practical to achieve easily or conveniently.",
        exampleSentence: "Combining tidal arrays with battery storage is increasingly feasible.",
        collocations: ["economically feasible", "feasible solution"],
        synonyms: ["viable", "practical", "workable"],
      },
      {
        term: "exacerbate",
        partOfSpeech: "verb",
        ipa: "/ɪɡˈzæs.ə.beɪt/",
        definition: "To make a problem, bad situation, or negative feeling worse.",
        exampleSentence: "Excessive asphalt surfaces exacerbate flooding during intense storms.",
        collocations: ["exacerbate inequality", "exacerbate congestion"],
        synonyms: ["aggravate", "worsen", "intensify"],
      },
    ],
  },
  {
    title: "Environment & Renewable Energy (Speaking & Task 2)",
    description:
      "Essential vocabulary for discussing sustainability, urban forestry, and clean energy transitions.",
    levelLabel: "Band 6.5–7.5",
    topicTag: "Environment",
    visibility: "CLASSROOM",
    cards: [
      {
        term: "canopy",
        partOfSpeech: "noun",
        ipa: "/ˈkæn.ə.pi/",
        definition: "The upper layer of leaves and branches formed by mature trees.",
        exampleSentence: "Districts with thirty percent tree canopy record noticeably cooler streets.",
        collocations: ["urban canopy", "forest canopy"],
        synonyms: ["tree cover"],
      },
      {
        term: "monoculture",
        partOfSpeech: "noun",
        ipa: "/ˈmɒn.əʊ.kʌl.tʃər/",
        definition: "Cultivating a single crop or tree species across a wide area.",
        exampleSentence: "Monocultures leave city streets highly vulnerable to invasive pests.",
        collocations: ["agricultural monoculture"],
        synonyms: ["single-species planting"],
      },
      {
        term: "infiltration",
        partOfSpeech: "noun",
        ipa: "/ˌɪn.fɪlˈtreɪ.ʃən/",
        definition: "The process by which rainwater gradually passes into the soil.",
        exampleSentence: "Tree roots loosen compacted ground and improve water infiltration.",
        collocations: ["soil infiltration", "rainwater infiltration"],
        synonyms: ["absorption", "percolation"],
      },
      {
        term: "corrosion",
        partOfSpeech: "noun",
        ipa: "/kəˈrəʊ.ʒən/",
        definition: "The gradual destruction of metal by chemical reaction with water or air.",
        exampleSentence: "Saltwater corrosion remains the biggest maintenance hurdle for tidal turbines.",
        collocations: ["saltwater corrosion", "corrosion resistance"],
        synonyms: ["erosion", "oxidation", "rusting"],
      },
      {
        term: "carbon footprint",
        partOfSpeech: "noun phrase",
        ipa: "/ˈkɑː.bən ˈfʊt.prɪnt/",
        definition: "The total greenhouse gases emitted directly or indirectly by an activity.",
        exampleSentence: "Hybrid working trims commuting hours and lowers a household's carbon footprint.",
        collocations: ["reduce carbon footprint"],
        synonyms: ["emissions profile"],
      },
      {
        term: "subsidy",
        partOfSpeech: "noun",
        ipa: "/ˈsʌb.sɪ.di/",
        definition: "Financial assistance granted by a government to support an industry.",
        exampleSentence: "Clean-energy subsidies accelerated adoption of rooftop solar panels.",
        collocations: ["government subsidy", "renewable subsidy"],
        synonyms: ["grant", "financial aid"],
      },
      {
        term: "deforestation",
        partOfSpeech: "noun",
        ipa: "/ˌdiː.fɒr.ɪˈsteɪ.ʃən/",
        definition: "The large-scale clearing of forests for farming, timber, or cities.",
        exampleSentence: "Reversing deforestation protects biodiversity and stores atmospheric carbon.",
        collocations: ["curb deforestation"],
        synonyms: ["forest clearance"],
      },
      {
        term: "finite",
        partOfSpeech: "adjective",
        ipa: "/ˈfaɪ.naɪt/",
        definition: "Having clear limits or bounds; exhaustible over time.",
        exampleSentence: "Fossil fuels are finite resources that will eventually become uneconomical.",
        collocations: ["finite resources", "finite supply"],
        synonyms: ["limited", "exhaustible"],
      },
    ],
  },
];

async function main() {
  const teacher = await prisma.user.findUnique({ where: { email: "teacher@vibelms.local" } });
  const classroom = await prisma.classroom.findUnique({ where: { joinCode: "IELTS7" } });
  if (!teacher) {
    console.log("Run main seed first (teacher@vibelms.local missing).");
    return;
  }

  for (const d of DEMO_DECKS) {
    const existing = await prisma.vocabDeck.findFirst({
      where: { title: d.title, authorId: teacher.id },
      select: { id: true },
    });
    if (existing) {
      let backfilled = 0;
      for (const c of d.cards) {
        const ipaUs = SEEDED_IPA_US[c.term];
        if (!ipaUs) continue;
        const res = await prisma.vocabCard.updateMany({
          where: { deckId: existing.id, term: c.term, ipaUs: null },
          data: { ipaUs },
        });
        backfilled += res.count;
      }
      console.log(`Deck already exists: ${d.title} (backfilled US IPA on ${backfilled} card(s))`);
      continue;
    }
    const deck = await prisma.vocabDeck.create({
      data: {
        authorId: teacher.id,
        classroomId: classroom?.id ?? null,
        title: d.title,
        description: d.description,
        levelLabel: d.levelLabel,
        topicTag: d.topicTag,
        visibility: d.visibility,
        newCardsPerDay: 15,
      },
    });
    for (let i = 0; i < d.cards.length; i++) {
      const c = d.cards[i];
      await prisma.vocabCard.create({
        data: {
          deckId: deck.id,
          term: c.term,
          partOfSpeech: c.partOfSpeech,
          ipa: c.ipa,
          ipaUs: SEEDED_IPA_US[c.term] ?? null,
          definition: c.definition,
          exampleSentence: c.exampleSentence,
          collocationsJson: JSON.stringify(c.collocations),
          synonymsJson: JSON.stringify(c.synonyms),
          orderIndex: i,
        },
      });
    }
    console.log(`Seeded deck "${d.title}" (${d.cards.length} cards)`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
