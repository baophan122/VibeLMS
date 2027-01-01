import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";
import { escapeInlineScriptJson } from "@/lib/admin/tuition-bridge";

export const dynamic = "force-dynamic";

function buildLmsStudentBridgeScript(
  students: Array<{ id: string; name: string; email: string; classroom: string | null }>,
): string {
  const safeJson = escapeInlineScriptJson(students);
  return `
<script>
(function () {
  var lmsStudents = ${safeJson};

  var VI_TO_EN = {
    'Học Phí Master': 'Tuition Slip Builder',
    'Lập và xuất phiếu báo học phí theo tháng': 'Create and export monthly tuition slips',
    'Xuất file ảnh (PNG)': 'Export PNG',
    'In / Xuất PDF': 'Print / PDF',
    'Thông tin học viên': 'Student Details',
    'Lưu học viên này': 'Save student',
    'Học viên đã lưu trong bộ nhớ': 'Saved students (local)',
    '-- Chọn học viên đã lưu --': '-- Select saved student --',
    'Họ và tên học viên': 'Student full name',
    'Giáo trình đang học': 'Course / Curriculum',
    'Ngày lập phiếu': 'Issue date',
    'Hôm nay': 'Today',
    'Kỳ học & Lịch dạy': 'Billing Period & Schedule',
    'Tháng học': 'Month',
    'Năm học': 'Year',
    'Đơn giá / giờ': 'Hourly rate',
    'Thời lượng chuẩn': 'Default duration',
    'Áp dụng tất cả': 'Apply to all',
    'Chọn nhanh lịch học:': 'Quick schedule presets:',
    'Thứ 2 - 4 - 6': 'Mon - Wed - Fri',
    'Thứ 3 - 5 - 7': 'Tue - Thu - Sat',
    'Thứ 7 - CN': 'Sat - Sun',
    'Cả tháng': 'Full month',
    'Xóa chọn': 'Clear all',
    'Tùy biến từng buổi đã chọn:': 'Customize selected sessions:',
    'Buổi linh hoạt (chưa xếp ngày)': 'Flexible sessions (unscheduled)',
    'Thêm buổi': 'Add session',
    'Giảm giá / Ưu đãi': 'Discount / Adjustment',
    'Xóa giảm giá': 'Clear discount',
    'Hình thức': 'Type',
    'Giảm tiền (VNĐ)': 'Fixed amount (VND)',
    'Giảm phần trăm (%)': 'Percentage (%)',
    'Mức giảm': 'Discount value',
    'Ghi chú ưu đãi (tùy chọn)': 'Discount note (optional)',
    'Tài khoản nhận học phí': 'Payment Account',
    'Tự lưu trên thiết bị': 'Auto-saved locally',
    'Ngân hàng nhận': 'Receiving bank',
    'Số tài khoản': 'Account number',
    'Tên chủ tài khoản': 'Account holder',
    'Nội dung chuyển khoản': 'Transfer reference',
    'Tự động theo tên': 'Auto-fill from name',
    'Tùy chỉnh màu sắc (RGB)': 'Slip Theme Colors',
    'Khôi phục mặc định': 'Reset defaults',
    'Bảng màu gợi ý:': 'Color presets:',
    'Chọn thành phần cần đổi màu:': 'Choose element to customize:',
    'Đặt lại': 'Reset',
    'Bản xem trước phiếu': 'Live Slip Preview',
    'Tự động cập nhật tức thì': 'Updates automatically',
    'Phiếu Báo Học Phí': 'Tuition Invoice',
    'Học viên': 'Student',
    'Số buổi học': 'Sessions',
    'Tổng thời lượng': 'Total hours',
    'Tổng học phí': 'Total tuition',
    'Tạm tính:': 'Subtotal:',
    'Giảm giá': 'Discount',
    'Bằng chữ:': 'In words:',
    'Lịch học trong tháng': 'Monthly schedule',
    'Ngày học': 'Class day',
    'Có giờ học bù': 'Includes makeup',
    'Học bù / MP': 'Makeup / Free',
    'Ngày nghỉ': 'No class',
    'Buổi học linh hoạt (Chưa xếp ngày)': 'Flexible sessions (TBD)',
    'Chi tiết giờ học bù miễn phí': 'Free makeup hours details',
    'Thông tin thanh toán học phí': 'Tuition Payment Details',
    'Quét mã để nộp học phí': 'Scan QR to pay tuition',
    'Ngân hàng:': 'Bank:'
  };

  var EN_TO_VI = {};
  Object.keys(VI_TO_EN).forEach(function (vi) {
    EN_TO_VI[VI_TO_EN[vi]] = vi;
  });

  function readSavedLocale() {
    try {
      var ls = localStorage.getItem('vibelms-locale');
      if (ls === 'en' || ls === 'vi') return ls;
    } catch (e) {}
    var m = document.cookie.match(/(?:^|; )vibelms-locale=(en|vi)/);
    return m ? m[1] : 'vi';
  }

  var currentLang = readSavedLocale();

  function bridgeStrings(lang) {
    if (lang === 'en') {
      return {
        pageTitle: 'Tuition Slip Builder — VibeLMS',
        pickerLabel: 'Quick-pick student from VibeLMS (' + lmsStudents.length + ')',
        pickerDefault: '-- Select a VibeLMS student --',
        loadAttBtn: 'Load sessions from selected month attendance',
        loadingAtt: 'Loading attendance...',
        loadError: 'Unable to load attendance.',
        noAttPrefix: 'No attended sessions recorded for ',
        noAttToast: 'No attendance records found for this month',
        loadedPrefix: 'Loaded from attendance: ',
        daysUnit: ' class day(s)',
        paidHoursUnit: ' paid hr(s)',
        freeHoursUnit: ' makeup hr(s)',
        absentUnit: ' absent',
        loadedToastPrefix: 'Loaded ',
        loadedToastSuffix: ' session(s) from attendance!',
        networkError: 'Network error while loading attendance.'
      };
    }
    return {
      pageTitle: 'Phiếu Báo Học Phí - Học Phí Master',
      pickerLabel: 'Chọn nhanh học viên từ VibeLMS (' + lmsStudents.length + ')',
      pickerDefault: '-- Chọn học viên trên VibeLMS --',
      loadAttBtn: 'Tải buổi học từ điểm danh tháng đã chọn',
      loadingAtt: 'Đang tải dữ liệu điểm danh...',
      loadError: 'Không thể tải điểm danh.',
      noAttPrefix: 'Chưa có buổi học nào được điểm danh trong Tháng ',
      noAttToast: 'Không có dữ liệu điểm danh trong tháng này',
      loadedPrefix: 'Đã nạp từ điểm danh: ',
      daysUnit: ' ngày học',
      paidHoursUnit: ' giờ tính phí',
      freeHoursUnit: ' giờ học bù',
      absentUnit: ' buổi vắng',
      loadedToastPrefix: 'Đã tải ',
      loadedToastSuffix: ' buổi học từ điểm danh!',
      networkError: 'Lỗi kết nối khi tải điểm danh.'
    };
  }

  function applyDomTranslations(lang) {
    var dict = lang === 'en' ? VI_TO_EN : EN_TO_VI;
    document.documentElement.lang = lang;
    document.title = bridgeStrings(lang).pageTitle;

    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    var node;
    while ((node = walker.nextNode())) {
      if (!node.parentElement) continue;
      var tag = node.parentElement.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      var raw = node.nodeValue || '';
      var trimmed = raw.trim();
      if (!trimmed) continue;
      if (Object.prototype.hasOwnProperty.call(dict, trimmed)) {
        node.nodeValue = raw.replace(trimmed, dict[trimmed]);
      }
    }

    var lbl = document.getElementById('lmsStudentPickerLabel');
    var defOpt = document.getElementById('lmsStudentDefaultOption');
    var attBtn = document.getElementById('btnLoadLmsAttendance');
    var s = bridgeStrings(lang);
    if (lbl) lbl.textContent = s.pickerLabel;
    if (defOpt) defOpt.textContent = s.pickerDefault;
    if (attBtn && !attBtn.dataset.loading) attBtn.textContent = s.loadAttBtn;

    var toggle = document.getElementById('tuitionLangToggle');
    if (toggle) {
      var btns = toggle.querySelectorAll('button[data-lang]');
      btns.forEach(function (btn) {
        var active = btn.getAttribute('data-lang') === lang;
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        btn.className = active
          ? 'px-2.5 py-1.5 rounded-lg bg-slate-900 text-white transition'
          : 'px-2.5 py-1.5 rounded-lg text-slate-600 hover:text-slate-900 transition';
      });
    }
  }

  function setTuitionLang(nextLang) {
    if (nextLang !== 'en' && nextLang !== 'vi') return;
    currentLang = nextLang;
    try {
      localStorage.setItem('vibelms-locale', nextLang);
    } catch (e) {}
    document.cookie = 'vibelms-locale=' + nextLang + '; path=/; max-age=31536000; samesite=lax';
    applyDomTranslations(nextLang);
  }

  function mountLangToggle() {
    var toggle = document.getElementById('tuitionLangToggle');
    if (!toggle || toggle.dataset.bound === '1') return;
    toggle.dataset.bound = '1';
    toggle.querySelectorAll('button[data-lang]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setTuitionLang(btn.getAttribute('data-lang'));
      });
    });
  }

  function mountLmsPicker() {
    mountLangToggle();
    if (!Array.isArray(lmsStudents) || lmsStudents.length === 0) {
      applyDomTranslations(currentLang);
      return;
    }
    var savedSelect = document.getElementById('selectSavedStudent');
    if (!savedSelect || document.getElementById('selectVibeLmsStudent')) {
      applyDomTranslations(currentLang);
      return;
    }

    var s = bridgeStrings(currentLang);

    var wrap = document.createElement('div');
    wrap.className = 'mb-3';

    var label = document.createElement('label');
    label.id = 'lmsStudentPickerLabel';
    label.className = 'block text-[11px] font-semibold text-indigo-700 mb-1.5 leading-normal';
    label.textContent = s.pickerLabel;

    var sel = document.createElement('select');
    sel.id = 'selectVibeLmsStudent';
    sel.className = 'w-full px-3 py-2.5 text-xs font-semibold rounded-xl border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-slate-900 bg-indigo-50/50 text-slate-800 text-center leading-normal';

    var defOpt = document.createElement('option');
    defOpt.id = 'lmsStudentDefaultOption';
    defOpt.value = '';
    defOpt.textContent = s.pickerDefault;
    sel.appendChild(defOpt);

    lmsStudents.forEach(function (st) {
      var opt = document.createElement('option');
      opt.value = st.id;
      opt.textContent = st.classroom ? st.name + ' (' + st.classroom + ')' : st.name;
      sel.appendChild(opt);
    });

    sel.addEventListener('change', function () {
      var chosen = lmsStudents.find(function (item) { return item.id === sel.value; });
      if (!chosen) return;
      var nameEl = document.getElementById('inputStudentName');
      var curEl = document.getElementById('inputCurriculum');
      if (nameEl) {
        nameEl.value = chosen.name;
        nameEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (curEl && chosen.classroom) {
        curEl.value = chosen.classroom;
        curEl.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (typeof resetDefaultTransferContent === 'function') {
        try { resetDefaultTransferContent(); } catch (e) {}
      }
    });

    wrap.appendChild(label);
    wrap.appendChild(sel);

    var attBtn = document.createElement('button');
    attBtn.type = 'button';
    attBtn.id = 'btnLoadLmsAttendance';
    attBtn.className = 'mt-2 w-full px-3 py-2 text-[11px] font-bold rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 transition disabled:opacity-50';
    attBtn.textContent = s.loadAttBtn;
    attBtn.disabled = true;

    var attNote = document.createElement('div');
    attNote.id = 'lmsAttendanceNote';
    attNote.className = 'mt-1.5 text-[11px] text-slate-500 hidden';

    sel.addEventListener('change', function () {
      attBtn.disabled = !sel.value;
      attNote.classList.add('hidden');
    });

    attBtn.addEventListener('click', function () {
      var studentId = sel.value;
      if (!studentId) return;
      var loc = bridgeStrings(currentLang);
      var monthEl = document.getElementById('selectMonth');
      var yearEl = document.getElementById('selectYear');
      var monthVal = monthEl ? Number(monthEl.value) : (new Date().getMonth() + 1);
      var yearVal = yearEl ? Number(yearEl.value) : new Date().getFullYear();

      attBtn.disabled = true;
      attBtn.dataset.loading = '1';
      attBtn.textContent = loc.loadingAtt;
      fetch('/api/admin/tuition-attendance?studentId=' + encodeURIComponent(studentId) + '&year=' + encodeURIComponent(yearVal) + '&month=' + encodeURIComponent(monthVal))
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          var cur = bridgeStrings(currentLang);
          if (!res.ok) {
            attNote.textContent = (res.data && res.data.error) || cur.loadError;
            attNote.className = 'mt-1.5 text-[11px] text-rose-600 font-semibold';
            return;
          }
          var dated = Array.isArray(res.data.datedSessions) ? res.data.datedSessions : [];
          var totals = res.data.totals || {};
          if (dated.length === 0) {
            attNote.textContent = cur.noAttPrefix + String(monthVal).padStart(2, '0') + '/' + yearVal + '.';
            attNote.className = 'mt-1.5 text-[11px] text-amber-700 font-semibold';
            if (typeof showToast === 'function') {
              try { showToast(cur.noAttToast); } catch (e) {}
            }
            return;
          }
          if (typeof sessionMap !== 'undefined' && sessionMap && typeof sessionMap.clear === 'function') {
            if (typeof activePresetDays !== 'undefined') activePresetDays = null;
            sessionMap.clear();
            dated.forEach(function (item) {
              if (!item || typeof item.dateKey !== 'string' || !/^\\d{4}-\\d{2}-\\d{2}$/.test(item.dateKey)) return;
              var obj = {
                duration: Number(item.duration) || 1.5,
                free: Boolean(item.free),
                extraFreeHours: Number(item.extraFreeHours) || 0,
                isCustomDuration: true
              };
              sessionMap.set(item.dateKey, typeof sanitizeSessionObj === 'function' ? sanitizeSessionObj(obj) : obj);
            });
            if (typeof updatePresetButtonStyles === 'function') updatePresetButtonStyles();
            if (typeof renderAll === 'function') renderAll();
            if (typeof saveDraftState === 'function') saveDraftState();
          }
          var summaryParts = [
            dated.length + cur.daysUnit,
            (totals.paidHours || 0) + cur.paidHoursUnit
          ];
          if (totals.freeHours > 0) summaryParts.push(totals.freeHours + cur.freeHoursUnit);
          if ((totals.absentCount || 0) + (totals.excusedCount || 0) > 0) {
            summaryParts.push(((totals.absentCount || 0) + (totals.excusedCount || 0)) + cur.absentUnit);
          }
          attNote.textContent = cur.loadedPrefix + summaryParts.join(' · ');
          attNote.className = 'mt-1.5 text-[11px] text-emerald-700 font-semibold';
          if (typeof showToast === 'function') {
            try { showToast(cur.loadedToastPrefix + dated.length + cur.loadedToastSuffix); } catch (e) {}
          }
        })
        .catch(function () {
          var cur = bridgeStrings(currentLang);
          attNote.textContent = cur.networkError;
          attNote.className = 'mt-1.5 text-[11px] text-rose-600 font-semibold';
        })
        .finally(function () {
          delete attBtn.dataset.loading;
          attBtn.disabled = !sel.value;
          attBtn.textContent = bridgeStrings(currentLang).loadAttBtn;
        });
    });

    wrap.appendChild(attBtn);
    wrap.appendChild(attNote);
    savedSelect.parentElement.parentElement.insertBefore(wrap, savedSelect.parentElement);
    applyDomTranslations(currentLang);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountLmsPicker);
  } else {
    mountLmsPicker();
  }
})();
</script>
`;
}

