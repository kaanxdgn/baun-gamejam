export function slugify(name: string) {
  const map: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' };
  return name.toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => map[c]).normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'etkinlik';
}
