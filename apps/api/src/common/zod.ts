import { Body, Param, type PipeTransform, Query } from '@nestjs/common';
import { uuid } from '@gj/shared';
import { type z, z as zod } from 'zod';
import { badRequest } from './errors';

export class ZodPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}
  transform(value: unknown) {
    const parsed = this.schema.safeParse(value ?? {});
    if (parsed.success) return parsed.data;
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
    throw badRequest('validation', 'Bazı alanları düzeltmen gerekiyor.', fields);
  }
}
export const ZBody = (schema: z.ZodType) => Body(new ZodPipe(schema));
export const ZQuery = (schema: z.ZodType) => Query(new ZodPipe(schema));
export const IdParam = (name: string) => Param(name, new ZodPipe(uuid));
/** Çok parçalı istekte form verisi "data" alanında JSON olarak gelir. */
export const ZForm = (schema: z.ZodType) => Body(new ZodPipe(zod.preprocess((b) => { try { return JSON.parse((b as { data: string }).data); } catch { return {}; } }, schema)));
