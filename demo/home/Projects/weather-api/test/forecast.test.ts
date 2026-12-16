import assert from "node:assert/strict";
import test from "node:test";
import { ForecastService } from "../src/forecast.ts";

test("a city is fetched once while its forecast is cached", async () => {
  let calls = 0;
  const service = new ForecastService(async () => {
    calls += 1;
    return { summary: "Clear", highC: 24, lowC: 15 };
  });
  await service.today("Lisbon");
  await service.today("lisbon");
  assert.equal(calls, 1);
});

test("imperial units are converted", async () => {
  const service = new ForecastService(async () => ({ summary: "Clear", highC: 25, lowC: 10 }));
  const forecast = await service.today("Lisbon", "imperial");
  assert.equal(forecast.high, "77°F");
  assert.equal(forecast.low, "50°F");
});
