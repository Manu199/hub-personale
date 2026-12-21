import {
  AreaSeries,
  CandlestickSeries,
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

/** The library draws on a canvas and wants real values: the theme's, as they are right now. */
function themeColors(element: HTMLElement) {
  const style = getComputedStyle(element);
  const read = (name: string) => style.getPropertyValue(name).trim();
  return {
    text: read('--qg-text-muted'),
    grid: read('--qg-surface-2'),
    up: read('--qg-success'),
    down: read('--qg-danger'),
  };
}

export type ChartKind = 'line' | 'candles';

/** Whether every point carries open, high and low, so candles can be drawn. */
function hasCandles(history: History): boolean {
  return (
    history.points.length > 0 &&
    history.points.every(
      (point) => point.open !== undefined && point.high !== undefined && point.low !== undefined,
    )
  );
}

/**
 * A symbol's history: an area green or red with the period's direction, or candles (green when
 * the session closed above its open). Without open/high/low the area is drawn.
 */
export function PriceChart({
  history,
  intraday,
  kind = 'line',
}: {
  history: History;
  intraday: boolean;
  kind?: ChartKind;
}) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<'Area'> | ISeriesApi<'Candlestick'> | null>(null);
  /** What the chart was last fitted to: a refresh of the same period keeps the user's zoom. */
  const fitted = useRef<string | null>(null);
  const { resolved } = useTheme();
  const candles = kind === 'candles' && hasCandles(history);

  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const colors = themeColors(element);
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
      // Pinch, wheel or drag on the time axis to zoom, drag to move back in time; vertical
      // touch drags still scroll the page. Double-click on an axis resets it.
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: { time: true, price: false },
        axisDoubleClickReset: true,
      },
      handleScroll: {
        mouseWheel: false,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: false,
      },
    });
    chart.current = created;
    series.current = candles
      ? created.addSeries(CandlestickSeries, {
          upColor: colors.up,
          downColor: colors.down,
          wickUpColor: colors.up,
          wickDownColor: colors.down,
          borderVisible: false,
          priceLineVisible: false,
        })
      : created.addSeries(AreaSeries, { lineWidth: 2, priceLineVisible: false });
    return () => {
      created.remove();
      chart.current = null;
      series.current = null;
      fitted.current = null;
    };
  }, [resolved, candles]);

  useEffect(() => {
    const current = series.current;
    if (!current || !chart.current || !container.current) return;
    const points = history.points;
    const priceFormat = {
      type: 'custom' as const,
      formatter: (value: number) => formatPrice(value, history.currency),
      minMove: 0.0001,
    };
    chart.current.applyOptions({ timeScale: { timeVisible: intraday, secondsVisible: false } });
    // The library needs strictly increasing times.
    const seen = new Set<number>();
    const unique = points.filter((point) => {
      const time = romeSeconds(point.time);
      if (seen.has(time)) return false;
      seen.add(time);
      return true;
    });
    if (candles) {
      const candleSeries = current as ISeriesApi<'Candlestick'>;
      candleSeries.applyOptions({ priceFormat });
      candleSeries.setData(
        unique.map((point) => ({
          time: romeSeconds(point.time),
          open: point.open ?? point.close,
          high: point.high ?? point.close,
          low: point.low ?? point.close,
          close: point.close,
        })),
      );
    } else {
      const up = points.length < 2 || (points.at(-1)?.close ?? 0) >= (points[0]?.close ?? 0);
      const colors = themeColors(container.current);
      const line = up ? colors.up : colors.down;
      const areaSeries = current as ISeriesApi<'Area'>;
      areaSeries.applyOptions({
        lineColor: line,
        topColor: `${line}55`,
        bottomColor: `${line}05`,
        priceFormat,
      });
      areaSeries.setData(
        unique.map((point) => ({ time: romeSeconds(point.time), value: point.close })),
      );
    }
    const view = `${history.symbol}|${history.range}`;
    if (fitted.current !== view) {
      chart.current.timeScale().fitContent();
      fitted.current = view;
    }
  }, [history, intraday, resolved, candles]);

  return (
    <div
      ref={container}
      data-no-swipe
      className="h-72 w-full"
      role="img"
      aria-label={`Grafico dei prezzi di ${history.symbol}`}
    />
  );
}
