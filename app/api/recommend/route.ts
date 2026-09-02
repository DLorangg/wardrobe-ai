import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { GoogleGenerativeAI } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function POST(req: Request) {
  try {
    const { prompt } = await req.json();

    // Traer todas las prendas disponibles del usuario
    const { data: garments, error } = await supabaseAdmin
      .from("garments")
      .select("id, category, subcategory, color_primary, formality_level, thermal_rating, tags, image_url")
      .eq("is_clean", true);

    if (error) throw error;
    if (!garments || garments.length === 0) {
      return NextResponse.json({ reply: "Aún no cargaste prendas en tu armario." });
    }

    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const systemPrompt = `Sos un estilista personal inteligente. Tu tarea es armar el mejor outfit combinando EXCLUSIVAMENTE las prendas del inventario provisto según lo que pide el usuario (ocasión, clima, etc.).

Inventario disponible (JSON):
${JSON.stringify(garments)}

Instrucciones:
1. Analizá el pedido del usuario.
2. Seleccioná las prendas adecuadas (top, bottom, footwear y outerwear si hace frío).
3. Explicá brevemente por qué combinan y cómo resuelven el clima.
4. Al final de tu mensaje, incluí SIEMPRE un bloque JSON con los IDs de las prendas elegidas en este formato exacto:
\`\`\`json
{ "selected_ids": ["id_1", "id_2", "id_3"] }
\`\`\``;

    const chat = await model.generateContent([systemPrompt, `Consulta: ${prompt}`]);
    const responseText = chat.response.text();

    return NextResponse.json({ text: responseText, garments });
  } catch (error: any) {
    console.error(error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}