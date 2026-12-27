import { Inject, Injectable, Logger } from '@nestjs/common';
import type { GithubSummary } from '@gj/shared';
import { CONFIG, type Config } from '../config';

interface Repo { name: string; description: string | null; language: string | null; stargazers_count: number; pushed_at: string; html_url: string; fork: boolean }

/** GitHub yalnızca bilgi verir. Yanıt gelmezse "ulaşılamıyor" döner, değerlendirme durmaz. */
@Injectable()
export class GithubService {
  private readonly log = new Logger('GitHub');
  private readonly cache = new Map<string, { at: number; value: GithubSummary }>();
  constructor(@Inject(CONFIG) private readonly config: Config) {}

  async summary(url: string | null): Promise<GithubSummary> {
    // Yalnızca kullanıcı adı alınır ve sabit adrese sorulur; adayın yazdığı adrese istek gitmez (SSRF).
    const username = url?.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))(?:[/?#]|$)/i)?.[1];
    if (!username) return { state: 'invalid' };
    const key = username.toLowerCase();
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
    try {
      const [user, repos] = await Promise.all([this.call<{ public_repos: number; created_at: string }>(`/users/${username}`), this.call<Repo[]>(`/users/${username}/repos?sort=pushed&per_page=100`)]);
      const value: GithubSummary = !user || !repos ? { state: 'not_found', username } : {
        state: 'ok', username, publicRepos: user.public_repos, since: user.created_at, languages: topLanguages(repos),
        recent: repos.filter((r) => !r.fork).slice(0, 5).map((r) => ({ name: r.name, description: r.description, language: r.language, stars: r.stargazers_count, pushedAt: r.pushed_at, url: `https://github.com/${username}/${encodeURIComponent(r.name)}` })),
      };
      if (this.cache.size > 500) this.cache.clear();
      this.cache.set(key, { at: Date.now(), value });
      return value;
    } catch (e) {
      this.log.warn(`GitHub yanıt vermedi: ${(e as Error).message}`);
      return { state: 'unavailable', username };
    }
  }
  private async call<T>(path: string): Promise<T | null> {
    const res = await fetch(this.config.GITHUB_API_URL + path, { signal: AbortSignal.timeout(5000), redirect: 'error', headers: { accept: 'application/vnd.github+json', 'user-agent': 'baun-gamejam', ...(this.config.GITHUB_TOKEN && { authorization: `Bearer ${this.config.GITHUB_TOKEN}` }) } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  }
}
function topLanguages(repos: Repo[]) {
  const n = new Map<string, number>();
  for (const r of repos) if (r.language && !r.fork) n.set(r.language, (n.get(r.language) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l]) => l);
}
