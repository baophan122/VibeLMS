import { z } from "zod";
import {
  OPTIONAL_WORD_BANK_TYPES,
  REQUIRED_OPTION_TYPES,
} from "@/lib/ielts/question-interaction";

export const SkillSchema = z.enum([
  "READING",
  "LISTENING",
  "WRITING",
  "SPEAKING",
  "GRAMMAR",
  "VOCABULARY",
  "MIXED",
]);
export const IeltsSkillSchema = z.enum(["LISTENING", "READING", "WRITING", "SPEAKING"]);
export const IeltsModuleSchema = z.enum(["ACADEMIC", "GENERAL_TRAINING"]);
export const QuestionTypeSchema = z.enum([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "TRUE_FALSE_NOT_GIVEN",
  "YES_NO_NOT_GIVEN",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
  "FREE_WRITING",
  "SPEAKING_AUDIO",
  "FILE_UPLOAD",
]);

export const AnnotationCategorySchema = z.enum([
  "GRAMMAR",
  "LEXICAL",
  "COHERENCE",
  "TASK_ACHIEVEMENT",
  "SPELLING",
  "PRONUNCIATION",
  "PRAISE",
]);

export const LoginSchema = z.object({
  email: z.string().email("Enter a valid email address").trim().toLowerCase(),
  password: z.string().min(1, "Password is required").max(128),
});

export const SetupSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters").max(80).trim(),
  email: z.string().email("Enter a valid email address").trim().toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128),
});

export const RegisterSchema = SetupSchema.extend({
  inviteCode: z
    .string()
    .trim()
    .min(3, "Enter a teacher code or class code")
    .max(24)
    .transform((v) => v.toUpperCase()),
});

export const ClassroomCreateSchema = z.object({
  title: z.string().min(3).max(120).trim(),
  description: z.string().max(1000).trim().optional().default(""),
  levelLabel: z.string().max(60).trim().optional().default("General English"),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default("#1D4E89"),
  isIeltsClass: z.boolean().optional().default(false),
});

const CHOICE_OPTION_QUESTION_TYPES = REQUIRED_OPTION_TYPES;

export { OPTIONAL_WORD_BANK_TYPES, REQUIRED_OPTION_TYPES };

export const QuestionOptionSchema = z.object({
  key: z.string().trim().min(1).max(20),
  label: z.string().trim().min(1).max(500),
});

export const QuestionInputSchema = z
  .object({
    id: z.string().optional(),
    questionNumber: z.number().int().positive().max(200).nullable().optional(),
    type: QuestionTypeSchema,
    prompt: z.string().min(1).max(4000),
    options: z.array(QuestionOptionSchema).max(30).optional().default([]),
    acceptedAnswers: z.array(z.string().max(500)).max(50).optional().default([]),
    maxWords: z.number().int().positive().max(10).nullable().optional(),
    points: z.number().min(0).max(100).optional().default(1),
    explanation: z.string().max(2000).nullable().optional(),
  })
  .superRefine((q, ctx) => {
    const isRequiredOptions = CHOICE_OPTION_QUESTION_TYPES.has(q.type);
    const isOptionalBankWithOptions =
      OPTIONAL_WORD_BANK_TYPES.has(q.type) && q.options.length > 0;

    if (isRequiredOptions || isOptionalBankWithOptions) {
      if (q.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["options"],
          message: isRequiredOptions
            ? "Choice and matching questions require at least 2 answer options."
            : "Word and label banks require at least 2 options.",
        });
        return;
      }
      const seenKeys = new Set<string>();
      for (const opt of q.options) {
        const normKey = opt.key.toLowerCase();
        if (seenKeys.has(normKey)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["options"],
            message: `Duplicate option key "${opt.key}".`,
          });
          break;
        }
        seenKeys.add(normKey);
      }
    }
  });

export const QuestionGroupInputSchema = z.object({
  id: z.string().optional(),
  title: z.string().max(200).optional().default(""),
  instructions: z.string().max(2000).optional().default(""),
  passageText: z.string().max(30000).nullable().optional(),
  mediaFileId: z.string().nullable().optional(),
  audioFileId: z.string().nullable().optional(),
  promptMeta: z
    .record(z.string(), z.unknown())
    .refine((val) => JSON.stringify(val).length <= 32_000, {
      message: "Prompt metadata payload is too large",
    })
    .nullable()
    .optional(),
  questions: z.array(QuestionInputSchema).min(1).max(100),
});

