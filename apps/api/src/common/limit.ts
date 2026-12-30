/** Aynı anda en çok n iş çalıştırır, kalanlar sırasını bekler. */
export function limiter(n: number) {
  let running = 0;
  const queue: (() => void)[] = [];
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    if (running >= n) await new Promise<void>((go) => queue.push(go)); else running++;
    try { return await fn(); }
    finally { const next = queue.shift(); if (next) next(); else running--; }
  };
}
