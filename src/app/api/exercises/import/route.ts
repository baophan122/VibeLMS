import { NextResponse } from "next/server";
import { z } from "zod";
import { requireRoleApi, readJsonBody, handleApiError } from "@/lib/auth/guards";
import { parseQuestionsImport, groupImportedRows } from "@/lib/importers/question-importer";

const ImportRequestSchema = z.object({
  format: z.enum(["json", "csv"]),
  content: z.string().min(1).max(200_000),
});

export async function POST(request: Request) {
  try {
    await requireRoleApi(["TEACHER", "ADMIN"]);
    const body = await readJsonBody(request);
    const parsed = ImportRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Provide valid import format and content" }, { status: 400 });
    }

    const result = parseQuestionsImport(parsed.data.content, parsed.data.format);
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
