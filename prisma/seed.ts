import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  LISTENING_GROUPS,
  READING_GROUPS,
  WRITING_GROUPS,
  SPEAKING_GROUPS,
  TASK1_SVG_CHART,
  type SeedGroupDef,
} from "./seed-content";
import {
  rawToListeningBand,
  rawToReadingBand,
  computeWritingTaskBand,
  computeOverallWritingBand,
  computeSpeakingBand,
  computeOverallIeltsBand,
} from "../src/lib/ielts/band-conversion";

const dbUrl = process.env.DATABASE_URL ?? "file:./data/vibelms.db";
const dbPath = path.resolve(process.cwd(), dbUrl.startsWith("file:") ? dbUrl.slice(5) : "data/vibelms.db");
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const uploadRoot = path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? "./data/uploads");

const adapter = new PrismaBetterSqlite3({ url: dbUrl });
const prisma = new PrismaClient({ adapter });

function generateChimeWav(durationSec: number, freqs: number[]): Buffer {
  const sampleRate = 16000;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);

  const noteLen = Math.floor(numSamples / freqs.length);
  for (let i = 0; i < numSamples; i++) {
    const noteIdx = Math.min(freqs.length - 1, Math.floor(i / noteLen));
    const localIdx = i % noteLen;
    const t = i / sampleRate;
    const env = Math.min(1, localIdx / 600) * Math.max(0, 1 - localIdx / noteLen);
    const freq = freqs[noteIdx];
    const sample = Math.sin(2 * Math.PI * freq * t) * 0.25 * env;
    buffer.writeInt16LE(Math.round(sample * 32767), 44 + i * 2);
  }
  return buffer;
}

function writeAsset(subdir: string, filename: string, contents: Buffer | string) {
  const abs = path.join(uploadRoot, subdir, filename);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, contents);
  return {
    storageKey: `${subdir}/${filename}`,
    sizeBytes: Buffer.byteLength(contents),
  };
}

