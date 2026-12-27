import { SetMetadata } from '@nestjs/common';
import type { EventRole, Role } from '@gj/shared';
import type { Request } from 'express';

/**
 * Her uç noktanın erişim kuralı. Kuralı olmayan uç nokta kapalıdır (varsayılan ret).
 * event: rol, adresteki :eventId etkinliği için aranır. Sistem yöneticisi organizatörün yapabildiğini yapar.
 */
export type AccessRule =
  | { kind: 'public' }
  | { kind: 'user'; beforePasswordChange?: boolean }
  | { kind: 'admin' }
  | { kind: 'event'; roles: EventRole[] };

export const ACCESS = 'access';
export const Public = () => SetMetadata(ACCESS, { kind: 'public' } satisfies AccessRule);
export const SignedIn = (opts: { beforePasswordChange?: boolean } = {}) => SetMetadata(ACCESS, { kind: 'user', ...opts } satisfies AccessRule);
export const AdminOnly = () => SetMetadata(ACCESS, { kind: 'admin' } satisfies AccessRule);
export const EventRoles = (...roles: EventRole[]) => SetMetadata(ACCESS, { kind: 'event', roles } satisfies AccessRule);

export interface Auth {
  sessionId: string;
  userId: string;
  fullName: string;
  mustChangePassword: boolean;
  roles: { role: Role; eventId: string | null }[];
}
export type AppRequest = Request & { id: string; auth?: Auth };

export const isAdmin = (a: Auth) => a.roles.some((r) => r.role === 'system_admin');
export const rolesIn = (a: Auth, eventId: string) => a.roles.filter((r) => r.eventId === eventId).map((r) => r.role);

export function allows(rule: AccessRule | undefined, auth: Auth | undefined, eventId?: string): boolean {
  if (!rule) return false;
  if (rule.kind === 'public') return true;
  if (!auth) return false;
  if (rule.kind === 'user') return true;
  if (rule.kind === 'admin') return isAdmin(auth);
  if (!eventId) return false;
  if (isAdmin(auth) && rule.roles.includes('organizer')) return true;
  return rolesIn(auth, eventId).some((r) => (rule.roles as Role[]).includes(r));
}