export async function GET() {
  try {
    await requireRoleApi(["ADMIN"]);

    const templatePath = path.resolve(
      /*turbopackIgnore: true*/ process.cwd(),
      "src",
      "lib",
      "admin",
      "tuition-slip.html",
    );
    const [html, students] = await Promise.all([
      fsp.readFile(templatePath, "utf8"),
      prisma.user.findMany({
        where: { role: "STUDENT", isActive: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          memberships: {
            where: { classroom: { isArchived: false } },
            take: 1,
            select: { classroom: { select: { title: true } } },
          },
        },
      }),
    ]);

    const bridge = buildLmsStudentBridgeScript(
      students.map((s) => ({
        id: s.id,
        name: s.name,
        email: s.email,
        classroom: s.memberships[0]?.classroom.title ?? null,
      })),
    );

    const output = html.includes("</body>")
      ? html.replace("</body>", `${bridge}\n</body>`)
      : `${html}\n${bridge}`;

    return new NextResponse(output, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, private",
        "X-Robots-Tag": "noindex, nofollow",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy": [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://unpkg.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com https://cdn.jsdelivr.net",
          "font-src 'self' data: https://fonts.gstatic.com https://unpkg.com https://cdn.jsdelivr.net",
          "img-src 'self' data: blob: https://img.vietqr.io",
          "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com https://img.vietqr.io",
          "object-src 'none'",
          "base-uri 'self'",
          "frame-ancestors 'self'",
        ].join("; "),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
