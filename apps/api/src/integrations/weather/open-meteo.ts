import { z } from 'zod';
import { APP_TIMEZONE, type Weather, type WeatherCity, type WeatherDetails } from '@qg/shared';
import { AppError } from '../../lib/errors';

const CACHE_MS = 15 * 60_000;
const TIMEOUT_MS = 10_000;

const responseSchema = z.object({
  current: z.object({
    temperature_2m: z.number(),
    apparent_temperature: z.number(),
    weather_code: z.number(),
    is_day: z.number(),
    wind_speed_10m: z.number(),
    precipitation: z.number(),
  }),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number()),
    temperature_2m_max: z.array(z.number()),
    temperature_2m_min: z.array(z.number()),
    precipitation_probability_max: z.array(z.number().nullable()),
    sunrise: z.array(z.string().nullable()),
    sunset: z.array(z.string().nullable()),
  }),
});

const detailsSchema = z.object({
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    apparent_temperature: z.number(),
    relative_humidity_2m: z.number(),
    weather_code: z.number(),
    is_day: z.number(),
    wind_speed_10m: z.number(),
    wind_direction_10m: z.number(),
    wind_gusts_10m: z.number(),
    precipitation: z.number(),
    pressure_msl: z.number(),
    cloud_cover: z.number(),
  }),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: z.array(z.number()),
    weather_code: z.array(z.number()),
    precipitation_probability: z.array(z.number().nullable()),
    is_day: z.array(z.number()),
    uv_index: z.array(z.number().nullable()),
    visibility: z.array(z.number().nullable()),
    dew_point_2m: z.array(z.number().nullable()),
  }),
  daily: responseSchema.shape.daily.extend({
    precipitation_sum: z.array(z.number().nullable()),
    uv_index_max: z.array(z.number().nullable()),
    wind_speed_10m_max: z.array(z.number().nullable()),
  }),
});

/** Local times without offset ("2026-12-02T07:42"): keep only HH:MM. */
function clock(value: string | null | undefined): string | null {
  return value?.slice(11, 16) ?? null;
}

interface Cached<T> {
  value: T;
  fetchedAt: number;
}

export interface WeatherPlace {
  location: string;
  latitude: number;
  longitude: number;
  /** https://api.open-meteo.com unless overridden (OPEN_METEO_URL). */
  baseUrl: string;
  /** Zone of the hours in the answer ("auto" = the place's own); Italy's by default. */
  timezone?: string;
}

const citiesSchema = z.object({
  // Open-Meteo leaves `results` out when nothing matches.
  results: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        latitude: z.number(),
        longitude: z.number(),
        country: z.string().optional(),
        admin1: z.string().optional(),
      }),
    )
    .default([]),
});

