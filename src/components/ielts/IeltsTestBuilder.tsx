"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, SelectField, TextAreaField, TextField } from "@aws-amplify/ui-react";
import { Save, Upload, Plus, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { useLocale } from "@/components/providers/LocaleProvider";

export interface IeltsBuilderQuestion {
  id?: string;
  questionNumber: number;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  acceptedAnswersText: string;
  maxWords: string;
  points: string;
  explanation: string;
}

export interface IeltsBuilderGroup {
  id?: string;
  title: string;
  instructions: string;
  passageText: string;
  mediaFileId: string | null;
  mediaFileName: string | null;
  promptMeta: Record<string, unknown> | null;
  questions: IeltsBuilderQuestion[];
}

export interface IeltsBuilderSection {
  id?: string;
  skill: "LISTENING" | "READING" | "WRITING" | "SPEAKING";
  durationMin: number;
  audioFileId: string | null;
  audioName: string | null;
  instructions: string;
  transcript?: string;
  groups: IeltsBuilderGroup[];
}

const Q_TYPES = [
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
];

const EDITABLE_OPTION_TYPES = new Set([
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "MATCHING_HEADINGS",
  "MATCHING_INFO",
]);

const TEXT_COMPLETION_TYPES = new Set([
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
]);

function defaultSections(): IeltsBuilderSection[] {
  return [
    {
      skill: "LISTENING",
      durationMin: 30,
      audioFileId: null,
      audioName: null,
      instructions: "",
      groups: [
        {
          title: "Part 1",
          instructions: "Write NO MORE THAN TWO WORDS.",
          passageText: "",
          mediaFileId: null,
          mediaFileName: null,
          promptMeta: null,
          questions: [
            {
              questionNumber: 1,
              type: "SHORT_ANSWER",
              prompt: "What time does the library open on Saturdays?",
              options: [],
              acceptedAnswersText: "9:00|9 am",
              maxWords: "2",
              points: "1",
              explanation: "",
            },
          ],
        },
      ],
    },
    {
      skill: "READING",
      durationMin: 60,
      audioFileId: null,
      audioName: null,
      instructions: "",
      groups: [
        {
          title: "Passage 1",
          instructions: "Read the passage and answer the questions.",
          passageText: "Paste your reading passage text here...",
          mediaFileId: null,
          mediaFileName: null,
          promptMeta: null,
          questions: [
            {
              questionNumber: 1,
              type: "TRUE_FALSE_NOT_GIVEN",
              prompt: "According to the passage, cities are planting more shade trees.",
              options: [
                { key: "TRUE", label: "TRUE" },
                { key: "FALSE", label: "FALSE" },
                { key: "NOT GIVEN", label: "NOT GIVEN" },
              ],
              acceptedAnswersText: "TRUE",
              maxWords: "",
              points: "1",
              explanation: "",
            },
          ],
        },
      ],
    },
    {
      skill: "WRITING",
      durationMin: 60,
      audioFileId: null,
      audioName: null,
      instructions: "",
      groups: [
        {
          title: "Writing Task 1",
          instructions: "Write at least 150 words.",
          passageText: "Summarise the information in the chart below.",
          mediaFileId: null,
          mediaFileName: null,
          promptMeta: { minWords: 150, recommendedMinutes: 20 },
          questions: [
            {
              questionNumber: 1,
              type: "FREE_WRITING",
              prompt: "Write your Task 1 report.",
              options: [],
              acceptedAnswersText: "",
              maxWords: "",
              points: "9",
              explanation: "",
            },
          ],
        },
      ],
    },
    {
      skill: "SPEAKING",
      durationMin: 14,
      audioFileId: null,
      audioName: null,
      instructions: "",
      groups: [
        {
          title: "Speaking Part 2 — Cue Card",
          instructions: "1 minute prep, 2 minutes talk.",
          passageText: "Describe a memorable book you read recently.",
          mediaFileId: null,
          mediaFileName: null,
          promptMeta: { part: 2, prepSec: 60, talkSec: 120 },
          questions: [
            {
              questionNumber: 1,
              type: "SPEAKING_AUDIO",
              prompt: "Record your 2-minute Part 2 response.",
              options: [],
              acceptedAnswersText: "",
              maxWords: "",
              points: "9",
              explanation: "",
            },
          ],
        },
      ],
    },
  ];
}

export function IeltsTestBuilder({
  mode = "create",
  testId,
  initialData,
}: {
  mode?: "create" | "edit";
  testId?: string;
  initialData?: {
    title: string;
    description: string;
    module: "ACADEMIC" | "GENERAL_TRAINING";
    sections: IeltsBuilderSection[];
  };
}) {
  const router = useRouter();
  const { t } = useLocale();
  const skillLabels: Record<IeltsBuilderSection["skill"], string> = {
    LISTENING: t.ielts.skillListening,
    READING: t.ielts.skillReading,
    WRITING: t.ielts.skillWriting,
    SPEAKING: t.ielts.skillSpeaking,
  };
  const qTypeLabels: Record<string, string> = {
    SINGLE_CHOICE: t.ielts.qTypeSingleChoice,
    MULTIPLE_CHOICE: t.ielts.qTypeMultipleChoice,
    TRUE_FALSE_NOT_GIVEN: t.ielts.qTypeTfng,
    YES_NO_NOT_GIVEN: t.ielts.qTypeYnng,
    MATCHING_HEADINGS: t.ielts.qTypeMatchingHeadings,
    MATCHING_INFO: t.ielts.qTypeMatchingInfo,
    FILL_BLANK: t.ielts.qTypeFillBlank,
    SHORT_ANSWER: t.ielts.qTypeShortAnswer,
    SENTENCE_COMPLETION: t.ielts.qTypeSentenceCompletion,
    SUMMARY_COMPLETION: t.ielts.qTypeSummaryCompletion,
    TABLE_COMPLETION: t.ielts.qTypeTableCompletion,
    DIAGRAM_LABEL: t.ielts.qTypeDiagramLabel,
    FREE_WRITING: t.ielts.qTypeFreeWriting,
    SPEAKING_AUDIO: t.ielts.qTypeSpeakingAudio,
  };
  const [title, setTitle] = useState(initialData?.title ?? "");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [moduleType, setModuleType] = useState<"ACADEMIC" | "GENERAL_TRAINING">(
    initialData?.module ?? "ACADEMIC",
  );
  const [sections, setSections] = useState<IeltsBuilderSection[]>(
    initialData?.sections ?? defaultSections(),
  );
  const [activeSkillIdx, setActiveSkillIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeSection = sections[activeSkillIdx] ?? sections[0];

  async function uploadFile(file: File, category: "AUDIO" | "IMAGE") {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("category", category);
    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t.ielts.uploadFailed);
    return data.file as { id: string; originalName: string };
  }

  async function handleSectionAudio(file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const up = await uploadFile(file, "AUDIO");
      setSections((prev) =>
        prev.map((s, i) =>
          i === activeSkillIdx ? { ...s, audioFileId: up.id, audioName: up.originalName } : s,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    }
  }

  async function handleGroupImage(gi: number, file: File | undefined) {
    if (!file) return;
    setError(null);
    try {
      const up = await uploadFile(file, "IMAGE");
      setSections((prev) =>
        prev.map((s, si) =>
          si === activeSkillIdx
            ? {
                ...s,
                groups: s.groups.map((g, i) =>
                  i === gi ? { ...g, mediaFileId: up.id, mediaFileName: up.originalName } : g,
                ),
              }
            : s,
        ),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : t.ielts.uploadFailed);
    }
  }

  async function handleSave() {
    if (!title.trim()) {
      setError(t.ielts.titleRequiredError);
      return;
    }
    for (const s of sections) {
      for (const g of s.groups) {
        for (const q of g.questions) {
          if (!EDITABLE_OPTION_TYPES.has(q.type)) continue;
          const validOpts = q.options
            .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
            .filter((o) => o.key && o.label);
          const uniqueKeys = new Set(validOpts.map((o) => o.key.toLowerCase()));
          if (validOpts.length < 2 || uniqueKeys.size !== validOpts.length) {
            setError(t.ielts.optionsValidationError);
            return;
          }
        }
      }
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        title,
        description,
        module: moduleType,
        status: "PUBLISHED",
        sections: sections.map((s) => ({
          ...(s.id ? { id: s.id } : {}),
          skill: s.skill,
          durationSec: Math.max(60, s.durationMin * 60),
          audioFileId: s.audioFileId,
          instructions: s.instructions,
          transcript: s.skill === "LISTENING" ? (s.transcript?.trim() || null) : null,
          groups: s.groups.map((g) => ({
            ...(g.id ? { id: g.id } : {}),
            title: g.title,
            instructions: g.instructions,
            passageText: g.passageText.trim() || null,
            mediaFileId: g.mediaFileId,
            promptMeta: g.promptMeta,
            questions: g.questions.map((q, qi) => ({
              ...(q.id ? { id: q.id } : {}),
              questionNumber: q.questionNumber || qi + 1,
              type: q.type,
              prompt: q.prompt || "Question",
              options:
                q.type === "TRUE_FALSE_NOT_GIVEN"
                  ? [
                      { key: "TRUE", label: "TRUE" },
                      { key: "FALSE", label: "FALSE" },
                      { key: "NOT GIVEN", label: "NOT GIVEN" },
                    ]
                  : q.type === "YES_NO_NOT_GIVEN"
                    ? [
                        { key: "YES", label: "YES" },
                        { key: "NO", label: "NO" },
                        { key: "NOT GIVEN", label: "NOT GIVEN" },
                      ]
                    : EDITABLE_OPTION_TYPES.has(q.type)
                      ? q.options
                          .map((o) => ({ key: o.key.trim(), label: o.label.trim() }))
                          .filter((o) => o.key && o.label)
                      : [],
              acceptedAnswers: q.acceptedAnswersText
                .split("|")
                .map((a) => a.trim())
                .filter(Boolean),
              maxWords: q.maxWords ? Number(q.maxWords) : null,
              points: Number(q.points) || (s.skill === "WRITING" || s.skill === "SPEAKING" ? 9 : 1),
              explanation: q.explanation.trim() || null,
            })),
          })),
        })),
      };

      const url = mode === "edit" && testId ? `/api/ielts/tests/${testId}` : "/api/ielts/tests";
      const method = mode === "edit" ? "PUT" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.ielts.saveTestFailed);
        return;
      }
      router.push(`/ielts/${data.test.id}`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.ielts.builderEyebrow}
        title={mode === "edit" ? t.ielts.editTestTitle : t.ielts.createTestTitle}
        subtitle={t.ielts.builderSubtitle}
        actions={
          <Button variation="primary" isLoading={busy} onClick={handleSave}>
            <Save className="mr-1.5 h-4 w-4" />
            {mode === "edit" ? t.ielts.saveChangesBtn : t.ielts.publishMockTestBtn}
          </Button>
        }
      />

      {error && <Alert variation="error">{error}</Alert>}

      <Card variation="outlined" padding="1.25rem">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label={t.ielts.testTitleLabel}
            required
            placeholder={t.ielts.testTitlePh}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <SelectField
            label={t.ielts.moduleLabel}
            value={moduleType}
            onChange={(e) => setModuleType(e.target.value as "ACADEMIC" | "GENERAL_TRAINING")}
          >
            <option value="ACADEMIC">{t.ielts.academicModule}</option>
            <option value="GENERAL_TRAINING">{t.ielts.generalModule}</option>
          </SelectField>
          <div className="md:col-span-2">
            <TextAreaField
              label={t.ielts.descriptionLabel}
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
        </div>
      </Card>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2">
        {sections.map((s, idx) => (
          <button
            key={s.skill}
            type="button"
            onClick={() => setActiveSkillIdx(idx)}
            className={`min-h-[40px] rounded-lg px-4 py-2 text-xs font-bold transition ${
              activeSkillIdx === idx
                ? "bg-[#1D4E89] text-white"
                : "border border-vibe-border bg-vibe-surface text-vibe-sub hover:text-vibe-ink"
            }`}
          >
            {skillLabels[s.skill]} ({s.groups.reduce((sum, g) => sum + g.questions.length, 0)} {t.ielts.itemsUnit})
          </button>
        ))}
      </div>

      {activeSection && (
        <div className="space-y-4">
          <Card variation="outlined" padding="1rem">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs font-bold text-vibe-sub">
                  {t.ielts.durationMinLabel}:{" "}
                  <input
                    type="number"
                    className="ml-1 min-h-[36px] w-20 rounded border border-vibe-border bg-vibe-canvas px-2 py-1 font-mono text-xs sm:min-h-0"
                    value={activeSection.durationMin}
                    onChange={(e) =>
                      setSections((prev) =>
                        prev.map((s, i) =>
                          i === activeSkillIdx
                            ? { ...s, durationMin: Number(e.target.value) || 30 }
                            : s,
                        ),
                      )
                    }
                  />
                </label>
                {activeSection.skill === "LISTENING" && (
                  <label className="inline-flex min-h-[38px] max-w-full min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border bg-vibe-canvas px-3 py-1.5 text-xs font-semibold hover:bg-vibe-muted sm:min-h-0">
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{activeSection.audioName ?? t.ielts.uploadAudioLabel}</span>
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        void handleSectionAudio(file);
                      }}
                    />
                  </label>
                )}
              </div>
              <Button
                size="small"
                onClick={() =>
                  setSections((prev) =>
                    prev.map((s, i) =>
                      i === activeSkillIdx
                        ? {
                            ...s,
                            groups: [
                              ...s.groups,
                              {
                                title: `${s.skill === "READING" ? "Passage" : s.skill === "WRITING" ? "Task" : "Part"} ${s.groups.length + 1}`,
                                instructions: "",
                                passageText: "",
                                mediaFileId: null,
                                mediaFileName: null,
                                promptMeta: null,
                                questions: [
                                  {
                                    questionNumber:
                                      s.groups.reduce((sum, g) => sum + g.questions.length, 0) + 1,
                                    type:
                                      s.skill === "WRITING"
                                        ? "FREE_WRITING"
                                        : s.skill === "SPEAKING"
                                          ? "SPEAKING_AUDIO"
                                          : "SHORT_ANSWER",
                                    prompt: "",
                                    options: [],
                                    acceptedAnswersText: "",
                                    maxWords: "",
                                    points: s.skill === "WRITING" || s.skill === "SPEAKING" ? "9" : "1",
                                    explanation: "",
                                  },
                                ],
                              },
                            ],
                          }
                        : s,
                    ),
                  )
                }
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> {t.ielts.addGroupPassage}
              </Button>
            </div>
            {activeSection.skill === "LISTENING" && (
              <div className="mt-3 border-t border-vibe-border pt-3">
                <TextAreaField
                  label={t.ielts.transcriptLabel}
                  rows={3}
                  placeholder={t.ielts.transcriptPh}
                  value={activeSection.transcript ?? ""}
                  onChange={(e) =>
                    setSections((prev) =>
                      prev.map((s, i) =>
                        i === activeSkillIdx ? { ...s, transcript: e.target.value } : s,
                      ),
                    )
                  }
                />
              </div>
            )}
          </Card>

          {activeSection.groups.map((g, gi) => (
            <Card key={gi} variation="outlined" padding="1.25rem">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-2.5">
                <input
                  type="text"
                  value={g.title}
                  onChange={(e) =>
                    setSections((prev) =>
                      prev.map((s, si) =>
                        si === activeSkillIdx
                          ? {
                              ...s,
                              groups: s.groups.map((gr, i) =>
                                i === gi ? { ...gr, title: e.target.value } : gr,
                              ),
                            }
                          : s,
                      ),
                    )
                  }
                  className="min-h-[36px] w-full min-w-0 flex-1 rounded border border-vibe-border bg-vibe-canvas px-2.5 py-1 text-sm font-bold sm:min-h-0 sm:min-w-[260px] sm:max-w-md"
                />
                <div className="flex items-center gap-2">
                  <label className="inline-flex min-h-[38px] max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-lg border border-vibe-border px-2.5 py-1 text-xs font-semibold hover:bg-vibe-muted sm:min-h-0">
                    <Upload className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{g.mediaFileName ?? t.ielts.attachChartMap}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        void handleGroupImage(gi, file);
                      }}
                    />
                  </label>
                  {activeSection.groups.length > 1 && (
                    <button
                      type="button"
                      aria-label={t.common.delete}
                      onClick={() =>
                        setSections((prev) =>
                          prev.map((s, si) =>
                            si === activeSkillIdx
                              ? { ...s, groups: s.groups.filter((_, i) => i !== gi) }
                              : s,
                          ),
                        )
                      }
                      className="inline-flex h-9 w-9 items-center justify-center rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 sm:h-auto sm:w-auto sm:p-1"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mb-3">
                <TextField
                  label={t.ielts.groupInstructionsLabel}
                  placeholder={t.ielts.groupInstructionsPh}
                  value={g.instructions}
                  onChange={(e) =>
                    setSections((prev) =>
                      prev.map((s, si) =>
                        si === activeSkillIdx
                          ? {
                              ...s,
                              groups: s.groups.map((gr, i) =>
                                i === gi ? { ...gr, instructions: e.target.value } : gr,
                              ),
                            }
                          : s,
                      ),
                    )
                  }
                />
              </div>

              <TextAreaField
                label={t.ielts.passagePromptLabel}
                rows={4}
                value={g.passageText}
                onChange={(e) =>
                  setSections((prev) =>
                    prev.map((s, si) =>
                      si === activeSkillIdx
                        ? {
                            ...s,
                            groups: s.groups.map((gr, i) =>
                              i === gi ? { ...gr, passageText: e.target.value } : gr,
                            ),
                          }
                        : s,
                    ),
                  )
                }
              />

              <div className="mt-4 space-y-2.5">
                {g.questions.map((q, qi) => (
                  <div
                    key={qi}
                    className="space-y-2.5 rounded-lg border border-vibe-border bg-vibe-canvas p-3"
                  >
                    <div className="grid gap-2 md:grid-cols-12">
                      <input
                        type="number"
                        className="min-h-[36px] rounded border border-vibe-border bg-vibe-surface px-2 py-1 font-mono text-xs md:col-span-1 sm:min-h-0"
                        value={q.questionNumber}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? {
                                            ...gr,
                                            questions: gr.questions.map((qq, k) =>
                                              k === qi
                                                ? { ...qq, questionNumber: Number(e.target.value) || 1 }
                                                : qq,
                                            ),
                                          }
                                        : gr,
                                    ),
                                  }
                                : s,
                            ),
                          )
                        }
                      />
                      <select
                        className="min-h-[36px] rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs md:col-span-3 sm:min-h-0"
                        value={q.type}
                        onChange={(e) => {
                          const nextType = e.target.value;
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? {
                                            ...gr,
                                            questions: gr.questions.map((qq, k) => {
                                              if (k !== qi) return qq;
                                              const needsOptions =
                                                EDITABLE_OPTION_TYPES.has(nextType) &&
                                                qq.options.length === 0;
                                              return {
                                                ...qq,
                                                type: nextType,
                                                options: needsOptions
                                                  ? [
                                                      { key: "A", label: "" },
                                                      { key: "B", label: "" },
                                                      { key: "C", label: "" },
                                                      { key: "D", label: "" },
                                                    ]
                                                  : qq.options,
                                              };
                                            }),
                                          }
                                        : gr,
                                    ),
                                  }
                                : s,
                            ),
                          );
                        }}
                      >
                        {Q_TYPES.map((qType) => (
                          <option key={qType} value={qType}>
                            {qTypeLabels[qType] ?? qType.replace(/_/g, " ")}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder={t.ielts.questionPromptPh}
                        className="min-h-[36px] rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs md:col-span-4 sm:min-h-0"
                        value={q.prompt}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? {
                                            ...gr,
                                            questions: gr.questions.map((qq, k) =>
                                              k === qi ? { ...qq, prompt: e.target.value } : qq,
                                            ),
                                          }
                                        : gr,
                                    ),
                                  }
                                : s,
                            ),
                          )
                        }
                      />
                      <input
                        type="text"
                        placeholder={t.ielts.answersPipePh}
                        className="min-h-[36px] rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs md:col-span-3 sm:min-h-0"
                        value={q.acceptedAnswersText}
                        onChange={(e) =>
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? {
                                            ...gr,
                                            questions: gr.questions.map((qq, k) =>
                                              k === qi
                                                ? { ...qq, acceptedAnswersText: e.target.value }
                                                : qq,
                                            ),
                                          }
                                        : gr,
                                    ),
                                  }
                                : s,
                            ),
                          )
                        }
                      />
                      <button
                        type="button"
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 md:col-span-1 sm:min-h-0 sm:min-w-0"
                        onClick={() =>
                          setSections((prev) =>
                            prev.map((s, si) =>
                              si === activeSkillIdx
                                ? {
                                    ...s,
                                    groups: s.groups.map((gr, i) =>
                                      i === gi
                                        ? { ...gr, questions: gr.questions.filter((_, k) => k !== qi) }
                                        : gr,
                                    ),
                                  }
                                : s,
                            ),
                          )
                        }
                        aria-label={t.ielts.removeQuestionLabel}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {EDITABLE_OPTION_TYPES.has(q.type) && (
                      <div className="space-y-1.5 border-t border-vibe-border pt-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold uppercase tracking-wider text-vibe-dim">
                            {t.ielts.optionsLabel}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? {
                                        ...s,
                                        groups: s.groups.map((gr, i) =>
                                          i === gi
                                            ? {
                                                ...gr,
                                                questions: gr.questions.map((qq, k) => {
                                                  if (k !== qi) return qq;
                                                  const nextKey = String.fromCharCode(
                                                    65 + qq.options.length,
                                                  );
                                                  return {
                                                    ...qq,
                                                    options: [
                                                      ...qq.options,
                                                      { key: nextKey, label: "" },
                                                    ],
                                                  };
                                                }),
                                              }
                                            : gr,
                                        ),
                                      }
                                    : s,
                                ),
                              )
                            }
                            className="inline-flex items-center gap-1 rounded border border-vibe-border bg-vibe-surface px-2 py-0.5 text-[11px] font-semibold text-[#1D4E89] hover:bg-vibe-muted dark:text-[#93C5FD]"
                          >
                            <Plus className="h-3 w-3" /> {t.ielts.addOptionBtn}
                          </button>
                        </div>
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {q.options.map((opt, oi) => (
                            <div key={oi} className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={opt.key}
                                onChange={(e) =>
                                  setSections((prev) =>
                                    prev.map((s, si) =>
                                      si === activeSkillIdx
                                        ? {
                                            ...s,
                                            groups: s.groups.map((gr, i) =>
                                              i === gi
                                                ? {
                                                    ...gr,
                                                    questions: gr.questions.map((qq, k) =>
                                                      k === qi
                                                        ? {
                                                            ...qq,
                                                            options: qq.options.map((oo, idx) =>
                                                              idx === oi
                                                                ? { ...oo, key: e.target.value }
                                                                : oo,
                                                            ),
                                                          }
                                                        : qq,
                                                    ),
                                                  }
                                                : gr,
                                            ),
                                          }
                                        : s,
                                    ),
                                  )
                                }
                                className="min-h-[34px] w-12 rounded border border-vibe-border bg-vibe-surface px-1.5 py-1 text-center font-mono text-xs font-bold sm:min-h-0"
                              />
                              <input
                                type="text"
                                placeholder={t.ielts.optionLabelPh}
                                value={opt.label}
                                onChange={(e) =>
                                  setSections((prev) =>
                                    prev.map((s, si) =>
                                      si === activeSkillIdx
                                        ? {
                                            ...s,
                                            groups: s.groups.map((gr, i) =>
                                              i === gi
                                                ? {
                                                    ...gr,
                                                    questions: gr.questions.map((qq, k) =>
                                                      k === qi
                                                        ? {
                                                            ...qq,
                                                            options: qq.options.map((oo, idx) =>
                                                              idx === oi
                                                                ? { ...oo, label: e.target.value }
                                                                : oo,
                                                            ),
                                                          }
                                                        : qq,
                                                    ),
                                                  }
                                                : gr,
                                            ),
                                          }
                                        : s,
                                    ),
                                  )
                                }
                                className="min-h-[34px] min-w-0 flex-1 rounded border border-vibe-border bg-vibe-surface px-2 py-1 text-xs sm:min-h-0"
                              />
                              {q.options.length > 2 && (
                                <button
                                  type="button"
                                  aria-label={t.common.delete}
                                  onClick={() =>
                                    setSections((prev) =>
                                      prev.map((s, si) =>
                                        si === activeSkillIdx
                                          ? {
                                              ...s,
                                              groups: s.groups.map((gr, i) =>
                                                i === gi
                                                  ? {
                                                      ...gr,
                                                      questions: gr.questions.map((qq, k) =>
                                                        k === qi
                                                          ? {
                                                              ...qq,
                                                              options: qq.options.filter(
                                                                (_, idx) => idx !== oi,
                                                              ),
                                                            }
                                                          : qq,
                                                      ),
                                                    }
                                                  : gr,
                                              ),
                                            }
                                          : s,
                                      ),
                                    )
                                  }
                                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-vibe-dim hover:bg-red-50 hover:text-red-600 sm:h-6 sm:w-6"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {TEXT_COMPLETION_TYPES.has(q.type) && (
                      <div className="flex items-center gap-2 border-t border-vibe-border pt-2">
                        <label className="text-[11px] font-semibold text-vibe-sub">
                          {t.ielts.maxWordsLabel}:{" "}
                          <input
                            type="number"
                            min={1}
                            max={10}
                            placeholder="—"
                            value={q.maxWords}
                            onChange={(e) =>
                              setSections((prev) =>
                                prev.map((s, si) =>
                                  si === activeSkillIdx
                                    ? {
                                        ...s,
                                        groups: s.groups.map((gr, i) =>
                                          i === gi
                                            ? {
                                                ...gr,
                                                questions: gr.questions.map((qq, k) =>
                                                  k === qi ? { ...qq, maxWords: e.target.value } : qq,
                                                ),
                                              }
                                            : gr,
                                        ),
                                      }
                                    : s,
                                ),
                              )
                            }
                            className="ml-1 w-16 rounded border border-vibe-border bg-vibe-surface px-1.5 py-0.5 font-mono text-xs"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                ))}

                <Button
                  size="small"
                  onClick={() =>
                    setSections((prev) =>
                      prev.map((s, si) =>
                        si === activeSkillIdx
                          ? {
                              ...s,
                              groups: s.groups.map((gr, i) =>
                                i === gi
                                  ? {
                                      ...gr,
                                      questions: [
                                        ...gr.questions,
                                        {
                                          questionNumber:
                                            s.groups.reduce((sum, x) => sum + x.questions.length, 0) + 1,
                                          type:
                                            s.skill === "WRITING"
                                              ? "FREE_WRITING"
                                              : s.skill === "SPEAKING"
                                                ? "SPEAKING_AUDIO"
                                                : "SHORT_ANSWER",
                                          prompt: "",
                                          options: [],
                                          acceptedAnswersText: "",
                                          maxWords: "",
                                          points:
                                            s.skill === "WRITING" || s.skill === "SPEAKING" ? "9" : "1",
                                          explanation: "",
                                        },
                                      ],
                                    }
                                  : gr,
                              ),
                            }
                          : s,
                      ),
                    )
                  }
                >
                  <Plus className="mr-1 h-3.5 w-3.5" /> {t.ielts.addQuestionLabel}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
