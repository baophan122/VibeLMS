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
  "TRUE_FALSE_NOT_GIVEN",
  "YES_NO_NOT_GIVEN",
  "MATCHING_HEADINGS",
  "FILL_BLANK",
  "SHORT_ANSWER",
  "SENTENCE_COMPLETION",
  "SUMMARY_COMPLETION",
  "TABLE_COMPLETION",
  "DIAGRAM_LABEL",
  "FREE_WRITING",
  "SPEAKING_AUDIO",
];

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
    if (!res.ok) throw new Error(data.error ?? "Upload failed");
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
      setError(e instanceof Error ? e.message : "Upload failed");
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
      setError(e instanceof Error ? e.message : "Upload failed");
    }
  }

  async function handleSave() {
    if (!title.trim()) {
      setError("Please enter a test title.");
      return;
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
                    : q.options.filter((o) => o.label.trim()),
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
        setError(data.error ?? "Failed to save test");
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
                      onChange={(e) => handleSectionAudio(e.target.files?.[0])}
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
                      onChange={(e) => handleGroupImage(gi, e.target.files?.[0])}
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
                    className="grid gap-2 rounded-lg border border-vibe-border bg-vibe-canvas p-3 md:grid-cols-12"
                  >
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
                                            k === qi ? { ...qq, type: e.target.value } : qq,
                                          ),
                                        }
                                      : gr,
                                  ),
                                }
                              : s,
                          ),
                        )
                      }
                    >
                      {Q_TYPES.map((qType) => (
                        <option key={qType} value={qType}>
                          {qType.replace(/_/g, " ")}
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
