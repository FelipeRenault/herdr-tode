export type Units = "metric" | "imperial";

export function toFahrenheit(celsius: number): number {
  return Math.round((celsius * 9) / 5 + 32);
}

export function formatTemperature(celsius: number, units: Units): string {
  return units === "imperial" ? `${toFahrenheit(celsius)}°F` : `${Math.round(celsius)}°C`;
}
