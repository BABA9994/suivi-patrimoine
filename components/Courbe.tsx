'use client';
/**
 * Courbe(s) d'évolution en SVG, sans bibliothèque : une seule échelle verticale, lignes de 2 px,
 * réticule + infobulle au survol, légende dès 2 séries.
 * selectionnable : glisser horizontalement sélectionne un intervalle, mis dans l'adresse (?du=…&au=…) :
 * ce filtre de dates est repris par les autres pages (transactions, entrées et sorties).
 */
import { useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export type Serie = { nom: string; couleur: string; points: [number, number][]; pointille?: boolean };

const L = 800, H = 260, M = { g: 64, d: 12, h: 12, b: 26 };
const eur = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eurCompact = new Intl.NumberFormat('fr-CA', { style: 'currency', currency: 'EUR', notation: 'compact', maximumFractionDigits: 1 });
const dCourte = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', timeZone: 'America/Toronto' });
const dMois = new Intl.DateTimeFormat('fr-CA', { month: 'short', year: '2-digit', timeZone: 'America/Toronto' });
const dLongue = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Toronto' });
const dJour = new Intl.DateTimeFormat('fr-CA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Toronto' });
const isoLocal = (t: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);

function graduations(min: number, max: number, n = 4) {
  const brut = (max - min) / n || 1;
  const p = 10 ** Math.floor(Math.log10(brut));
  const pas = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= brut) ?? brut;
  const out: number[] = [];
  for (let v = Math.floor(min / pas) * pas; v <= max + pas * 0.001; v += pas) out.push(v);
  return out;
}

/**
 * reperes : lignes verticales (ouverture d'un compte…), libellé au survol du petit losange.
 * reference : nom de la série servant de base au calcul de la plus-value affichée au survol
 *             (valeur de la 1re série − référence, en € et en %).
 */
