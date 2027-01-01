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
  if (!Array.isArray(lmsStudents) || lmsStudents.length === 0) return;

  function mountLmsPicker() {
    var savedSelect = document.getElementById('selectSavedStudent');
    if (!savedSelect || document.getElementById('selectVibeLmsStudent')) return;

    var wrap = document.createElement('div');
    wrap.className = 'mb-3';

    var label = document.createElement('label');
    label.className = 'block text-[11px] font-semibold text-indigo-700 mb-1.5 leading-normal';
    label.textContent = 'Chọn nhanh học viên từ VibeLMS (' + lmsStudents.length + ')';

    var sel = document.createElement('select');
    sel.id = 'selectVibeLmsStudent';
    sel.className = 'w-full px-3 py-2.5 text-xs font-semibold rounded-xl border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-slate-900 bg-indigo-50/50 text-slate-800 text-center leading-normal';

    var defOpt = document.createElement('option');
    defOpt.value = '';
    defOpt.textContent = '-- Chọn học viên trên VibeLMS --';
    sel.appendChild(defOpt);

    lmsStudents.forEach(function (st) {
      var opt = document.createElement('option');
      opt.value = st.id;
      opt.textContent = st.classroom ? st.name + ' (' + st.classroom + ')' : st.name;
      sel.appendChild(opt);
    });

    sel.addEventListener('change', function () {
      var chosen = lmsStudents.find(function (s) { return s.id === sel.value; });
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
    attBtn.textContent = 'Tải buổi học từ điểm danh tháng đã chọn';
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
      var monthEl = document.getElementById('selectMonth');
      var yearEl = document.getElementById('selectYear');
      var monthVal = monthEl ? Number(monthEl.value) : (new Date().getMonth() + 1);
      var yearVal = yearEl ? Number(yearEl.value) : new Date().getFullYear();

      attBtn.disabled = true;
      attBtn.textContent = 'Đang tải dữ liệu điểm danh...';
      fetch('/api/admin/tuition-attendance?studentId=' + encodeURIComponent(studentId) + '&year=' + encodeURIComponent(yearVal) + '&month=' + encodeURIComponent(monthVal))
        .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
        .then(function (res) {
          if (!res.ok) {
            attNote.textContent = (res.data && res.data.error) || 'Không thể tải điểm danh.';
            attNote.className = 'mt-1.5 text-[11px] text-rose-600 font-semibold';
            return;
          }
          var dated = Array.isArray(res.data.datedSessions) ? res.data.datedSessions : [];
          var totals = res.data.totals || {};
          if (dated.length === 0) {
            attNote.textContent = 'Chưa có buổi học nào được điểm danh trong Tháng ' + String(monthVal).padStart(2, '0') + '/' + yearVal + '.';
            attNote.className = 'mt-1.5 text-[11px] text-amber-700 font-semibold';
            if (typeof showToast === 'function') {
              try { showToast('Không có dữ liệu điểm danh trong tháng này'); } catch (e) {}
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
            dated.length + ' ngày học',
            (totals.paidHours || 0) + ' giờ tính phí'
          ];
          if (totals.freeHours > 0) summaryParts.push(totals.freeHours + ' giờ học bù');
          if ((totals.absentCount || 0) + (totals.excusedCount || 0) > 0) {
            summaryParts.push(((totals.absentCount || 0) + (totals.excusedCount || 0)) + ' buổi vắng');
          }
          attNote.textContent = 'Đã nạp từ điểm danh: ' + summaryParts.join(' · ');
          attNote.className = 'mt-1.5 text-[11px] text-emerald-700 font-semibold';
          if (typeof showToast === 'function') {
            try { showToast('Đã tải ' + dated.length + ' buổi học từ điểm danh!'); } catch (e) {}
          }
        })
        .catch(function () {
          attNote.textContent = 'Lỗi kết nối khi tải điểm danh.';
          attNote.className = 'mt-1.5 text-[11px] text-rose-600 font-semibold';
        })
        .finally(function () {
          attBtn.disabled = !sel.value;
          attBtn.textContent = 'Tải buổi học từ điểm danh tháng đã chọn';
        });
    });

    wrap.appendChild(attBtn);
    wrap.appendChild(attNote);
    savedSelect.parentElement.parentElement.insertBefore(wrap, savedSelect.parentElement);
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
