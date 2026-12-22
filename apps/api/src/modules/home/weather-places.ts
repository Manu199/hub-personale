import { z } from 'zod';
import {
  DEFAULT_WEATHER_PLACE,
  WEATHER_CITIES_MAX,
  weatherCitySchema,
  type HomeWeather,
  type Weather,
  type WeatherCity,
  type WeatherDetails,
  type WeatherPlaces,
} from '@qg/shared';
import type { DrizzleDb } from '../../db/client';
import {
  searchCities,
  WeatherClient,
  type WeatherPlace,
} from '../../integrations/weather/open-meteo';
import { AppError } from '../../lib/errors';
import { getSetting, setSetting } from '../settings/repo';

const SETTING_KEY = 'weather.places';

const savedSchema = z.object({
  /** The place of `.env` is shown on the Home. */
  defaultOnHome: z.boolean(),
  cities: z.array(weatherCitySchema.extend({ onHome: z.boolean() })),
  /** Ids in the order chosen by dragging; absent = the main place first, then as added. */
  order: z.array(z.string()).optional(),
});
type Saved = z.infer<typeof savedSchema>;

/**
 * Places of the weather: the one of `.env` (always there, first until moved) plus the cities added from the
 * «Meteo» page. Each has its own `WeatherClient`, so caches and stale copies stay separate.
 */
export class WeatherPlaceService {
  private readonly clients = new Map<string, WeatherClient>();

  constructor(
    private readonly deps: {
      db: DrizzleDb;
      defaultPlace: WeatherPlace;
      fetch: typeof fetch;
      now: () => number;
    },
  ) {}

  private saved(): Saved {
    return getSetting(this.deps.db, SETTING_KEY, savedSchema, { defaultOnHome: true, cities: [] });
  }

  private save(value: Saved): WeatherPlaces {
    setSetting(this.deps.db, SETTING_KEY, value, new Date(this.deps.now()));
    return this.places();
  }

  places(): WeatherPlaces {
    const { defaultOnHome, cities, order = [] } = this.saved();
    const place = (id: string) => {
      const at = order.indexOf(id);
      return at === -1 ? order.length : at;
    };
    return {
      places: [
        {
          id: DEFAULT_WEATHER_PLACE,
          name: this.deps.defaultPlace.location,
          region: null,
          onHome: defaultOnHome,
        },
        ...cities.map(({ id, name, region, onHome }) => ({ id, name, region, onHome })),
      ].sort((a, b) => place(a.id) - place(b.id)),
    };
  }

  private client(id: string): WeatherClient {
    const existing = this.clients.get(id);
    if (existing) return existing;
    let place = this.deps.defaultPlace;
    if (id !== DEFAULT_WEATHER_PLACE) {
      const city = this.saved().cities.find((item) => item.id === id);
      if (!city) throw new AppError(404, 'NOT_FOUND', 'Città non trovata.');
      place = {
        location: city.name,
        latitude: city.latitude,
        longitude: city.longitude,
        baseUrl: this.deps.defaultPlace.baseUrl,
        // Hours, sunrise and sunset in the city's own time.
        timezone: 'auto',
      };
    }
    const client = new WeatherClient(place, this.deps.fetch, this.deps.now);
    this.clients.set(id, client);
    return client;
  }

  async current(id: string = DEFAULT_WEATHER_PLACE): Promise<Weather> {
    return this.client(id).current();
  }

  async details(id: string = DEFAULT_WEATHER_PLACE): Promise<WeatherDetails> {
    return this.client(id).details();
  }

  /** Every place chosen for the Home; one that does not answer does not hide the others. */
  async home(): Promise<HomeWeather> {
    const chosen = this.places().places.filter((place) => place.onHome);
    const answers = await Promise.allSettled(chosen.map((place) => this.current(place.id)));
    const failed = answers.find((answer) => answer.status === 'rejected');
    if (failed && answers.every((answer) => answer.status === 'rejected')) throw failed.reason;
    return {
      places: chosen.map((place, index) => {
        const answer = answers[index];
        return {
          id: place.id,
          name: place.name,
          weather: answer?.status === 'fulfilled' ? answer.value : null,
        };
      }),
    };
  }

  async search(query: string): Promise<WeatherCity[]> {
    return searchCities(query, this.deps.defaultPlace.baseUrl, this.deps.fetch);
  }

  add(city: WeatherCity): WeatherPlaces {
    const saved = this.saved();
    if (saved.cities.some((item) => item.id === city.id)) {
      throw new AppError(409, 'CONFLICT', `${city.name} è già nell'elenco.`);
    }
    if (saved.cities.length >= WEATHER_CITIES_MAX) {
      throw new AppError(
        400,
        'BAD_REQUEST',
        `Puoi tenere al massimo ${String(WEATHER_CITIES_MAX)} città: togline una prima.`,
      );
    }
    return this.save({ ...saved, cities: [...saved.cities, { ...city, onHome: false }] });
  }

  reorder(ids: string[]): WeatherPlaces {
    const known = new Set(this.places().places.map((place) => place.id));
    return this.save({ ...this.saved(), order: ids.filter((id) => known.has(id)) });
  }

  setOnHome(id: string, onHome: boolean): WeatherPlaces {
    const saved = this.saved();
    if (id === DEFAULT_WEATHER_PLACE) return this.save({ ...saved, defaultOnHome: onHome });
    if (!saved.cities.some((city) => city.id === id))
      throw new AppError(404, 'NOT_FOUND', 'Città non trovata.');
    return this.save({
      ...saved,
      cities: saved.cities.map((city) => (city.id === id ? { ...city, onHome } : city)),
    });
  }

  remove(id: string): WeatherPlaces {
    const saved = this.saved();
    if (!saved.cities.some((city) => city.id === id))
      throw new AppError(404, 'NOT_FOUND', 'Città non trovata.');
    this.clients.delete(id);
    return this.save({ ...saved, cities: saved.cities.filter((city) => city.id !== id) });
  }
}
