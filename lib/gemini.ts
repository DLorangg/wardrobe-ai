import { GoogleGenerativeAI, SchemaType } from "@google/generative-ai";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

const garmentSchema = {
  type: SchemaType.OBJECT,
  properties: {
    category: {
      type: SchemaType.STRING,
      enum: ["top", "bottom", "outerwear", "footwear", "accessory"],
    },
    subcategory: { type: SchemaType.STRING },
    color_primary: { type: SchemaType.STRING },
    color_secondary: { type: SchemaType.STRING, nullable: true },
    formality_level: { type: SchemaType.INTEGER, minimum: 1, maximum: 5 },
    thermal_rating: { type: SchemaType.INTEGER, minimum: 1, maximum: 5 },
    tags: {
      type: SchemaType.ARRAY,
      items: { type: SchemaType.STRING },
    },
  },
  required: [
    "category",
    "subcategory",
    "color_primary",
    "formality_level",
    "thermal_rating",
    "tags",
  ],
};

export async function analyzeGarmentImage(buffer: Buffer, mimeType: string) {
  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema: garmentSchema,
      temperature: 0.1,
    },
  });

  const prompt = `Analizá la prenda de la imagen para un catálogo personal. Clasificá tipo, colores, nivel de formalidad (1: entrecasa a 5: gala) y abrigo (1: calor extremo a 5: invierno polar).`;

  const result = await model.generateContent([
    prompt,
    {
      inlineData: {
        data: buffer.toString("base64"),
        mimeType,
      },
    },
  ]);

  return JSON.parse(result.response.text());
}