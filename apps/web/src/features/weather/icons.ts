import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudMoonRain,
  CloudRain,
  CloudSnow,
  CloudSun,
  CloudSunRain,
  Moon,
  Sun,
  type LucideIcon,
} from 'lucide-react';
import type { WeatherIcon } from '@qg/shared';

export const WEATHER_ICONS: Record<WeatherIcon, LucideIcon> = {
  clear: Sun,
  'partly-cloudy': CloudSun,
  cloudy: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  snow: CloudSnow,
  showers: CloudSunRain,
  thunderstorm: CloudLightning,
};

const NIGHT_ICONS: Partial<Record<WeatherIcon, LucideIcon>> = {
  clear: Moon,
  'partly-cloudy': CloudMoon,
  showers: CloudMoonRain,
};

/** The icon for a weather kind, with the moon instead of the sun at night. */
export function weatherIcon(icon: WeatherIcon, isDay = true): LucideIcon {
  return (isDay ? undefined : NIGHT_ICONS[icon]) ?? WEATHER_ICONS[icon];
}

export const temperature = (value: number) => `${String(Math.round(value))}°`;
