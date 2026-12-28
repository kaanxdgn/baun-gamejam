import { createHash } from 'node:crypto';
import type { Category, ProposedTeam, TeamSettings } from '@gj/shared';

export interface Person { userId: string; fullName: string; category: Category }

/** Tohumdan üretilen, tekrarlanabilir karıştırma (Fisher-Yates). Aynı tohum aynı takımları verir, sonuç sonradan doğrulanabilir. */
export function shuffle<T>(list: readonly T[], seed: string): T[] {
  const out = [...list];
  let block = Buffer.alloc(0), n = 0;
  const next = () => { if (block.length < 4) block = createHash('sha256').update(`${seed}:${n++}`).digest(); const v = block.readUInt32BE(0); block = block.subarray(4); return v; };
  for (let i = out.length - 1; i > 0; i--) {
    // Kalan alma yanlılığını önlemek için aralık dışı değerler atılır.
    const limit = Math.floor(2 ** 32 / (i + 1)) * (i + 1);
    let v = next();
    while (v >= limit) v = next();
    const j = v % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type BuildResult = { ok: true; teams: ProposedTeam[]; extras: number } | { ok: false; message: string };

/** Her takım en az istenen dağılımı alır. Yetersiz kişi varsa hiç takım üretilmez; fazla kişiler sırayla dağıtılır, takım büyüklükleri en fazla 1 fark eder. */
export function buildTeams(people: readonly Person[], rules: TeamSettings, seed: string): BuildResult {
  const pick = (c: Category) => shuffle(people.filter((p) => p.category === c).sort((a, b) => a.userId.localeCompare(b.userId)), `${seed}:${c}`);
  const programmers = pick('programmer'), designers = pick('designer');
  const need = { programmers: rules.count * rules.programmers, designers: rules.count * rules.designers };
  const lacks = [programmers.length < need.programmers && `${need.programmers} programcı gerekiyor, ${programmers.length} var`, designers.length < need.designers && `${need.designers} tasarımcı gerekiyor, ${designers.length} var`].filter(Boolean);
  if (lacks.length) return { ok: false, message: `Bu kurallarla takım kurulamaz: ${lacks.join('; ')}.` };
  const teams = Array.from({ length: rules.count }, (_, i): ProposedTeam => ({ name: `Takım ${i + 1}`, members: [...programmers.splice(0, rules.programmers), ...designers.splice(0, rules.designers)] }));
  const rest = [...programmers, ...designers];
  rest.forEach((p, i) => teams[i % teams.length].members.push(p));
  return { ok: true, teams, extras: rest.length };
}
