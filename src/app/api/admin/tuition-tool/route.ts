import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRoleApi, handleApiError } from "@/lib/auth/guards";

export const dynamic = "force-dynamic";

function escapeInlineScriptJson(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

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
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
