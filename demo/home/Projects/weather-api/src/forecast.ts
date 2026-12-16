import { Cache } from "./cache.ts";
import { formatTemperature, type Units } from "./units.ts";

export interface Forecast {
  city: string;
  summary: string;
  high: string;
  low: string;
}

export type Source = (city: string) => Promise<{ summary: string; highC: number; lowC: number }>;

const TEN_MINUTES = 10 * 60 * 1000;

export class ForecastService {
  private readonly cache = new Cache<Forecast>(TEN_MINUTES);

  constructor(private readonly source: Source) {}

  async today(city: string, units: Units = "metric"): Promise<Forecast> {
    const key = `${city.toLowerCase()}:${units}`;
    const cached = this.cache.get(key);
    if (cached) {
      return cached;
    }
    const raw = await this.source(city);
    const forecast: Forecast = {
      city,
      summary: raw.summary,
      high: formatTemperature(raw.highC, units),
      low: formatTemperature(raw.lowC, units),
    };
    this.cache.set(key, forecast);
    return forecast;
  }
}
