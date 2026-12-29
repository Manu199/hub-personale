import { z } from 'zod';
import { eventOccurrenceSchema, taskOccurrenceSchema } from './calendar';
import { ENTRY_BODY_MAX } from './diary';
import { habitSchema } from './habits';
import { reviewCountsSchema } from './review';
import { schoolEventSchema } from './school';

export const HOME_WIDGET_IDS = [
  'week',
  'needs',
  'capture',
  'weather',
  'agenda',
  'calendar',
  'tasks',
  'habits',
  'review',
  'markets',
  'work',
  'onThisDay',
  'expenses',
  'homelab',
  'reading',
  'wallet',
  'curiosities',
] as const;
export type HomeWidgetId = (typeof HOME_WIDGET_IDS)[number];
export const HOME_WIDGET_LABELS: Record<HomeWidgetId, string> = {
  week: 'La tua settimana',
  needs: 'Tocca a te',
  capture: 'Cattura rapida',
  weather: 'Meteo',
  agenda: 'Impegni di oggi e domani',
  calendar: 'Calendario del mese',
  tasks: 'To-do in scadenza',
  habits: 'Abitudini di oggi',
  review: 'Da ripassare oggi',
  markets: 'Mercati',
  work: 'Ore di lavoro',
  onThisDay: 'Un anno fa oggi',
  expenses: 'Spese del mese',
  wallet: 'Conti Wallet',
  homelab: 'Stato homelab',
  reading: 'Da leggere',
  curiosities: 'Curiosità e parole del giorno',
};

export const homeWidgetSchema = z.object({ id: z.enum(HOME_WIDGET_IDS), visible: z.boolean() });
export type HomeWidget = z.infer<typeof homeWidgetSchema>;
export const homeWidgetsSchema = z.object({ widgets: z.array(homeWidgetSchema) });

export const HOME_PROFILES_MAX = 10;
export const homeProfileNameSchema = z
  .string()
  .trim()
  .min(1, { error: 'Dai un nome al profilo.' })
  .max(40);
/** Another layout of the Home, for a device or a screen. */
export const homeProfileSchema = z.object({
  id: z.string(),
  name: z.string(),
  widgets: z.array(homeWidgetSchema),
  /** It has a read-only link that opens without a login. */
  hasLink: z.boolean(),
});
export type HomeProfile = z.infer<typeof homeProfileSchema>;
export const homeProfilesSchema = z.object({ profiles: z.array(homeProfileSchema) });
export const homeProfileLinkSchema = homeProfilesSchema.extend({
  /** Shown once: only its hash is stored. */
  secret: z.string(),
});
export const homeProfilePatchSchema = z.object({
  name: homeProfileNameSchema.optional(),
  widgets: z.array(homeWidgetSchema).optional(),
});
export type HomeProfilePatch = z.infer<typeof homeProfilePatchSchema>;

/** They open the page: on a layout saved before they existed they go first, not last. */
const LEADING_WIDGETS: readonly HomeWidgetId[] = ['week', 'needs'];

/** Saved order with unknown ids dropped, duplicates removed and new widgets added (visible). */
export function normalizeHomeWidgets(widgets: readonly HomeWidget[]): HomeWidget[] {
  const seen = new Set<HomeWidgetId>();
  const result: HomeWidget[] = [];
  for (const widget of widgets) {
    if (!HOME_WIDGET_IDS.includes(widget.id) || seen.has(widget.id)) continue;
    seen.add(widget.id);
    result.push({ id: widget.id, visible: widget.visible });
  }
  const missing = HOME_WIDGET_IDS.filter((id) => !seen.has(id)).map((id) => ({
    id,
    visible: true,
  }));
  return [
    ...missing.filter((widget) => LEADING_WIDGETS.includes(widget.id)),
    ...result,
    ...missing.filter((widget) => !LEADING_WIDGETS.includes(widget.id)),
  ];
}

export const onThisDayEntrySchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  excerpt: z.string().nullable(),
  occurredAt: z.iso.datetime(),
  categoryId: z.number().int(),
  yearsAgo: z.number().int(),
  /** Private entry while the vault is locked: only the date is shown. */
  locked: z.boolean(),
});
export type OnThisDayEntry = z.infer<typeof onThisDayEntrySchema>;

export const USER_NAME_MAX = 40;
/** An empty name means "do not greet me by name". */
export const userNameSchema = z.object({ name: z.string().trim().max(USER_NAME_MAX) });