export const ExerciseInputSchema = z.object({
  title: z.string().min(3).max(160).trim(),
  description: z.string().max(1000).optional().default(""),
  skill: SkillSchema.optional().default("GRAMMAR"),
  kind: z.enum(["ASSIGNMENT", "EXAM"]).optional().default("ASSIGNMENT"),
  level: z.string().max(60).optional().default("Intermediate (B1–B2)"),
  instructions: z.string().max(4000).optional().default(""),
  status: z.enum(["DRAFT", "PUBLISHED"]).optional().default("PUBLISHED"),
  audienceScope: z
    .enum([
      "CLASSROOM",
      "DIRECT_STUDENT",
      "ALL",
      "IELTS_STUDENTS",
      "COMMUNICATION_STUDENTS",
      "PRIVATE",
    ])
    .optional()
    .default("ALL"),
  audienceClassroomId: z.string().nullable().optional(),
  audienceStudentId: z.string().nullable().optional(),
  isGraded: z.boolean().optional().default(true),
  isWorksheet: z.boolean().optional().default(false),
  worksheetFileId: z.string().nullable().optional(),
  groups: z.array(QuestionGroupInputSchema).min(1).max(40),
}).superRefine((ex, ctx) => {
  if (ex.isGraded) {
    for (let gi = 0; gi < ex.groups.length; gi++) {
      const qs = ex.groups[gi].questions;
      for (let qi = 0; qi < qs.length; qi++) {
        if (qs[qi].points <= 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["groups", gi, "questions", qi, "points"],
            message: "Points must be greater than 0 for graded exercises.",
          });
        }
      }
    }
  }
});

const OptionalDateStringSchema = z
  .string()
  .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "Invalid date value")
  .nullable()
  .optional();

export const AssignExerciseSchema = z
  .object({
    targetScope: z
      .enum([
        "CLASSROOM",
        "DIRECT_STUDENT",
        "ALL",
        "IELTS_STUDENTS",
        "COMMUNICATION_STUDENTS",
      ])
      .optional()
      .default("CLASSROOM"),
    classroomId: z.string().min(1).nullable().optional(),
    targetStudentId: z.string().min(1).nullable().optional(),
    title: z.string().min(2).max(160).trim().optional(),
    instructions: z.string().max(2000).optional().default(""),
    openAt: OptionalDateStringSchema,
    dueAt: OptionalDateStringSchema,
    timeLimitMin: z.number().int().positive().max(300).nullable().optional(),
    maxAttempts: z.number().int().positive().max(20).optional().default(1),
    allowLate: z.boolean().optional().default(true),
    showAnswerKey: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.targetScope === "CLASSROOM" && !data.classroomId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["classroomId"],
        message: "Select a classroom to assign this exercise.",
      });
    }
    if (data.targetScope === "DIRECT_STUDENT" && !data.targetStudentId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetStudentId"],
        message: "Select a student to assign this exercise.",
      });
    }
    if (data.openAt && data.dueAt) {
      const openMs = Date.parse(
        /^\d{4}-\d{2}-\d{2}$/.test(data.openAt) ? `${data.openAt}T00:00:00.000Z` : data.openAt,
      );
      const dueMs = Date.parse(
        /^\d{4}-\d{2}-\d{2}$/.test(data.dueAt) ? `${data.dueAt}T23:59:59.999Z` : data.dueAt,
      );
      if (!Number.isNaN(openMs) && !Number.isNaN(dueMs) && openMs > dueMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dueAt"],
          message: "Due date must be on or after the open date.",
        });
      }
    }
  });

export const WritingCriteriaSchema = z.object({
  taskAchievement: z.number().int().min(0).max(9),
  coherenceCohesion: z.number().int().min(0).max(9),
  lexicalResource: z.number().int().min(0).max(9),
  grammaticalRange: z.number().int().min(0).max(9),
});

export const SpeakingCriteriaSchema = z.object({
  fluencyCoherence: z.number().int().min(0).max(9),
  lexicalResource: z.number().int().min(0).max(9),
  grammaticalRange: z.number().int().min(0).max(9),
  pronunciation: z.number().int().min(0).max(9),
});

