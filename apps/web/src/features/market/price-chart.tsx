import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  LineStyle,
  TrackingModeExitMode,
  type AutoscaleInfo,
  type BarData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineData,
  type MouseEventParams,
  type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useRef, useState } from 'react';
import { APP_LOCALE, type History, type Quote } from '@qg/shared';
import { useTheme } from '@/app/theme-context';
import { toRomeInputValue } from '@/lib/rome-time';
import { cn } from '@/lib/utils';
import { formatChange, formatPercent, formatPrice } from './format';
import { isSpot, liveBar, type Bar } from './live-bar';
import { changeClass } from './style';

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

/** The history as bars; the library needs strictly increasing times. */
function barsOf(history: History): Bar[] {
  const bars: Bar[] = [];
  for (const point of history.points) {
    const last = bars.at(-1);
    if (last && romeSeconds(point.time) <= romeSeconds(last.time)) continue;
    bars.push({
      time: point.time,
      open: point.open ?? point.close,
      high: point.high ?? point.close,
      low: point.low ?? point.close,
      close: point.close,
    });
  }
  return bars;
}

const PERIODS: Record<History['range'], string> = {
  '1d': 'oggi',
  '5d': 'in una settimana',
  '1mo': 'in un mese',
  '1y': 'in un anno',
  '5y': 'in 5 anni',
};

/** What the finger or the mouse is on; the time is already Italian (see `romeSeconds`). */
interface Reading {
  time: number;
  bar: Omit<Bar, 'time'>;
}

