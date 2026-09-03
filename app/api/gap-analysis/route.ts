import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { GoogleGenerativeAI, SchemaType, type ResponseSchema } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const gapAnalysisSchema: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    gaps: {
      type: SchemaType.ARRAY,
      description: "Los 3 principales vacíos estratégicos",
      items: {
        type: SchemaType.OBJECT,
        properties: {
          item: {
            type: SchemaType.STRING,
            description: "Nombre de la prenda sugerida",
          },
          reason: {
            type: SchemaType.STRING,
            description: "Por qué falta y cómo complementa lo existente",
          },
          suggested_color: {
            type: SchemaType.STRING,
            description: "Color versátil recomendado",
          },
          unlocked_combinations: {
            type: SchemaType.STRING,
            description: "Descripción de outfits nuevos que habilita",
          },
        },
        required: ["item", "reason", "suggested_color", "unlocked_combinations"],
      },
    },
  },
  required: ["gaps"],
};

export async function GET() {
  try {
    // 1. Obtener todo el inventario activo de prendas
    const { data: garments, error } = await supabaseAdmin
      .from("garments")
      .select("id, category, subcategory, color_primary, color_secondary, formality_level, thermal_rating, tags, is_clean")
      .order("created_at", { ascending: false });

    if (error) throw error;

    if (!garments || garments.length === 0) {
      return NextResponse.json({
        gaps: [],
        message: "No tienes prendas registradas aún. Sube algunas prendas para analizar tu armario.",
      });
    }

    const prompt = `Actuá como un estilista profesional y consultor de armario cápsula.
Analizá el inventario completo provisto a continuación:
${JSON.stringify(garments, null, 2)}

Instrucción:
Analizá el inventario completo provisto. Identificá los 3 principales vacíos estratégicos (prendas faltantes) que, de incorporarse, maximizarían exponencialmente la cantidad de combinaciones formales e informales.
Tené en cuenta categorías faltantes, versatilidad de colores neutros/complementarios, niveles de formalidad y abrigo que no estén cubiertos.
Devolvé exactamente 3 elementos en el arreglo 'gaps'.`;

    const GEMINI_MODELS = [
      process.env.GEMINI_MODEL || "gemini-3.6-flash",
      "gemini-3.5-flash",
      "gemini-3.5-flash-lite",
    ];

    let lastError: unknown;

    for (const modelName of GEMINI_MODELS) {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: gapAnalysisSchema,
          temperature: 0.2,
        },
      });

      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const result = await model.generateContent(prompt);
          const text = result.response.text();
          const data = JSON.parse(text);
          return NextResponse.json(data);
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
    console.error("Error en GET /api/gap-analysis:", error);
    const message =
      error instanceof Error ? error.message : "Error al analizar vacíos en el armario";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
