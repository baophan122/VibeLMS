import type { Locale } from "@/lib/i18n/messages";

/**
 * Canonical EN & VI strings for system-generated content (auto-created vocab decks,
 * placeholder card definitions, duplicate suffixes, default labels, and notifications).
 *
 * Keeping both locales in one module lets creation routes write in the user's active
 * locale AND lets read/display surfaces dynamically translate existing auto-created
 * records whenever a user switches between English and Vietnamese.
 */

export const AUTO_CAPTURE_DECK_TITLES: Record<Locale, string> = {
  en: "Saved Study Words",
  vi: "Từ vựng đã lưu khi học",
};

export const AUTO_CAPTURE_DECK_DESCRIPTIONS: Record<Locale, string> = {
  en: "Words and phrases saved while reading, listening, or practicing.",
  vi: "Các từ và cụm từ bạn lưu nhanh trong quá trình đọc, nghe và luyện tập.",
};

export const AUTO_CAPTURE_DECK_LEVELS: Record<Locale, string> = {
  en: "Personal Deck",
  vi: "Bộ thẻ cá nhân",
};

export const AUTO_CAPTURE_DECK_TOPICS: Record<Locale, string> = {
  en: "Saved Words",
  vi: "Từ đã lưu",
};

export const AUTO_CAPTURE_CARD_DEFINITIONS: Record<Locale, string> = {
  en: "Saved while studying — add your own definition.",
  vi: "Đã lưu trong lúc học — hãy thêm định nghĩa của riêng bạn.",
};

export const DEFAULT_GENERAL_LABELS: Record<Locale, string> = {
  en: "General",
  vi: "Chung",
};

const LEGACY_AUTO_CAPTURE_DECK_TITLES: readonly string[] = [
  "IELTS Practice Highlights",
  "Từ vựng lưu từ Luyện thi IELTS",
];

const LEGACY_AUTO_CAPTURE_DECK_DESCRIPTIONS: readonly string[] = [
  "Words and phrases captured directly during IELTS Practice Mode sessions.",
  "Các từ và cụm từ được lưu trực tiếp trong các phiên Luyện tập IELTS.",
];

const LEGACY_IELTS_PRACTICE_TOPICS: Record<Locale, string> = {
  en: "IELTS Practice",
  vi: "Luyện thi IELTS",
};

const LEGACY_AUTO_CAPTURE_CARD_DEFINITIONS: readonly string[] = [
  "Saved from IELTS Practice — add your own definition.",
  "Đã lưu từ Luyện thi IELTS — hãy thêm định nghĩa của riêng bạn.",
];

export const ALL_AUTO_CAPTURE_DECK_TITLES: readonly string[] = [
  ...Object.values(AUTO_CAPTURE_DECK_TITLES),
  ...LEGACY_AUTO_CAPTURE_DECK_TITLES,
];

const CAPTURE_TITLE_SET = new Set<string>(ALL_AUTO_CAPTURE_DECK_TITLES);
const CAPTURE_DESC_SET = new Set<string>([
  ...Object.values(AUTO_CAPTURE_DECK_DESCRIPTIONS),
  ...LEGACY_AUTO_CAPTURE_DECK_DESCRIPTIONS,
]);
const CAPTURE_LEVEL_SET = new Set<string>(Object.values(AUTO_CAPTURE_DECK_LEVELS));
const CAPTURE_TOPIC_SET = new Set<string>(Object.values(AUTO_CAPTURE_DECK_TOPICS));
const LEGACY_IELTS_TOPIC_SET = new Set<string>(Object.values(LEGACY_IELTS_PRACTICE_TOPICS));
const CAPTURE_DEF_SET = new Set<string>([
  ...Object.values(AUTO_CAPTURE_CARD_DEFINITIONS),
  ...LEGACY_AUTO_CAPTURE_CARD_DEFINITIONS,
]);
const GENERAL_LABEL_SET = new Set<string>(Object.values(DEFAULT_GENERAL_LABELS));

export function getAutoCaptureDeckDefaults(locale: Locale) {
  return {
    title: AUTO_CAPTURE_DECK_TITLES[locale],
    description: AUTO_CAPTURE_DECK_DESCRIPTIONS[locale],
    levelLabel: AUTO_CAPTURE_DECK_LEVELS[locale],
    topicTag: AUTO_CAPTURE_DECK_TOPICS[locale],
    placeholderDefinition: AUTO_CAPTURE_CARD_DEFINITIONS[locale],
  };
}

export function localizeAutoDeckTitle(title: string, locale: Locale): string {
  return CAPTURE_TITLE_SET.has(title) ? AUTO_CAPTURE_DECK_TITLES[locale] : title;
}

export function localizeAutoDeckDescription(description: string, locale: Locale): string {
  return CAPTURE_DESC_SET.has(description) ? AUTO_CAPTURE_DECK_DESCRIPTIONS[locale] : description;
}

