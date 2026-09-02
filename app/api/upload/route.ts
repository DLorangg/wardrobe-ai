import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { analyzeGarmentImage } from "@/lib/gemini";

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File;

    if (!file) return NextResponse.json({ error: "Falta archivo" }, { status: 400 });

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // 1. Analizar con Gemini Vision
    const analysis = await analyzeGarmentImage(buffer, file.type || "image/jpeg");

    // 2. Subir imagen al Bucket 'garments' de Supabase
    const fileName = `${Date.now()}-${file.name.replace(/\s+/g, "_")}`;
    const { error: storageError } = await supabaseAdmin.storage
      .from("garments")
      .upload(fileName, buffer, { contentType: file.type });

    if (storageError) throw storageError;

    const { data: publicUrlData } = supabaseAdmin.storage
      .from("garments")
      .getPublicUrl(fileName);

    // 3. Guardar registro en la base de datos
    const { data: garment, error: dbError } = await supabaseAdmin
      .from("garments")
      .insert({
        image_url: publicUrlData.publicUrl,
        category: analysis.category,
        subcategory: analysis.subcategory,
        color_primary: analysis.color_primary,
        color_secondary: analysis.color_secondary,
        formality_level: analysis.formality_level,
        thermal_rating: analysis.thermal_rating,
        tags: analysis.tags,
      })
      .select()
      .single();

    if (dbError) throw dbError;

    return NextResponse.json({ success: true, garment });
  } catch (error: any) {
    console.error(error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}