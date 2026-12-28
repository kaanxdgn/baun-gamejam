import type { NextFunction, Request, Response } from 'express';

const LIMIT = 500;
const PUBLIC = /^\/api\/public\/(events|archive)(\/|$|\?)/;

/**
 * Ziyaretçinin gördüğü sayfa verisini birkaç saniye bellekte tutar; etkinlik günü aynı sayfayı açan yüzlerce kişi veritabanına tek sorgu düşürür.
 * Yalnızca çerezsiz GET isteklerine uygulanır: giriş yapmış kişinin yanıtı ne saklanır ne de başkasına verilir.
 * Herhangi bir yazma isteği önbelleği boşaltır, kişi değişikliğini hemen görür.
 */
export function publicCache(seconds: number) {
  const store = new Map<string, { until: number; body: string }>();
  return (req: Request, res: Response, next: NextFunction) => {
    if (!seconds) return next();
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.on('finish', () => store.clear()); return next(); }
    if (req.method !== 'GET' || req.headers.cookie || !PUBLIC.test(req.originalUrl) || /\/media\/[^?]*\/(file|thumb)/.test(req.path)) return next();
    const key = req.originalUrl;
    // Tarayıcı saklayabilir ama her seferinde sorar; değişmediyse 304 döner.
    res.setHeader('Cache-Control', 'public, no-cache');
    const hit = store.get(key);
    if (hit && hit.until > Date.now()) { res.setHeader('X-Cache', 'HIT'); res.type('application/json').send(hit.body); return; }
    const send = res.send.bind(res);
    res.send = (body: unknown) => {
      if (res.statusCode === 200 && typeof body === 'string') { if (store.size >= LIMIT) store.clear(); store.set(key, { until: Date.now() + seconds * 1000, body }); }
      else if (res.statusCode >= 400) res.setHeader('Cache-Control', 'no-store');
      return send(body);
    };
    next();
  };
}
