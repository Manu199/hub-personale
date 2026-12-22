import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  weatherCitiesSchema,
  weatherDetailsSchema,
  weatherPlacesSchema,
  type WeatherCity,
  type WeatherPlaces,
} from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const weatherKeys = {
  /** The Home widget's data (homeKeys.weather). */
  home: ['weather'] as const,
  details: (place: string) => ['weather', 'details', place] as const,
  places: ['weather', 'places'] as const,
  search: (query: string) => ['weather', 'search', query] as const,
};

export function useWeatherDetails(place: string) {
  return useQuery({
    queryKey: weatherKeys.details(place),
    queryFn: ({ signal }) =>
      apiRequest(
        `/api/home/weather/details?citta=${encodeURIComponent(place)}`,
        weatherDetailsSchema,
        { signal },
      ),
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    retry: false,
  });
}

export function useWeatherPlaces() {
  return useQuery({
    queryKey: weatherKeys.places,
    queryFn: ({ signal }) =>
      apiRequest('/api/home/weather/places', weatherPlacesSchema, { signal }),
    select: (data) => data.places,
  });
}

export function useCitySearch(query: string) {
  return useQuery({
    queryKey: weatherKeys.search(query),
    queryFn: ({ signal }) =>
      apiRequest(`/api/home/weather/search?q=${encodeURIComponent(query)}`, weatherCitiesSchema, {
        signal,
      }),
    select: (data) => data.cities,
    enabled: query.length >= 2,
    staleTime: 60 * 60_000,
    retry: false,
  });
}

/** Adding, removing or choosing for the Home: every answer is the new list. */
function usePlacesMutation<T>(send: (input: T) => Promise<WeatherPlaces>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: send,
    onSuccess: (data) => {
      queryClient.setQueryData(weatherKeys.places, data);
      return queryClient.invalidateQueries({ queryKey: weatherKeys.home, exact: true });
    },
  });
}

const placeUrl = (id: string) => `/api/home/weather/places/${encodeURIComponent(id)}`;

export function useAddCity() {
  return usePlacesMutation((city: WeatherCity) =>
    apiRequest('/api/home/weather/places', weatherPlacesSchema, { method: 'POST', body: city }),
  );
}

export function useShowOnHome() {
  return usePlacesMutation(({ id, onHome }: { id: string; onHome: boolean }) =>
    apiRequest(placeUrl(id), weatherPlacesSchema, { method: 'PATCH', body: { onHome } }),
  );
}

export function useReorderPlaces() {
  return usePlacesMutation((ids: string[]) =>
    apiRequest('/api/home/weather/places-order', weatherPlacesSchema, {
      method: 'PUT',
      body: { ids },
    }),
  );
}

export function useRemoveCity() {
  return usePlacesMutation((id: string) =>
    apiRequest(placeUrl(id), weatherPlacesSchema, { method: 'DELETE' }),
  );
}