export const AnnotationInputSchema = z.object({
  id: z.string().optional(),
  targetKey: z.string().min(1).max(120),
  startOffset: z.number().int().min(0).nullable().optional(),
  endOffset: z.number().int().min(0).nullable().optional(),
  quoteText: z.string().max(2000).nullable().optional(),
  audioTimeSec: z.number().min(0).max(7200).nullable().optional(),
  category: AnnotationCategorySchema,
  severity: z.enum(["INFO", "MINOR", "MAJOR"]).optional().default("MINOR"),
  comment: z.string().min(1).max(2000),
  suggestion: z.string().max(1000).nullable().optional(),
  replyAudioFileId: z.string().nullable().optional(),
});

export const IeltsTestInputSchema = z
  .object({
    title: z.string().min(3).max(160).trim(),
    description: z.string().max(1000).optional().default(""),
    module: IeltsModuleSchema,
    status: z.enum(["DRAFT", "PUBLISHED"]).optional().default("DRAFT"),
    audienceScope: z
      .enum([
        "CLASSROOM",
        "DIRECT_STUDENT",
        "ALL",
        "IELTS_STUDENTS",
        "COMMUNICATION_STUDENTS",
        "PRIVATE",
      ])
      .optional()
      .default("ALL"),
    audienceClassroomId: z.string().nullable().optional(),
    audienceStudentId: z.string().nullable().optional(),
    sections: z
      .array(
        z.object({
          id: z.string().optional(),
          skill: IeltsSkillSchema,
          durationSec: z.number().int().min(60).max(10800),
          audioMode: z.enum(["SINGLE", "PER_SECTION"]).optional().default("SINGLE"),
          audioFileId: z.string().nullable().optional(),
          instructions: z.string().max(3000).optional().default(""),
          transcript: z.string().max(120_000).nullable().optional(),
          groups: z.array(QuestionGroupInputSchema).min(1).max(40),
        }),
      )
      .min(1)
      .max(4),
  })
  .superRefine((test, ctx) => {
    const seenSkills = new Set<string>();
    for (let si = 0; si < test.sections.length; si++) {
      const sec = test.sections[si];
      if (seenSkills.has(sec.skill)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["sections", si, "skill"],
          message: "Duplicate IELTS skill section in request.",
        });
      }
      seenSkills.add(sec.skill);

      for (let gi = 0; gi < sec.groups.length; gi++) {
        const grp = sec.groups[gi];
        for (let qi = 0; qi < grp.questions.length; qi++) {
          const q = grp.questions[qi];
          if (q.points <= 0) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["sections", si, "groups", gi, "questions", qi, "points"],
              message: "Points must be greater than 0 for IELTS questions.",
            });
          }
          if (
            (sec.skill === "LISTENING" || sec.skill === "READING") &&
            q.type === "FILE_UPLOAD"
          ) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["sections", si, "groups", gi, "questions", qi, "type"],
              message: "File upload questions are not supported in Listening or Reading sections.",
            });
          }
        }
      }
    }
  });

export const AssignIeltsSchema = z
  .object({
    classroomId: z.string().min(1),
    title: z.string().min(2).max(160).trim().optional(),
    openAt: OptionalDateStringSchema,
    dueAt: OptionalDateStringSchema,
    allowExam: z.boolean().optional().default(true),
    allowPractice: z.boolean().optional().default(true),
    showAnswerKey: z.boolean().optional().default(true),
    lockSections: z.boolean().optional().default(false),
    maxAttempts: z.number().int().positive().max(20).optional().default(2),
    assignedGroupIds: z.array(z.string().min(1).max(128)).max(100).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.allowExam && !data.allowPractice) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["allowExam"],
        message: "Enable at least one mode (Exam or Practice).",
      });
    }
    if (data.openAt && data.dueAt) {
      const openMs = Date.parse(
        /^\d{4}-\d{2}-\d{2}$/.test(data.openAt) ? `${data.openAt}T00:00:00.000Z` : data.openAt,
      );
      const dueMs = Date.parse(
        /^\d{4}-\d{2}-\d{2}$/.test(data.dueAt) ? `${data.dueAt}T23:59:59.999Z` : data.dueAt,
      );
      if (!Number.isNaN(openMs) && !Number.isNaN(dueMs) && openMs > dueMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["dueAt"],
          message: "Due date must be on or after the open date.",
        });
      }
    }
  });
