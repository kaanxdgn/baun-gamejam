import { appSettingsSchema } from '@gj/shared';
import type { z } from 'zod';
import type { Queryable } from '../db/database';

export type AppSettings = z.infer<typeof appSettingsSchema>;
const DEFAULTS: AppSettings = { studentEmailDomains: ['ogr.balikesir.edu.tr'], retention: { transcriptMonths: 6, applicantMonths: 24, mailMonths: 6 } };

export async function readSettings(db: Queryable): Promise<AppSettings> {
  const row = await db.selectFrom('app_settings').select('value').where('key', '=', 'general').executeTakeFirst();
  return { ...DEFAULTS, ...(row?.value as Partial<AppSettings> | undefined) };
}
export const isStudentEmail = (email: string, s: AppSettings) => s.studentEmailDomains.includes(email.split('@')[1] ?? '');
