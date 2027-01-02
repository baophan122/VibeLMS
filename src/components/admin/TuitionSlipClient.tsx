"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Eye,
  Gift,
  Landmark,
  Palette,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RotateCcw,
  Save,
  Tag,
  Trash2,
  UserCircle,
  X,
} from "lucide-react";
import { useLocale } from "@/components/providers/LocaleProvider";
import { pickCountUnit } from "@/lib/i18n/helpers";
import {
  buildDefaultTransferContent,
  buildVietQrPayload,
  clampByte,
  computeSlipCssVariables,
  countWords,
  DEFAULT_SLIP_COLORS,
  DISCOUNT_NOTE_MAX_WORDS,
  DURATION_PRESETS,
  enforceWordLimit,
  formatHours,
  formatIsoToDisplayDate,
  formatTuitionDateKey,
  formatTuitionMonthName,
  formatTuitionPeriodLabel,
  formatVndCurrency,
  getDaysInMonth,
  getRelativeLuminance,
  getTodayLocalIso,
  hexToRgb,
  isPresetDuration,
  loadBankInfo,
  loadSavedStudents,
  loadSlipColors,
  loadTuitionDraft,
  normalizeHex,
  numberToEnglishWords,
  numberToVietnameseWords,
  rgbToHex,
  roundHours,
  sanitizeSessionObj,
  saveBankInfo,
  saveSavedStudents,
  saveSlipColors,
  saveTuitionDraft,
  SLIP_COLOR_COMPONENTS,
  SLIP_THEME_PRESETS,
  summarizeTuitionSlip,
  VIETQR_BANKS,
  type ActivePresetDays,
  type DiscountType,
  type SavedTuitionStudent,
  type SlipColorKey,
  type SlipColors,
  type TuitionSessionItem,
  type TuitionTbdSessionItem,
} from "@/lib/admin/tuition-calc";
import { downloadTuitionSlipPng } from "@/lib/admin/tuition-png-export";

export interface TuitionLmsStudent {
  id: string;
  name: string;
  email: string;
  classroom: string | null;
}

const DEFAULT_SAVED_SAMPLE: SavedTuitionStudent = {
  name: "Nguyễn Hoàng Minh",
  curriculum: "IELTS Master 6.5+ (Intensive Speaking & Writing)",
  rate: 250000,
  duration: 1.5,
};

function buildPresetSessionsMap(
  year: number,
  month: number,
  preset: ActivePresetDays,
  duration: number,
  isCustomDuration: boolean,
): Map<string, TuitionSessionItem> {
  const next = new Map<string, TuitionSessionItem>();
  if (!preset) return next;
  const totalDays = getDaysInMonth(year, month);
  for (let d = 1; d <= totalDays; d++) {
    if (preset === "all") {
      next.set(formatTuitionDateKey(year, month, d), {
        duration,
        free: false,
        extraFreeHours: 0,
        isCustomDuration,
      });
    } else {
      const dateObj = new Date(year, month - 1, d);
      if (preset.includes(dateObj.getDay())) {
        next.set(formatTuitionDateKey(year, month, d), {
          duration,
          free: false,
          extraFreeHours: 0,
          isCustomDuration,
        });
      }
    }
  }
  return next;
}

