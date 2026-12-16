const app = document.querySelector("#app");

async function show(city) {
  const response = await fetch(`/forecast?city=${encodeURIComponent(city)}`);
  const forecast = await response.json();
  app.textContent = `${forecast.city}: ${forecast.summary}, ${forecast.low} to ${forecast.high}`;
}

show("Lisbon");
