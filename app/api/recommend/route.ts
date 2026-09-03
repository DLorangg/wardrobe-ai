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

    const modelName = process.env.GEMINI_MODEL || "gemini-3.6-flash";
    const model = genAI.getGenerativeModel({
      model: modelName,
    });

    const systemPrompt = `Sos un estilista personal inteligente y amigable. Tu tarea es armar el mejor outfit combinando EXCLUSIVAMENTE las prendas del inventario provisto según lo que pide el usuario (ocasión, clima, estilo, etc.).

Inventario disponible (JSON):
${JSON.stringify(garments, null, 2)}

Instrucciones:
1. Analizá detenidamente el pedido del usuario y el contexto meteorológico si está disponible.
2. Seleccioná las prendas adecuadas (idealmente: top, bottom, calzado/footwear y opcionalmente abrigo/outerwear si el clima o la ocasión lo requieren).
3. Explicá de manera clara y amigable por qué combinan las prendas elegidas y cómo resuelven la ocasión/clima solicitado.
4. Al final de tu mensaje, incluí SIEMPRE un bloque de código JSON con los IDs exactos de las prendas seleccionadas en este formato:
\`\`\`json
{
  "selected_ids": ["id_1", "id_2"]
}
\`\`\``;

    let fullPrompt = `Consulta del usuario: ${prompt.trim()}`;
    if (weather && typeof weather === "string" && weather.trim()) {
      fullPrompt = `Condiciones del clima actual en tiempo real: ${weather.trim()}\n${fullPrompt}`;
    }

    const chat = await model.generateContent([systemPrompt, fullPrompt]);
    const responseText = chat.response.text();

    return NextResponse.json({ text: responseText, garments });
  } catch (error: unknown) {
    console.error("Error en POST /api/recommend:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Error interno al generar recomendación";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}