export function localizeAutoDeckLevel(levelLabel: string, locale: Locale): string {
  if (CAPTURE_LEVEL_SET.has(levelLabel)) return AUTO_CAPTURE_DECK_LEVELS[locale];
  if (GENERAL_LABEL_SET.has(levelLabel)) return DEFAULT_GENERAL_LABELS[locale];
  return levelLabel;
}

export function localizeAutoDeckTopic(topicTag: string, locale: Locale): string {
  if (CAPTURE_TOPIC_SET.has(topicTag)) return AUTO_CAPTURE_DECK_TOPICS[locale];
  if (LEGACY_IELTS_TOPIC_SET.has(topicTag)) return LEGACY_IELTS_PRACTICE_TOPICS[locale];
  if (GENERAL_LABEL_SET.has(topicTag)) return DEFAULT_GENERAL_LABELS[locale];
  return topicTag;
}

export function localizeAutoCardDefinition(definition: string, locale: Locale): string {
  return CAPTURE_DEF_SET.has(definition) ? AUTO_CAPTURE_CARD_DEFINITIONS[locale] : definition;
}

export function localizeAutoVocabDeck<
  T extends {
    title: string;
    description?: string;
    levelLabel?: string;
    topicTag?: string;
  },
>(deck: T, locale: Locale): T {
  const isAutoCapture = CAPTURE_TITLE_SET.has(deck.title);
  return {
    ...deck,
    title: localizeAutoDeckTitle(deck.title, locale),
    ...(deck.description !== undefined
      ? { description: localizeAutoDeckDescription(deck.description, locale) }
      : {}),
    ...(deck.levelLabel !== undefined
      ? { levelLabel: localizeAutoDeckLevel(deck.levelLabel, locale) }
      : {}),
    ...(deck.topicTag !== undefined
      ? {
          topicTag:
            isAutoCapture && LEGACY_IELTS_TOPIC_SET.has(deck.topicTag)
              ? AUTO_CAPTURE_DECK_TOPICS[locale]
              : localizeAutoDeckTopic(deck.topicTag, locale),
        }
      : {}),
  };
}

export function formatDuplicateTitle(sourceTitle: string, locale: Locale, maxLen = 160): string {
  const suffix = locale === "vi" ? " (Bản sao)" : " (Copy)";
  const trimmed = sourceTitle.trim();
  const base = trimmed.slice(0, Math.max(1, maxLen - suffix.length)).trimEnd();
  return `${base}${suffix}`;
}

/**
 * Dynamically localizes system-generated notifications into the viewer's active locale
 * so teachers and students always see alerts in their chosen language regardless of
 * which language the triggering user had active.
 */
