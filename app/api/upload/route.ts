import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { analyzeGarmentImage } from "@/lib/gemini";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No se proporcionó ningún archivo" }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 1. Analizar con Gemini Vision
    const analysis = await analyzeGarmentImage(buffer, file.type || "image/jpeg");

    // 2. Subir imagen al Bucket 'garments' de Supabase
    const cleanFileName = file.name ? file.name.replace(/[^a-zA-Z0-9._-]/g, "_") : "garment.jpg";
    const fileName = `${Date.now()}-${cleanFileName}`;
    const { error: storageError } = await supabaseAdmin.storage
      .from("garments")
      .upload(fileName, buffer, {
        contentType: file.type || "image/jpeg",
        upsert: false,
      });

    if (storageError) throw storageError;

    const { data: publicUrlData } = supabaseAdmin.storage
      .from("garments")
      .getPublicUrl(fileName);

    // 3. Guardar registro en la base de datos con fallback para columna fit
    const insertPayload: Record<string, unknown> = {
      image_url: publicUrlData.publicUrl,
      category: analysis.category,
      subcategory: analysis.subcategory,
      color_primary: analysis.color_primary,
      color_secondary: analysis.color_secondary || null,
      formality_level: analysis.formality_level,
      thermal_rating: analysis.thermal_rating,
      tags: analysis.tags,
      fit: analysis.fit || "regular",
    };

    let { data: garment, error: dbError } = await supabaseAdmin
      .from("garments")
      .insert(insertPayload)
      .select()
      .single();

    if (dbError && (dbError.code === "PGRST204" || dbError.code === "42703") && "fit" in insertPayload) {
      delete insertPayload.fit;
      const retry = await supabaseAdmin
        .from("garments")
        .insert(insertPayload)
        .select()
        .single();
      garment = retry.data;
      dbError = retry.error;
      if (garment && analysis.fit) {
        garment.fit = analysis.fit;
      }
    }

    if (dbError) throw dbError;

    return NextResponse.json({ success: true, garment });
  } catch (error: unknown) {
    console.error("Error en POST /api/upload:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Error desconocido al procesar la prenda";
    return NextResponse.json({ error: errorMessage }, { status: 500 });
  }
}