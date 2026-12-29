import { italianHolidays } from '../calendar/timetable';

/** What the pay of the worked hours is computed from: the days and the sheet's boxes of totals. */
export interface WorkPayInput {
  /** "2026-12". */
  month: string;
  totalMinutes: number;
  days: readonly { date: string; minutes: number | null }[];
  totals: readonly { cell: string; value: string }[];
}

export interface WorkPay {
  /** Gross pay of the hours worked so far, surcharges included, in cents. */
  grossCents: number;
  /** Its estimated net part; null when the sheet has no net estimate for the month. */
  netCents: number | null;
}

/** Same rates as the sheet's defaults, used only to set the thirteenth month apart. */
const INPS_RATE = 0.0949;
const TAX_BRACKETS = [
  { upTo: 28_000, rate: 0.23 },
  { upTo: 50_000, rate: 0.33 },
  { upTo: Infinity, rate: 0.43 },
];

/** "€ 1.765,38", "10,20451", "12,50" → number; null when there is no number. */
export function parseSheetNumber(text: string): number | null {
  const digits = text.replace(/[^\d,-]/g, '').replace(',', '.');
  if (!/\d/.test(digits)) return null;
  const value = Number(digits);
  return Number.isFinite(value) ? value : null;
}

/** The share of the gross that stays as net this month, without the thirteenth month. */
function netShare(gross: number, net: number, thirteenth: number): number | null {
  const ordinaryGross = gross - thirteenth;
  if (ordinaryGross <= 0) return null;
  const yearly = ordinaryGross * (1 - INPS_RATE) * 12;
  const rate = TAX_BRACKETS.find((bracket) => yearly <= bracket.upTo)?.rate ?? 0;
  const share = (net - thirteenth * (1 - INPS_RATE) * (1 - rate)) / ordinaryGross;
  return share > 0 && share <= 1 ? share : null;
}

/**
 * Pay of the hours actually worked: ordinary hours × hourly pay, plus the sheet's «Straordinari e
 * maggiorazioni», which already holds the whole pay of overtime, public holidays and Sundays.
 * The sheet's own gross starts from the full monthly salary, so it does not follow the hours.
 * Null when the sheet does not show the hourly pay.
 */
export function workPay(input: WorkPayInput): WorkPay | null {
  const box = (cell: string) =>
    parseSheetNumber(input.totals.find((total) => total.cell === cell)?.value ?? '');
  const hourly = box('G16');
  if (hourly === null || hourly <= 0) return null;

  // The sheet counts public holidays among the overtime hours (G19), but not ordinary Sundays.
  // Easter is only a Sunday there.
  const holidays = new Set(
    italianHolidays(Number(input.month.slice(0, 4)))
      .filter((holiday) => holiday.name !== 'Pasqua')
      .map((holiday) => holiday.date),
  );
  const sundayMinutes = input.days
    .filter((day) => new Date(`${day.date}T00:00:00Z`).getUTCDay() === 0 && !holidays.has(day.date))
    .reduce((total, day) => total + (day.minutes ?? 0), 0);
  const ordinaryHours = Math.max(0, (input.totalMinutes - sundayMinutes) / 60 - (box('G19') ?? 0));
  const gross = ordinaryHours * hourly + (box('G21') ?? 0);

  const sheetGross = box('G20');
  const sheetNet = box('G23');
  const thirteenth = input.month.endsWith('-12') ? (box('G27') ?? 0) : 0;
  const share =
    sheetGross === null || sheetNet === null ? null : netShare(sheetGross, sheetNet, thirteenth);
  return {
    grossCents: Math.round(gross * 100),
    netCents: share === null ? null : Math.round(gross * share * 100),
  };
}
