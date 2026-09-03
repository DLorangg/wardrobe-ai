import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const { prompt, weather } = body;

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return NextResponse.json(
        { error: "Por favor proporciona una descripción o consulta." },
        { status: 400 }
      );
    }

    // Traer todas las prendas disponibles y limpias del usuario
    const { data: garments, error } = await supabaseAdmin
      .from("garments")
      .select("id, category, subcategory, color_primary, color_secondary, formality_level, thermal_rating, tags, image_url")
      .eq("is_clean", true);

    if (error) throw error;
    if (!garments || garments.length === 0) {
      return NextResponse.json({
        text: "Aún no tienes prendas limpias disponibles en tu armario. Podés subir prendas o marcarlas como limpias en la pestaña 'Armario'.",
        garments: [],
      });
    }

    const GEMINI_MODELS = [
      process.env.GEMINI_MODEL || "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
    ];

    const systemPrompt = `Sos un estilista personal minimalista. Armá el mejor outfit combinando EXCLUSIVAMENTE prendas del inventario limpio provisto.

Inventario disponible (JSON):
${JSON.stringify(garments, null, 2)}

FORMATO DE RESPUESTA OBLIGATORIO:
- 1 oración directa diciendo por qué funciona la combinación para la ocasión.
- 1 oración explicando cómo responde al clima y capas (layering).
- PROHIBIDO: saludos, introducciones floridas, listas repetitivas con nombres de prendas, despedidas o texto de relleno.

Al final, incluí SIEMPRE el bloque JSON con los IDs:
\`\`\`json
{ "selected_ids": ["id_1", "id_2", ...] }
\`\`\``;

    let fullPrompt = `Consulta del usuario: ${prompt.trim()}`;
    if (weather && typeof weather === "string" && weather.trim()) {
      fullPrompt = `Condiciones del clima actual en tiempo real: ${weather.trim()}\n${fullPrompt}`;
    }

    let lastError: unknown;

    for (const modelName of GEMINI_MODELS) {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          maxOutputTokens: 250,
          temperature: 0.3,
        },
      });

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const chat = await model.generateContent([systemPrompt, fullPrompt]);
          const responseText = chat.response.text();
          return NextResponse.json({ text: responseText, garments });
        } catch (err: unknown) {
          lastError = err;
          const msg = err instanceof Error ? err.message : String(err);
          const isTransient =
            msg.includes("503") ||
            msg.includes("429") ||
            msg.includes("high demand") ||
            msg.includes("quota");

          if (isTransient && attempt < 2) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          break;
        }
      }
    }

    throw lastError;
  } catch (error: unknown) {
    console.error("Error en POST /api/recommend:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Error interno al generar recomendación";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}