const dayAndTime = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const dayOnly = new Intl.DateTimeFormat(APP_LOCALE, {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/**
 * A symbol's history: an area green or red with the period's direction, or candles (green when
 * the session closed above its open). Without open/high/low the area is drawn.
 *
 * With a `quote` it is live, like a broker's: the last bar moves with every trade while the market
 * is open, and a dashed line carries the current price. A spot commodity only moves the line: its
 * history is the future's, another price.
 */
export function PriceChart({
  history,
  intraday,
  kind = 'line',
  quote = null,
}: {
  history: History;
  intraday: boolean;
  kind?: ChartKind;
  quote?: Quote | null;
}) {
  const container = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const chart = useRef<IChartApi | null>(null);
  const series = useRef<ISeriesApi<'Area'> | ISeriesApi<'Candlestick'> | null>(null);
  const priceLine = useRef<IPriceLine | null>(null);
  /** The bar being drawn now. */
  const last = useRef<Bar | null>(null);
  const livePrice = useRef<number | null>(null);
  /** What the chart was last fitted to: a refresh of the same period keeps the user's zoom. */
  const fitted = useRef<string | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const { resolved } = useTheme();
  const candles = kind === 'candles' && hasCandles(history);

  // While another symbol is loading its history is still on screen.
  const live = quote?.symbol === history.symbol && !quote.stale ? quote : null;
  const price = live?.price ?? null;
  const time = live?.asOf ? Math.floor(Date.parse(live.asOf) / 1000) : null;
  const spot = live !== null && isSpot(live);
  const moving = live?.marketState === 'open' && !spot;
  // Today is measured from yesterday's close, like the price above; the rest from its first point.
  const base =
    (history.range === '1d' && !spot ? live?.previousClose : null) ?? history.points[0]?.close;
  const now = (moving ? price : null) ?? history.points.at(-1)?.close;
  const up = base === undefined || now === undefined || now >= base;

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
      timeScale: { borderVisible: false, rightOffset: 2 },
      crosshair: {
        vertLine: { color: colors.text, labelBackgroundColor: colors.text },
        horzLine: { color: colors.text, labelBackgroundColor: colors.text },
      },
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
      // A long press reads the prices under the finger until it is lifted.
      trackingMode: { exitMode: TrackingModeExitMode.OnTouchEnd },
    });
    chart.current = created;
    // The current price stays in sight, also when it is out of the history's range.
    const autoscaleInfoProvider = (original: () => AutoscaleInfo | null) => {
      const info = original();
      const current = livePrice.current;
      if (!info?.priceRange || current === null) return info;
      return {
        ...info,
        priceRange: {
          minValue: Math.min(info.priceRange.minValue, current),
          maxValue: Math.max(info.priceRange.maxValue, current),
        },
      };
    };
    const common = { priceLineVisible: false, autoscaleInfoProvider };
    const drawn = candles
      ? created.addSeries(CandlestickSeries, {
          ...common,
          upColor: colors.up,
          downColor: colors.down,
          wickUpColor: colors.up,
          wickDownColor: colors.down,
          borderVisible: false,
        })
      : created.addSeries(AreaSeries, { ...common, lineWidth: 2 });
    series.current = drawn;

    created.subscribeCrosshairMove((event: MouseEventParams) => {
      const data = event.point
        ? (event.seriesData.get(drawn) as BarData | LineData | undefined)
        : undefined;
      if (!data || typeof event.time !== 'number') {
        setReading(null);
        return;
      }
      if ('open' in data) setReading({ time: event.time, bar: data });
      else {
        const { value } = data;
        setReading({
          time: event.time,
          bar: { open: value, high: value, low: value, close: value },
        });
      }
    });

    // The dot on the last price is an element over the canvas: it follows zoom, drags and prices.
    let frame = 0;
    const follow = () => {
      const bar = last.current;
      const mark = dot.current;
      if (mark) {
        const x = bar ? created.timeScale().timeToCoordinate(romeSeconds(bar.time)) : null;
        const y = bar ? drawn.priceToCoordinate(bar.close) : null;
        const inside = x !== null && y !== null && x <= created.timeScale().width();
        mark.style.visibility = inside ? 'visible' : 'hidden';
        if (inside) mark.style.transform = `translate(${String(x - 4)}px, ${String(y - 4)}px)`;
      }
      frame = requestAnimationFrame(follow);
    };
    if (!candles) follow();
    return () => {
      cancelAnimationFrame(frame);
      created.remove();
      chart.current = null;
      series.current = null;
      priceLine.current = null;
      last.current = null;
      fitted.current = null;
      setReading(null);
    };
  }, [resolved, candles]);

  useEffect(() => {
    const current = series.current;
    if (!current || !chart.current) return;
    chart.current.applyOptions({ timeScale: { timeVisible: intraday, secondsVisible: false } });
    current.applyOptions({
      priceFormat: {
        type: 'custom' as const,
        formatter: (value: number) => formatPrice(value, history.currency),
        minMove: 0.0001,
      },
    });
    const bars = barsOf(history);
    if (candles) {
      (current as ISeriesApi<'Candlestick'>).setData(
        bars.map((bar) => ({ ...bar, time: romeSeconds(bar.time) })),
      );
    } else {
      (current as ISeriesApi<'Area'>).setData(
        bars.map((bar) => ({ time: romeSeconds(bar.time), value: bar.close })),
      );
    }
    last.current = bars.at(-1) ?? null;
    const view = `${history.symbol}|${history.range}`;
    if (fitted.current !== view) {
      chart.current.timeScale().fitContent();
      fitted.current = view;
    }
  }, [history, intraday, resolved, candles]);

  // The area and its dot take the colour of the period, live too.
  useEffect(() => {
    if (candles || !series.current || !container.current) return;
    const colors = themeColors(container.current);
    const line = up ? colors.up : colors.down;
    (series.current as ISeriesApi<'Area'>).applyOptions({
      lineColor: line,
      topColor: `${line}55`,
      bottomColor: `${line}05`,
    });
  }, [up, resolved, candles]);

  // Every trade: the last bar and the line of the current price.
  useEffect(() => {
    const current = series.current;
    if (!current || !container.current) return;
    livePrice.current = price;
    if (price === null) {
      if (priceLine.current) current.removePriceLine(priceLine.current);
      priceLine.current = null;
      current.applyOptions({ lastValueVisible: true });
      return;
    }
    const bar = last.current;
    const next = moving && bar && time !== null ? liveBar(bar, history.range, price, time) : null;
    if (next) {
      last.current = next;
      const at = romeSeconds(next.time);
      if (candles) (current as ISeriesApi<'Candlestick'>).update({ ...next, time: at });
      else (current as ISeriesApi<'Area'>).update({ time: at, value: next.close });
    }
    const colors = themeColors(container.current);
    const rising = candles && next ? next.close >= next.open : up;
    const options = { price, color: rising ? colors.up : colors.down };
    if (priceLine.current) priceLine.current.applyOptions(options);
    else {
      priceLine.current = current.createPriceLine({
        ...options,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '',
      });
      // One label for the price, not two.
      current.applyOptions({ lastValueVisible: false });
    }
  }, [price, time, moving, up, history, resolved, candles]);

  const shown = reading?.bar.close ?? now;
  const change = shown !== undefined && base !== undefined ? shown - base : null;
  return (
    <div className="space-y-2">
      {/* Room for the longest reading: the chart does not move under the finger. */}
      <div
        className={cn(
          'qg-num flex flex-wrap content-start items-baseline gap-x-3 text-sm',
          candles ? 'min-h-15' : 'min-h-10',
        )}
      >
        {reading && (
          <span className="font-semibold">{formatPrice(reading.bar.close, history.currency)}</span>
        )}
        {change !== null && base ? (
          <span className={changeClass(change)}>
            {formatChange(Number(change.toFixed(base < 10 ? 4 : 2)))} (
            {formatPercent((change / base) * 100)})
          </span>
        ) : null}
        <span className="text-muted-foreground">
          {reading
            ? (intraday ? dayAndTime : dayOnly).format(new Date(reading.time * 1000))
            : PERIODS[history.range]}
        </span>
        {reading && candles && (
          <span className="w-full text-xs text-muted-foreground">
            Ap. {formatPrice(reading.bar.open, history.currency)} · Max{' '}
            {formatPrice(reading.bar.high, history.currency)} · Min{' '}
            {formatPrice(reading.bar.low, history.currency)}
          </span>
        )}
      </div>
      <div className="relative overflow-hidden">
        <div
          ref={container}
          data-no-swipe
          className="h-72 w-full select-none [-webkit-touch-callout:none]"
          role="img"
          aria-label={`Grafico dei prezzi di ${history.symbol}`}
        />
        {!candles && (
          <span
            ref={dot}
            aria-hidden
            className="pointer-events-none invisible absolute top-0 left-0 z-10 size-2"
          >
            <span
              className={cn(
                'qg-live absolute inset-0',
                up ? 'bg-success' : 'bg-destructive',
                !(moving && !live.delayed) && 'after:hidden',
              )}
            />
          </span>
        )}
      </div>
    </div>
  );
}
