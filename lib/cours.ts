/**
 * Récupération des cours (Yahoo Finance, gratuit, sans clé) et des taux de change (BCE via frankfurter, gratuit).
 * Seuls des symboles boursiers publics sont envoyés : aucune donnée personnelle ne quitte le serveur.
 */
const UA = { 'User-Agent': 'Mozilla/5.0 (suivi-patrimoine)' };

export type Bougie = { t: number; close: number };
export type ResultatYahoo = {
  symbole: string; devise: string; prix: number | null; instantPrix: number | null; bougies: Bougie[];
  dividendes: { t: number; montant: number }[]; divisions: { t: number; num: number; den: number }[];
};

/** Cours d'un symbole Yahoo : période [debut, fin] (secondes) ou plage (« 5d »), intervalle « 1d » / « 30m ». */
export async function yahoo(symbole: string, o: { debut?: number; fin?: number; plage?: string; intervalle?: string } = {}): Promise<ResultatYahoo> {
  const p = new URLSearchParams({ interval: o.intervalle ?? '1d', events: 'div,split', includePrePost: 'false' });
  if (o.debut) { p.set('period1', String(Math.floor(o.debut))); p.set('period2', String(Math.floor(o.fin ?? Date.now() / 1000))); }
  else p.set('range', o.plage ?? '5d');
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbole)}?${p}`;
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`Yahoo ${symbole} : HTTP ${r.status}`);
  const j = await r.json();
  const res = j?.chart?.result?.[0];
  if (!res) throw new Error(`Yahoo ${symbole} : ${j?.chart?.error?.description ?? 'réponse vide'}`);
  const ts: number[] = res.timestamp ?? [];
  const cl: (number | null)[] = res.indicators?.quote?.[0]?.close ?? [];
  const bougies = ts.map((t, i) => ({ t: t * 1000, close: cl[i] as number })).filter((b) => b.close != null && Number.isFinite(b.close));
  const ev = res.events ?? {};
  return {
    symbole,
    devise: res.meta?.currency ?? '',
    prix: res.meta?.regularMarketPrice ?? bougies.at(-1)?.close ?? null,
    instantPrix: res.meta?.regularMarketTime ? res.meta.regularMarketTime * 1000 : bougies.at(-1)?.t ?? null,
    bougies,
    dividendes: Object.values(ev.dividends ?? {}).map((x: any) => ({ t: x.date * 1000, montant: x.amount })),
    divisions: Object.values(ev.splits ?? {}).map((x: any) => ({ t: x.date * 1000, num: x.numerator, den: x.denominator })),
  };
}

/** Taux de référence BCE quotidiens (unités de devise pour 1 EUR) entre deux dates incluses. */
export async function tauxBce(devises: string[], debut: string, fin: string): Promise<{ date: string; devise: string; taux: number }[]> {
  const urls = [
    `https://api.frankfurter.dev/v1/${debut}..${fin}?base=EUR&symbols=${devises.join(',')}`,
    `https://api.frankfurter.app/${debut}..${fin}?from=EUR&to=${devises.join(',')}`,
  ];
  let derniereErreur: unknown;
  for (const url of urls) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = await r.json();
      const out: { date: string; devise: string; taux: number }[] = [];
      for (const [date, v] of Object.entries(j.rates ?? {})) for (const [devise, taux] of Object.entries(v as Record<string, number>)) out.push({ date, devise, taux });
      return out;
    } catch (e) { derniereErreur = e; }
  }
  throw new Error(`Taux BCE indisponibles : ${derniereErreur}`);
}
