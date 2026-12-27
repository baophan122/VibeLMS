"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Heading, Text } from "@aws-amplify/ui-react";
import { FileDown, Send, Upload, Save } from "lucide-react";
import { countWords } from "@/lib/ielts/answer-grader";
import { PageHeader, SkillBadge } from "@/components/ui";

interface RunnerQuestion {
  id: string;
  questionNumber: number | null;
  type: string;
  prompt: string;
  options: Array<{ key: string; label: string }>;
  maxWords: number | null;
  points: number;
}

interface RunnerGroup {
  id: string;
  title: string;
  instructions: string;
  passageText: string | null;
  mediaFile: { id: string; originalName: string; mimeType: string } | null;
  questions: RunnerQuestion[];
}

export function ExerciseRunnerClient({
  assignmentId,
  title,
  instructions,
  skill,
  worksheetFile,
  groups,
  initialAnswers,
}: {
  assignmentId: string;
  title: string;
  instructions: string;
  skill: string;
  worksheetFile: { id: string; originalName: string } | null;
  groups: RunnerGroup[];
  initialAnswers: Record<string, { responseText: string; selectedOptions: string[]; fileAssetId?: string | null }>;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState(initialAnswers);
  const [attachedFileId, setAttachedFileId] = useState<string | null>(null);
  const [attachedFileName, setAttachedFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function setText(qId: string, val: string) {
    setAnswers((prev) => ({
      ...prev,
      [qId]: { ...(prev[qId] ?? { selectedOptions: [] }), responseText: val },
    }));
  }

  function setSingleChoice(qId: string, key: string) {
    setAnswers((prev) => ({
      ...prev,
      [qId]: { responseText: key, selectedOptions: [key] },
    }));
  }

  function toggleMultiChoice(qId: string, key: string) {
    setAnswers((prev) => {
      const current = prev[qId]?.selectedOptions ?? [];
      const next = current.includes(key)
        ? current.filter((k) => k !== key)
        : [...current, key];
      return { ...prev, [qId]: { responseText: next.join(","), selectedOptions: next } };
    });
  }

  async function uploadStudentFile(file: File | undefined, questionId?: string) {
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("category", file.type.startsWith("audio/") ? "SPEAKING_RECORDING" : "DOCUMENT");
    const res = await fetch("/api/files/upload", { method: "POST", body: fd });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Upload failed");
      return;
    }
    if (questionId) {
      setAnswers((prev) => ({
        ...prev,
        [questionId]: {
          responseText: data.file.originalName,
          selectedOptions: [],
          fileAssetId: data.file.id,
        },
      }));
    } else {
      setAttachedFileId(data.file.id);
      setAttachedFileName(data.file.originalName);
    }
  }

  async function send(action: "save" | "submit") {
    setBusy(true);
    setError(null);
    setSavedNotice(null);
    try {
      const allQs = groups.flatMap((g) => g.questions);
      const res = await fetch(`/api/assignments/${assignmentId}/submissions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          attachedFileId,
          answers: allQs.map((q) => ({
            questionId: q.id,
            responseText: answers[q.id]?.responseText ?? "",
            selectedOptions: answers[q.id]?.selectedOptions ?? [],
            fileAssetId: answers[q.id]?.fileAssetId ?? null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to save submission");
        return;
      }
      if (action === "save") {
        setSavedNotice("Draft saved!");
      } else {
        router.push(`/submissions/${data.submission.id}`);
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        eyebrow="Assignment"
        title={title}
        subtitle={instructions || "Answer all questions carefully before submitting."}
        actions={<SkillBadge skill={skill} />}
      />

      {error && <Alert variation="error">{error}</Alert>}
      {savedNotice && <Alert variation="success">{savedNotice}</Alert>}

      {worksheetFile && (
        <Card variation="outlined" padding="1rem">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm font-semibold">
              Attached Worksheet: <span className="font-mono text-xs">{worksheetFile.originalName}</span>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`/api/files/${worksheetFile.id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-vibe-border px-3 py-1.5 text-xs font-semibold hover:bg-vibe-muted"
              >
                <FileDown className="h-3.5 w-3.5" /> Open Worksheet
              </a>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-vibe-border px-3 py-1.5 text-xs font-semibold hover:bg-vibe-muted">
                <Upload className="h-3.5 w-3.5" />
                {attachedFileName ?? "Attach Completed File"}
                <input
                  type="file"
                  accept=".pdf,.docx,.txt"
                  className="hidden"
                  onChange={(e) => uploadStudentFile(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>
        </Card>
      )}

      {groups.map((group) => (
        <Card key={group.id} variation="outlined" padding="1.5rem">
          <Heading level={4} className="font-bold">
            {group.title}
          </Heading>
          {group.instructions && (
            <Text variation="secondary" fontSize="0.85rem" marginTop="0.25rem" className="block">
              {group.instructions}
            </Text>
          )}
          {group.mediaFile && (
            <div className="mt-4">
              {group.mediaFile.mimeType.startsWith("audio/") ? (
                <audio controls className="w-full" src={`/api/files/${group.mediaFile.id}`} />
              ) : group.mediaFile.mimeType.startsWith("image/") ? (
                <img
                  src={`/api/files/${group.mediaFile.id}`}
                  alt={group.mediaFile.originalName}
                  className="max-h-80 rounded-lg border border-vibe-border"
                />
              ) : (
                <a
                  href={`/api/files/${group.mediaFile.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1D4E89] underline"
                >
                  <FileDown className="h-4 w-4" /> Download {group.mediaFile.originalName}
                </a>
              )}
            </div>
          )}
          {group.passageText && (
            <div className="prose-reading mt-4 whitespace-pre-wrap rounded-xl border border-vibe-border bg-vibe-canvas p-5 text-[15px]">
              {group.passageText}
            </div>
          )}

          <div className="mt-5 space-y-5">
            {group.questions.map((q) => {
              const val = answers[q.id] ?? { responseText: "", selectedOptions: [] };
              const isChoice = [
                "SINGLE_CHOICE",
                "TRUE_FALSE_NOT_GIVEN",
                "YES_NO_NOT_GIVEN",
                "MATCHING_HEADINGS",
                "MATCHING_INFO",
              ].includes(q.type);
              return (
                <div key={q.id} className="rounded-xl border border-vibe-border bg-vibe-canvas p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#1D4E89] dark:text-[#60A5FA]">
                      Q{q.questionNumber ?? ""} · {q.points} pt{q.points === 1 ? "" : "s"}
                    </span>
                    {q.maxWords && (
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        Max {q.maxWords} word{q.maxWords === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                  <p className="mb-3 text-sm font-semibold text-vibe-ink">{q.prompt}</p>

                  {isChoice ? (
                    <div className="space-y-2">
                      {q.options.map((opt) => (
                        <label
                          key={opt.key}
                          className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
                            val.selectedOptions.includes(opt.key)
                              ? "border-[#1D4E89] bg-[#1D4E89]/10 font-semibold"
                              : "border-vibe-border bg-vibe-surface hover:border-vibe-border-strong"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`q-${q.id}`}
                            checked={val.selectedOptions.includes(opt.key)}
                            onChange={() => setSingleChoice(q.id, opt.key)}
                          />
                          {opt.key !== opt.label && (
                            <span className="font-mono text-xs font-bold">{opt.key}.</span>
                          )}
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  ) : q.type === "MULTIPLE_CHOICE" ? (
                    <div className="space-y-2">
                      {q.options.map((opt) => (
                        <label
                          key={opt.key}
                          className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={val.selectedOptions.includes(opt.key)}
                            onChange={() => toggleMultiChoice(q.id, opt.key)}
                          />
                          {opt.key !== opt.label && (
                            <span className="font-mono text-xs font-bold">{opt.key}.</span>
                          )}
                          <span>{opt.label}</span>
                        </label>
                      ))}
                    </div>
                  ) : q.type === "FREE_WRITING" ? (
                    <div>
                      <textarea
                        rows={10}
                        className="w-full rounded-lg border border-vibe-border bg-vibe-surface p-3.5 text-sm leading-relaxed focus:border-[#1D4E89] focus:outline-none"
                        placeholder="Write your essay or extended answer here..."
                        value={val.responseText}
                        onChange={(e) => setText(q.id, e.target.value)}
                      />
                      <div className="mt-1.5 text-right font-mono text-xs text-vibe-sub">
                        {countWords(val.responseText)} words
                      </div>
                    </div>
                  ) : q.type === "SPEAKING_AUDIO" || q.type === "FILE_UPLOAD" ? (
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-vibe-border bg-vibe-surface px-4 py-2 text-xs font-semibold hover:bg-vibe-muted">
                      <Upload className="h-4 w-4" />
                      {val.responseText || "Upload audio or document response"}
                      <input
                        type="file"
                        className="hidden"
                        onChange={(e) => uploadStudentFile(e.target.files?.[0], q.id)}
                      />
                    </label>
                  ) : (
                    <input
                      type="text"
                      className="w-full rounded-lg border border-vibe-border bg-vibe-surface px-3 py-2 text-sm focus:border-[#1D4E89] focus:outline-none sm:max-w-md"
                      placeholder="Type your answer..."
                      value={val.responseText}
                      onChange={(e) => setText(q.id, e.target.value)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      ))}

      <div className="flex flex-wrap items-center justify-end gap-3 pb-8">
        <Button variation="link" isLoading={busy} onClick={() => send("save")}>
          <Save className="mr-1.5 h-4 w-4" /> Save Draft
        </Button>
        <Button variation="primary" isLoading={busy} onClick={() => send("submit")}>
          <Send className="mr-1.5 h-4 w-4" /> Submit Assignment
        </Button>
      </div>
    </div>
  );
}