export function TuitionSlipClient({
  students,
  compact = false,
}: {
  students: TuitionLmsStudent[];
  compact?: boolean;
}) {
  const { t, locale } = useLocale();
  const baseId = useId();

  // Form & Slip state (SSR-safe deterministic initial values; hydrated in useEffect)
  const [hydrated, setHydrated] = useState(false);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [selectedMonth, setSelectedMonth] = useState<number>(11);
  const [createdDateIso, setCreatedDateIso] = useState<string>("2026-11-01");

  const [studentName, setStudentName] = useState<string>("Nguyễn Hoàng Minh");
  const [curriculum, setCurriculum] = useState<string>(
    "IELTS Master 6.5+ (Intensive Speaking & Writing)",
  );
  const [hourlyRate, setHourlyRate] = useState<number>(250000);
  const [defaultDuration, setDefaultDuration] = useState<number>(1.5);
  const [isDefaultDurationCustom, setIsDefaultDurationCustom] = useState<boolean>(false);
  const [activePresetDays, setActivePresetDays] = useState<ActivePresetDays>([1, 3, 5]);
  const [sessionMap, setSessionMap] = useState<Map<string, TuitionSessionItem>>(() =>
    buildPresetSessionsMap(2026, 11, [1, 3, 5], 1.5, false),
  );
  const [tbdSessions, setTbdSessions] = useState<TuitionTbdSessionItem[]>([]);
  const nextTbdIdRef = useRef<number>(1);

  // Discount state
  const [discountType, setDiscountType] = useState<DiscountType>("amount");
  const [discountValue, setDiscountValue] = useState<number>(0);
  const [discountNote, setDiscountNote] = useState<string>("");

  // Payment bank state
  const [bankBin, setBankBin] = useState<string>("970422");
  const [accountNo, setAccountNo] = useState<string>("0988123456");
  const [accountName, setAccountName] = useState<string>("TRAN TUAN");
  const [isTransferContentCustomized, setIsTransferContentCustomized] = useState<boolean>(false);
  const [transferContent, setTransferContent] = useState<string>(
    "HP NGUYEN HOANG MINH T11 2026",
  );

  // Saved profiles & VibeLMS student quick-pick
  const [savedStudents, setSavedStudents] = useState<SavedTuitionStudent[]>([]);
  const [selectedSavedIdx, setSelectedSavedIdx] = useState<string>("");
  const [selectedLmsStudentId, setSelectedLmsStudentId] = useState<string>("");
  const [loadingAttendance, setLoadingAttendance] = useState<boolean>(false);
  const [attendanceNotice, setAttendanceNotice] = useState<{
    kind: "success" | "warning" | "error";
    text: string;
  } | null>(null);

  // Slip theme color picker state
  const [slipColors, setSlipColors] = useState<SlipColors>({ ...DEFAULT_SLIP_COLORS });
  const [activeColorKey, setActiveColorKey] = useState<SlipColorKey>("primary");
  const [hexDraft, setHexDraft] = useState<string>(DEFAULT_SLIP_COLORS.primary.toUpperCase());

  // QR & export state
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [exportingPng, setExportingPng] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => {
      setToastMsg(null);
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Hydrate persisted state from localStorage + current date after mount
  useEffect(() => {
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const todayIso = getTodayLocalIso(now);

    const storedBank = loadBankInfo();
    if (storedBank) {
      if (storedBank.bankBin) setBankBin(storedBank.bankBin);
      if (storedBank.accountNo !== undefined) setAccountNo(storedBank.accountNo);
      if (storedBank.accountName !== undefined) setAccountName(storedBank.accountName);
    }

    const storedStudents = loadSavedStudents([DEFAULT_SAVED_SAMPLE]);
    setSavedStudents(storedStudents);

    const storedColors = loadSlipColors();
    setSlipColors(storedColors);
    setHexDraft(storedColors.primary.toUpperCase());

    const draft = loadTuitionDraft();
    if (draft) {
      const m = draft.month ?? curMonth;
      const y = draft.year ?? curYear;
      const sName = draft.studentName ?? "Nguyễn Hoàng Minh";
      const dur = draft.duration ?? 1.5;
      const customDur = draft.isDefaultDurationCustom ?? !isPresetDuration(dur);

      setSelectedMonth(m);
      setSelectedYear(y);
      setStudentName(sName);
      if (draft.curriculum !== undefined) setCurriculum(draft.curriculum);
      setCreatedDateIso(draft.createdDate ?? todayIso);
      if (draft.rate !== undefined) setHourlyRate(draft.rate);
      setDefaultDuration(dur);
      setIsDefaultDurationCustom(customDur);
      if (draft.activePresetDays !== undefined) setActivePresetDays(draft.activePresetDays);
      if (draft.sessions) {
        setSessionMap(new Map(draft.sessions));
      } else {
        const preset = draft.activePresetDays === undefined ? [1, 3, 5] : draft.activePresetDays;
        setSessionMap(buildPresetSessionsMap(y, m, preset, dur, customDur));
      }
      if (draft.tbdSessions) {
        setTbdSessions(draft.tbdSessions);
        nextTbdIdRef.current =
          draft.tbdSessions.reduce((maxId, item) => Math.max(maxId, item.id), 0) + 1;
      }
      if (draft.discountType) setDiscountType(draft.discountType);
      if (draft.discountValue !== undefined) setDiscountValue(draft.discountValue);
      if (draft.discountNote !== undefined) setDiscountNote(draft.discountNote);
      const customTransfer = draft.isCustomTransfer ?? false;
      setIsTransferContentCustomized(customTransfer);
      setTransferContent(
        draft.transferContent !== undefined
          ? draft.transferContent
          : buildDefaultTransferContent(sName, m, y),
      );
    } else {
      setSelectedYear(curYear);
      setSelectedMonth(curMonth);
      setCreatedDateIso(todayIso);
      setSessionMap(buildPresetSessionsMap(curYear, curMonth, [1, 3, 5], 1.5, false));
      setTransferContent(buildDefaultTransferContent("Nguyễn Hoàng Minh", curMonth, curYear));
    }

    setHydrated(true);
  }, []);

  // Persist draft state whenever inputs change (after hydration)
  useEffect(() => {
    if (!hydrated) return;
    saveTuitionDraft({
      version: 3,
      studentName,
      curriculum,
      createdDate: createdDateIso,
      month: selectedMonth,
      year: selectedYear,
      rate: hourlyRate,
      duration: defaultDuration,
      isDefaultDurationCustom,
      activePresetDays,
      sessions: Array.from(sessionMap.entries()),
      tbdSessions,
      discountType,
      discountValue,
      discountNote,
      isCustomTransfer: isTransferContentCustomized,
      transferContent,
    });
  }, [
    hydrated,
    studentName,
    curriculum,
    createdDateIso,
    selectedMonth,
    selectedYear,
    hourlyRate,
    defaultDuration,
    isDefaultDurationCustom,
    activePresetDays,
    sessionMap,
    tbdSessions,
    discountType,
    discountValue,
    discountNote,
    isTransferContentCustomized,
    transferContent,
  ]);

  // Persist bank info separately (compatibility with hp_master_bank_info)
  useEffect(() => {
    if (!hydrated) return;
    saveBankInfo({
      bankBin,
      accountNo: accountNo.trim(),
      accountName: accountName.trim(),
    });
  }, [hydrated, bankBin, accountNo, accountName]);

  // Persist slip colors separately (compatibility with hp_master_slip_colors)
  useEffect(() => {
    if (!hydrated) return;
    saveSlipColors(slipColors);
  }, [hydrated, slipColors]);

  // Sync hexDraft when activeColorKey or slipColors changes externally
  useEffect(() => {
    const curHex = normalizeHex(slipColors[activeColorKey], DEFAULT_SLIP_COLORS[activeColorKey]);
    setHexDraft(curHex.toUpperCase());
  }, [activeColorKey, slipColors]);

  const yearOptions = useMemo(() => {
    const cur = new Date().getFullYear();
    const set = new Set<number>();
    for (let y = cur - 1; y <= cur + 5; y++) set.add(y);
    set.add(selectedYear);
    return Array.from(set).sort((a, b) => a - b);
  }, [selectedYear]);

  const summary = useMemo(
    () =>
      summarizeTuitionSlip({
        sessions: sessionMap,
        tbdSessions,
        hourlyRate,
        discountType,
        discountValue,
      }),
    [sessionMap, tbdSessions, hourlyRate, discountType, discountValue],
  );

  const vietQrPayload = useMemo(
    () =>
      buildVietQrPayload({
        bin: bankBin,
        accountNo: accountNo.trim() || "0000000000",
        amount: summary.finalAmount,
        purpose: transferContent.trim(),
      }),
    [bankBin, accountNo, summary.finalAmount, transferContent],
  );

  // Render VietQR image locally via `qrcode` npm package
  useEffect(() => {
    let cancelled = false;
    const qrDarkColor =
      getRelativeLuminance(slipColors.primary) < 0.35 ? slipColors.primary : "#0f172a";
    const timer = setTimeout(() => {
      void import("qrcode")
        .then((mod) =>
          mod.default.toDataURL(vietQrPayload, {
            width: 256,
            margin: 1,
            color: { dark: qrDarkColor, light: "#ffffff" },
            errorCorrectionLevel: "M",
          }),
        )
        .then((url) => {
          if (!cancelled) setQrDataUrl(url);
        })
        .catch(() => {
          if (!cancelled) setQrDataUrl("");
        });
    }, 60);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [vietQrPayload, slipColors.primary]);

  const totalDays = useMemo(
    () => getDaysInMonth(selectedYear, selectedMonth),
    [selectedYear, selectedMonth],
  );

  const firstWeekdayOffset = useMemo(() => {
    const first = new Date(selectedYear, selectedMonth - 1, 1);
    return (first.getDay() + 6) % 7;
  }, [selectedYear, selectedMonth]);

  const sortedSessionEntries = useMemo(
    () => Array.from(sessionMap.entries()).sort(([a], [b]) => a.localeCompare(b)),
    [sessionMap],
  );

  const bankName = useMemo(
    () => VIETQR_BANKS.find((b) => b.bin === bankBin)?.name ?? "Bank",
    [bankBin],
  );

  const slipCssVars = useMemo(
    () => computeSlipCssVariables(slipColors) as React.CSSProperties,
    [slipColors],
  );

  const weekdaysShort = useMemo(
    () => t.tuition.weekdaysShortCsv.split(",").map((s) => s.trim()),
    [t.tuition.weekdaysShortCsv],
  );
  const weekdaysFull = useMemo(
    () => t.tuition.weekdaysFullCsv.split(",").map((s) => s.trim()),
    [t.tuition.weekdaysFullCsv],
  );

  const mmStr = String(selectedMonth).padStart(2, "0");
  const periodLabel = formatTuitionPeriodLabel(selectedMonth, selectedYear, locale);
  const periodRange = `01/${mmStr}/${selectedYear} — ${String(totalDays).padStart(2, "0")}/${mmStr}/${selectedYear}`;

  const inWordsText = useMemo(
    () =>
      locale === "vi"
        ? numberToVietnameseWords(summary.finalAmount)
        : numberToEnglishWords(summary.finalAmount),
    [locale, summary.finalAmount],
  );

  const discountWordCount = useMemo(() => countWords(discountNote), [discountNote]);

  // Handlers
  function handlePeriodChange(nextMonth: number, nextYear: number) {
    setSelectedMonth(nextMonth);
    setSelectedYear(nextYear);
    setAttendanceNotice(null);
    const customFlag = isDefaultDurationCustom || !isPresetDuration(defaultDuration);
    if (activePresetDays === "all" || (Array.isArray(activePresetDays) && activePresetDays.length > 0)) {
      setSessionMap(
        buildPresetSessionsMap(nextYear, nextMonth, activePresetDays, defaultDuration, customFlag),
      );
    } else {
      setSessionMap(new Map());
    }
    if (!isTransferContentCustomized) {
      setTransferContent(buildDefaultTransferContent(studentName, nextMonth, nextYear));
    }
  }

  function handleStudentNameChange(val: string) {
    setStudentName(val);
    if (!isTransferContentCustomized) {
      setTransferContent(buildDefaultTransferContent(val, selectedMonth, selectedYear));
    }
  }

  function handleSelectLmsStudent(id: string) {
    setSelectedLmsStudentId(id);
    setAttendanceNotice(null);
    const chosen = students.find((s) => s.id === id);
    if (!chosen) return;
    setStudentName(chosen.name);
    if (chosen.classroom) {
      setCurriculum(chosen.classroom);
    }
    setIsTransferContentCustomized(false);
    setTransferContent(buildDefaultTransferContent(chosen.name, selectedMonth, selectedYear));
  }

  async function handleLoadAttendance() {
    if (!selectedLmsStudentId || loadingAttendance) return;
    setLoadingAttendance(true);
    setAttendanceNotice(null);
    try {
      const res = await fetch(
        `/api/admin/tuition-attendance?studentId=${encodeURIComponent(selectedLmsStudentId)}&year=${encodeURIComponent(selectedYear)}&month=${encodeURIComponent(selectedMonth)}`,
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAttendanceNotice({
          kind: "error",
          text: typeof data?.error === "string" ? data.error : t.tuition.attendanceLoadError,
        });
        return;
      }

      const dated = Array.isArray(data?.datedSessions) ? data.datedSessions : [];
      const totals = data?.totals ?? {};
      if (dated.length === 0) {
        setAttendanceNotice({
          kind: "warning",
          text: t.tuition.attendanceEmpty
            .replace("{month}", String(selectedMonth).padStart(2, "0"))
            .replace("{year}", String(selectedYear)),
        });
        showToast(t.tuition.attendanceEmptyToast);
        return;
      }

      setActivePresetDays(null);
      const nextMap = new Map<string, TuitionSessionItem>();
      for (const item of dated) {
        if (!item || typeof item.dateKey !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.dateKey)) {
          continue;
        }
        nextMap.set(
          item.dateKey,
          sanitizeSessionObj(
            {
              duration: Number(item.duration) || 1.5,
              free: Boolean(item.free),
              extraFreeHours: Number(item.extraFreeHours) || 0,
              isCustomDuration: true,
            },
            defaultDuration,
          ),
        );
      }
      setSessionMap(nextMap);

      const summaryParts = [
        t.tuition.attendanceDaysUnit.replace("{count}", String(dated.length)),
        t.tuition.attendancePaidHoursUnit.replace("{hours}", String(totals.paidHours || 0)),
      ];
      if ((totals.freeHours || 0) > 0) {
        summaryParts.push(
          t.tuition.attendanceFreeHoursUnit.replace("{hours}", String(totals.freeHours)),
        );
      }
      const absentTotal = (totals.absentCount || 0) + (totals.excusedCount || 0);
      if (absentTotal > 0) {
        summaryParts.push(t.tuition.attendanceAbsentUnit.replace("{count}", String(absentTotal)));
      }

      setAttendanceNotice({
        kind: "success",
        text: t.tuition.attendanceLoadedSummary.replace("{summary}", summaryParts.join(" · ")),
      });
      showToast(t.tuition.attendanceLoadedToast.replace("{count}", String(dated.length)));
    } catch {
      setAttendanceNotice({
        kind: "error",
        text: t.tuition.attendanceNetworkError,
      });
    } finally {
      setLoadingAttendance(false);
    }
  }

  function handleSaveCurrentStudent() {
    const trimmedName = studentName.trim();
    if (!trimmedName) {
      showToast(t.tuition.toastEnterNameFirst);
      return;
    }
    const item: SavedTuitionStudent = {
      name: trimmedName,
      curriculum: curriculum.trim(),
      rate: hourlyRate,
      duration: defaultDuration,
    };
    const existingIdx = savedStudents.findIndex(
      (s) => s.name.toLowerCase() === trimmedName.toLowerCase(),
    );
    let nextList: SavedTuitionStudent[];
    if (existingIdx >= 0) {
      nextList = savedStudents.map((s, idx) => (idx === existingIdx ? item : s));
      setSelectedSavedIdx(String(existingIdx));
      showToast(t.tuition.toastStudentUpdated.replace("{name}", trimmedName));
    } else {
      nextList = [...savedStudents, item];
      setSelectedSavedIdx(String(nextList.length - 1));
      showToast(t.tuition.toastStudentSaved.replace("{name}", trimmedName));
    }
    setSavedStudents(nextList);
    saveSavedStudents(nextList);
  }

  function handleSelectSavedStudent(idxStr: string) {
    setSelectedSavedIdx(idxStr);
    if (!idxStr) return;
    const st = savedStudents[parseInt(idxStr, 10)];
    if (!st) return;
    setStudentName(st.name || "");
    setCurriculum(st.curriculum || "");
    if (Number.isFinite(st.rate)) {
      setHourlyRate(Math.max(0, st.rate));
    }
    if (st.duration > 0) {
      const dur = roundHours(st.duration);
      setDefaultDuration(dur);
      setIsDefaultDurationCustom(!isPresetDuration(dur));
    }
    setIsTransferContentCustomized(false);
    setTransferContent(buildDefaultTransferContent(st.name || "", selectedMonth, selectedYear));
    showToast(t.tuition.toastStudentLoaded.replace("{name}", st.name));
  }

  function handleDeleteSavedStudent() {
    if (!selectedSavedIdx) {
      showToast(t.tuition.toastNoStudentSelected);
      return;
    }
    const idx = parseInt(selectedSavedIdx, 10);
    const removed = savedStudents[idx];
    const nextList = savedStudents.filter((_, i) => i !== idx);
    setSavedStudents(nextList);
    saveSavedStudents(nextList);
    setSelectedSavedIdx("");
    showToast(
      t.tuition.toastStudentRemoved.replace(
        "{name}",
        removed?.name || t.tuition.studentNameFallback,
      ),
    );
  }

  function applyWeeklyPreset(days: number[]) {
    const customFlag = isDefaultDurationCustom || !isPresetDuration(defaultDuration);
    setActivePresetDays([...days]);
    setSessionMap(
      buildPresetSessionsMap(selectedYear, selectedMonth, days, defaultDuration, customFlag),
    );
    showToast(t.tuition.toastPresetWeekly);
  }

  function applyFullMonthPreset() {
    const customFlag = isDefaultDurationCustom || !isPresetDuration(defaultDuration);
    setActivePresetDays("all");
    setSessionMap(
      buildPresetSessionsMap(selectedYear, selectedMonth, "all", defaultDuration, customFlag),
    );
    showToast(t.tuition.toastPresetFullMonth);
  }

  function clearSelectedSessions() {
    setActivePresetDays(null);
    setSessionMap(new Map());
    showToast(t.tuition.toastClearedSessions);
  }

  function applyDefaultDurationToAll() {
    const customFlag = isDefaultDurationCustom || !isPresetDuration(defaultDuration);
    setSessionMap((prev) => {
      const next = new Map<string, TuitionSessionItem>();
      prev.forEach((sess, key) => {
        next.set(key, {
          ...sess,
          duration: defaultDuration,
          isCustomDuration: customFlag,
        });
      });
      return next;
    });
    setTbdSessions((prev) =>
      prev.map((item) => ({
        ...item,
        duration: defaultDuration,
        isCustomDuration: customFlag,
      })),
    );
    showToast(t.tuition.toastAppliedAll.replace("{hours}", formatHours(defaultDuration)));
  }

  function toggleCalendarDay(day: number) {
    setActivePresetDays(null);
    const key = formatTuitionDateKey(selectedYear, selectedMonth, day);
    setSessionMap((prev) => {
      const next = new Map(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.set(key, {
          duration: defaultDuration,
          free: false,
          extraFreeHours: 0,
          isCustomDuration: isDefaultDurationCustom || !isPresetDuration(defaultDuration),
        });
      }
      return next;
    });
  }

  function updateDatedSession(
    key: string,
    updater: (cur: TuitionSessionItem) => TuitionSessionItem | null,
  ) {
    setSessionMap((prev) => {
      const cur = prev.get(key);
      if (!cur) return prev;
      const next = new Map(prev);
      const updated = updater(cur);
      if (updated === null) {
        next.delete(key);
      } else {
        next.set(key, updated);
      }
      return next;
    });
  }

  function addTbdSession() {
    const id = nextTbdIdRef.current++;
    setTbdSessions((prev) => [
      ...prev,
      {
        id,
        label: t.tuition.tbdDefaultName.replace("{index}", String(prev.length + 1)),
        duration: defaultDuration,
        free: false,
        extraFreeHours: 0,
        isCustomDuration: isDefaultDurationCustom || !isPresetDuration(defaultDuration),
      },
    ]);
    showToast(t.tuition.tbdToastAdded);
  }

  function updateTbdSession(
    id: number,
    updater: (cur: TuitionTbdSessionItem) => TuitionTbdSessionItem,
  ) {
    setTbdSessions((prev) => prev.map((item) => (item.id === id ? updater(item) : item)));
  }

  function removeTbdSession(id: number) {
    setTbdSessions((prev) => prev.filter((item) => item.id !== id));
  }

  function handleDiscountNoteChange(val: string) {
    const limited = enforceWordLimit(val, DISCOUNT_NOTE_MAX_WORDS);
    if (limited !== val) {
      showToast(
        t.tuition.discountNoteMaxToast.replace("{max}", String(DISCOUNT_NOTE_MAX_WORDS)),
      );
    }
    setDiscountNote(limited);
  }

  function clearDiscount() {
    setDiscountValue(0);
    setDiscountNote("");
    showToast(t.tuition.toastDiscountCleared);
  }

  function updateSlipColorChannel(channel: "r" | "g" | "b", value: number) {
    const currentHex = normalizeHex(
      slipColors[activeColorKey],
      DEFAULT_SLIP_COLORS[activeColorKey],
    );
    const rgb = hexToRgb(currentHex);
    const nextRgb = {
      ...rgb,
      [channel]: clampByte(value),
    };
    const nextHex = rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b);
    setSlipColors((prev) => ({ ...prev, [activeColorKey]: nextHex }));
  }

  async function handleCopyText(text: string, successMsg: string) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const temp = document.createElement("textarea");
        temp.value = text;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
      }
      showToast(successMsg);
    } catch {
      showToast(t.tuition.toastCopyFailed);
    }
  }

  async function handleExportPng() {
    if (exportingPng) return;
    setExportingPng(true);
    try {
      await downloadTuitionSlipPng({
        locale,
        t: t.tuition,
        studentName,
        curriculum,
        createdDateIso,
        month: selectedMonth,
        year: selectedYear,
        hourlyRate,
        discountType,
        discountValue,
        discountNote,
        bankName,
        accountNo,
        accountName,
        transferContent,
        vietQrPayload,
        sessions: sessionMap,
        tbdSessions,
        summary,
        colors: slipColors,
      });
      showToast(t.tuition.exportSuccess);
    } catch {
      showToast(t.tuition.exportError);
    } finally {
      setExportingPng(false);
    }
  }

  const activeHex = normalizeHex(slipColors[activeColorKey], DEFAULT_SLIP_COLORS[activeColorKey]);
  const activeRgb = hexToRgb(activeHex);

  const lmsSelectId = `${baseId}-lms-student`;
  const savedSelectId = `${baseId}-saved-student`;
  const studentNameId = `${baseId}-student-name`;
  const curriculumId = `${baseId}-curriculum`;
  const issueDateId = `${baseId}-issue-date`;
  const monthId = `${baseId}-month`;
  const yearId = `${baseId}-year`;
  const hourlyRateId = `${baseId}-hourly-rate`;
  const defaultDurId = `${baseId}-default-duration`;
  const discountTypeId = `${baseId}-discount-type`;
  const discountValId = `${baseId}-discount-val`;
  const discountNoteId = `${baseId}-discount-note`;
  const bankSelectId = `${baseId}-bank`;
  const accNoId = `${baseId}-acc-no`;
  const accNameId = `${baseId}-acc-name`;
  const transferId = `${baseId}-transfer`;
  const colorNativeId = `${baseId}-color-native`;
  const colorHexId = `${baseId}-color-hex`;

  const isPresetMatch = (preset: "135" | "246" | "60" | "all") => {
    if (preset === "all") return activePresetDays === "all";
    if (!Array.isArray(activePresetDays)) return false;
    const joined = activePresetDays.join(",");
    if (preset === "135") return joined === "1,3,5";
    if (preset === "246") return joined === "2,4,6";
    return joined === "6,0";
  };

  function renderDurationSummary(sess: TuitionSessionItem) {
    if (sess.free) {
      return t.tuition.summaryFree.replace("{hours}", formatHours(sess.duration));
    }
    if (sess.extraFreeHours > 0) {
      return t.tuition.summaryMixed
        .replace("{hours}", formatHours(sess.duration))
        .replace("{extra}", formatHours(sess.extraFreeHours));
    }
    return t.tuition.summaryPaid.replace("{hours}", formatHours(sess.duration));
  }

  return (
    <div className="space-y-5">
      {/* Scoped Slip Theme & Print Styles */}
      <style>{`
        #invoiceSheet {
          background-color: var(--slip-bg, #ffffff);
          border-color: var(--slip-border, #e2e8f0);
        }
        #invoiceSheet .slip-card-bg {
          background-color: var(--slip-card-bg, #ffffff) !important;
          border-color: var(--slip-border, #e2e8f0) !important;
        }
        #invoiceSheet .slip-primary-bg {
          background-color: var(--slip-primary, #0f172a) !important;
          color: var(--slip-primary-text, #ffffff) !important;
        }
        #invoiceSheet .slip-primary-muted {
          color: var(--slip-primary-muted, #94a3b8) !important;
        }
        #invoiceSheet .slip-primary-border {
          border-color: var(--slip-primary-border, rgba(255, 255, 255, 0.12)) !important;
        }
        #invoiceSheet .slip-primary-chip {
          background-color: var(--slip-primary-chip, rgba(255, 255, 255, 0.12)) !important;
          color: var(--slip-primary-text, #ffffff) !important;
        }
        #invoiceSheet .slip-surface {
          background-color: var(--slip-surface, #f8fafc) !important;
        }
        #invoiceSheet .slip-text-main {
          color: var(--slip-text-main, #0f172a) !important;
        }
        #invoiceSheet .slip-text-muted {
          color: var(--slip-text-muted, #64748b) !important;
        }
        #invoiceSheet .slip-highlight-text {
          color: var(--slip-highlight, #fbbf24) !important;
        }
        #invoiceSheet .slip-free-bg {
          background-color: var(--slip-free, #059669) !important;
          color: var(--slip-free-text, #ffffff) !important;
        }
        #invoiceSheet .slip-free-text {
          color: var(--slip-free, #059669) !important;
        }
        #invoiceSheet .slip-free-panel {
          background-color: var(--slip-free-tint, rgba(5, 150, 105, 0.08)) !important;
          border-color: var(--slip-free-border, rgba(5, 150, 105, 0.28)) !important;
        }
        #invoiceSheet .slip-free-badge {
          background-color: var(--slip-free-badge, rgba(5, 150, 105, 0.16)) !important;
          color: var(--slip-free, #059669) !important;
        }
        #invoiceSheet .slip-free-ring {
          border: 2px solid var(--slip-free, #059669) !important;
        }
        #invoiceSheet .slip-free-ring-sm {
          border: 1px solid var(--slip-free, #059669) !important;
        }
        #invoiceSheet .slip-free-chip {
          background-color: var(--slip-free-chip, rgba(255, 255, 255, 0.2)) !important;
          color: var(--slip-free-text, #ffffff) !important;
        }
        #invoiceSheet .slip-flex-text {
          color: var(--slip-flex, #7c3aed) !important;
        }
        #invoiceSheet .slip-flex-panel {
          background-color: var(--slip-flex-tint, rgba(124, 58, 237, 0.08)) !important;
          border-color: var(--slip-flex-border, rgba(124, 58, 237, 0.28)) !important;
        }
        #invoiceSheet .slip-flex-badge {
          background-color: var(--slip-flex-badge, rgba(124, 58, 237, 0.16)) !important;
          color: var(--slip-flex, #7c3aed) !important;
        }
        #invoiceSheet .slip-discount-text {
          color: var(--slip-discount-text, #e11d48) !important;
        }
        #invoiceSheet .slip-discount-panel {
          background-color: var(--slip-discount-tint, rgba(225, 29, 72, 0.08)) !important;
          border-color: var(--slip-discount-border, rgba(225, 29, 72, 0.28)) !important;
        }
        @media print {
          #invoiceSheet {
            margin: 0 auto !important;
            padding: 28px !important;
            box-shadow: none !important;
            width: 100% !important;
            max-width: 820px !important;
            border-radius: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Floating Toast */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed right-5 top-5 z-50 flex items-center gap-2 rounded-xl border border-vibe-border bg-vibe-ink px-4 py-3 text-xs font-semibold text-vibe-surface shadow-xl"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Action Toolbar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-vibe-border bg-vibe-surface px-4 py-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <div className="vibe-brand-bg flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs">
            <Receipt className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-bold text-vibe-ink">{t.tuition.appTitle}</div>
            <div className="truncate text-xs text-vibe-sub">{t.tuition.appSubtitle}</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleExportPng()}
            className="vibe-btn-primary vibe-btn-sm"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingPng ? t.tuition.exportingPng : t.tuition.exportPng}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="vibe-btn-secondary vibe-btn-sm"
          >
            <Printer className="h-3.5 w-3.5" />
            {t.tuition.printPdf}
          </button>
        </div>
      </div>

      {/* Main 12-Column Split Workspace */}
      <div
        className={`grid grid-cols-1 items-start gap-6 ${
          compact ? "xl:grid-cols-12" : "lg:grid-cols-12"
        }`}
      >
        {/* LEFT COLUMN: CONTROLS */}
        <div
          className={`no-print space-y-5 ${compact ? "xl:col-span-5" : "lg:col-span-5"}`}
        >
          {/* Section 1: Student Details & Saved Profiles */}
          <section className="rounded-2xl border border-vibe-border bg-vibe-surface p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-3">
              <div className="flex items-center gap-2">
                <UserCircle className="h-4 w-4 text-vibe-brand" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-vibe-ink">
                  {t.tuition.studentSectionTitle}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveCurrentStudent}
                  className="vibe-btn-secondary vibe-btn-sm"
                >
                  <Save className="h-3.5 w-3.5" />
                  {t.tuition.saveStudentBtn}
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSavedStudent}
                  aria-label={t.tuition.deleteSavedStudentTitle}
                  title={t.tuition.deleteSavedStudentTitle}
                  className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {students.length > 0 && (
              <div className="space-y-2 rounded-xl border border-vibe-border bg-vibe-canvas p-3">
                <label
                  htmlFor={lmsSelectId}
                  className="block text-xs font-semibold text-vibe-brand"
                >
                  {t.tuition.lmsPickerLabel.replace("{count}", String(students.length))}
                </label>
                <select
                  id={lmsSelectId}
                  value={selectedLmsStudentId}
                  onChange={(e) => handleSelectLmsStudent(e.target.value)}
                  className="vibe-select vibe-select-sm font-semibold"
                >
                  <option value="">{t.tuition.lmsPickerDefault}</option>
                  {students.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.classroom ? `${st.name} (${st.classroom})` : st.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!selectedLmsStudentId || loadingAttendance}
                  onClick={() => void handleLoadAttendance()}
                  className="vibe-btn-secondary vibe-btn-sm w-full justify-center"
                >
                  <CalendarCheck className="h-3.5 w-3.5" />
                  {loadingAttendance ? t.tuition.loadingAttendance : t.tuition.loadAttendanceBtn}
                </button>
                {attendanceNotice && (
                  <p
                    className={`font-tabular text-xs font-semibold ${
                      attendanceNotice.kind === "success"
                        ? "text-emerald-700 dark:text-emerald-300"
                        : attendanceNotice.kind === "warning"
                          ? "text-amber-700 dark:text-amber-300"
                          : "text-rose-600 dark:text-rose-400"
                    }`}
                  >
                    {attendanceNotice.text}
                  </p>
                )}
              </div>
            )}

            <div className="min-w-0">
              <label
                htmlFor={savedSelectId}
                className="mb-1.5 block text-xs font-semibold text-vibe-sub"
              >
                {t.tuition.savedStudentsLabel}
              </label>
              <select
                id={savedSelectId}
                value={selectedSavedIdx}
                onChange={(e) => handleSelectSavedStudent(e.target.value)}
                className="vibe-select vibe-select-sm font-semibold"
              >
                <option value="">{t.tuition.savedStudentsDefault}</option>
                {savedStudents.map((st, idx) => {
                  const cur = st.curriculum.trim();
                  const shortCur = cur.length > 26 ? `${cur.slice(0, 26)}...` : cur;
                  return (
                    <option key={`${st.name}-${idx}`} value={String(idx)}>
                      {shortCur ? `${st.name} — ${shortCur}` : st.name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-3">
              <div className="min-w-0">
                <label
                  htmlFor={studentNameId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.studentNameLabel}
                </label>
                <input
                  id={studentNameId}
                  type="text"
                  value={studentName}
                  onChange={(e) => handleStudentNameChange(e.target.value)}
                  placeholder={t.tuition.studentNamePlaceholder}
                  className="vibe-input font-semibold"
                />
              </div>

              <div className="min-w-0">
                <label
                  htmlFor={curriculumId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.curriculumLabel}
                </label>
                <input
                  id={curriculumId}
                  type="text"
                  value={curriculum}
                  onChange={(e) => setCurriculum(e.target.value)}
                  placeholder={t.tuition.curriculumPlaceholder}
                  className="vibe-input"
                />
              </div>

              <div className="min-w-0">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor={issueDateId} className="text-xs font-semibold text-vibe-ink">
                    {t.tuition.issueDateLabel}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCreatedDateIso(getTodayLocalIso());
                      showToast(t.tuition.toastTodaySet);
                    }}
                    className="vibe-link text-xs font-semibold"
                  >
                    {t.tuition.setTodayBtn}
                  </button>
                </div>
                <input
                  id={issueDateId}
                  type="date"
                  value={createdDateIso}
                  onChange={(e) => setCreatedDateIso(e.target.value)}
                  className="vibe-input font-tabular font-semibold"
                />
              </div>
            </div>
          </section>

          {/* Section 2: Billing Period & Schedule */}
          <section className="rounded-2xl border border-vibe-border bg-vibe-surface p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-3">
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-vibe-brand" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-vibe-ink">
                  {t.tuition.periodSectionTitle}
                </h2>
              </div>
              <span className="rounded-full border border-vibe-border bg-vibe-canvas px-2.5 py-1 font-tabular text-xs font-semibold text-vibe-sub">
                {periodLabel}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 [&>*]:min-w-0">
              <div>
                <label
                  htmlFor={monthId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.monthLabel}
                </label>
                <select
                  id={monthId}
                  value={selectedMonth}
                  onChange={(e) =>
                    handlePeriodChange(parseInt(e.target.value, 10) || selectedMonth, selectedYear)
                  }
                  className="vibe-select vibe-select-sm font-semibold"
                >
                  {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => (
                    <option key={m} value={m}>
                      {t.tuition.monthOptionPrefix.replace(
                        "{month}",
                        formatTuitionMonthName(m, locale),
                      )}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor={yearId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.yearLabel}
                </label>
                <select
                  id={yearId}
                  value={selectedYear}
                  onChange={(e) =>
                    handlePeriodChange(selectedMonth, parseInt(e.target.value, 10) || selectedYear)
                  }
                  className="vibe-select vibe-select-sm font-semibold"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {t.tuition.yearOptionPrefix.replace("{year}", String(y))}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <div>
                <label
                  htmlFor={hourlyRateId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.hourlyRateLabel}
                </label>
                <div className="relative">
                  <input
                    id={hourlyRateId}
                    type="number"
                    min={0}
                    step={10000}
                    inputMode="numeric"
                    value={hourlyRate}
                    onChange={(e) => setHourlyRate(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="vibe-input vibe-input-sm pr-14 font-mono font-bold"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-vibe-dim">
                    {t.tuition.currencyPerHourUnit}
                  </span>
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor={defaultDurId} className="text-xs font-semibold text-vibe-ink">
                    {t.tuition.defaultDurationLabel}
                  </label>
                  <button
                    type="button"
                    title={t.tuition.applyToAllTitle}
                    onClick={applyDefaultDurationToAll}
                    className="vibe-link text-xs font-semibold"
                  >
                    {t.tuition.applyToAllBtn}
                  </button>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    id={defaultDurId}
                    value={
                      isDefaultDurationCustom || !isPresetDuration(defaultDuration)
                        ? "custom"
                        : String(roundHours(defaultDuration))
                    }
                    onChange={(e) => {
                      if (e.target.value === "custom") {
                        setIsDefaultDurationCustom(true);
                      } else {
                        setIsDefaultDurationCustom(false);
                        setDefaultDuration(roundHours(e.target.value) || 1.5);
                      }
                    }}
                    className="vibe-select vibe-select-sm flex-1 font-semibold"
                  >
                    {DURATION_PRESETS.map((p) => (
                      <option key={p} value={String(p)}>
                        {(p === 1
                          ? t.tuition.durationHourOptionSingular
                          : t.tuition.durationHoursOption
                        )
                          .replace("{hours}", p.toFixed(1))
                          .replace("{mins}", String(Math.round(p * 60)))}
                      </option>
                    ))}
                    <option value="custom">{t.tuition.durationCustomOption}</option>
                  </select>
                  {(isDefaultDurationCustom || !isPresetDuration(defaultDuration)) && (
                    <div className="relative w-20 shrink-0">
                      <input
                        type="number"
                        min={0.25}
                        max={24}
                        step={0.25}
                        aria-label={t.tuition.defaultDurationLabel}
                        value={defaultDuration}
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          if (!Number.isNaN(parsed) && parsed > 0) {
                            setDefaultDuration(roundHours(parsed));
                          }
                        }}
                        className="vibe-input vibe-input-sm pr-6 text-center font-mono font-bold"
                      />
                      <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-xs font-semibold text-vibe-dim">
                        {t.tuition.hoursShort}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Quick Weekly Presets */}
            <div className="space-y-2 pt-1">
              <span className="block text-xs font-semibold uppercase tracking-wider text-vibe-sub">
                {t.tuition.quickPresetsLabel}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={isPresetMatch("135")}
                  onClick={() => applyWeeklyPreset([1, 3, 5])}
                  className={`vibe-pill ${isPresetMatch("135") ? "vibe-pill-active" : ""}`}
                >
                  {t.tuition.presetMonWedFri}
                </button>
                <button
                  type="button"
                  aria-pressed={isPresetMatch("246")}
                  onClick={() => applyWeeklyPreset([2, 4, 6])}
                  className={`vibe-pill ${isPresetMatch("246") ? "vibe-pill-active" : ""}`}
                >
                  {t.tuition.presetTueThuSat}
                </button>
                <button
                  type="button"
                  aria-pressed={isPresetMatch("60")}
                  onClick={() => applyWeeklyPreset([6, 0])}
                  className={`vibe-pill ${isPresetMatch("60") ? "vibe-pill-active" : ""}`}
                >
                  {t.tuition.presetSatSun}
                </button>
                <button
                  type="button"
                  aria-pressed={isPresetMatch("all")}
                  onClick={applyFullMonthPreset}
                  className={`vibe-pill ${isPresetMatch("all") ? "vibe-pill-active" : ""}`}
                >
                  {t.tuition.presetFullMonth}
                </button>
                <button
                  type="button"
                  onClick={clearSelectedSessions}
                  className="vibe-btn-danger vibe-btn-sm ml-auto"
                >
                  {t.tuition.presetClear}
                </button>
              </div>
            </div>

            {/* Interactive Calendar Picker */}
            <div className="rounded-2xl border border-vibe-border bg-vibe-canvas p-3">
              <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-vibe-sub">
                {weekdaysShort.map((wd, idx) => (
                  <span
                    key={`${wd}-${idx}`}
                    className={
                      idx === 5
                        ? "text-vibe-brand"
                        : idx === 6
                          ? "text-rose-600 dark:text-rose-400"
                          : ""
                    }
                  >
                    {wd}
                  </span>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {Array.from({ length: firstWeekdayOffset }, (_, i) => (
                  <div
                    key={`empty-${i}`}
                    className="h-12 rounded-xl bg-vibe-muted/60"
                    aria-hidden="true"
                  />
                ))}
                {Array.from({ length: totalDays }, (_, idx) => {
                  const day = idx + 1;
                  const key = formatTuitionDateKey(selectedYear, selectedMonth, day);
                  const sess = sessionMap.get(key);
                  if (sess?.free) {
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed="true"
                        onClick={() => toggleCalendarDay(day)}
                        className="flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl bg-emerald-600 text-white shadow-xs transition hover:bg-emerald-700"
                      >
                        <span className="text-xs font-extrabold leading-none">{day}</span>
                        <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-tabular text-[9px] font-bold leading-none">
                          {formatHours(sess.duration)}
                          {t.tuition.hoursShort}
                        </span>
                      </button>
                    );
                  }
                  if (sess && sess.extraFreeHours > 0) {
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed="true"
                        onClick={() => toggleCalendarDay(day)}
                        className="vibe-brand-bg flex h-12 flex-col justify-between overflow-hidden rounded-xl border-2 border-emerald-500 text-white shadow-xs transition"
                      >
                        <div className="flex flex-1 flex-col items-center justify-center leading-tight">
                          <span className="text-[11px] font-extrabold leading-none">{day}</span>
                          <span className="font-tabular text-[9.5px] font-semibold text-amber-300 leading-tight">
                            {formatHours(sess.duration)}
                            {t.tuition.hoursShort}
                          </span>
                        </div>
                        <div className="w-full bg-emerald-600 py-0.5 text-center font-tabular text-[8.5px] font-extrabold leading-none text-white">
                          +{formatHours(sess.extraFreeHours)}
                          {t.tuition.hoursShort}
                        </div>
                      </button>
                    );
                  }
                  if (sess) {
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed="true"
                        onClick={() => toggleCalendarDay(day)}
                        className="vibe-brand-bg flex h-12 flex-col items-center justify-center gap-0.5 rounded-xl text-white shadow-xs transition"
                      >
                        <span className="text-xs font-extrabold leading-none">{day}</span>
                        <span className="font-tabular text-[10px] font-semibold text-amber-300 leading-none">
                          {formatHours(sess.duration)}
                          {t.tuition.hoursShort}
                        </span>
                      </button>
                    );
                  }
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed="false"
                      onClick={() => toggleCalendarDay(day)}
                      className="flex h-12 items-center justify-center rounded-xl border border-vibe-border bg-vibe-surface text-xs font-semibold text-vibe-ink transition hover:bg-vibe-muted"
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-center text-[11px] italic text-vibe-dim">
                {t.tuition.calendarHint}
              </p>
            </div>

            {/* Individual Session Customization */}
            <div className="border-t border-vibe-border pt-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-vibe-ink">
                  {t.tuition.customizeSessionsLabel}
                </span>
                <span className="font-tabular text-xs font-bold text-vibe-sub">
                  {sortedSessionEntries.length}{" "}
                  {pickCountUnit(
                    sortedSessionEntries.length,
                    t.tuition.sessionSingular,
                    t.tuition.sessionsUnit,
                    locale,
                  )}
                </span>
              </div>
              <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {sortedSessionEntries.length === 0 ? (
                  <p className="py-2 text-center text-xs italic text-vibe-dim">
                    {t.tuition.noSessionsSelected}
                  </p>
                ) : (
                  sortedSessionEntries.map(([key, sess]) => {
                    const [sy, sm, sd] = key.split("-");
                    const dObj = new Date(
                      parseInt(sy, 10),
                      parseInt(sm, 10) - 1,
                      parseInt(sd, 10),
                    );
                    const dayLabel = `${weekdaysFull[dObj.getDay()] ?? ""}, ${sd}/${sm}`;
                    const showCustom = sess.isCustomDuration || !isPresetDuration(sess.duration);
                    const selectVal = showCustom ? "custom" : String(roundHours(sess.duration));

                    return (
                      <div
                        key={key}
                        className={`space-y-2 rounded-xl border p-2.5 transition ${
                          sess.free
                            ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/30"
                            : "border-vibe-border bg-vibe-canvas"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-bold ${
                                sess.free
                                  ? "text-emerald-800 dark:text-emerald-300"
                                  : "text-vibe-ink"
                              }`}
                            >
                              {dayLabel}
                            </div>
                            <div
                              className={`font-tabular text-[11px] font-semibold ${
                                sess.free
                                  ? "text-emerald-700 dark:text-emerald-400"
                                  : "text-vibe-sub"
                              }`}
                            >
                              {renderDurationSummary(sess)}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              aria-pressed={sess.free}
                              onClick={() =>
                                updateDatedSession(key, (cur) => ({
                                  ...cur,
                                  free: !cur.free,
                                  extraFreeHours: !cur.free ? 0 : cur.extraFreeHours,
                                }))
                              }
                              className={`vibe-pill ${sess.free ? "vibe-pill-active" : ""}`}
                            >
                              {sess.free ? t.tuition.sessionFreeToggle : t.tuition.sessionPaidToggle}
                            </button>
                            <button
                              type="button"
                              aria-label={t.tuition.removeSessionTitle}
                              title={t.tuition.removeSessionTitle}
                              onClick={() => {
                                setActivePresetDays(null);
                                updateDatedSession(key, () => null);
                              }}
                              className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-vibe-border/70 pt-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-vibe-sub">
                              {t.tuition.durationLabel}:
                            </span>
                            <select
                              aria-label={`${t.tuition.durationLabel} ${dayLabel}`}
                              value={selectVal}
                              onChange={(e) => {
                                if (e.target.value === "custom") {
                                  updateDatedSession(key, (cur) => ({
                                    ...cur,
                                    isCustomDuration: true,
                                  }));
                                } else {
                                  updateDatedSession(key, (cur) => ({
                                    ...cur,
                                    isCustomDuration: false,
                                    duration: roundHours(e.target.value) || defaultDuration,
                                  }));
                                }
                              }}
                              className="vibe-select vibe-select-sm w-auto font-bold"
                            >
                              {DURATION_PRESETS.map((p) => (
                                <option key={p} value={String(p)}>
                                  {p.toFixed(1)}
                                  {t.tuition.hoursShort}
                                </option>
                              ))}
                              <option value="custom">{t.tuition.durationCustomOption}</option>
                            </select>
                            {showCustom && (
                              <div className="relative w-20">
                                <input
                                  type="number"
                                  min={0.25}
                                  max={24}
                                  step={0.25}
                                  aria-label={`${t.tuition.durationLabel} ${dayLabel}`}
                                  value={sess.duration}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    if (!Number.isNaN(parsed) && parsed >= 0) {
                                      updateDatedSession(key, (cur) => ({
                                        ...cur,
                                        duration: roundHours(parsed),
                                      }));
                                    }
                                  }}
                                  className="vibe-input vibe-input-sm pr-5 text-center font-mono font-bold"
                                />
                                <span className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[10px] font-semibold text-vibe-dim">
                                  {t.tuition.hoursShort}
                                </span>
                              </div>
                            )}
                          </div>

                          {!sess.free && (
                            <div className="ml-auto flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                {t.tuition.extraMakeupLabel}:
                              </span>
                              <div className="relative w-20">
                                <input
                                  type="number"
                                  min={0}
                                  max={12}
                                  step={0.25}
                                  placeholder="0"
                                  aria-label={`${t.tuition.extraMakeupLabel} ${dayLabel}`}
                                  value={sess.extraFreeHours > 0 ? sess.extraFreeHours : ""}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    updateDatedSession(key, (cur) => ({
                                      ...cur,
                                      extraFreeHours:
                                        !Number.isNaN(parsed) && parsed > 0
                                          ? roundHours(parsed)
                                          : 0,
                                    }));
                                  }}
                                  className="vibe-input vibe-input-sm pr-5 text-center font-mono font-bold"
                                />
                                <span className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  {t.tuition.hoursShort}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Flexible / TBD Sessions */}
            <div className="border-t border-vibe-border pt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Clock className="h-4 w-4 text-purple-600 dark:text-purple-400" />
                  <span className="text-xs font-bold text-vibe-ink">
                    {t.tuition.tbdSectionTitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addTbdSession}
                  className="vibe-btn-primary vibe-btn-sm"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t.tuition.tbdAddBtn}
                </button>
              </div>

              {tbdSessions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-vibe-border bg-vibe-canvas px-3 py-2.5 text-center text-xs italic text-vibe-dim">
                  {t.tuition.tbdEmpty}
                </p>
              ) : (
                <div className="space-y-2">
                  {tbdSessions.map((item) => {
                    const showCustom =
                      item.isCustomDuration || !isPresetDuration(item.duration);
                    const selectVal = showCustom ? "custom" : String(roundHours(item.duration));
                    return (
                      <div
                        key={item.id}
                        className={`space-y-2 rounded-xl border p-2.5 ${
                          item.free
                            ? "border-emerald-300 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-950/30"
                            : "border-purple-200 bg-purple-50/50 dark:border-purple-800/60 dark:bg-purple-950/25"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            aria-label={t.tuition.tbdPlaceholder}
                            placeholder={t.tuition.tbdPlaceholder}
                            value={item.label}
                            onChange={(e) =>
                              updateTbdSession(item.id, (cur) => ({
                                ...cur,
                                label: e.target.value,
                              }))
                            }
                            className="vibe-input vibe-input-sm flex-1 font-semibold"
                          />
                          <button
                            type="button"
                            aria-pressed={item.free}
                            onClick={() =>
                              updateTbdSession(item.id, (cur) => ({
                                ...cur,
                                free: !cur.free,
                                extraFreeHours: !cur.free ? 0 : cur.extraFreeHours,
                              }))
                            }
                            className={`vibe-pill shrink-0 ${item.free ? "vibe-pill-active" : ""}`}
                          >
                            {item.free ? t.tuition.sessionFreeToggle : t.tuition.sessionPaidToggle}
                          </button>
                          <button
                            type="button"
                            aria-label={t.tuition.tbdRemoveTitle}
                            title={t.tuition.tbdRemoveTitle}
                            onClick={() => removeTbdSession(item.id)}
                            className="vibe-icon-btn vibe-icon-btn-sm vibe-icon-btn-danger shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 border-t border-vibe-border/70 pt-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] font-semibold text-vibe-sub">
                              {t.tuition.durationLabel}:
                            </span>
                            <select
                              aria-label={`${t.tuition.durationLabel} ${item.label}`}
                              value={selectVal}
                              onChange={(e) => {
                                if (e.target.value === "custom") {
                                  updateTbdSession(item.id, (cur) => ({
                                    ...cur,
                                    isCustomDuration: true,
                                  }));
                                } else {
                                  updateTbdSession(item.id, (cur) => ({
                                    ...cur,
                                    isCustomDuration: false,
                                    duration: roundHours(e.target.value) || defaultDuration,
                                  }));
                                }
                              }}
                              className="vibe-select vibe-select-sm w-auto font-bold"
                            >
                              {DURATION_PRESETS.map((p) => (
                                <option key={p} value={String(p)}>
                                  {p.toFixed(1)}
                                  {t.tuition.hoursShort}
                                </option>
                              ))}
                              <option value="custom">{t.tuition.durationCustomOption}</option>
                            </select>
                            {showCustom && (
                              <div className="relative w-20">
                                <input
                                  type="number"
                                  min={0.25}
                                  max={24}
                                  step={0.25}
                                  aria-label={`${t.tuition.durationLabel} ${item.label}`}
                                  value={item.duration}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    if (!Number.isNaN(parsed) && parsed >= 0) {
                                      updateTbdSession(item.id, (cur) => ({
                                        ...cur,
                                        duration: roundHours(parsed),
                                      }));
                                    }
                                  }}
                                  className="vibe-input vibe-input-sm pr-5 text-center font-mono font-bold"
                                />
                                <span className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[10px] font-semibold text-vibe-dim">
                                  {t.tuition.hoursShort}
                                </span>
                              </div>
                            )}
                          </div>

                          {!item.free && (
                            <div className="ml-auto flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                {t.tuition.extraMakeupLabel}:
                              </span>
                              <div className="relative w-20">
                                <input
                                  type="number"
                                  min={0}
                                  max={12}
                                  step={0.25}
                                  placeholder="0"
                                  aria-label={`${t.tuition.extraMakeupLabel} ${item.label}`}
                                  value={item.extraFreeHours > 0 ? item.extraFreeHours : ""}
                                  onChange={(e) => {
                                    const parsed = parseFloat(e.target.value);
                                    updateTbdSession(item.id, (cur) => ({
                                      ...cur,
                                      extraFreeHours:
                                        !Number.isNaN(parsed) && parsed > 0
                                          ? roundHours(parsed)
                                          : 0,
                                    }));
                                  }}
                                  className="vibe-input vibe-input-sm pr-5 text-center font-mono font-bold"
                                />
                                <span className="pointer-events-none absolute inset-y-0 right-1.5 flex items-center text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                  {t.tuition.hoursShort}
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        <div
                          className={`font-tabular text-[11px] font-semibold ${
                            item.free
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-purple-700 dark:text-purple-300"
                          }`}
                        >
                          {renderDurationSummary(item)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Section 3: Discount / Adjustment */}
          <section className="rounded-2xl border border-vibe-border bg-vibe-surface p-5 shadow-xs space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-3">
              <div className="flex items-center gap-2">
                <Tag className="h-4 w-4 text-vibe-brand" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-vibe-ink">
                  {t.tuition.discountSectionTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={clearDiscount}
                className="vibe-btn-ghost vibe-btn-sm"
              >
                {t.tuition.clearDiscountBtn}
              </button>
            </div>

            <div className="grid grid-cols-12 gap-2.5 [&>*]:min-w-0">
              <div className="col-span-5">
                <label
                  htmlFor={discountTypeId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.discountTypeLabel}
                </label>
                <select
                  id={discountTypeId}
                  value={discountType}
                  onChange={(e) => {
                    const nextType: DiscountType =
                      e.target.value === "percent" ? "percent" : "amount";
                    setDiscountType(nextType);
                    if (nextType === "percent" && discountValue > 100) {
                      setDiscountValue(100);
                    }
                  }}
                  className="vibe-select vibe-select-sm font-semibold"
                >
                  <option value="amount">{t.tuition.discountTypeAmount}</option>
                  <option value="percent">{t.tuition.discountTypePercent}</option>
                </select>
              </div>
              <div className="col-span-7">
                <label
                  htmlFor={discountValId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.discountValueLabel}
                </label>
                <div className="relative">
                  <input
                    id={discountValId}
                    type="number"
                    min={0}
                    max={discountType === "percent" ? 100 : undefined}
                    step={discountType === "percent" ? 1 : 10000}
                    inputMode="numeric"
                    value={discountValue}
                    onChange={(e) => {
                      let val = Math.max(0, parseFloat(e.target.value) || 0);
                      if (discountType === "percent" && val > 100) val = 100;
                      setDiscountValue(val);
                    }}
                    className="vibe-input vibe-input-sm pr-12 font-mono font-bold"
                  />
                  <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-vibe-dim">
                    {discountType === "percent" ? "%" : t.tuition.currencyShortUnit}
                  </span>
                </div>
              </div>
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor={discountNoteId} className="text-xs font-semibold text-vibe-ink">
                  {t.tuition.discountNoteLabel}
                </label>
                <span
                  className={`font-tabular text-[11px] font-semibold ${
                    discountWordCount >= DISCOUNT_NOTE_MAX_WORDS
                      ? "text-rose-600 dark:text-rose-400"
                      : discountWordCount >= DISCOUNT_NOTE_MAX_WORDS - 3
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-vibe-dim"
                  }`}
                >
                  {t.tuition.discountNoteWords
                    .replace("{count}", String(discountWordCount))
                    .replace("{max}", String(DISCOUNT_NOTE_MAX_WORDS))}
                </span>
              </div>
              <input
                id={discountNoteId}
                type="text"
                value={discountNote}
                onChange={(e) => handleDiscountNoteChange(e.target.value)}
                placeholder={t.tuition.discountNotePlaceholder}
                className="vibe-input"
              />
            </div>
          </section>

          {/* Section 4: Payment Account */}
          <section className="rounded-2xl border border-vibe-border bg-vibe-surface p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-3">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-vibe-brand" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-vibe-ink">
                  {t.tuition.bankSectionTitle}
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {t.tuition.autoSavedLocally}
              </span>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor={bankSelectId}
                  className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                >
                  {t.tuition.bankLabel}
                </label>
                <select
                  id={bankSelectId}
                  value={bankBin}
                  onChange={(e) => setBankBin(e.target.value)}
                  className="vibe-select vibe-select-sm font-semibold"
                >
                  {VIETQR_BANKS.map((bank) => (
                    <option key={bank.bin} value={bank.bin}>
                      {bank.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <div>
                  <label
                    htmlFor={accNoId}
                    className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                  >
                    {t.tuition.accountNoLabel}
                  </label>
                  <input
                    id={accNoId}
                    type="text"
                    value={accountNo}
                    onChange={(e) => setAccountNo(e.target.value)}
                    placeholder={t.tuition.accountNoPlaceholder}
                    className="vibe-input font-mono font-bold"
                  />
                </div>
                <div>
                  <label
                    htmlFor={accNameId}
                    className="mb-1.5 block text-xs font-semibold text-vibe-ink"
                  >
                    {t.tuition.accountNameLabel}
                  </label>
                  <input
                    id={accNameId}
                    type="text"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    placeholder={t.tuition.accountNamePlaceholder}
                    className="vibe-input font-bold uppercase"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor={transferId} className="text-xs font-semibold text-vibe-ink">
                    {t.tuition.transferContentLabel}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsTransferContentCustomized(false);
                      setTransferContent(
                        buildDefaultTransferContent(studentName, selectedMonth, selectedYear),
                      );
                      showToast(t.tuition.toastTransferReset);
                    }}
                    className="vibe-link text-xs font-semibold"
                  >
                    {t.tuition.autoFillTransferBtn}
                  </button>
                </div>
                <input
                  id={transferId}
                  type="text"
                  value={transferContent}
                  onChange={(e) => {
                    setIsTransferContentCustomized(true);
                    setTransferContent(e.target.value);
                  }}
                  placeholder={`HP NGUYEN HOANG MINH T${selectedMonth} ${selectedYear}`}
                  className="vibe-input font-mono font-bold uppercase"
                />
              </div>
            </div>
          </section>

          {/* Section 5: RGB Slip Theme Color Picker */}
          <section className="rounded-2xl border border-vibe-border bg-vibe-surface p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-3">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-vibe-brand" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-vibe-ink">
                  {t.tuition.colorsSectionTitle}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSlipColors({ ...DEFAULT_SLIP_COLORS });
                  showToast(t.tuition.toastColorsReset);
                }}
                className="vibe-btn-ghost vibe-btn-sm"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.tuition.resetColorsBtn}
              </button>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-vibe-sub">
                {t.tuition.colorPresetsLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {SLIP_THEME_PRESETS.map((preset) => {
                  const presetLabel = t.tuition[preset.labelKey];
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setSlipColors({ ...DEFAULT_SLIP_COLORS, ...preset.colors });
                        showToast(t.tuition.toastPresetApplied.replace("{name}", presetLabel));
                      }}
                      className="vibe-btn-secondary vibe-btn-sm"
                    >
                      <span
                        className="inline-block h-3 w-3 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: preset.colors.primary }}
                      />
                      <span>{presetLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold uppercase tracking-wider text-vibe-sub">
                {t.tuition.colorComponentsLabel}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {SLIP_COLOR_COMPONENTS.map((comp) => {
                  const hex = slipColors[comp.key] || DEFAULT_SLIP_COLORS[comp.key];
                  const isActive = comp.key === activeColorKey;
                  const label = t.tuition[comp.labelKey];
                  return (
                    <button
                      key={comp.key}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setActiveColorKey(comp.key)}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                        isActive
                          ? "vibe-brand-bg border-vibe-primary text-white shadow-xs"
                          : "border-vibe-border bg-vibe-canvas text-vibe-ink hover:bg-vibe-muted"
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-md border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                      <span className="truncate text-[11px] font-semibold">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-vibe-border bg-vibe-canvas p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-vibe-border pb-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <label
                    htmlFor={colorNativeId}
                    title={t.tuition.pickColorTitle}
                    className="relative h-9 w-9 shrink-0 cursor-pointer overflow-hidden rounded-xl border border-vibe-border-strong shadow-xs"
                  >
                    <input
                      id={colorNativeId}
                      type="color"
                      aria-label={t.tuition.pickColorTitle}
                      value={activeHex}
                      onChange={(e) => {
                        const next = normalizeHex(
                          e.target.value,
                          DEFAULT_SLIP_COLORS[activeColorKey],
                        );
                        setSlipColors((prev) => ({ ...prev, [activeColorKey]: next }));
                      }}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                    <span className="block h-full w-full" style={{ backgroundColor: activeHex }} />
                  </label>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-bold text-vibe-ink">
                        {
                          t.tuition[
                            SLIP_COLOR_COMPONENTS.find((c) => c.key === activeColorKey)
                              ?.labelKey ?? "compPrimary"
                          ]
                        }
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const defHex = DEFAULT_SLIP_COLORS[activeColorKey];
                          setSlipColors((prev) => ({ ...prev, [activeColorKey]: defHex }));
                          const comp = SLIP_COLOR_COMPONENTS.find((c) => c.key === activeColorKey);
                          const label = comp ? t.tuition[comp.labelKey] : activeColorKey;
                          showToast(t.tuition.toastColorItemReset.replace("{label}", label));
                        }}
                        className="vibe-link shrink-0 text-[11px] font-semibold"
                      >
                        {t.tuition.resetColorItemBtn}
                      </button>
                    </div>
                    <div className="font-mono text-[11px] font-semibold text-vibe-sub">
                      rgb({activeRgb.r}, {activeRgb.g}, {activeRgb.b})
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <label htmlFor={colorHexId} className="text-[11px] font-bold text-vibe-dim">
                    HEX
                  </label>
                  <input
                    id={colorHexId}
                    type="text"
                    maxLength={7}
                    value={hexDraft}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setHexDraft(raw);
                      const clean = raw.trim();
                      const candidate = clean.startsWith("#") ? clean : `#${clean}`;
                      if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(candidate)) {
                        const normalized = normalizeHex(
                          candidate,
                          DEFAULT_SLIP_COLORS[activeColorKey],
                        );
                        setSlipColors((prev) => ({ ...prev, [activeColorKey]: normalized }));
                      }
                    }}
                    onBlur={() => setHexDraft(activeHex.toUpperCase())}
                    className="vibe-input vibe-input-sm w-24 text-center font-mono font-bold uppercase"
                  />
                </div>
              </div>

              <div className="space-y-2">
                {(
                  [
                    { ch: "r" as const, label: "R", val: activeRgb.r, color: "#ef4444", cls: "text-rose-600 dark:text-rose-400" },
                    { ch: "g" as const, label: "G", val: activeRgb.g, color: "#10b981", cls: "text-emerald-600 dark:text-emerald-400" },
                    { ch: "b" as const, label: "B", val: activeRgb.b, color: "#3b82f6", cls: "text-blue-600 dark:text-blue-400" },
                  ]
                ).map((row) => (
                  <div key={row.ch} className="flex items-center gap-2.5">
                    <span className={`w-4 text-center font-mono text-xs font-extrabold ${row.cls}`}>
                      {row.label}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={255}
                      aria-label={t.tuition.rgbChannelAria.replace("{channel}", row.label)}
                      value={row.val}
                      onChange={(e) => updateSlipColorChannel(row.ch, Number(e.target.value))}
                      className="h-2 flex-1 cursor-pointer appearance-none rounded-full"
                      style={{
                        background:
                          row.ch === "r"
                            ? `linear-gradient(to right, rgb(0, ${activeRgb.g}, ${activeRgb.b}), rgb(255, ${activeRgb.g}, ${activeRgb.b}))`
                            : row.ch === "g"
                              ? `linear-gradient(to right, rgb(${activeRgb.r}, 0, ${activeRgb.b}), rgb(${activeRgb.r}, 255, ${activeRgb.b}))`
                              : `linear-gradient(to right, rgb(${activeRgb.r}, ${activeRgb.g}, 0), rgb(${activeRgb.r}, ${activeRgb.g}, 255))`,
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      max={255}
                      aria-label={t.tuition.rgbValueAria.replace("{channel}", row.label)}
                      value={row.val}
                      onChange={(e) => updateSlipColorChannel(row.ch, Number(e.target.value))}
                      className="vibe-input vibe-input-sm w-16 text-center font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: LIVE SLIP PREVIEW */}
        <div
          className={`${
            compact ? "xl:col-span-7 xl:sticky xl:top-20" : "lg:col-span-7 lg:sticky lg:top-20"
          }`}
        >
          <div className="no-print mb-3 flex items-center justify-between px-1">
            <span className="text-xs font-bold uppercase tracking-wider text-vibe-sub">
              {t.tuition.previewHeading}
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-vibe-dim">
              <Eye className="h-3.5 w-3.5" />
              {t.tuition.autoUpdateHint}
            </span>
          </div>

          <div
            id="invoiceSheet"
            style={slipCssVars}
            className="slip-sheet relative rounded-3xl border p-6 shadow-lg sm:p-8"
          >
            {/* Header */}
            <div className="mb-5 flex flex-col items-center justify-center gap-2 border-b border-slate-200/70 pb-5 text-center">
              <span className="slip-primary-bg inline-flex items-center justify-center whitespace-nowrap rounded-full px-4 py-1.5 text-[10px] font-bold uppercase tracking-widest">
                {t.tuition.invoicePill}
              </span>
              <h3 className="slip-text-main text-center text-2xl font-extrabold tracking-tight">
                {t.tuition.periodPrefix}: {periodLabel}
              </h3>
              <div className="slip-text-muted flex flex-wrap items-center justify-center gap-2.5 text-xs font-medium">
                <span className="font-mono whitespace-nowrap">{periodRange}</span>
                <span className="inline-block h-1 w-1 rounded-full bg-slate-300" />
                <span className="font-tabular whitespace-nowrap">
                  {t.tuition.outIssueDate}{" "}
                  <strong className="slip-text-main font-mono">
                    {formatIsoToDisplayDate(createdDateIso)}
                  </strong>
                </span>
              </div>
            </div>

            {/* Student & Curriculum Card */}
            <div className="slip-surface mb-5 grid grid-cols-1 items-center gap-4 rounded-2xl border border-slate-200/70 px-5 py-4 text-center sm:grid-cols-2">
              <div className="flex min-w-0 flex-col items-center justify-center gap-1 text-center">
                <span className="slip-text-muted whitespace-nowrap text-[10px] font-bold uppercase tracking-wider">
                  {t.tuition.outStudent}
                </span>
                <div className="slip-text-main break-words text-base font-extrabold">
                  {studentName.trim() || t.tuition.studentNameFallback}
                </div>
              </div>
              <div className="flex min-w-0 flex-col items-center justify-center gap-1 text-center">
                <span className="slip-text-muted inline-flex items-center justify-center gap-1 whitespace-nowrap text-[10px] font-bold uppercase tracking-wider">
                  <BookOpen className="h-3.5 w-3.5 shrink-0" />
                  <span>{t.tuition.outCurriculum}</span>
                </span>
                <div className="slip-text-main break-words text-xs font-bold">
                  {curriculum.trim() || t.tuition.curriculumFallback}
                </div>
              </div>
            </div>

            {/* 4-Card Summary Strip */}
            <div className="mb-3.5 grid grid-cols-2 items-stretch gap-2.5 text-center sm:grid-cols-4">
              <div className="slip-surface flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200/70 px-2.5 py-3.5">
                <span className="slip-text-muted whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider">
                  {t.tuition.outSessions}
                </span>
                <span className="slip-text-main font-tabular whitespace-nowrap text-sm font-bold sm:text-base">
                  <span className="font-mono">{summary.paidRegularCount}</span>{" "}
                  {pickCountUnit(
                    summary.paidRegularCount,
                    t.tuition.sessionSingular,
                    t.tuition.sessionsUnit,
                    locale,
                  )}
                </span>
                {(summary.paidFlexCount > 0 || summary.fullFreeCount > 0) && (
                  <div className="flex flex-col items-center gap-0.5 leading-tight">
                    {summary.paidFlexCount > 0 && (
                      <span className="slip-flex-text font-tabular whitespace-nowrap text-[10px] font-bold">
                        {t.tuition.outFlexSub.replace(
                          "{count}",
                          String(summary.paidFlexCount),
                        )}
                      </span>
                    )}
                    {summary.fullFreeCount > 0 && (
                      <span className="slip-free-text font-tabular whitespace-nowrap text-[10px] font-bold">
                        {t.tuition.outFreeSub.replace(
                          "{count}",
                          String(summary.fullFreeCount),
                        )}
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="slip-surface flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200/70 px-2.5 py-3.5">
                <span className="slip-text-muted whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider">
                  {t.tuition.outTotalHours}
                </span>
                <span className="slip-text-main font-tabular whitespace-nowrap text-sm font-bold sm:text-base">
                  <span className="font-mono">{formatHours(summary.totalPaidHours)}</span>{" "}
                  {pickCountUnit(
                    summary.totalPaidHours,
                    t.tuition.hourSingular,
                    t.tuition.hoursUnit,
                    locale,
                  )}
                </span>
                {summary.totalFreeHours > 0 && (
                  <span className="slip-free-text font-tabular whitespace-nowrap text-[10px] font-bold">
                    {t.tuition.outFreeHoursSub.replace(
                      "{hours}",
                      formatHours(summary.totalFreeHours),
                    )}
                  </span>
                )}
              </div>

              <div className="slip-surface flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200/70 px-2.5 py-3.5">
                <span className="slip-text-muted whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider">
                  {t.tuition.outHourlyRate}
                </span>
                <span className="slip-text-main font-tabular whitespace-nowrap text-sm font-bold sm:text-base">
                  {formatVndCurrency(hourlyRate, t.tuition.currencyShortUnit, locale)}
                </span>
              </div>

              <div className="slip-primary-bg flex min-h-[88px] flex-col items-center justify-center gap-1 rounded-2xl px-2.5 py-3.5 shadow-xs">
                <span className="slip-primary-muted whitespace-nowrap text-[10px] font-semibold uppercase tracking-wider">
                  {t.tuition.outTotalTuition}
                </span>
                <span className="slip-highlight-text font-tabular whitespace-nowrap text-sm font-extrabold sm:text-base">
                  {formatVndCurrency(summary.finalAmount, t.tuition.currencyShortUnit, locale)}
                </span>
              </div>
            </div>

            {/* Discount Breakdown Bar */}
            {summary.discountAmount > 0 && (
              <div className="slip-discount-panel slip-discount-text mb-3.5 flex flex-col gap-x-4 gap-y-1 rounded-xl border px-4 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between">
                <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                  <span className="font-semibold opacity-80">{t.tuition.outSubtotal}</span>
                  <span className="font-tabular font-bold">
                    {formatVndCurrency(summary.subtotalAmount, t.tuition.currencyShortUnit, locale)}
                  </span>
                </div>
                <div className="flex min-w-0 items-center gap-1.5 font-bold sm:justify-end">
                  <span className="break-words sm:text-right">
                    {t.tuition.outDiscount}
                    {discountType === "percent" ? ` ${Math.min(100, discountValue)}%` : ""}
                    {discountNote.trim() ? (
                      <span className="font-semibold"> ({discountNote.trim()})</span>
                    ) : null}
                    :
                  </span>
                  <span className="font-tabular shrink-0 whitespace-nowrap">
                    -{formatVndCurrency(summary.discountAmount, t.tuition.currencyShortUnit, locale)}
                  </span>
                </div>
              </div>
            )}

            {/* Amount in Words */}
            <div className="slip-surface mb-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border border-slate-200/70 px-4 py-3 text-center">
              <span className="slip-text-muted whitespace-nowrap text-[10px] font-bold uppercase tracking-wider">
                {t.tuition.outInWords}
              </span>
              <span className="slip-text-main break-words text-xs font-semibold italic">
                {inWordsText}
              </span>
            </div>

            {/* Visual Mini Calendar */}
            <div className="mb-5">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="slip-text-main inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold uppercase tracking-wider">
                  <Calendar className="h-4 w-4 shrink-0" />
                  <span>{t.tuition.outMonthlySchedule}</span>
                </span>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  <span className="slip-text-main inline-flex items-center gap-1.5 whitespace-nowrap font-medium">
                    <span className="slip-primary-bg inline-block h-3.5 w-3.5 shrink-0 rounded" />
                    {t.tuition.legendClassDay}
                  </span>
                  {summary.hasExtraMakeupOnCalendar && (
                    <span className="slip-text-main inline-flex items-center gap-1.5 whitespace-nowrap font-medium">
                      <span className="slip-primary-bg slip-free-ring-sm inline-flex h-3.5 w-3.5 shrink-0 flex-col justify-end overflow-hidden rounded">
                        <span className="slip-free-bg block h-[30%] w-full" />
                      </span>
                      {t.tuition.legendExtraMakeup}
                    </span>
                  )}
                  {summary.hasFullFreeOnCalendar && (
                    <span className="slip-free-text inline-flex items-center gap-1.5 whitespace-nowrap font-medium">
                      <span className="slip-free-bg inline-block h-3.5 w-3.5 shrink-0 rounded" />
                      {t.tuition.legendFullFree}
                    </span>
                  )}
                  <span className="slip-text-muted inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="slip-card-bg inline-block h-3.5 w-3.5 shrink-0 rounded border" />
                    {t.tuition.legendNoClass}
                  </span>
                </div>
              </div>

              <div className="slip-surface rounded-2xl border border-slate-200/80 p-3">
                <div className="mb-1.5 grid grid-cols-7 gap-1.5 border-b border-slate-200/60 pb-2 text-[10px] font-bold uppercase">
                  {weekdaysShort.map((wd, idx) => (
                    <span
                      key={`preview-wd-${idx}`}
                      className={`whitespace-nowrap text-center ${
                        idx === 5
                          ? "text-indigo-600"
                          : idx === 6
                            ? "text-rose-500"
                            : "slip-text-muted"
                      }`}
                    >
                      {wd}
                    </span>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1.5 text-center">
                  {Array.from({ length: firstWeekdayOffset }, (_, i) => (
                    <div
                      key={`preview-empty-${i}`}
                      className="min-h-[68px] rounded-xl bg-slate-200/35"
                      aria-hidden="true"
                    />
                  ))}
                  {Array.from({ length: totalDays }, (_, idx) => {
                    const day = idx + 1;
                    const key = formatTuitionDateKey(selectedYear, selectedMonth, day);
                    const sess = sessionMap.get(key);
                    if (!sess) {
                      return (
                        <div
                          key={`preview-day-${key}`}
                          className="slip-card-bg slip-text-muted flex min-h-[68px] items-center justify-center rounded-xl border text-xs font-semibold"
                        >
                          {day}
                        </div>
                      );
                    }
                    if (sess.free) {
                      return (
                        <div
                          key={`preview-day-${key}`}
                          className="slip-free-bg flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl p-1.5 text-center shadow-xs"
                        >
                          <span className="text-[13px] font-extrabold leading-none">{day}</span>
                          <span className="font-tabular text-[11px] font-bold leading-none">
                            {formatHours(sess.duration)}
                            {t.tuition.hoursShort}
                          </span>
                          <span className="slip-free-chip rounded-full px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide leading-none">
                            {t.tuition.makeupBadgeShort}
                          </span>
                        </div>
                      );
                    }
                    if (sess.extraFreeHours > 0) {
                      return (
                        <div
                          key={`preview-day-${key}`}
                          className="slip-primary-bg slip-free-ring flex min-h-[68px] flex-col justify-between overflow-hidden rounded-xl text-center shadow-xs"
                        >
                          <div className="flex flex-1 flex-col items-center justify-center gap-0.5 px-1 pb-0.5 pt-1">
                            <span className="text-[13px] font-extrabold leading-none">{day}</span>
                            <span className="slip-highlight-text font-tabular text-[11px] font-bold leading-none">
                              {formatHours(sess.duration)}
                              {t.tuition.hoursShort}
                            </span>
                          </div>
                          <div className="slip-free-bg w-full whitespace-nowrap px-1 py-1 text-center font-tabular text-[10px] font-extrabold leading-none">
                            {t.tuition.extraMakeupCellSuffix.replace(
                              "{hours}",
                              formatHours(sess.extraFreeHours),
                            )}
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={`preview-day-${key}`}
                        className="slip-primary-bg flex min-h-[68px] flex-col items-center justify-center gap-1 rounded-xl p-1.5 text-center shadow-xs"
                      >
                        <span className="text-[13px] font-extrabold leading-none">{day}</span>
                        <span className="slip-highlight-text font-tabular text-[11px] font-bold leading-none">
                          {formatHours(sess.duration)}
                          {t.tuition.hoursShort}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Flexible / TBD Sessions Block */}
            {tbdSessions.length > 0 && (
              <div className="slip-flex-panel mb-5 rounded-2xl border p-4">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
                  <span className="slip-flex-text inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold uppercase tracking-wider">
                    <Clock className="h-4 w-4 shrink-0" />
                    <span>{t.tuition.tbdPreviewHeading}</span>
                  </span>
                  <span className="slip-flex-badge font-tabular whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold">
                    <span className="font-mono">{tbdSessions.length}</span>{" "}
                    {pickCountUnit(
                      tbdSessions.length,
                      t.tuition.sessionSingular,
                      t.tuition.sessionsUnit,
                      locale,
                    )}
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  {tbdSessions.map((item, idx) => {
                    const label =
                      item.label.trim() ||
                      t.tuition.tbdDefaultName.replace("{index}", String(idx + 1));
                    if (item.free) {
                      return (
                        <div
                          key={item.id}
                          className="slip-free-panel flex items-center justify-between gap-3 rounded-xl border px-3 py-2"
                        >
                          <span className="slip-text-main break-words font-semibold">{label}</span>
                          <span className="slip-free-bg font-tabular shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                            {t.tuition.tbdFreePill.replace(
                              "{hours}",
                              formatHours(item.duration),
                            )}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={item.id}
                        className="slip-card-bg flex items-center justify-between gap-3 rounded-xl border px-3 py-2"
                      >
                        <span className="slip-text-main break-words font-semibold">{label}</span>
                        <span className="slip-flex-badge font-tabular shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                          {item.extraFreeHours > 0
                            ? t.tuition.tbdPaidMixPill
                                .replace("{hours}", formatHours(item.duration))
                                .replace("{extra}", formatHours(item.extraFreeHours))
                            : `${formatHours(item.duration)} ${pickCountUnit(
                                item.duration,
                                t.tuition.hourSingular,
                                t.tuition.hoursUnit,
                                locale,
                              )}`}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Free Makeup Detail Block */}
            {summary.totalFreeHours > 0 && summary.makeupEntries.length > 0 && (
              <div className="slip-free-panel mb-5 rounded-2xl border p-4">
                <div className="mb-3 flex items-center justify-between gap-2 border-b border-slate-200/60 pb-2.5">
                  <span className="slip-free-text inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold uppercase tracking-wider">
                    <Gift className="h-4 w-4 shrink-0" />
                    <span>{t.tuition.outMakeupDetailHeading}</span>
                  </span>
                  <span className="slip-free-badge font-tabular whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-bold">
                    {t.tuition.outMakeupTotal.replace(
                      "{hours}",
                      formatHours(summary.totalFreeHours),
                    )}
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  {summary.makeupEntries.map((entry, idx) => {
                    let rowLabel = entry.label ?? "";
                    if (entry.kind === "dated" && entry.dateKey) {
                      const [ey, em, ed] = entry.dateKey.split("-");
                      const dObj = new Date(
                        parseInt(ey, 10),
                        parseInt(em, 10) - 1,
                        parseInt(ed, 10),
                      );
                      rowLabel = `${weekdaysFull[dObj.getDay()] ?? ""}, ${ed}/${em}`;
                    } else if (entry.kind === "tbd") {
                      rowLabel = `${entry.label || ""} (${t.tuition.tbdPreviewTag})`;
                    }
                    const detail = entry.isFullSession
                      ? t.tuition.outMakeupFullSession.replace(
                          "{hours}",
                          formatHours(entry.hours),
                        )
                      : t.tuition.outMakeupExtraHours.replace(
                          "{hours}",
                          formatHours(entry.hours),
                        );

                    return (
                      <div
                        key={`${entry.kind}-${entry.dateKey ?? entry.label ?? idx}-${idx}`}
                        className="slip-card-bg flex items-center justify-between gap-3 rounded-xl border px-3 py-2"
                      >
                        <span className="slip-text-main break-words font-semibold">
                          {rowLabel}
                        </span>
                        <span className="slip-free-badge font-tabular shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold">
                          {detail}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Payment Details & VietQR */}
            <div className="slip-primary-bg rounded-2xl p-4 shadow-xs sm:p-5">
              <div className="slip-primary-border mb-3 flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold uppercase tracking-wider">
                  <QrCode className="slip-highlight-text h-4 w-4 shrink-0" />
                  <span>{t.tuition.outPaymentHeading}</span>
                </span>
                <span className="slip-primary-muted whitespace-nowrap text-[11px] font-medium">
                  {t.tuition.outScanQrHint}
                </span>
              </div>

              <div className="flex flex-col items-center gap-5 sm:flex-row sm:gap-6">
                <div className="flex h-[148px] w-[148px] shrink-0 items-center justify-center rounded-2xl bg-white p-2.5 shadow-xs">
                  {qrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt={t.tuition.outScanQrHint}
                      decoding="async"
                      width={128}
                      height={128}
                      className="block h-32 w-32"
                    />
                  ) : (
                    <div className="h-32 w-32 rounded-lg bg-slate-100" aria-hidden="true" />
                  )}
                </div>

                <div className="w-full flex-1 text-xs">
                  <div className="slip-primary-border flex min-h-[42px] items-center justify-between gap-3 border-b py-2.5">
                    <span className="slip-primary-muted w-28 shrink-0 whitespace-nowrap font-medium">
                      {t.tuition.outBank}
                    </span>
                    <span className="min-w-0 truncate text-right text-xs font-bold sm:text-sm">
                      {bankName}
                    </span>
                  </div>

                  <div className="slip-primary-border flex min-h-[42px] items-center justify-between gap-3 border-b py-2.5">
                    <span className="slip-primary-muted w-28 shrink-0 whitespace-nowrap font-medium">
                      {t.tuition.outAccountNo}
                    </span>
                    <div className="flex items-center justify-end gap-1.5">
                      <span className="slip-highlight-text whitespace-nowrap font-mono text-sm font-bold tracking-wide">
                        {accountNo.trim() || "0000000000"}
                      </span>
                      <button
                        type="button"
                        aria-label={t.tuition.copyAccountTitle}
                        title={t.tuition.copyAccountTitle}
                        onClick={() =>
                          void handleCopyText(accountNo.trim(), t.tuition.toastCopiedAccount)
                        }
                        className="no-print slip-primary-muted inline-flex items-center justify-center rounded p-1 transition hover:opacity-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="slip-primary-border flex min-h-[42px] items-center justify-between gap-3 border-b py-2.5">
                    <span className="slip-primary-muted w-28 shrink-0 whitespace-nowrap font-medium">
                      {t.tuition.outAccountHolder}
                    </span>
                    <span className="min-w-0 truncate text-right text-xs font-bold uppercase sm:text-sm">
                      {accountName.trim().toUpperCase() || t.tuition.accountNameFallback}
                    </span>
                  </div>

                  <div className="slip-primary-border flex min-h-[42px] items-center justify-between gap-3 border-b py-2.5">
                    <span className="slip-primary-muted w-28 shrink-0 whitespace-nowrap font-medium">
                      {t.tuition.outAmount}
                    </span>
                    <span className="slip-highlight-text font-tabular whitespace-nowrap text-sm font-bold">
                      {formatVndCurrency(summary.finalAmount, t.tuition.currencyShortUnit, locale)}
                    </span>
                  </div>

                  <div className="flex min-h-[42px] items-center justify-between gap-3 py-2.5">
                    <span className="slip-primary-muted w-28 shrink-0 whitespace-nowrap font-medium">
                      {t.tuition.outTransferContent}
                    </span>
                    <div className="flex min-w-0 items-center justify-end gap-1.5">
                      <span className="slip-primary-chip truncate rounded-lg px-3 py-1.5 font-mono text-xs font-bold">
                        {transferContent.trim() || "—"}
                      </span>
                      <button
                        type="button"
                        aria-label={t.tuition.copyTransferTitle}
                        title={t.tuition.copyTransferTitle}
                        onClick={() =>
                          void handleCopyText(
                            transferContent.trim(),
                            t.tuition.toastCopiedTransfer,
                          )
                        }
                        className="no-print slip-primary-muted inline-flex shrink-0 items-center justify-center rounded p-1 transition hover:opacity-100"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
