import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";

vi.mock("server-only", () => ({}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vibelms-asr-access-"));
const tmpDbPath = path.join(tmpDir, "test.db");
const tmpDbUrl = `file:${tmpDbPath.replace(/\\/g, "/")}`;

function applyAllMigrations(dbFile: string) {
  const sqlite = new Database(dbFile);
  sqlite.pragma("foreign_keys = ON");
  const migrationsRoot = path.resolve(process.cwd(), "prisma", "migrations");
  const dirs = fs
    .readdirSync(migrationsRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const dir of dirs) {
    const sqlPath = path.join(migrationsRoot, dir, "migration.sql");
    if (fs.existsSync(sqlPath)) {
      sqlite.exec(fs.readFileSync(sqlPath, "utf8"));
    }
  }
  sqlite.close();
}

describe("Isolated SQLite: src/lib/asr/access.ts transcript access & exam-mode guards", () => {
  let testPrisma: PrismaClient;
  let isTranscribableMediaAsset: typeof import("@/lib/asr/access").isTranscribableMediaAsset;
  let isBlockedByActiveIeltsExam: typeof import("@/lib/asr/access").isBlockedByActiveIeltsExam;
  let canUserManageFileTranscript: typeof import("@/lib/asr/access").canUserManageFileTranscript;

  let seq = 0;
  const nextKey = (prefix: string) => `${prefix}-${++seq}`;

  async function createUser(
    role: "ADMIN" | "TEACHER" | "STUDENT",
    assignedTeacherId?: string | null,
  ) {
    const key = nextKey(role.toLowerCase());
    return testPrisma.user.create({
      data: {
        email: `${key}@asr.local`,
        name: `User ${key}`,
        passwordHash: "hash",
        role,
        assignedTeacherId: assignedTeacherId ?? null,
      },
    });
  }

  async function createAsset(
    uploaderId: string,
    category: "AUDIO" | "VIDEO" | "SPEAKING_RECORDING" | "DOCUMENT" = "AUDIO",
    mimeType = "audio/mpeg",
  ) {
    const key = nextKey("file");
    return testPrisma.fileAsset.create({
      data: {
        uploaderId,
        category,
        originalName: `${key}.mp3`,
        storageKey: `audio/${key}.mp3`,
        mimeType,
        sizeBytes: 2048,
      },
    });
  }

  beforeAll(async () => {
    applyAllMigrations(tmpDbPath);
    process.env.DATABASE_URL = tmpDbUrl;

    const adapter = new PrismaBetterSqlite3({ url: tmpDbUrl });
    testPrisma = new PrismaClient({ adapter });

    const g = globalThis as unknown as { prisma?: PrismaClient };
    g.prisma = testPrisma;

    const { ensureSqlitePragmas } = await import("@/lib/db");
    await ensureSqlitePragmas(testPrisma);

    ({
      isTranscribableMediaAsset,
      isBlockedByActiveIeltsExam,
      canUserManageFileTranscript,
    } = await import("@/lib/asr/access"));
  });

  afterAll(async () => {
    await testPrisma?.$disconnect();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  describe("isTranscribableMediaAsset", () => {
    it("identifies audio, video, and speaking recording assets while rejecting documents/images", () => {
      expect(isTranscribableMediaAsset({ category: "AUDIO", mimeType: "application/octet-stream" })).toBe(true);
      expect(isTranscribableMediaAsset({ category: "VIDEO", mimeType: "application/octet-stream" })).toBe(true);
      expect(isTranscribableMediaAsset({ category: "SPEAKING_RECORDING", mimeType: "audio/webm" })).toBe(true);
      expect(isTranscribableMediaAsset({ category: "DOCUMENT", mimeType: "audio/wav" })).toBe(true);
      expect(isTranscribableMediaAsset({ category: "DOCUMENT", mimeType: "VIDEO/MP4" })).toBe(true);
      expect(isTranscribableMediaAsset({ category: "DOCUMENT", mimeType: "application/pdf" })).toBe(false);
      expect(isTranscribableMediaAsset({ category: "IMAGE", mimeType: "image/png" })).toBe(false);
    });
  });

  describe("isBlockedByActiveIeltsExam", () => {
    it("blocks Listening audio during an active EXAM attempt, allows during PRACTICE, allows after submission, and ignores unrelated files", async () => {
      const teacher = await createUser("TEACHER");
      const student = await createUser("STUDENT");
      const otherStudent = await createUser("STUDENT");

      const sectionAudio = await createAsset(teacher.id, "AUDIO");
      const groupAudio = await createAsset(teacher.id, "AUDIO");
      const unrelatedAudio = await createAsset(teacher.id, "AUDIO");

      const test = await testPrisma.ieltsTest.create({
        data: {
          authorId: teacher.id,
          title: "Listening Exam Block Test",
          status: "PUBLISHED",
          sections: {
            create: {
              skill: "LISTENING",
              orderIndex: 0,
              durationSec: 1800,
              audioFileId: sectionAudio.id,
              groups: {
                create: {
                  orderIndex: 0,
                  title: "Part 1",
                  audioFileId: groupAudio.id,
                },
              },
            },
          },
        },
      });

      // Before any attempt: student is not blocked
      expect(
        await isBlockedByActiveIeltsExam({ id: student.id, role: "STUDENT" }, sectionAudio.id),
      ).toBe(false);

      // Active EXAM attempt blocks section audio and group audio for this student only
      const examAttempt = await testPrisma.ieltsAttempt.create({
        data: {
          testId: test.id,
          studentId: student.id,
          mode: "EXAM",
          status: "IN_PROGRESS",
        },
      });

      expect(
        await isBlockedByActiveIeltsExam({ id: student.id, role: "STUDENT" }, sectionAudio.id),
      ).toBe(true);
      expect(
        await isBlockedByActiveIeltsExam({ id: student.id, role: "STUDENT" }, groupAudio.id),
      ).toBe(true);
      // Unrelated file is never blocked
      expect(
        await isBlockedByActiveIeltsExam({ id: student.id, role: "STUDENT" }, unrelatedAudio.id),
      ).toBe(false);
      // Another student without an active exam attempt is not blocked
      expect(
        await isBlockedByActiveIeltsExam({ id: otherStudent.id, role: "STUDENT" }, sectionAudio.id),
      ).toBe(false);
      // Staff are never blocked
      expect(
        await isBlockedByActiveIeltsExam({ id: teacher.id, role: "TEACHER" }, sectionAudio.id),
      ).toBe(false);
      expect(
        await isBlockedByActiveIeltsExam({ id: teacher.id, role: "ADMIN" }, sectionAudio.id),
      ).toBe(false);

      // Once submitted (or auto-submitted after expiry), transcript access is allowed again
      await testPrisma.ieltsAttempt.update({
        where: { id: examAttempt.id },
        data: { status: "SUBMITTED", submittedAt: new Date() },
      });
      expect(
        await isBlockedByActiveIeltsExam({ id: student.id, role: "STUDENT" }, sectionAudio.id),
      ).toBe(false);
      expect(
        await isBlockedByActiveIeltsExam({ id: student.id, role: "STUDENT" }, groupAudio.id),
      ).toBe(false);

      // Active PRACTICE attempt allows transcript access
      await testPrisma.ieltsAttempt.create({
        data: {
          testId: test.id,
          studentId: student.id,
          attemptNumber: 2,
          mode: "PRACTICE",
          status: "IN_PROGRESS",
        },
      });
      expect(
        await isBlockedByActiveIeltsExam({ id: student.id, role: "STUDENT" }, sectionAudio.id),
      ).toBe(false);
    });

    it("blocks enrolled students when an IELTS assignment is embargoed (openAt > now) or exam-only before completion", async () => {
      const teacher = await createUser("TEACHER");
      const enrolledStudent = await createUser("STUDENT");
      const outsider = await createUser("STUDENT");

      const cls = await testPrisma.classroom.create({
        data: {
          teacherId: teacher.id,
          title: "IELTS Listening Embargo",
          joinCode: `EMB-${++seq}`,
          isIeltsClass: true,
        },
      });
      await testPrisma.classroomMember.create({
        data: { classroomId: cls.id, studentId: enrolledStudent.id },
      });

      const audio = await createAsset(teacher.id, "AUDIO");
      const test = await testPrisma.ieltsTest.create({
        data: {
          authorId: teacher.id,
          title: "Embargoed Listening Mock",
          status: "PUBLISHED",
          sections: {
            create: {
              skill: "LISTENING",
              orderIndex: 0,
              durationSec: 1800,
              audioFileId: audio.id,
            },
          },
        },
      });

      // Future openAt embargo blocks enrolled student
      const assign = await testPrisma.ieltsAssignment.create({
        data: {
          classroomId: cls.id,
          testId: test.id,
          title: "Upcoming Mock",
          openAt: new Date(Date.now() + 60 * 60 * 1000),
          allowPractice: true,
        },
      });
      expect(
        await isBlockedByActiveIeltsExam({ id: enrolledStudent.id, role: "STUDENT" }, audio.id),
      ).toBe(true);
      expect(
        await isBlockedByActiveIeltsExam({ id: outsider.id, role: "STUDENT" }, audio.id),
      ).toBe(false);

      // Opened assignment with allowPractice=false still blocks until student completes an attempt
      await testPrisma.ieltsAssignment.update({
        where: { id: assign.id },
        data: {
          openAt: new Date(Date.now() - 60 * 1000),
          allowPractice: false,
        },
      });
      expect(
        await isBlockedByActiveIeltsExam({ id: enrolledStudent.id, role: "STUDENT" }, audio.id),
      ).toBe(true);

      // Once the student submits their attempt for that assignment, access is unblocked
      await testPrisma.ieltsAttempt.create({
        data: {
          testId: test.id,
          assignmentId: assign.id,
          studentId: enrolledStudent.id,
          mode: "EXAM",
          status: "SUBMITTED",
          submittedAt: new Date(),
        },
      });
      expect(
        await isBlockedByActiveIeltsExam({ id: enrolledStudent.id, role: "STUDENT" }, audio.id),
      ).toBe(false);
    });
  });

  describe("canUserManageFileTranscript", () => {
    it("allows ADMIN and asset uploader teachers, while always denying STUDENT write access", async () => {
      const admin = await createUser("ADMIN");
      const uploaderTeacher = await createUser("TEACHER");
      const otherTeacher = await createUser("TEACHER");
      const student = await createUser("STUDENT");

      const teacherAsset = await createAsset(uploaderTeacher.id, "AUDIO");
      const studentRecording = await createAsset(student.id, "SPEAKING_RECORDING", "audio/webm");

      expect(
        await canUserManageFileTranscript({ id: admin.id, role: "ADMIN" }, teacherAsset),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: uploaderTeacher.id, role: "TEACHER" }, teacherAsset),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: otherTeacher.id, role: "TEACHER" }, teacherAsset),
      ).toBe(false);
      // Student cannot manage transcripts even for their own uploaded recording
      expect(
        await canUserManageFileTranscript({ id: student.id, role: "STUDENT" }, studentRecording),
      ).toBe(false);
    });

    it("authorizes material classroom teacher and IELTS/Exercise authors while denying non-owner teachers", async () => {
      const admin = await createUser("ADMIN");
      const ownerTeacher = await createUser("TEACHER");
      const otherTeacher = await createUser("TEACHER");

      // Material uploaded by admin inside ownerTeacher's classroom
      const cls = await testPrisma.classroom.create({
        data: {
          teacherId: ownerTeacher.id,
          title: "Material Class",
          joinCode: `MAT-${++seq}`,
        },
      });
      const matAudio = await createAsset(admin.id, "AUDIO");
      await testPrisma.learningMaterial.create({
        data: {
          title: "Listening Track",
          kind: "AUDIO",
          visibility: "CLASSROOM",
          classroomId: cls.id,
          uploaderId: admin.id,
          fileAssetId: matAudio.id,
        },
      });

      expect(
        await canUserManageFileTranscript({ id: ownerTeacher.id, role: "TEACHER" }, matAudio),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: otherTeacher.id, role: "TEACHER" }, matAudio),
      ).toBe(false);

      // IELTS test owned by ownerTeacher (asset uploaded by admin)
      const ieltsAudio = await createAsset(admin.id, "AUDIO");
      await testPrisma.ieltsTest.create({
        data: {
          authorId: ownerTeacher.id,
          title: "Owner IELTS Test",
          status: "PUBLISHED",
          sections: {
            create: {
              skill: "LISTENING",
              orderIndex: 0,
              durationSec: 1800,
              audioFileId: ieltsAudio.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: ownerTeacher.id, role: "TEACHER" }, ieltsAudio),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: otherTeacher.id, role: "TEACHER" }, ieltsAudio),
      ).toBe(false);

      // Exercise owned by ownerTeacher (group audio uploaded by admin)
      const exAudio = await createAsset(admin.id, "AUDIO");
      await testPrisma.exercise.create({
        data: {
          authorId: ownerTeacher.id,
          title: "Owner Listening Drill",
          status: "PUBLISHED",
          groups: {
            create: {
              orderIndex: 0,
              title: "Part 1",
              audioFileId: exAudio.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: ownerTeacher.id, role: "TEACHER" }, exAudio),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: otherTeacher.id, role: "TEACHER" }, exAudio),
      ).toBe(false);
    });

    it("blocks cross-teacher RBAC escalation when another teacher attaches a shared LearningMaterial or shared non-material asset to their own Exercise or IELTS test (#2)", async () => {
      const admin = await createUser("ADMIN");
      const teacherA = await createUser("TEACHER");
      const teacherB = await createUser("TEACHER");

      // 1. ALL-visibility LearningMaterial uploaded by Teacher A; Teacher B attaches it to a draft Exercise & IELTS test
      const sharedMatAsset = await createAsset(teacherA.id, "AUDIO");
      await testPrisma.learningMaterial.create({
        data: {
          title: "Global Listening Library Track",
          kind: "AUDIO",
          visibility: "ALL",
          uploaderId: teacherA.id,
          fileAssetId: sharedMatAsset.id,
        },
      });
      await testPrisma.exercise.create({
        data: {
          authorId: teacherB.id,
          title: "Teacher B Draft Exercise Attaching Teacher A Material",
          status: "DRAFT",
          worksheetFileId: sharedMatAsset.id,
          groups: {
            create: {
              orderIndex: 0,
              title: "Group 1",
              audioFileId: sharedMatAsset.id,
            },
          },
        },
      });
      await testPrisma.ieltsTest.create({
        data: {
          authorId: teacherB.id,
          title: "Teacher B Draft IELTS Attaching Teacher A Material",
          status: "DRAFT",
          sections: {
            create: {
              skill: "LISTENING",
              orderIndex: 0,
              durationSec: 1800,
              audioFileId: sharedMatAsset.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: teacherB.id, role: "TEACHER" }, sharedMatAsset),
      ).toBe(false);
      expect(
        await canUserManageFileTranscript({ id: teacherA.id, role: "TEACHER" }, sharedMatAsset),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: admin.id, role: "ADMIN" }, sharedMatAsset),
      ).toBe(true);

      // 2. Admin-uploaded ALL-visibility LearningMaterial attached by Teacher B to a draft Exercise
      const adminMatAsset = await createAsset(admin.id, "AUDIO");
      await testPrisma.learningMaterial.create({
        data: {
          title: "Admin Shared Material",
          kind: "AUDIO",
          visibility: "ALL",
          uploaderId: admin.id,
          fileAssetId: adminMatAsset.id,
        },
      });
      await testPrisma.exercise.create({
        data: {
          authorId: teacherB.id,
          title: "Teacher B Exercise Attaching Admin Material",
          status: "DRAFT",
          groups: {
            create: {
              orderIndex: 0,
              title: "Part 1",
              mediaFileId: adminMatAsset.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: teacherB.id, role: "TEACHER" }, adminMatAsset),
      ).toBe(false);
      expect(
        await canUserManageFileTranscript({ id: admin.id, role: "ADMIN" }, adminMatAsset),
      ).toBe(true);

      // 3. Shared non-material FileAsset uploaded by Admin and referenced by BOTH Teacher A and Teacher B exercises/tests
      const sharedNonMatAsset = await createAsset(admin.id, "AUDIO");
      await testPrisma.exercise.create({
        data: {
          authorId: teacherA.id,
          title: "Teacher A Exercise",
          status: "PUBLISHED",
          groups: {
            create: {
              orderIndex: 0,
              title: "Part 1",
              audioFileId: sharedNonMatAsset.id,
            },
          },
        },
      });
      await testPrisma.exercise.create({
        data: {
          authorId: teacherB.id,
          title: "Teacher B Exercise Sharing File",
          status: "DRAFT",
          groups: {
            create: {
              orderIndex: 0,
              title: "Part 1",
              audioFileId: sharedNonMatAsset.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: teacherB.id, role: "TEACHER" }, sharedNonMatAsset),
      ).toBe(false);
      expect(
        await canUserManageFileTranscript({ id: teacherA.id, role: "TEACHER" }, sharedNonMatAsset),
      ).toBe(false);
      expect(
        await canUserManageFileTranscript({ id: admin.id, role: "ADMIN" }, sharedNonMatAsset),
      ).toBe(true);

      // 4. Non-material FileAsset uploaded by Teacher A (sole uploader) and referenced in Teacher B's draft exercise
      const teacherAUpload = await createAsset(teacherA.id, "AUDIO");
      await testPrisma.ieltsTest.create({
        data: {
          authorId: teacherA.id,
          title: "Teacher A Test",
          status: "PUBLISHED",
          sections: {
            create: {
              skill: "LISTENING",
              orderIndex: 0,
              durationSec: 1800,
              audioFileId: teacherAUpload.id,
            },
          },
        },
      });
      await testPrisma.exercise.create({
        data: {
          authorId: teacherB.id,
          title: "Teacher B Attaching Teacher A Audio",
          status: "DRAFT",
          groups: {
            create: {
              orderIndex: 0,
              title: "Part 1",
              audioFileId: teacherAUpload.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: teacherA.id, role: "TEACHER" }, teacherAUpload),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: teacherB.id, role: "TEACHER" }, teacherAUpload),
      ).toBe(false);
    });

    it("authorizes the grading teacher for student SPEAKING_RECORDING responses (IELTS & Exercise) while denying non-grading teachers and students", async () => {
      const testAuthor = await createUser("TEACHER");
      const gradingTeacher = await createUser("TEACHER");
      const outsiderTeacher = await createUser("TEACHER");
      const student = await createUser("STUDENT", gradingTeacher.id);

      const cls = await testPrisma.classroom.create({
        data: {
          teacherId: gradingTeacher.id,
          title: "Speaking Cohort",
          joinCode: `SPK-${++seq}`,
          isIeltsClass: true,
        },
      });
      await testPrisma.classroomMember.create({
        data: { classroomId: cls.id, studentId: student.id },
      });

      // IELTS Speaking response on gradingTeacher's classroom assignment of testAuthor's shared test
      const ieltsTest = await testPrisma.ieltsTest.create({
        data: {
          authorId: testAuthor.id,
          title: "Shared Speaking Test",
          status: "PUBLISHED",
          sections: {
            create: {
              skill: "SPEAKING",
              orderIndex: 0,
              durationSec: 900,
              groups: {
                create: {
                  orderIndex: 0,
                  title: "Part 2",
                  questions: {
                    create: {
                      orderIndex: 0,
                      type: "SPEAKING_AUDIO",
                      prompt: "Describe a memorable trip.",
                    },
                  },
                },
              },
            },
          },
        },
        include: { sections: { include: { groups: { include: { questions: true } } } } },
      });
      const ieltsQuestionId = ieltsTest.sections[0].groups[0].questions[0].id;
      const ieltsAssign = await testPrisma.ieltsAssignment.create({
        data: {
          classroomId: cls.id,
          testId: ieltsTest.id,
          title: "Speaking Assignment",
        },
      });
      const ieltsSpeakingFile = await createAsset(student.id, "SPEAKING_RECORDING", "audio/webm");
      await testPrisma.ieltsAttempt.create({
        data: {
          testId: ieltsTest.id,
          assignmentId: ieltsAssign.id,
          studentId: student.id,
          status: "SUBMITTED",
          responses: {
            create: {
              questionId: ieltsQuestionId,
              skill: "SPEAKING",
              fileAssetId: ieltsSpeakingFile.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: gradingTeacher.id, role: "TEACHER" }, ieltsSpeakingFile),
      ).toBe(true);
      // testAuthor did NOT assign/teach this attempt, so testAuthor cannot manage the student's speaking transcript
      expect(
        await canUserManageFileTranscript({ id: testAuthor.id, role: "TEACHER" }, ieltsSpeakingFile),
      ).toBe(false);
      expect(
        await canUserManageFileTranscript({ id: outsiderTeacher.id, role: "TEACHER" }, ieltsSpeakingFile),
      ).toBe(false);
      expect(
        await canUserManageFileTranscript({ id: student.id, role: "STUDENT" }, ieltsSpeakingFile),
      ).toBe(false);

      // Exercise speaking answer on gradingTeacher's assignment
      const exercise = await testPrisma.exercise.create({
        data: {
          authorId: testAuthor.id,
          title: "Speaking Homework",
          status: "PUBLISHED",
          groups: {
            create: {
              orderIndex: 0,
              title: "Prompt",
              questions: {
                create: {
                  orderIndex: 0,
                  type: "SPEAKING_AUDIO",
                  prompt: "Introduce yourself.",
                },
              },
            },
          },
        },
        include: { groups: { include: { questions: true } } },
      });
      const exQuestionId = exercise.groups[0].questions[0].id;
      const exAssign = await testPrisma.assignment.create({
        data: {
          classroomId: cls.id,
          assignedById: gradingTeacher.id,
          exerciseId: exercise.id,
          title: "Speaking HW 1",
        },
      });
      const exSpeakingFile = await createAsset(student.id, "SPEAKING_RECORDING", "audio/webm");
      await testPrisma.exerciseSubmission.create({
        data: {
          assignmentId: exAssign.id,
          studentId: student.id,
          status: "SUBMITTED",
          answers: {
            create: {
              questionId: exQuestionId,
              fileAssetId: exSpeakingFile.id,
            },
          },
        },
      });

      expect(
        await canUserManageFileTranscript({ id: gradingTeacher.id, role: "TEACHER" }, exSpeakingFile),
      ).toBe(true);
      expect(
        await canUserManageFileTranscript({ id: outsiderTeacher.id, role: "TEACHER" }, exSpeakingFile),
      ).toBe(false);
      expect(
        await canUserManageFileTranscript({ id: student.id, role: "STUDENT" }, exSpeakingFile),
      ).toBe(false);
    });
  });
});