async function seedQuestionGroups(
  groups: SeedGroupDef[],
  opts: { exerciseId?: string; ieltsSectionId?: string; chartFileId?: string },
) {
  const createdQuestionIds: Array<{ id: string; number: number | null; accepted: string[]; type: string }> = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const group = await prisma.questionGroup.create({
      data: {
        exerciseId: opts.exerciseId ?? null,
        ieltsSectionId: opts.ieltsSectionId ?? null,
        orderIndex: gi,
        title: g.title,
        instructions: g.instructions,
        passageText: g.passageText ?? null,
        mediaFileId: g.attachChart ? opts.chartFileId ?? null : null,
        promptMetaJson: g.promptMeta ? JSON.stringify(g.promptMeta) : null,
      },
    });
    for (let qi = 0; qi < g.questions.length; qi++) {
      const q = g.questions[qi];
      const created = await prisma.question.create({
        data: {
          groupId: group.id,
          orderIndex: qi,
          questionNumber: q.questionNumber ?? qi + 1,
          type: q.type,
          prompt: q.prompt,
          optionsJson: q.options ? JSON.stringify(q.options) : null,
          acceptedAnswersJson: q.acceptedAnswers ? JSON.stringify(q.acceptedAnswers) : null,
          maxWords: q.maxWords ?? null,
          points: q.points ?? 1,
          explanation: q.explanation ?? null,
        },
      });
      createdQuestionIds.push({
        id: created.id,
        number: created.questionNumber,
        accepted: q.acceptedAnswers ?? [],
        type: created.type,
      });
    }
  }
  return createdQuestionIds;
}

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: "teacher@vibelms.local" } });
  if (existing) {
    console.log("Seed data already present — skipping (run db:reset to re-seed cleanly).");
    return;
  }

  console.log("Seeding VibeLMS...");
  const [adminHash, teacherHash, studentHash] = await Promise.all([
    bcrypt.hash("Admin123!", 12),
    bcrypt.hash("Teacher123!", 12),
    bcrypt.hash("Student123!", 12),
  ]);

  const admin = await prisma.user.create({
    data: {
      email: "admin@vibelms.local",
      name: "Claire Bennett",
      passwordHash: adminHash,
      role: "ADMIN",
      avatarColor: "#6D28D9",
    },
  });

  const teacher = await prisma.user.create({
    data: {
      email: "teacher@vibelms.local",
      name: "David Henderson",
      passwordHash: teacherHash,
      role: "TEACHER",
      avatarColor: "#1D4E89",
    },
  });

  const minh = await prisma.user.create({
    data: {
      email: "minh@vibelms.local",
      name: "Minh Nguyen",
      passwordHash: studentHash,
      role: "STUDENT",
      avatarColor: "#0E7490",
    },
  });

  const elena = await prisma.user.create({
    data: {
      email: "elena@vibelms.local",
      name: "Elena Morales",
      passwordHash: studentHash,
      role: "STUDENT",
      avatarColor: "#047857",
    },
  });

  // Generate offline demo assets
  const listeningWav = generateChimeWav(14, [330, 392, 440, 523.25, 440, 392]);
  const listeningStored = writeAsset("audio", "seed-listening-part.wav", listeningWav);
  const listeningAudio = await prisma.fileAsset.create({
    data: {
      uploaderId: teacher.id,
      category: "AUDIO",
      originalName: "IELTS-Mock-1-Listening-Demo.wav",
      storageKey: listeningStored.storageKey,
      mimeType: "audio/wav",
      sizeBytes: listeningStored.sizeBytes,
      durationSec: 14,
    },
  });

  const speakingWav = generateChimeWav(10, [293.66, 329.63, 392, 440, 392]);
  const speakingStored = writeAsset("speaking", "seed-speaking-minh.wav", speakingWav);
  const speakingSample = await prisma.fileAsset.create({
    data: {
      uploaderId: minh.id,
      category: "SPEAKING_RECORDING",
      originalName: "Minh-Part2-Response-Demo.wav",
      storageKey: speakingStored.storageKey,
      mimeType: "audio/wav",
      sizeBytes: speakingStored.sizeBytes,
      durationSec: 10,
    },
  });

  const chartStored = writeAsset("images", "seed-task1-renewables.svg", TASK1_SVG_CHART);
  const chartAsset = await prisma.fileAsset.create({
    data: {
      uploaderId: teacher.id,
      category: "IMAGE",
      originalName: "Renewable-Energy-2010-2024.svg",
      storageKey: chartStored.storageKey,
      mimeType: "image/svg+xml",
      sizeBytes: chartStored.sizeBytes,
    },
  });

  // Classroom & Enrollment
  const classroom = await prisma.classroom.create({
    data: {
      teacherId: teacher.id,
      title: "IELTS Band 7.0 Cohort — Autumn",
      description:
        "Intensive 12-week Academic IELTS preparation covering reading speed, cohesive essay structure, lexical precision, and speaking fluency.",
      levelLabel: "Target Band 7.0",
      accentColor: "#1D4E89",
      joinCode: "IELTS7",
      joinEnabled: true,
    },
  });

  await prisma.classroomMember.createMany({
    data: [
      { classroomId: classroom.id, studentId: minh.id },
      { classroomId: classroom.id, studentId: elena.id },
    ],
  });

  await prisma.announcement.createMany({
    data: [
      {
        classroomId: classroom.id,
        authorId: teacher.id,
        title: "Welcome to Week 4 — Full Mock Test 1 Open",
        body: "Please complete Academic IELTS Mock Test 1 in Exam Mode before Sunday evening. Remember to check your speakers and microphone in the lobby before starting Listening.",
        pinned: true,
      },
      {
        classroomId: classroom.id,
        authorId: teacher.id,
        title: "Writing Tip: Strong Overviews in Task 1",
        body: "Always summarize the biggest upward/downward trend and the highest/lowest series in paragraph two before citing exact percentages.",
        pinned: false,
      },
    ],
  });

  // Exercise 1: Grammar & Collocations Drill
  const ex1 = await prisma.exercise.create({
    data: {
      authorId: teacher.id,
      title: "Academic Grammar & Collocations Drill",
      description: "Ten high-frequency academic verb collocations and sentence-structure checks.",
      skill: "GRAMMAR",
      level: "B2 / Band 6.5",
      instructions: "Choose the single best option or type one missing word for each question.",
      status: "PUBLISHED",
    },
  });

  const ex1Qs = await seedQuestionGroups(
    [
      {
        title: "Part A — Academic Verb Collocations",
        instructions: "Choose the correct letter A–D.",
        questions: [
          {
            questionNumber: 1,
            type: "SINGLE_CHOICE",
            prompt: "Researchers ____ out a longitudinal survey of 500 households.",
            options: [
              { key: "A", label: "made" },
              { key: "B", label: "carried" },
              { key: "C", label: "took" },
              { key: "D", label: "gave" },
            ],
            acceptedAnswers: ["B"],
            explanation: "'Carry out a survey' is the standard academic collocation.",
          },
          {
            questionNumber: 2,
            type: "SINGLE_CHOICE",
            prompt: "The new policy aims to ____ the gap between rural and urban hospitals.",
            options: [
              { key: "A", label: "bridge" },
              { key: "B", label: "fix" },
              { key: "C", label: "drop" },
              { key: "D", label: "bend" },
            ],
            acceptedAnswers: ["A"],
            explanation: "'Bridge the gap' expresses reducing inequality or distance.",
          },
          {
            questionNumber: 3,
            type: "SINGLE_CHOICE",
            prompt: "Public transit fares rose sharply; ____, ridership remained steady.",
            options: [
              { key: "A", label: "therefore" },
              { key: "B", label: "nevertheless" },
              { key: "C", label: "moreover" },
              { key: "D", label: "likewise" },
            ],
            acceptedAnswers: ["B"],
            explanation: "'Nevertheless' introduces a contrast.",
          },
          {
            questionNumber: 4,
            type: "FILL_BLANK",
            prompt: "Type ONE word: Not only ____ the budget shrink, but staffing fell as well.",
            acceptedAnswers: ["did"],
            maxWords: 1,
            explanation: "Negative inversion after 'Not only' requires auxiliary 'did'.",
          },
          {
            questionNumber: 5,
            type: "FILL_BLANK",
            prompt: "Type ONE word: The proposal met with widespread ____ from local merchants.",
            acceptedAnswers: ["opposition", "resistance"],
            maxWords: 1,
          },
        ],
      },
    ],
    { exerciseId: ex1.id },
  );

  const assign1 = await prisma.assignment.create({
    data: {
      classroomId: classroom.id,
      exerciseId: ex1.id,
      title: "Week 3 Collocations Checkpoint",
      instructions: "Auto-graded instantly upon submission.",
      dueAt: new Date(Date.now() + 3 * 24 * 3600 * 1000),
      timeLimitMin: 15,
      maxAttempts: 2,
      showAnswerKey: true,
    },
  });

  // Minh completed Exercise 1 (4/5)
  const minhSub1 = await prisma.exerciseSubmission.create({
    data: {
      assignmentId: assign1.id,
      studentId: minh.id,
      attemptNumber: 1,
      status: "GRADED",
      submittedAt: new Date(Date.now() - 2 * 24 * 3600 * 1000),
      gradedAt: new Date(Date.now() - 2 * 24 * 3600 * 1000),
      gradedById: teacher.id,
      objectiveScore: 4,
      objectiveMax: 5,
      overallScore: 4,
      maxScore: 5,
      overallFeedback: "Solid collocation awareness! Review negative inversion ('Not only did...').",
    },
  });
  for (let i = 0; i < ex1Qs.length; i++) {
    const q = ex1Qs[i];
    const isRight = i !== 3;
    const ans = isRight ? q.accepted[0] : "was";
    await prisma.submissionAnswer.create({
      data: {
        submissionId: minhSub1.id,
        questionId: q.id,
        responseText: q.type === "FILL_BLANK" ? ans : null,
        selectedOptionsJson: q.type === "SINGLE_CHOICE" ? JSON.stringify([ans]) : null,
        autoIsCorrect: isRight,
        autoScore: isRight ? 1 : 0,
      },
    });
  }

  // Exercise 2: Opinion Essay Workshop
  const ex2 = await prisma.exercise.create({
    data: {
      authorId: teacher.id,
      title: "Opinion Essay Workshop: Remote Work",
      description: "Practice writing a clear thesis, balanced body paragraphs, and cohesive transitions.",
      skill: "WRITING",
      level: "C1 / Band 7.0",
      instructions: "Write 250–320 words addressing both sides and stating your clear position.",
      status: "PUBLISHED",
    },
  });
  const ex2Qs = await seedQuestionGroups(
    [
      {
        title: "Writing Prompt",
        instructions: "Spend roughly 35–40 minutes planning, drafting, and proofreading.",
        passageText:
          "Many companies now allow employees to work from home several days a week. Do the advantages of hybrid remote work outweigh the disadvantages?",
        promptMeta: { minWords: 250 },
        questions: [
          {
            questionNumber: 1,
            type: "FREE_WRITING",
            prompt: "Compose your response below.",
            points: 9,
          },
        ],
      },
    ],
    { exerciseId: ex2.id },
  );

  const assign2 = await prisma.assignment.create({
    data: {
      classroomId: classroom.id,
      exerciseId: ex2.id,
      title: "Week 4 Writing Workshop — Hybrid Work",
      instructions: "Your teacher will add inline annotations and IELTS rubric scores.",
      dueAt: new Date(Date.now() + 5 * 24 * 3600 * 1000),
      timeLimitMin: 45,
      maxAttempts: 2,
      showAnswerKey: false,
    },
  });

  const minhEssay =
    "In recent years, hybrid work arrangements have become widespread across modern economies. While reduced daily contact can weaken informal mentoring, I believe the long-term benefits of flexibility and reduced commuting clearly outweigh these drawbacks.\n\nOn the one hand, opponents argue that working remotely fragments team culture. Junior employees often learn unspoken habits by observing senior colleagues in person, and spontaneous brainstorming occurs less frequently over scheduled video calls. Furthermore, poor ergonomic setups at home can blur the boundary between professional obligations and personal rest, occasionally leading to burnout.\n\nOn the other hand, hybrid models deliver substantial advantages for both workers and employers. Eliminating lengthy rush-hour commutes saves households hours every week and noticeably cuts urban carbon emissions. Additionally, focused analytical tasks are frequently completed more efficiently without open-office interruptions. Many organisations also widen their talent pool beyond a single metropolitan area when daily physical attendance is no longer mandatory.\n\nIn conclusion, although companies must design intentional office days for mentoring and collaboration, hybrid work strikes a productive balance. When paired with clear communication norms, its economic, environmental, and personal benefits surpass its limitations.";

  const minhSub2 = await prisma.exerciseSubmission.create({
    data: {
      assignmentId: assign2.id,
      studentId: minh.id,
      attemptNumber: 1,
      status: "GRADED",
      submittedAt: new Date(Date.now() - 36 * 3600 * 1000),
      gradedAt: new Date(Date.now() - 18 * 3600 * 1000),
      gradedById: teacher.id,
      manualScore: 7.0,
      manualMax: 9,
      overallScore: 7.0,
      maxScore: 9,
      rubricScoresJson: JSON.stringify({
        taskAchievement: 7,
        coherenceCohesion: 7,
        lexicalResource: 7,
        grammaticalRange: 7,
      }),
      overallFeedback:
        "Clear thesis, well-balanced concession paragraph, and precise academic vocabulary ('unspoken habits', 'open-office interruptions'). Push Task Response toward Band 8 by adding one concrete workplace example.",
    },
  });
  await prisma.submissionAnswer.create({
    data: {
      submissionId: minhSub2.id,
      questionId: ex2Qs[0].id,
      responseText: minhEssay,
    },
  });

  const quote1 = "clearly outweigh these drawbacks";
  const quote2 = "Furthermore,";
  const quote3 = "open-office interruptions";
  await prisma.annotation.createMany({
    data: [
      {
        authorId: teacher.id,
        submissionId: minhSub2.id,
        targetKey: `answer:${ex2Qs[0].id}`,
        startOffset: minhEssay.indexOf(quote1),
        endOffset: minhEssay.indexOf(quote1) + quote1.length,
        quoteText: quote1,
        category: "PRAISE",
        severity: "INFO",
        comment: "Crisp, unambiguous position directly answering the prompt.",
      },
      {
        authorId: teacher.id,
        submissionId: minhSub2.id,
        targetKey: `answer:${ex2Qs[0].id}`,
        startOffset: minhEssay.indexOf(quote2),
        endOffset: minhEssay.indexOf(quote2) + quote2.length,
        quoteText: quote2,
        category: "COHERENCE",
        severity: "MINOR",
        comment: "Consider alternating with 'In addition' or referencing the previous noun phrase so transitions feel effortless.",
        suggestion: "Beyond team cohesion,",
      },
      {
        authorId: teacher.id,
        submissionId: minhSub2.id,
        targetKey: `answer:${ex2Qs[0].id}`,
        startOffset: minhEssay.indexOf(quote3),
        endOffset: minhEssay.indexOf(quote3) + quote3.length,
        quoteText: quote3,
        category: "LEXICAL",
        severity: "INFO",
        comment: "Natural, idiomatic collocation.",
      },
    ],
  });

  await prisma.gradeRevision.create({
    data: {
      submissionId: minhSub2.id,
      graderId: teacher.id,
      action: "PUBLISHED",
      note: "Initial Band 7.0 feedback returned",
      snapshotJson: JSON.stringify({
        overallScore: 7.0,
        rubric: { taskAchievement: 7, coherenceCohesion: 7, lexicalResource: 7, grammaticalRange: 7 },
      }),
    },
  });

  // Elena submitted Exercise 2 (pending teacher grading!)
  const elenaSub2 = await prisma.exerciseSubmission.create({
    data: {
      assignmentId: assign2.id,
      studentId: elena.id,
      attemptNumber: 1,
      status: "SUBMITTED",
      submittedAt: new Date(Date.now() - 4 * 3600 * 1000),
    },
  });
  await prisma.submissionAnswer.create({
    data: {
      submissionId: elenaSub2.id,
      questionId: ex2Qs[0].id,
      responseText:
        "Working from home has grow very fast after the last few years. In my opinion, hybrid work brings more positive results than negative ones because employees feel more happier and save a lot of time travelling.\n\nFirst of all, people who commute two hours every day often arrive at the office already tired. When they can stay home two or three days per week, they can spend that time exercising or being with their family. This improves motivation and usually makes their productivity go higher.\n\nHowever, there are some disadvantages too. New workers might feel lonely and find it hard to ask quick questions to their manager. Sometimes internet connection is unstable which interrupts meetings and causes delays.\n\nTo conclude, hybrid work is definitely the best modern system for most office jobs, as long as teams meet face to face at least twice a week to keep strong relationships.",
    },
  });

  // Complete Academic IELTS Mock Test 1 (All 4 Skills)
  const academicTest = await prisma.ieltsTest.create({
    data: {
      authorId: teacher.id,
      title: "Academic IELTS Mock Test 1",
      description:
        "Full 4-skill Academic simulation featuring 40 Listening items (demo audio), 3 original Reading passages (40 items), Task 1 SVG chart + Task 2 essay, and Speaking Parts 1–3.",
      module: "ACADEMIC",
      status: "PUBLISHED",
      isTemplate: true,
    },
  });

  const secL = await prisma.ieltsSection.create({
    data: {
      testId: academicTest.id,
      skill: "LISTENING",
      orderIndex: 0,
      durationSec: 1800,
      audioFileId: listeningAudio.id,
      instructions: "Listen carefully to all four parts and answer questions 1–40. Demo tone audio is preloaded; replace with full MP3 recordings anytime.",
    },
  });
  const secR = await prisma.ieltsSection.create({
    data: {
      testId: academicTest.id,
      skill: "READING",
      orderIndex: 1,
      durationSec: 3600,
      instructions: "Read three academic passages and answer questions 1–40. Highlight key evidence directly in the passage pane.",
    },
  });
  const secW = await prisma.ieltsSection.create({
    data: {
      testId: academicTest.id,
      skill: "WRITING",
      orderIndex: 2,
      durationSec: 3600,
      instructions: "Complete Task 1 (at least 150 words) and Task 2 (at least 250 words). Task 2 carries twice the weight of Task 1.",
    },
  });
  const secS = await prisma.ieltsSection.create({
    data: {
      testId: academicTest.id,
      skill: "SPEAKING",
      orderIndex: 3,
      durationSec: 840,
      instructions: "Record your spoken answers for Parts 1, 2, and 3 using your microphone or upload an audio clip.",
    },
  });

  const lQs = await seedQuestionGroups(LISTENING_GROUPS, { ieltsSectionId: secL.id });
  const rQs = await seedQuestionGroups(READING_GROUPS, { ieltsSectionId: secR.id });
  const wQs = await seedQuestionGroups(WRITING_GROUPS, { ieltsSectionId: secW.id, chartFileId: chartAsset.id });
  const sQs = await seedQuestionGroups(SPEAKING_GROUPS, { ieltsSectionId: secS.id });

  const ieltsAssign = await prisma.ieltsAssignment.create({
    data: {
      classroomId: classroom.id,
      testId: academicTest.id,
      title: "Midterm Mock Exam — Academic Test 1",
      dueAt: new Date(Date.now() + 7 * 24 * 3600 * 1000),
      allowExam: true,
      allowPractice: true,
      showAnswerKey: true,
      maxAttempts: 2,
    },
  });

  // General Training Sample Test (verifies GT conversion scale!)
  const gtTest = await prisma.ieltsTest.create({
    data: {
      authorId: teacher.id,
      title: "General Training IELTS Sample (Reading & Writing)",
      description: "Focused General Training practice verifying GT reading conversion thresholds and letter writing.",
      module: "GENERAL_TRAINING",
      status: "PUBLISHED",
      isTemplate: true,
    },
  });
  const gtR = await prisma.ieltsSection.create({
    data: {
      testId: gtTest.id,
      skill: "READING",
      orderIndex: 0,
      durationSec: 3600,
      instructions: "Answer the workplace and everyday reading questions below.",
    },
  });
  await seedQuestionGroups([READING_GROUPS[0]], { ieltsSectionId: gtR.id });
  const gtW = await prisma.ieltsSection.create({
    data: {
      testId: gtTest.id,
      skill: "WRITING",
      orderIndex: 1,
      durationSec: 3600,
      instructions: "Write a formal letter (Task 1) and an opinion essay (Task 2).",
    },
  });
  await seedQuestionGroups(
    [
      {
        title: "GT Writing Task 1 — Formal Letter",
        instructions: "Write at least 150 words.",
        passageText:
          "You recently attended a three-day professional seminar held at a local hotel, and you left an important notebook in the conference hall. Write a letter to the hotel manager describing the notebook, explaining where you think it was left, and asking how it can be returned.",
        promptMeta: { minWords: 150, task: "task1" },
        questions: [{ questionNumber: 1, type: "FREE_WRITING", prompt: "Write your formal letter.", points: 9 }],
      },
    ],
    { ieltsSectionId: gtW.id },
  );

  // Seed Minh's completed & graded IELTS Mock Test 1 attempt
  const minhLBand = rawToListeningBand(34, 40); // 7.5
  const minhRBand = rawToReadingBand(32, "ACADEMIC", 40); // 7.0
  const minhT1Criteria = { taskAchievement: 7, coherenceCohesion: 7, lexicalResource: 6, grammaticalRange: 6 };
  const minhT2Criteria = { taskAchievement: 7, coherenceCohesion: 7, lexicalResource: 7, grammaticalRange: 7 };
  const minhSCriteria = { fluencyCoherence: 7, lexicalResource: 7, grammaticalRange: 6, pronunciation: 7 };
  const minhT1Band = computeWritingTaskBand(minhT1Criteria);
  const minhT2Band = computeWritingTaskBand(minhT2Criteria);
  const minhWBand = computeOverallWritingBand(minhT1Band, minhT2Band) ?? 7.0;
  const minhSBand = computeSpeakingBand(minhSCriteria);
  const minhOverall = computeOverallIeltsBand({
    listening: minhLBand,
    reading: minhRBand,
    writing: minhWBand,
    speaking: minhSBand,
  }).overall;

  const minhT1Text =
    "The line graph illustrates the share of electricity generated from three renewable energy sources—hydro, wind, and solar—in a European region between 2010 and 2024.\n\nOverall, both wind and solar power expanded substantially over the fourteen-year period, overtaking hydro electricity by 2022. By contrast, hydro remained relatively stable, hovering just above 20% throughout.\n\nIn 2010, hydro dominated the renewable mix at roughly 24%, whereas wind stood at 9% and solar accounted for a mere 2%. Between 2010 and 2018, wind output climbed steadily to 20%, narrowing the gap with hydro at 22%. Solar grew more gradually at first, reaching 11% in 2018.\n\nAfter 2018, growth accelerated markedly in both emerging technologies. Wind surpassed hydro in 2020 (24% versus 21%) and finished at the highest figure of 33% in 2024. Similarly, solar surged from 16% in 2020 to 29% in 2024, placing it well ahead of hydro (21%).";
  const minhT2Text =
    "Higher education has long balanced two competing purposes: equipping graduates for immediate employment and cultivating broad intellectual curiosity. While vocational readiness undeniably matters in competitive labour markets, I believe universities should primarily prioritize critical thinking and interdisciplinary knowledge while integrating practical training alongside them.\n\nProponents of career-focused curricula emphasize economic urgency. Rising tuition costs lead families to expect tangible returns, and employers regularly report shortages in specialized fields such as software engineering, nursing, and accounting. Degrees structured around industry certifications can smooth the transition from lecture halls to full-time employment and reduce early-career unemployment.\n\nNevertheless, narrowly tailored degrees risk obsolescence. Technologies reshape professions far more rapidly than university syllabi can be rewritten. Graduates who understand how to evaluate evidence, construct persuasive arguments, and interpret unfamiliar cultural perspectives adapt more resiliently when specific job tools vanish. Furthermore, democratic societies rely on educated citizens capable of weighing complex ethical dilemmas—ranging from climate policy to artificial intelligence—that transcend any single profession.\n\nIn conclusion, universities serve students best not as static job-training centres, but as environments that pair core analytical habits with optional internships and applied projects. That hybrid model satisfies immediate career ambitions while preparing graduates for decades of change.";

  const minhAttempt = await prisma.ieltsAttempt.create({
    data: {
      testId: academicTest.id,
      assignmentId: ieltsAssign.id,
      studentId: minh.id,
      mode: "EXAM",
      status: "GRADED",
      currentSkill: "SPEAKING",
      startedAt: new Date(Date.now() - 4 * 24 * 3600 * 1000),
      submittedAt: new Date(Date.now() - 4 * 24 * 3600 * 1000 + 2.6 * 3600 * 1000),
      gradedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000),
      gradedById: teacher.id,
      listeningRaw: 34,
      listeningBand: minhLBand,
      readingRaw: 32,
      readingBand: minhRBand,
      writingT1Band: minhT1Band,
      writingT2Band: minhT2Band,
      writingBand: minhWBand,
      speakingBand: minhSBand,
      overallBand: minhOverall,
      rubricScoresJson: JSON.stringify({
        task1: minhT1Criteria,
        task2: minhT2Criteria,
        speaking: minhSCriteria,
      }),
      overallFeedback:
        "Outstanding overall mock exam — Band 7.0 achieved with room to push Writing Task 1 and Speaking Grammar to 7.5+! Focus on tighter comparative clauses in Task 1 and varied past-tense narration in Speaking Part 2.",
    },
  });

  // Store Minh's 40 Listening + 40 Reading responses
  for (let i = 0; i < lQs.length; i++) {
    const q = lQs[i];
    const ok = i < 34;
    await prisma.ieltsResponse.create({
      data: {
        attemptId: minhAttempt.id,
        questionId: q.id,
        skill: "LISTENING",
        responseText: ok ? q.accepted[0] : "wrong guess",
        selectedOptionsJson: ["SINGLE_CHOICE", "MATCHING_HEADINGS"].includes(q.type)
          ? JSON.stringify([ok ? q.accepted[0] : "D"])
          : null,
        autoIsCorrect: ok,
        autoScore: ok ? 1 : 0,
      },
    });
  }
  for (let i = 0; i < rQs.length; i++) {
    const q = rQs[i];
    const ok = i < 32;
    await prisma.ieltsResponse.create({
      data: {
        attemptId: minhAttempt.id,
        questionId: q.id,
        skill: "READING",
        responseText: ok ? q.accepted[0] : "incorrect",
        selectedOptionsJson: ["SINGLE_CHOICE", "TRUE_FALSE_NOT_GIVEN", "YES_NO_NOT_GIVEN", "MATCHING_HEADINGS"].includes(q.type)
          ? JSON.stringify([ok ? q.accepted[0] : "D"])
          : null,
        autoIsCorrect: ok,
        autoScore: ok ? 1 : 0,
      },
    });
  }
  await prisma.ieltsResponse.createMany({
    data: [
      {
        attemptId: minhAttempt.id,
        questionId: wQs[0].id,
        skill: "WRITING",
        responseText: minhT1Text,
        wordCount: minhT1Text.split(/\s+/).length,
      },
      {
        attemptId: minhAttempt.id,
        questionId: wQs[1].id,
        skill: "WRITING",
        responseText: minhT2Text,
        wordCount: minhT2Text.split(/\s+/).length,
      },
      {
        attemptId: minhAttempt.id,
        questionId: sQs[3].id,
        skill: "SPEAKING",
        fileAssetId: speakingSample.id,
        responseText: "Uploaded audio response (Part 2 cue card)",
      },
    ],
  });

  const t1Quote = "overtaking hydro electricity by 2022";
  const t2Quote = "narrowly tailored degrees risk obsolescence";
  await prisma.annotation.createMany({
    data: [
      {
        authorId: teacher.id,
        ieltsAttemptId: minhAttempt.id,
        targetKey: `writing:${wQs[0].id}`,
        startOffset: minhT1Text.indexOf(t1Quote),
        endOffset: minhT1Text.indexOf(t1Quote) + t1Quote.length,
        quoteText: t1Quote,
        category: "TASK_ACHIEVEMENT",
        severity: "INFO",
        comment: "Strong synthesis comparing all three trends in the overview!",
      },
      {
        authorId: teacher.id,
        ieltsAttemptId: minhAttempt.id,
        targetKey: `writing:${wQs[1].id}`,
        startOffset: minhT2Text.indexOf(t2Quote),
        endOffset: minhT2Text.indexOf(t2Quote) + t2Quote.length,
        quoteText: t2Quote,
        category: "LEXICAL",
        severity: "INFO",
        comment: "High-band topic sentence with crisp phrasing.",
      },
      {
        authorId: teacher.id,
        ieltsAttemptId: minhAttempt.id,
        targetKey: `speaking:${sQs[3].id}`,
        audioTimeSec: 2.5,
        category: "PRONUNCIATION",
        severity: "MINOR",
        comment: "Clear sentence stress here — soften the final consonant cluster slightly on 'challenges'.",
      },
      {
        authorId: teacher.id,
        ieltsAttemptId: minhAttempt.id,
        targetKey: `speaking:${sQs[3].id}`,
        audioTimeSec: 6.2,
        category: "PRAISE",
        severity: "INFO",
        comment: "Natural discourse marker and confident pace through your conclusion.",
      },
    ],
  });

  await prisma.gradeRevision.create({
    data: {
      ieltsAttemptId: minhAttempt.id,
      graderId: teacher.id,
      action: "PUBLISHED",
      note: "Mock Test 1 Official Band Report published",
      snapshotJson: JSON.stringify({
        listeningBand: minhLBand,
        readingBand: minhRBand,
        writingBand: minhWBand,
        speakingBand: minhSBand,
        overallBand: minhOverall,
      }),
    },
  });

  // Seed Elena's SUBMITTED attempt (awaiting teacher Writing & Speaking grading)
  const elenaAttempt = await prisma.ieltsAttempt.create({
    data: {
      testId: academicTest.id,
      assignmentId: ieltsAssign.id,
      studentId: elena.id,
      mode: "EXAM",
      status: "SUBMITTED",
      currentSkill: "SPEAKING",
      startedAt: new Date(Date.now() - 8 * 3600 * 1000),
      submittedAt: new Date(Date.now() - 5 * 3600 * 1000),
      listeningRaw: 29,
      listeningBand: rawToListeningBand(29, 40), // 6.5
      readingRaw: 28,
      readingBand: rawToReadingBand(28, "ACADEMIC", 40), // 6.5
    },
  });
  for (let i = 0; i < lQs.length; i++) {
    const q = lQs[i];
    const ok = i < 29;
    await prisma.ieltsResponse.create({
      data: {
        attemptId: elenaAttempt.id,
        questionId: q.id,
        skill: "LISTENING",
        responseText: ok ? q.accepted[0] : "guess",
        autoIsCorrect: ok,
        autoScore: ok ? 1 : 0,
      },
    });
  }
  for (let i = 0; i < rQs.length; i++) {
    const q = rQs[i];
    const ok = i < 28;
    await prisma.ieltsResponse.create({
      data: {
        attemptId: elenaAttempt.id,
        questionId: q.id,
        skill: "READING",
        responseText: ok ? q.accepted[0] : "guess",
        autoIsCorrect: ok,
        autoScore: ok ? 1 : 0,
      },
    });
  }
  await prisma.ieltsResponse.createMany({
    data: [
      {
        attemptId: elenaAttempt.id,
        questionId: wQs[0].id,
        skill: "WRITING",
        responseText:
          "The line chart compares three types of renewable energy from 2010 to 2024. Overall, solar and wind went up a lot while hydro stayed mostly flat.\n\nIn 2010, hydro was the highest at around 24 percent, and wind was only 9 percent. Solar was very low at 2 percent. After ten years in 2020, wind passed hydro and reached 24 percent. Solar also increased quickly to 16 percent.\n\nAt the end of the period in 2024, wind reached 33 percent which was the highest number. Solar jumped to 29 percent and hydro finished at 21 percent.",
        wordCount: 95,
      },
      {
        attemptId: elenaAttempt.id,
        questionId: wQs[1].id,
        skill: "WRITING",
        responseText:
          "Some people think university should only train students for jobs, whereas others believe critical thinking is more important. In my view, both goals matter and universities should mix them.\n\nFirst, students pay high tuition fees and want a stable salary after graduation. Practical courses such as nursing, engineering, or accounting teach exact skills that employers ask for immediately. Without practical training, graduates may struggle to find work.\n\nSecond, jobs change quickly because of technology. If a student only learns one narrow software tool, they might lose relevance five years later. Learning to analyze arguments, write clearly, and understand different cultures helps workers adapt to new industries.\n\nIn conclusion, combining theoretical thinking with internships gives students the strongest preparation for both careers and life.",
        wordCount: 128,
      },
    ],
  });

  await prisma.notification.createMany({
    data: [
      {
        userId: minh.id,
        type: "GRADE_PUBLISHED",
        title: "IELTS Mock Test 1 Band Report Ready",
        body: `Your Overall Band score is ${minhOverall?.toFixed(1)}. Click to inspect teacher annotations.`,
        href: `/ielts/attempts/${minhAttempt.id}/report`,
      },
      {
        userId: teacher.id,
        type: "SUBMISSION_RECEIVED",
        title: "Elena Morales submitted Writing & Mock Test 1",
        body: "2 submissions are waiting in your Grading Queue.",
        href: "/grading",
      },
      {
        userId: admin.id,
        type: "SYSTEM",
        title: "VibeLMS Demo Environment Initialized",
        body: "Seeded 4 accounts, 1 classroom, 2 exercises, and 2 IELTS tests.",
        href: "/admin",
      },
    ],
  });

  console.log("Seed complete!");
  console.log("Demo accounts:");
  console.log("  Admin:   admin@vibelms.local   / Admin123!");
  console.log("  Teacher: teacher@vibelms.local / Teacher123!");
  console.log("  Student: minh@vibelms.local    / Student123!");
  console.log("  Student: elena@vibelms.local   / Student123!");
  console.log("  Classroom Join Code: IELTS7");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
