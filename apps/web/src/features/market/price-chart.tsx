import {
  AreaSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import type { History } from '@qg/shared';
import { useTheme } from '@/app/theme-context';
import { toRomeInputValue } from '@/lib/rome-time';
import { formatPrice } from './format';

/**
 * The chart library draws times in UTC: each point is shifted by Italy's offset at that moment,
 * so the axis shows Italian time (DST included).
 */
function romeSeconds(utcSeconds: number): UTCTimestamp {
  const ms = utcSeconds * 1000;
  const wall = Date.parse(`${toRomeInputValue(new Date(ms))}:00Z`);
  const offset = Math.round((wall - (ms - (ms % 60_000))) / 1000);
  return (utcSeconds + offset) as UTCTimestamp;
}

const COLORS = {
  light: { text: '#52525b', grid: '#f4f4f5', up: '#059669', down: '#dc2626' },
  dark: { text: '#a1a1aa', grid: '#27272a', up: '#34d399', down: '#f87171' },
};

/** Area chart of a symbol's history, green or red with the period's direction. */
export function PriceChart({ history, intraday }: { history: History; intraday: boolean }) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<'Area'> | null>(null);
  const { resolved } = useTheme();

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const colors = COLORS[resolved];
    const created = createChart(element, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: colors.text,
        fontFamily: 'inherit',
      },
      grid: { vertLines: { visible: false }, horzLines: { color: colors.grid } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false },
      localization: { locale: 'it-IT' },
      handleScale: false,
      handleScroll: false,
    });
    chart.current = created;
    series.current = created.addSeries(AreaSeries, { lineWidth: 2, priceLineVisible: false });
    return () => {
      created.remove();
      chart.current = null;
      series.current = null;
    };
  }, [resolved]);

  useEffect(() => {
    const current = series.current;
    if (!current || !chart.current) return;
    const points = history.points;
    const up = points.length < 2 || (points.at(-1)?.close ?? 0) >= (points[0]?.close ?? 0);
    const colors = COLORS[resolved];
    const line = up ? colors.up : colors.down;
    current.applyOptions({
      lineColor: line,
      topColor: `${line}55`,
      bottomColor: `${line}05`,
      priceFormat: {
        type: 'custom',
        formatter: (value: number) => formatPrice(value, history.currency),
        minMove: 0.0001,
      },
    });
    chart.current.applyOptions({ timeScale: { timeVisible: intraday, secondsVisible: false } });
    // The library needs strictly increasing times.
    const seen = new Set<number>();
    current.setData(
      points
        .map((point) => ({ time: romeSeconds(point.time), value: point.close }))
        .filter((point) => (seen.has(point.time) ? false : (seen.add(point.time), true))),
    );
    chart.current.timeScale().fitContent();
  }, [history, intraday, resolved]);

  return (
    <div
      ref={container}
      className="h-72 w-full"
      role="img"
      aria-label={`Grafico dei prezzi di ${history.symbol}`}
    />
  );
}