/** Cities by name from Open-Meteo's geocoding (free, no key), on its own host. */
export async function searchCities(
  query: string,
  baseUrl: string,
  fetchImpl: typeof fetch,
): Promise<WeatherCity[]> {
  const url = new URL('/v1/search', baseUrl);
  if (url.hostname === 'api.open-meteo.com') url.hostname = 'geocoding-api.open-meteo.com';
  url.search = new URLSearchParams({ name: query, count: '8', language: 'it' }).toString();
  try {
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Open-Meteo ${String(response.status)}`);
    return citiesSchema.parse(await response.json()).results.map((city) => ({
      id: String(city.id),
      name: city.name,
      region: [city.admin1, city.country].filter(Boolean).join(', ') || null,
      latitude: city.latitude,
      longitude: city.longitude,
    }));
  } catch {
    throw new AppError(
      503,
      'SERVICE_UNAVAILABLE',
      'La ricerca delle città non risponde: riprova tra qualche minuto.',
    );
  }
}

/**
 * Current weather and the next three days from Open-Meteo (free, no API key). Answers are kept
 * for 15 minutes; when Open-Meteo is down the last answer is served marked as stale.
 */
export class WeatherClient {
  private cached: Cached<Weather> | null = null;
  private pending: Promise<Weather> | null = null;
  private cachedDetails: Cached<WeatherDetails> | null = null;
  private pendingDetails: Promise<WeatherDetails> | null = null;

  constructor(
    private readonly place: WeatherPlace,
    private readonly fetchImpl: typeof fetch,
    private readonly now: () => number,
  ) {}

  async current(): Promise<Weather> {
    if (this.cached && this.now() - this.cached.fetchedAt < CACHE_MS) return this.cached.value;
    this.pending ??= this.load(
      () => this.fetchWeather(),
      () => this.cached,
      (value) => (this.cached = value),
    ).finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  /** Hours, ten days and the details of the current hour, for the «Meteo» page. */
  async details(): Promise<WeatherDetails> {
    if (this.cachedDetails && this.now() - this.cachedDetails.fetchedAt < CACHE_MS) {
      return this.cachedDetails.value;
    }
    this.pendingDetails ??= this.load(
      () => this.fetchDetails(),
      () => this.cachedDetails,
      (value) => (this.cachedDetails = value),
    ).finally(() => {
      this.pendingDetails = null;
    });
    return this.pendingDetails;
  }

  private async load<T extends { stale: boolean }>(
    fetchValue: () => Promise<T>,
    read: () => Cached<T> | null,
    write: (value: Cached<T>) => void,
  ): Promise<T> {
    try {
      const value = await fetchValue();
      write({ value, fetchedAt: this.now() });
      return value;
    } catch {
      const cached = read();
      if (cached) return { ...cached.value, stale: true };
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Il servizio meteo non risponde: riprova tra qualche minuto.',
      );
    }
  }

  private async request(params: Record<string, string>): Promise<unknown> {
    const url = new URL('/v1/forecast', this.place.baseUrl);
    url.search = new URLSearchParams({
      latitude: String(this.place.latitude),
      longitude: String(this.place.longitude),
      ...params,
      timezone: this.place.timezone ?? APP_TIMEZONE,
    }).toString();
    const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Open-Meteo ${String(response.status)}`);
    return response.json();
  }

  private async fetchWeather(): Promise<Weather> {
    const data = responseSchema.parse(
      await this.request({
        current:
          'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,precipitation',
        daily:
          'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
        forecast_days: '3',
      }),
    );
    const daily = data.daily;
    return {
      location: this.place.location,
      current: {
        temperature: data.current.temperature_2m,
        apparentTemperature: data.current.apparent_temperature,
        code: data.current.weather_code,
        isDay: data.current.is_day === 1,
        windSpeed: data.current.wind_speed_10m,
        precipitation: data.current.precipitation,
      },
      days: daily.time.map((date, index) => ({
        date,
        code: daily.weather_code[index] ?? 0,
        min: daily.temperature_2m_min[index] ?? 0,
        max: daily.temperature_2m_max[index] ?? 0,
        precipitationProbability: daily.precipitation_probability_max[index] ?? null,
        sunrise: clock(daily.sunrise[index]),
        sunset: clock(daily.sunset[index]),
      })),
      updatedAt: new Date(this.now()).toISOString(),
      stale: false,
    };
  }

  private async fetchDetails(): Promise<WeatherDetails> {
    const data = detailsSchema.parse(
      await this.request({
        current:
          'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation,pressure_msl,cloud_cover',
        hourly:
          'temperature_2m,weather_code,precipitation_probability,is_day,uv_index,visibility,dew_point_2m',
        daily:
          'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunrise,sunset,uv_index_max,wind_speed_10m_max',
        forecast_days: '10',
      }),
    );
    const { current, hourly, daily } = data;
    // Hours are "YYYY-MM-DDTHH:00", the current time "YYYY-MM-DDTHH:MM": same first 13 chars.
    const hourIndex = Math.max(
      0,
      hourly.time.findIndex((time) => time.slice(0, 13) === current.time.slice(0, 13)),
    );
    return {
      location: this.place.location,
      current: {
        temperature: current.temperature_2m,
        apparentTemperature: current.apparent_temperature,
        code: current.weather_code,
        isDay: current.is_day === 1,
        humidity: current.relative_humidity_2m,
        windSpeed: current.wind_speed_10m,
        windGusts: current.wind_gusts_10m,
        windDirection: current.wind_direction_10m,
        precipitation: current.precipitation,
        pressure: current.pressure_msl,
        cloudCover: current.cloud_cover,
        uvIndex: hourly.uv_index[hourIndex] ?? null,
        visibility: hourly.visibility[hourIndex] ?? null,
        dewPoint: hourly.dew_point_2m[hourIndex] ?? null,
      },
      hours: hourly.time.slice(hourIndex, hourIndex + 24).map((time, offset) => {
        const index = hourIndex + offset;
        return {
          time,
          temperature: hourly.temperature_2m[index] ?? 0,
          code: hourly.weather_code[index] ?? 0,
          isDay: hourly.is_day[index] === 1,
          precipitationProbability: hourly.precipitation_probability[index] ?? null,
        };
      }),
      days: daily.time.map((date, index) => ({
        date,
        code: daily.weather_code[index] ?? 0,
        min: daily.temperature_2m_min[index] ?? 0,
        max: daily.temperature_2m_max[index] ?? 0,
        precipitationProbability: daily.precipitation_probability_max[index] ?? null,
        sunrise: clock(daily.sunrise[index]),
        sunset: clock(daily.sunset[index]),
        precipitationSum: daily.precipitation_sum[index] ?? null,
        uvIndexMax: daily.uv_index_max[index] ?? null,
        windSpeedMax: daily.wind_speed_10m_max[index] ?? null,
      })),
      updatedAt: new Date(this.now()).toISOString(),
      stale: false,
    };
  }
}
