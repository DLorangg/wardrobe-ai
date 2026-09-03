import { NextRequest, NextResponse } from "next/server";

function getWeatherCondition(code: number): { text: string; icon: string } {
  if (code === 0) return { text: "Despejado", icon: "☀️" };
  if (code <= 3) return { text: "Parcialmente nublado", icon: "⛅" };
  if (code <= 48) return { text: "Neblina", icon: "🌫️" };
  if (code <= 57) return { text: "Llovizna", icon: "🌦️" };
  if (code <= 67) return { text: "Lluvia", icon: "🌧️" };
  if (code <= 77) return { text: "Nieve", icon: "❄️" };
  if (code <= 82) return { text: "Chubascos", icon: "🌧️" };
  if (code >= 95) return { text: "Tormenta eléctrica", icon: "⛈️" };
  return { text: "Templado", icon: "🌤️" };
}

export async function GET(req: NextRequest) {
  try {
    const searchParams = req.nextUrl.searchParams;
    let city = searchParams.get("city")?.trim() || "";
    let lat = searchParams.get("lat") ? parseFloat(searchParams.get("lat")!) : null;
    let lon = searchParams.get("lon") ? parseFloat(searchParams.get("lon")!) : null;
    let resolvedCityName = city;

    // Si no hay coordenadas ni ciudad, ciudad por defecto
    if ((lat === null || lon === null) && !city) {
      city = "Buenos Aires";
      resolvedCityName = "Buenos Aires";
    }

    // 1. Geocodificar si se proporcionó una ciudad
    if (city && (lat === null || lon === null)) {
      try {
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
            city
          )}&count=1&language=es&format=json`
        );
        if (geoRes.ok) {
          const geoData = await geoRes.json();
          if (geoData.results && geoData.results.length > 0) {
            const first = geoData.results[0];
            lat = first.latitude;
            lon = first.longitude;
            resolvedCityName = [first.name, first.country].filter(Boolean).join(", ");
          }
        }
      } catch (err) {
        console.warn("Error geocodificando con Open-Meteo:", err);
      }
    }

    // Fallback de coordenadas si falló la geocodificación
    if (lat === null || lon === null) {
      lat = -34.61315;
      lon = -58.37723;
      resolvedCityName = resolvedCityName || "Buenos Aires, Argentina";
    }

    // 2. Obtener pronóstico de Open-Meteo (2 días para cubrir rango de 8h nocturno)
    try {
      const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&hourly=temperature_2m&timezone=auto&forecast_days=2`;
      const res = await fetch(weatherUrl);

      if (res.ok) {
        const data = await res.json();
        const currentTemp = Math.round(data.current?.temperature_2m ?? 20);
        const weatherCode = data.current?.weather_code ?? 0;
        const cond = getWeatherCondition(weatherCode);

        const times: string[] = data.hourly?.time || [];
        const temps: number[] = data.hourly?.temperature_2m || [];
        const nowPrefix = (data.current?.time || "").slice(0, 13);
        let currIdx = times.findIndex((t) => t.startsWith(nowPrefix));
        if (currIdx === -1) currIdx = 0;

        const next8Temps = temps.slice(currIdx, currIdx + 8);
        const min8 = Math.round(Math.min(...(next8Temps.length ? next8Temps : [currentTemp])));
        const max8 = Math.round(Math.max(...(next8Temps.length ? next8Temps : [currentTemp])));

        const range8h = `Próximas 8h: ${min8}°C a ${max8}°C`;
        const summary = `Actual: ${currentTemp}°C (${cond.text}) en ${resolvedCityName} | ${range8h}`;

        return NextResponse.json({
          temp: currentTemp,
          condition: cond.text,
          icon: cond.icon,
          cityName: resolvedCityName,
          range8h,
          summary,
        });
      }
    } catch (openMeteoErr) {
      console.warn("Open-Meteo forecast failed, trying wttr.in fallback:", openMeteoErr);
    }

    // 3. Fallback a wttr.in
    const wttrCity = encodeURIComponent(resolvedCityName || "Buenos Aires");
    const wttrRes = await fetch(`https://wttr.in/${wttrCity}?format=j1`);
    if (wttrRes.ok) {
      const wttrData = await wttrRes.json();
      const current = wttrData.current_condition?.[0];
      const temp = parseInt(current?.temp_C || "20", 10);
      const desc = current?.weatherDesc?.[0]?.value || "Templado";
      const summary = `Actual: ${temp}°C (${desc}) en ${resolvedCityName} | Rango estimado: ${temp - 2}°C a ${temp + 3}°C`;

      return NextResponse.json({
        temp,
        condition: desc,
        icon: "🌤️",
        cityName: resolvedCityName,
        range8h: `Próximas 8h: ${temp - 2}°C a ${temp + 3}°C`,
        summary,
      });
    }

    return NextResponse.json(
      { error: "No se pudo obtener la información meteorológica." },
      { status: 500 }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Error al consultar clima.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
