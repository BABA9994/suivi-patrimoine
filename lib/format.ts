const nf = new Map<string, Intl.NumberFormat>();
function fmt(devise: string, decimales: number) {
  const k = `${devise}|${decimales}`;
  if (!nf.has(k)) nf.set(k, new Intl.NumberFormat('fr-CA', { style: 'currency', currency: devise, minimumFractionDigits: decimales, maximumFractionDigits: decimales }));
  return nf.get(k)!;
}

/** 12 345,67 € */
export const euros = (v: number | null | undefined, decimales = 2) => (v == null || Number.isNaN(v) ? '—' : fmt('EUR', decimales).format(v));
export const devise = (v: number | null | undefined, d: string, decimales = 2) => (v == null || Number.isNaN(v) ? '—' : fmt(d, decimales).format(v));
export const signe = (v: number) => (v > 0 ? '+' : v < 0 ? '−' : '');
export const eurosSigne = (v: number, decimales = 2) => `${signe(v)}${euros(Math.abs(v), decimales)}`;
export const pct = (v: number | null | undefined, decimales = 1) =>
  v == null || !Number.isFinite(v) ? '—' : `${signe(v)}${Math.abs(v * 100).toLocaleString('fr-CA', { minimumFractionDigits: decimales, maximumFractionDigits: decimales })} %`;
export const nombre = (v: number, decimales = 0) => v.toLocaleString('fr-CA', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });

const df = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dfh = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Toronto' });
/** « 7 déc. 2026 » à partir de « 2026-12-07 » */
export const dateCourte = (d: string | Date | null | undefined) => (d ? df.format(typeof d === 'string' ? new Date(`${d}T00:00:00Z`) : d) : '—');
/** Date et heure locales (heure de l'Est) */
export const dateHeure = (d: Date | string) => dfh.format(typeof d === 'string' ? new Date(d) : d);

export const aujourdhui = () => new Date().toISOString().slice(0, 10);
