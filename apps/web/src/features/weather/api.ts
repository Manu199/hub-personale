import { useQuery } from '@tanstack/react-query';
import { weatherDetailsSchema } from '@qg/shared';
import { apiRequest } from '@/lib/api';

export const weatherKeys = {
  details: ['weather', 'details'] as const,
};

export function useWeatherDetails() {
  return useQuery({
    queryKey: weatherKeys.details,
    queryFn: ({ signal }) =>
      apiRequest('/api/home/weather/details', weatherDetailsSchema, { signal }),
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    retry: false,
  });
}
