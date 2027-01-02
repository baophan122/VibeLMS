import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoleApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import { getServerLocale } from "@/lib/i18n/server";
import { parseQuestionsImport, groupImportedRows } from "@/lib/importers/question-importer";

const ImportRequestSchema = z.object({
  format: z.enum(["json", "csv"]),
  content: z.string().min(1).max(200_000),
  locale: z.enum(["en", "vi"]).optional(),
});

export async function POST(request: Request) {
  try {
    await requireRoleApi(["TEACHER", "ADMIN"]);
    const body = await readJsonBody(request);
    const parsed = ImportRequestSchema.safeParse(body);
    if (!parsed.success) {
      const serverLocale = await getServerLocale();
      return NextResponse.json(
        {
          error:
            serverLocale === "vi"
              ? "Vui lòng cung cấp định dạng và nội dung nhập hợp lệ."
              : "Provide valid import format and content.",
        },
        { status: 400 },
      );
    }

    const locale = parsed.data.locale ?? (await getServerLocale());
    const result = parseQuestionsImport(parsed.data.content, parsed.data.format, locale);
    const groups = groupImportedRows(result.rows);
    return NextResponse.json({
      count: result.rows.length,
      groups,
      errors: result.errors,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
