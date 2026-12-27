import 'reflect-metadata';
import { RequestMethod, type Type } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { AdminController } from '../admin/admin.controller';
import { HealthController } from '../app';
import { AuthController } from '../auth/auth.controller';
import { ACCESS, type AccessRule } from '../common/access';
import { EventsController } from '../events/events.controller';

export const CONTROLLERS: Type[] = [HealthController, AuthController, AdminController, EventsController];
export interface RouteInfo { method: string; path: string; rule: AccessRule | undefined }

/** Yetki matrisi ve yetki testleri bu listeyi kullanır; belge koddan ayrı düşemez. */
export function listRoutes(): RouteInfo[] {
  return CONTROLLERS.flatMap((c) => {
    const base = String(Reflect.getMetadata(PATH_METADATA, c) ?? '');
    return Object.getOwnPropertyNames(c.prototype).flatMap((name) => {
      const handler = c.prototype[name];
      const method = Reflect.getMetadata(METHOD_METADATA, handler);
      if (method === undefined) return [];
      const path = ['api', base, Reflect.getMetadata(PATH_METADATA, handler)].map((p) => String(p).replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/');
      return [{ method: RequestMethod[method], path: `/${path}`, rule: Reflect.getMetadata(ACCESS, handler) as AccessRule | undefined }];
    });
  });
}
