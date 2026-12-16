# weather-api

A small forecast service used as sample content for the Herdr + tode layout.

```sh
npm install
npm test
npm start        # http://localhost:8080/forecast?city=Lisbon
```

## Endpoints

| Route | Answer |
|---|---|
| `GET /forecast?city=<name>` | today's forecast for the city |
| `GET /health` | `ok` |

Forecasts are cached for ten minutes per city (`src/cache.ts`).