export const homeSchema = z.object({
  /** Name to greet with; null until the Home has asked for it, empty if declined. */
  userName: z.string().nullable(),
  /** Today in Italy. */
  date: z.string(),
  agenda: z.object({
    today: z.array(eventOccurrenceSchema),
    tomorrow: z.array(eventOccurrenceSchema),
    /** School register events (tests, homework, appointments) of today and tomorrow. */
    schoolToday: z.array(schoolEventSchema),
    schoolTomorrow: z.array(schoolEventSchema),
    /** Calendar id → colour, to mark each event with its calendar. */
    calendarColors: z.record(z.string(), z.string()),
  }),
  tasks: z.object({
    overdue: z.array(taskOccurrenceSchema),
    today: z.array(taskOccurrenceSchema),
    tomorrow: z.array(taskOccurrenceSchema),
  }),
  /** Active habits due today (daily on one of their days, weekly ones always). */
  habits: z.array(habitSchema),
  /** This week from Monday to today; last week's expenses stop at the same day. */
  week: z.object({
    expensesCents: z.number().int(),
    previousExpensesCents: z.number().int(),
    tasksDone: z.number().int(),
  }),
  review: reviewCountsSchema,
  onThisDay: z.array(onThisDayEntrySchema),
  expenses: z.object({
    month: z.string(),
    totalCents: z.number().int(),
    /** Same days of the previous month, for a fair comparison. */
    previousTotalCents: z.number().int(),
    /** The biggest categories so far, each with the same days of the previous month. */
    byCategory: z.array(
      z.object({
        category: z.string(),
        totalCents: z.number().int(),
        previousCents: z.number().int(),
      }),
    ),
    /** For the quick-capture preview of `s: …`. */
    categories: z.array(z.string()),
  }),
  homelab: z.object({
    total: z.number().int(),
    up: z.number().int(),
    /** Names of the services that are down. */
    down: z.array(z.string()),
    /** Services with an address to open, in the Homelab order (quick links). */
    links: z.array(
      z.object({
        id: z.number().int(),
        name: z.string(),
        url: z.string(),
        status: z.enum(['up', 'down', 'unknown']),
      }),
    ),
  }),
  reading: z.object({
    unread: z.number().int(),
    latest: z.array(z.object({ id: z.number().int(), title: z.string(), url: z.string() })),
  }),
  /** The main layout; devices with a profile use that one's instead. */
  widgets: z.array(homeWidgetSchema),
  profiles: z.array(homeProfileSchema),
});
export type HomeData = z.infer<typeof homeSchema>;

export const captureInputSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, { error: 'Scrivi qualcosa.' })
    .max(ENTRY_BODY_MAX, { error: 'Testo troppo lungo.' }),
});

export const captureResultSchema = z.object({
  kind: z.enum(['entry', 'task', 'event', 'bookmark', 'expense']),
  /** Entry, task or event uid. */
  id: z.string(),
  /** "Voce di diario salvata", "To-do per domani"… */
  message: z.string(),
  /** Where to open what was created. */
  url: z.string(),
});
export type CaptureResult = z.infer<typeof captureResultSchema>;

// --- Weather --------------------------------------------------------------------------------

export const weatherDaySchema = z.object({
  date: z.string(),
  code: z.number().int(),
  min: z.number(),
  max: z.number(),
  /** Highest hourly probability of rain, percent. */
  precipitationProbability: z.number().nullable(),
  sunrise: z.string().nullable(),
  sunset: z.string().nullable(),
});

export const weatherSchema = z.object({
  location: z.string(),
  current: z.object({
    temperature: z.number(),
    apparentTemperature: z.number(),
    code: z.number().int(),
    isDay: z.boolean(),
    windSpeed: z.number(),
    precipitation: z.number(),
  }),
  /** Today and the next two days. */
  days: z.array(weatherDaySchema),
  /** When Open-Meteo answered. */
  updatedAt: z.iso.datetime(),
  /** Open-Meteo did not answer: these are the last known values. */
  stale: z.boolean(),
});
export type Weather = z.infer<typeof weatherSchema>;

/** One hour of the detailed forecast. */
export const weatherHourSchema = z.object({
  /** Local time of the place, `YYYY-MM-DDTHH:00`. */
  time: z.string(),
  temperature: z.number(),
  code: z.number().int(),
  isDay: z.boolean(),
  precipitationProbability: z.number().nullable(),
});

export const weatherDetailDaySchema = weatherDaySchema.extend({
  /** Millimetres over the day. */
  precipitationSum: z.number().nullable(),
  uvIndexMax: z.number().nullable(),
  windSpeedMax: z.number().nullable(),
});

