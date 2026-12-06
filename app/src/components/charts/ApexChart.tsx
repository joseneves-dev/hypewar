'use client';
/*
 * Vireo Next.js — effect-guarded ApexCharts component.
 *
 * Lazy-imports apexcharts and renders into a ref'd <div> with the --ax-* token
 * palette. Callers re-theme a chart by remounting it (key={useThemeKey()}).
 * All DOM mutation is confined to effects; React owns the container only.
 */
import { useEffect, useRef } from 'react';
import type { ApexOptions } from 'apexcharts';
import { apexBase, deepMerge, readTokens, type BaseOpts } from './apex';

interface ApexChartProps {
  type: string;
  series: ApexOptions['series'];
  height?: number;
  legend?: string;
  /** Extra raw ApexCharts options merged last (labels, plotOptions, etc.). */
  apex?: ApexOptions;
  ariaLabel?: string;
  /** Decorative chart — hidden from AT. */
  ariaHidden?: boolean;
}

export function ApexChart({
  type,
  series,
  height = 320,
  legend = 'bottom',
  apex,
  ariaLabel,
  ariaHidden,
}: ApexChartProps) {
  const elRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<{ destroy: () => void } | null>(null);

  // Build/destroy the chart when structural inputs change.
  useEffect(() => {
    let cancelled = false;
    const el = elRef.current;
    if (!el) return;

    const opts: BaseOpts = { type, height, legend };

    import('apexcharts').then(({ default: ApexCharts }) => {
      if (cancelled || !elRef.current) return;
      const t = readTokens();
      const base = apexBase(t, opts);
      const merged = deepMerge<ApexOptions>(
        base as Record<string, unknown>,
        { series } as Record<string, unknown>,
        (apex as Record<string, unknown>) || undefined,
      );
      const instance = new ApexCharts(elRef.current, merged);
      instance.render();
      chartRef.current = instance;
    });

    return () => {
      cancelled = true;
      if (chartRef.current) {
        chartRef.current.destroy();
        chartRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, height, legend, JSON.stringify(series), JSON.stringify(apex)]);

  return (
    <div
      ref={elRef}
      aria-label={ariaLabel}
      aria-hidden={ariaHidden ? true : undefined}
      style={{ minHeight: height }}
    />
  );
}
