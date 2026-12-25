import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

export async function recordAudit(
  userId: string,
  action: string,
  entityType: string,
  entityId = '',
  details: Record<string, unknown> = {},
): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      userId,
      action,
      entityType,
      entityId,
      details,
    });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}