export default function Courbe({ series, hauteur = H, selectionnable = false, plage = null, reperes = [], reference }: {
  series: Serie[]; hauteur?: number; selectionnable?: boolean; plage?: [number, number] | null;
  reperes?: { t: number; libelle: string }[]; reference?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const [survol, setSurvol] = useState<number | null>(null);
  const [glisse, setGlisse] = useState<{ de: number; a: number } | null>(null); // en unités du viewBox
  const router = useRouter();
  const chemin_ = usePathname();
  const params = useSearchParams();
  const h = hauteur;

  const g = useMemo(() => {
    const tous = series.flatMap((s) => s.points);
    if (tous.length < 2) return null;
    const ts = tous.map((p) => p[0]), vs = tous.map((p) => p[1]);
    const t0 = Math.min(...ts), t1 = Math.max(...ts);
    let v0 = Math.min(...vs), v1 = Math.max(...vs);
    const marge = (v1 - v0) * 0.08 || Math.abs(v1) * 0.05 || 1;
    const positif = v0 >= 0;
    v0 -= marge; v1 += marge;
    if (positif && v0 < 0) v0 = 0; // pas d'axe négatif pour des valeurs toutes positives
    const ticks = graduations(v0, v1).filter((v) => !positif || v >= 0);
    v0 = Math.min(v0, ticks[0]); v1 = Math.max(v1, ticks.at(-1)!);
    const x = (t: number) => M.g + ((t - t0) / (t1 - t0 || 1)) * (L - M.g - M.d);
    const tDeX = (xs: number) => t0 + ((Math.min(Math.max(xs, M.g), L - M.d) - M.g) / (L - M.g - M.d)) * (t1 - t0);
    const y = (v: number) => M.h + (1 - (v - v0) / (v1 - v0 || 1)) * (h - M.h - M.b);
    const duree = t1 - t0;
    const fx = duree > 300 * 86400_000 ? dMois : dCourte;
    const nbX = 6;
    const ticksX = Array.from({ length: nbX }, (_, i) => t0 + (duree * i) / (nbX - 1));
    const instants = [...new Set(ts)].sort((a, b) => a - b);
    return { x, tDeX, y, ticks, ticksX, fx, instants, t0, t1, intraday: duree < 8 * 86400_000 };
  }, [series, h]);

  if (!g) return <p className="discret">Pas encore assez de données pour tracer l&apos;évolution.</p>;

  const chemin = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${g.x(p[0]).toFixed(1)},${g.y(p[1]).toFixed(1)}`).join('');
  const valeurA = (s: Serie, t: number) => {
    let best: [number, number] | null = null;
    for (const p of s.points) { if (p[0] <= t) best = p; else break; }
    return best;
  };
  const xSvg = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * L;
  };

  const bouger = (e: React.PointerEvent) => {
    const xs = xSvg(e);
    if (glisse) setGlisse({ ...glisse, a: xs });
    let best = g.instants[0];
    for (const t of g.instants) if (Math.abs(g.x(t) - xs) < Math.abs(g.x(best) - xs)) best = t;
    setSurvol(best);
  };
  const appuyer = (e: React.PointerEvent) => {
    if (!selectionnable || e.button !== 0) return;
    try { ref.current!.setPointerCapture(e.pointerId); } catch { /* pointeur simulé */ }
    const xs = xSvg(e);
    setGlisse({ de: xs, a: xs });
  };
  const relacher = () => {
    if (!glisse) return;
    const [a, b] = [glisse.de, glisse.a].sort((u, v) => u - v);
    setGlisse(null);
    if (b - a < 6) return; // simple clic : pas de sélection
    const q = new URLSearchParams(params.toString());
    q.set('du', isoLocal(g.tDeX(a)));
    q.set('au', isoLocal(g.tDeX(b)));
    router.push(`${chemin_}?${q}`, { scroll: false });
  };

  const xs = survol != null ? g.x(survol) : 0;
  const zone = glisse ? [Math.min(glisse.de, glisse.a), Math.max(glisse.de, glisse.a)]
    : plage ? [g.x(Math.max(plage[0], g.t0)), g.x(Math.min(plage[1], g.t1))] : null;
  return (
    <div className="graphique" style={{ cursor: selectionnable ? 'crosshair' : undefined, touchAction: selectionnable ? 'pan-y' : undefined }}>
      <svg ref={ref} viewBox={`0 0 ${L} ${h}`} role="img" aria-label="Évolution"
        onPointerMove={bouger} onPointerLeave={() => { if (!glisse) setSurvol(null); }}
        onPointerDown={appuyer} onPointerUp={relacher} onPointerCancel={() => setGlisse(null)}
        style={{ userSelect: 'none' }}>
        {zone && zone[1] > zone[0] && (
          <rect x={zone[0]} y={M.h} width={zone[1] - zone[0]} height={h - M.h - M.b} fill="var(--accent)" opacity={glisse ? 0.15 : 0.1} />
        )}
        <g className="axe">
          {g.ticks.map((v) => (
            <g key={v}>
              <line x1={M.g} x2={L - M.d} y1={g.y(v)} y2={g.y(v)} />
              <text x={M.g - 8} y={g.y(v) + 4} textAnchor="end">{eurCompact.format(v)}</text>
            </g>
          ))}
          {g.ticksX.map((t, i) => (
            <text key={t} x={g.x(t)} y={h - 6} textAnchor={i === 0 ? 'start' : i === g.ticksX.length - 1 ? 'end' : 'middle'}>{g.fx.format(t)}</text>
          ))}
        </g>
        {reperes.filter((r) => r.t >= g.t0 && r.t <= g.t1).map((r) => (
          <g key={r.t}>
            <line x1={g.x(r.t)} x2={g.x(r.t)} y1={M.h} y2={h - M.b} stroke="var(--texte-2)" strokeWidth={1} strokeDasharray="2 4" opacity={0.7} />
            <path d={`M${g.x(r.t)},${M.h - 6} l5,5 l-5,5 l-5,-5 z`} fill="var(--texte-2)">
              <title>{`${dJour.format(r.t)}\n${r.libelle}`}</title>
            </path>
          </g>
        ))}
        {series.map((s) => (
          <path key={s.nom} d={chemin(s.points)} fill="none" stroke={s.couleur} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.pointille ? '5 4' : undefined} />
        ))}
        {survol != null && !glisse && (
          <g>
            <line x1={xs} x2={xs} y1={M.h} y2={h - M.b} stroke="var(--texte-2)" strokeWidth={1} strokeDasharray="3 3" />
            {series.map((s) => { const p = valeurA(s, survol); return p ? <circle key={s.nom} cx={g.x(p[0])} cy={g.y(p[1])} r={4.5} fill={s.couleur} stroke="var(--surface)" strokeWidth={2} /> : null; })}
          </g>
        )}
        <rect x={M.g} y={0} width={L - M.g - M.d} height={h} fill="transparent" />
      </svg>
      {glisse && Math.abs(glisse.a - glisse.de) >= 6 && (
        <div className="infobulle" style={{ left: `${Math.min(70, (Math.min(glisse.de, glisse.a) / L) * 100)}%`, top: 8 }}>
          {dJour.format(g.tDeX(Math.min(glisse.de, glisse.a)))} → {dJour.format(g.tDeX(Math.max(glisse.de, glisse.a)))}
        </div>
      )}
      {survol != null && !glisse && (
        <div className="infobulle" style={{ left: `${Math.min(78, (xs / L) * 100)}%`, top: 8 }}>
          <div className="discret">{(g.intraday ? dLongue : dJour).format(survol)}</div>
          {series.map((s) => { const p = valeurA(s, survol); return p ? <div key={s.nom}><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: s.couleur, marginRight: 6 }} />{s.nom} : <b>{eur.format(p[1])}</b></div> : null; })}
          {(() => {
            const ref = reference ? series.find((s) => s.nom === reference) : null;
            const v = valeurA(series[0], survol)?.[1], r = ref ? valeurA(ref, survol)?.[1] : null;
            if (v == null || r == null || r <= 0) return null;
            const pv = v - r;
            return (
              <div style={{ borderTop: '1px solid var(--bord)', marginTop: 4, paddingTop: 4 }}>
                Plus-value : <b className={pv >= 0 ? 'positif' : 'negatif'}>{pv >= 0 ? '+' : '−'}{eur.format(Math.abs(pv))} ({pv >= 0 ? '+' : '−'}{Math.abs((pv / r) * 100).toLocaleString('fr-CA', { maximumFractionDigits: 1 })} %)</b>
                <div className="discret" style={{ fontSize: '.75rem' }}>par rapport à « {reference} »</div>
              </div>
            );
          })()}
        </div>
      )}
      {reperes.length > 0 && <span className="sr-only">{reperes.map((r) => `${dJour.format(r.t)} : ${r.libelle}`).join(' ; ')}</span>}
      {(series.length > 1 || selectionnable) && (
        <div className="legende">
          {series.length > 1 && series.map((s) => <span key={s.nom}><i style={{ background: s.couleur }} />{s.nom}</span>)}
          {selectionnable && <span style={{ marginLeft: 'auto' }}>Glissez sur la courbe pour analyser une période</span>}
        </div>
      )}
    </div>
  );
}
