import { prisma } from "@/lib/db";

export async function recordAuditLog(entry: {
  actorId: string;
  actorEmail: string;
  action: string;
  target: string;
  details?: string;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: entry.actorId,
        actorEmail: entry.actorEmail,
        action: entry.action,
        target: entry.target,
        details: (entry.details ?? "").slice(0, 500),
      },
    });
  } catch (err) {
    console.error("[AuditLog Error]", err);
  }
}
