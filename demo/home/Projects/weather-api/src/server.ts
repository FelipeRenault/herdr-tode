import { createServer } from "node:http";
import { ForecastService, type Source } from "./forecast.ts";

const sample: Source = async (city) => ({ summary: `Clear skies over ${city}`, highC: 24, lowC: 15 });
const forecasts = new ForecastService(sample);
const port = Number(process.env.PORT ?? 8080);

createServer(async (request, response) => {
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  if (url.pathname === "/health") {
    response.end("ok");
    return;
  }
  const city = url.searchParams.get("city");
  if (url.pathname !== "/forecast" || !city) {
    response.writeHead(404).end("not found");
    return;
  }
  const units = url.searchParams.get("units") === "imperial" ? "imperial" : "metric";
  response.setHeader("content-type", "application/json");
  response.end(JSON.stringify(await forecasts.today(city, units)));
}).listen(port, () => console.log(`weather-api listening on :${port}`));