/** The «Meteo» page: everything the Home widget shows, plus hours and ten days. */
export const weatherDetailsSchema = z.object({
  location: z.string(),
  current: z.object({
    temperature: z.number(),
    apparentTemperature: z.number(),
    code: z.number().int(),
    isDay: z.boolean(),
    humidity: z.number(),
    /** km/h */
    windSpeed: z.number(),
    windGusts: z.number(),
    /** Degrees, where the wind comes from (0 = north). */
    windDirection: z.number(),
    /** mm in the last 15 minutes. */
    precipitation: z.number(),
    /** hPa at sea level. */
    pressure: z.number(),
    cloudCover: z.number(),
    /** From the current hour of the hourly forecast. */
    uvIndex: z.number().nullable(),
    /** Metres. */
    visibility: z.number().nullable(),
    dewPoint: z.number().nullable(),
  }),
  /** The next 24 hours, starting with the current one. */
  hours: z.array(weatherHourSchema),
  /** Today and the next nine days. */
  days: z.array(weatherDetailDaySchema),
  updatedAt: z.iso.datetime(),
  stale: z.boolean(),
});
export type WeatherDetails = z.infer<typeof weatherDetailsSchema>;

/** Id of the place set in `.env`: always present, it cannot be removed. */
export const DEFAULT_WEATHER_PLACE = 'casa';
export const WEATHER_CITIES_MAX = 12;

/** A city found by name (Open-Meteo geocoding). */
export const weatherCitySchema = z.object({
  id: z.string().regex(/^\d{1,12}$/),
  name: z.string().min(1).max(100),
  /** «Lombardia, Italia»: tells apart cities with the same name. */
  region: z.string().max(200).nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export type WeatherCity = z.infer<typeof weatherCitySchema>;
export const weatherCitiesSchema = z.object({ cities: z.array(weatherCitySchema) });

export const weatherPlaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  region: z.string().nullable(),
  /** Shown in the Home weather widget. */
  onHome: z.boolean(),
});
export const weatherPlacesSchema = z.object({ places: z.array(weatherPlaceSchema) });
export type WeatherPlaces = z.infer<typeof weatherPlacesSchema>;
export const weatherOrderSchema = z.object({ ids: z.array(z.string().max(60)).min(1).max(50) });

/** The Home widget: the chosen places; `weather` is null when one did not answer. */
export const homeWeatherSchema = z.object({
  places: z.array(
    z.object({ id: z.string(), name: z.string(), weather: weatherSchema.nullable() }),
  ),
});
export type HomeWeather = z.infer<typeof homeWeatherSchema>;

/** Compass point in Italian for a wind direction in degrees. */
export function windDirectionLabel(degrees: number): string {
  const points = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'] as const;
  return points[Math.round((((degrees % 360) + 360) % 360) / 45) % 8] ?? 'N';
}

/** UV index category in Italian (WHO scale). */
export function uvLabel(index: number): string {
  if (index < 3) return 'Basso';
  if (index < 6) return 'Moderato';
  if (index < 8) return 'Alto';
  if (index < 11) return 'Molto alto';
  return 'Estremo';
}

export type WeatherIcon =
  | 'clear'
  | 'partly-cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'showers'
  | 'thunderstorm';

/** WMO weather codes (as used by Open-Meteo) in Italian. */
export function describeWeather(code: number): { label: string; icon: WeatherIcon } {
  if (code === 0) return { label: 'Sereno', icon: 'clear' };
  if (code === 1) return { label: 'Poco nuvoloso', icon: 'partly-cloudy' };
  if (code === 2) return { label: 'Parzialmente nuvoloso', icon: 'partly-cloudy' };
  if (code === 3) return { label: 'Coperto', icon: 'cloudy' };
  if (code === 45 || code === 48) return { label: 'Nebbia', icon: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Pioviggine', icon: 'drizzle' };
  if (code === 61) return { label: 'Pioggia debole', icon: 'rain' };
  if (code === 63) return { label: 'Pioggia', icon: 'rain' };
  if (code === 65) return { label: 'Pioggia forte', icon: 'rain' };
  if (code === 66 || code === 67) return { label: 'Pioggia gelata', icon: 'rain' };
  if (code === 71 || code === 73 || code === 75 || code === 77)
    return { label: 'Neve', icon: 'snow' };
  if (code >= 80 && code <= 82) return { label: 'Rovesci', icon: 'showers' };
  if (code === 85 || code === 86) return { label: 'Rovesci di neve', icon: 'snow' };
  if (code >= 95) return { label: 'Temporale', icon: 'thunderstorm' };
  return { label: 'Variabile', icon: 'partly-cloudy' };
}