export function localizeAutoNotification(
  n: { title: string; body: string },
  locale: Locale,
): { title: string; body: string } {
  if (locale === "en") {
    return n.body.includes(" -> ")
      ? { title: n.title, body: n.body.replace(/ -> /g, " → ") }
      : n;
  }

  let title = n.title;
  let body = n.body;

  // Title patterns
  let m: RegExpMatchArray | null;
  if ((m = title.match(/^(.+) joined as your 1-on-1 student$/))) {
    title = `${m[1]} đã trở thành học viên 1-1 của bạn`;
  } else if ((m = title.match(/^(.+) joined as your student$/))) {
    title = `${m[1]} đã đăng ký làm học viên của bạn`;
  } else if ((m = title.match(/^(.+) requested to join (.+)$/))) {
    title = `${m[1]} đã gửi yêu cầu tham gia ${m[2]}`;
  } else if ((m = title.match(/^(.+) requested a class switch$/))) {
    title = `${m[1]} đã gửi yêu cầu chuyển lớp`;
  } else if ((m = title.match(/^(.+) joined (.+)$/))) {
    title = `${m[1]} đã tham gia ${m[2]}`;
  } else if ((m = title.match(/^Request for (.+) was declined$/))) {
    title = `Yêu cầu tham gia ${m[1]} đã bị từ chối`;
  } else if ((m = title.match(/^Approved: Welcome to (.+)$/))) {
    title = `Đã phê duyệt: Chào mừng bạn đến với ${m[1]}`;
  } else if ((m = title.match(/^New Exercise: (.+)$/))) {
    title = `Bài tập mới: ${m[1]}`;
  } else if ((m = title.match(/^New IELTS Mock Test: (.+)$/))) {
    title = `Đề thi thử IELTS mới: ${m[1]}`;
  } else if ((m = title.match(/^(.+) submitted (.+)$/))) {
    title = `${m[1]} đã nộp bài ${m[2]}`;
  } else if ((m = title.match(/^Feedback published: (.+)$/))) {
    title = `Đã công bố nhận xét: ${m[1]}`;
  } else if ((m = title.match(/^Band Report Ready: (.+)$/))) {
    title = `Đã có bảng điểm Band: ${m[1]}`;
  } else if ((m = title.match(/^Revision requested: (.+)$/))) {
    title = `Yêu cầu chỉnh sửa: ${m[1]}`;
  }

  // Body patterns
  if ((m = body.match(/^Enrolled using join code (.+)\.$/))) {
    body = `Đã tham gia bằng mã lớp ${m[1]}.`;
  } else if ((m = body.match(/^Registered using class code (.+)\.$/))) {
    body = `Đã đăng ký bằng mã lớp ${m[1]}.`;
  } else if ((m = body.match(/^Registered using your teacher code (.+)\.$/))) {
    body = `Đã đăng ký bằng mã giáo viên ${m[1]} của bạn.`;
  } else if ((m = body.match(/^Connected using your teacher code (.+)\.$/))) {
    body = `Đã kết nối bằng mã giáo viên ${m[1]} của bạn.`;
  } else if (body === "Review and approve this student's request to join your IELTS class.") {
    body = "Xem xét và phê duyệt yêu cầu tham gia lớp IELTS của học viên này.";
  } else if (body === "Please contact your teacher or administrator if you have questions.") {
    body = "Vui lòng liên hệ giáo viên hoặc quản trị viên nếu bạn có thắc mắc.";
  } else if (body === "Your class enrollment request has been approved.") {
    body = "Yêu cầu tham gia lớp học của bạn đã được phê duyệt.";
  } else if ((m = body.match(/^Ready for detailed annotation and grading in (.+)\.$/))) {
    body = `Sẵn sàng chấm điểm và nhận xét chi tiết tại lớp ${m[1]}.`;
  } else if (body === "Ready for detailed annotation and grading (1-on-1).") {
    body = "Sẵn sàng chấm điểm và nhận xét chi tiết (1-1).";
  } else if ((m = body.match(/^Score: (.+) · (\d+) annotations?$/))) {
    body = `Điểm: ${m[1]} · ${m[2]} nhận xét`;
  } else if (body === "Your teacher requested a revised draft.") {
    body = "Giáo viên yêu cầu bạn chỉnh sửa và nộp lại bài.";
  } else if (
    (m = body.match(
      /^Overall Band ([^\s]+) \(L:([^\s]+) R:([^\s]+) W:([^\s]+) S:([^\s]+)\)$/,
    ))
  ) {
    body = `Điểm tổng Band ${m[1]} (Nghe: ${m[2]}, Đọc: ${m[3]}, Viết: ${m[4]}, Nói: ${m[5]})`;
  } else if ((m = body.match(/^Overall Band (.+)$/))) {
    body = `Điểm tổng Band ${m[1]}`;
  } else if (
    (m = body.match(
      /^Objective bands scored \(L: ([^,]+), R: ([^)]+)\)\. Writing\/Speaking awaiting grading\.$/,
    ))
  ) {
    body = `Đã chấm phần trắc nghiệm (Nghe: ${m[1]}, Đọc: ${m[2]}). Phần Viết/Nói đang chờ chấm.`;
  } else if ((m = body.match(/^Due (\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    body = `Hạn nộp ${m[2]}/${m[1]}/${m[3]}`;
  } else if ((m = body.match(/^Due (.+)$/))) {
    body = `Hạn nộp ${m[1]}`;
  } else if (body === "Open for submission now.") {
    body = "Đã mở để nộp bài ngay bây giờ.";
  } else if (body === "Ready in Exam or Practice Mode.") {
    body = "Sẵn sàng ở chế độ Thi hoặc Luyện tập.";
  } else if (body === "Ready in Exam Mode.") {
    body = "Sẵn sàng ở chế độ Thi.";
  } else if (body === "Ready in Practice Mode.") {
    body = "Sẵn sàng ở chế độ Luyện tập.";
  } else if ((m = body.match(/^(\d+) sessions scheduled in (.+)\.$/))) {
    body = `Đã lên lịch ${m[1]} buổi học tại lớp ${m[2]}.`;
  } else if ((m = body.match(/^New class scheduled in (.+)\.$/))) {
    body = `Đã lên lịch buổi học mới tại lớp ${m[1]}.`;
  } else if ((m = body.match(/^(\d+) 1-on-1 sessions scheduled by (.+)\.$/))) {
    body = `${m[2]} đã lên lịch ${m[1]} buổi học 1-1.`;
  } else if ((m = body.match(/^New 1-on-1 session scheduled by (.+)\.$/))) {
    body = `${m[1]} đã lên lịch buổi học 1-1 mới.`;
  } else if ((m = body.match(/^(.+) -> (.+)$/))) {
    const fromLabel = m[1] === "Current class" ? "Lớp hiện tại" : m[1];
    body = `${fromLabel} → ${m[2]}`;
  }

  return { title, body };
}
