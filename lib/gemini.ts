import { GoogleGenerativeAI, SchemaType, type ResponseSchema } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export type GarmentFit = "regular" | "oversized" | "slim" | "relaxed";

export interface GarmentAnalysis {
  category: "top" | "bottom" | "outerwear" | "footwear" | "accessory";
  subcategory: string;
  color_primary: string;
  color_secondary?: string | null;
  formality_level: number;
  thermal_rating: number;
  tags: string[];
  fit?: GarmentFit;
}

const garmentSchema: ResponseSchema = {
  type: SchemaType.OBJECT,
  properties: {
    category: {
      type: SchemaType.STRING,
      format: "enum",
      enum: ["top", "bottom", "outerwear", "footwear", "accessory"],
      description: "Categoría de la prenda",
    },
    subcategory: {
      type: SchemaType.STRING,
      description: "Subcategoría o tipo de prenda (ej: remera, jean, campera)",
    },
    color_primary: {
      type: SchemaType.STRING,
      description: "Color primario o predominante",
    },
    color_secondary: {
      type: SchemaType.STRING,
      nullable: true,
      description: "Color secundario si aplica",
    },
    formality_level: {
      type: SchemaType.INTEGER,
      description: "Nivel de formalidad de 1 (muy informal) a 5 (gala)",
    },
    thermal_rating: {
      type: SchemaType.INTEGER,
      description: "Nivel térmico de 1 (verano caluroso) a 5 (invierno polar)",
    },
    fit: {
      type: SchemaType.STRING,
      format: "enum",
      enum: ["regular", "oversized", "slim", "relaxed"],
      description: "Corte o calce de la prenda",
    },
    tags: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
      description: "Palabras clave sobre estilo, material o temporada",
    },
  },
  required: [
    "category",
    "subcategory",
    "color_primary",
    "formality_level",
    "thermal_rating",
    "tags",
    "fit",
  ],
};

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";

export async function analyzeGarmentImage(
  buffer: Buffer,
  mimeType?: string
): Promise<GarmentAnalysis> {
  const model = genAI.getGenerativeModel({
    model: GEMINI_MODEL,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: garmentSchema,
      temperature: 0.1,
    },
  });

  const prompt = `Analizá la prenda de la imagen para un catálogo personal. Clasificá tipo, colores, nivel de formalidad (1: entrecasa a 5: gala), abrigo (1: calor extremo a 5: invierno polar) y corte/calce (regular, oversized, slim, relaxed).`;

  const result = await model.generateContent([
    prompt,
    {
      inlineData: {
        data: buffer.toString("base64"),
        mimeType: mimeType || "image/jpeg",
      },
    },
  ]);

  const text = result.response.text();
  return JSON.parse(text) as GarmentAnalysis;
}