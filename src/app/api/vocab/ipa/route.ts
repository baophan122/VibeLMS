import { NextResponse } from "next/server";
import { requireUserApi, handleApiError } from "@/lib/auth/guards";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { lookupIpaBatch } from "@/lib/vocab/auto-ipa";
import { assertVocabSectionEnabled } from "@/lib/vocab/vocab-guard";

export async function GET(request: Request) {
  try {
    const user = await requireUserApi();
    await assertVocabSectionEnabled(user);
    const limit = checkRateLimit(`ipa:${user.id}`, 120, 60_000);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "Too many requests. Please wait a moment." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      );
    }

    const { searchParams } = new URL(request.url);
    const term = (searchParams.get("term") ?? "").trim();
    if (!term || term.length > 100) {
      return NextResponse.json({ ipa: null, ipaUs: null });
    }

    const map = await lookupIpaBatch([term]);
    const found = map.get(term.replace(/\s+/g, " ").toLowerCase());
    return NextResponse.json({
      ipa: found?.ipa ?? null,
      ipaUs: found?.ipaUs ?? null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
