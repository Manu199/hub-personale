import { z } from 'zod';
import { APP_TIMEZONE, type Weather } from '@qg/shared';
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

export interface WeatherPlace {
  location: string;
  latitude: number;
  longitude: number;
  /** https://api.open-meteo.com unless overridden (OPEN_METEO_URL). */
  baseUrl: string;
}

/**
 * Current weather and the next three days from Open-Meteo (free, no API key). Answers are kept
 * for 15 minutes; when Open-Meteo is down the last answer is served marked as stale.
 */
export class WeatherClient {
  private cached: { weather: Weather; fetchedAt: number } | null = null;
  private pending: Promise<Weather> | null = null;

  constructor(
    private readonly place: WeatherPlace,
    private readonly fetchImpl: typeof fetch,
    private readonly now: () => number,
  ) {}

  async current(): Promise<Weather> {
    if (this.cached && this.now() - this.cached.fetchedAt < CACHE_MS) return this.cached.weather;
    this.pending ??= this.load().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  private async load(): Promise<Weather> {
    try {
      const weather = await this.fetchWeather();
      this.cached = { weather, fetchedAt: this.now() };
      return weather;
    } catch {
      if (this.cached) return { ...this.cached.weather, stale: true };
      throw new AppError(
        503,
        'SERVICE_UNAVAILABLE',
        'Il servizio meteo non risponde: riprova tra qualche minuto.',
      );
    }
  }

  private async fetchWeather(): Promise<Weather> {
    const url = new URL('/v1/forecast', this.place.baseUrl);
    url.search = new URLSearchParams({
      latitude: String(this.place.latitude),
      longitude: String(this.place.longitude),
      current:
        'temperature_2m,apparent_temperature,weather_code,is_day,wind_speed_10m,precipitation',
      daily:
        'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
      timezone: APP_TIMEZONE,
      forecast_days: '3',
    }).toString();
    const response = await this.fetchImpl(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Open-Meteo ${String(response.status)}`);
    const data = responseSchema.parse(await response.json());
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
        // Local times without offset ("2026-12-02T07:42"): keep only HH:MM.
        sunrise: daily.sunrise[index]?.slice(11, 16) ?? null,
        sunset: daily.sunset[index]?.slice(11, 16) ?? null,
      })),
      updatedAt: new Date(this.now()).toISOString(),
      stale: false,
    };
  }
}
