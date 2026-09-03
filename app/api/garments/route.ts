import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function GET() {
  try {
    const { data: garments, error } = await supabaseAdmin
      .from("garments")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) throw error;

    return NextResponse.json({ success: true, garments: garments || [] });
  } catch (error: unknown) {
    console.error("Error en GET /api/garments:", error);
    const message =
      error instanceof Error ? error.message : "Error al obtener inventario de prendas";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const {
      id,
      is_clean,
      subcategory,
      color_primary,
      formality_level,
      thermal_rating,
      tags,
      fit,
    } = body;

    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "ID de prenda requerido" }, { status: 400 });
    }

    const updatePayload: Record<string, unknown> = {};

    if (typeof is_clean === "boolean") updatePayload.is_clean = is_clean;
    if (typeof subcategory === "string" && subcategory.trim()) {
      updatePayload.subcategory = subcategory.trim();
    }
    if (typeof color_primary === "string" && color_primary.trim()) {
      updatePayload.color_primary = color_primary.trim();
    }
    if (typeof formality_level === "number") {
      updatePayload.formality_level = Math.max(1, Math.min(5, formality_level));
    }
    if (typeof thermal_rating === "number") {
      updatePayload.thermal_rating = Math.max(1, Math.min(5, thermal_rating));
    }
    if (Array.isArray(tags)) {
      updatePayload.tags = tags.filter((t) => typeof t === "string" && t.trim()).map((t) => t.trim());
    }
    if (typeof fit === "string" && fit.trim()) {
      updatePayload.fit = fit.trim();
    }

    let { data, error } = await supabaseAdmin
      .from("garments")
      .update(updatePayload)
      .eq("id", id)
      .select()
      .single();

    // Fallback si la columna 'fit' aún no fue creada en la base de datos
    if (error && (error.code === "PGRST204" || error.code === "42703") && "fit" in updatePayload) {
      delete updatePayload.fit;
      const retry = await supabaseAdmin
        .from("garments")
        .update(updatePayload)
        .eq("id", id)
        .select()
        .single();

      data = retry.data;
      error = retry.error;
      if (data && fit) {
        data.fit = fit;
      }
    }

    if (error) throw error;

    return NextResponse.json({ success: true, garment: data });
  } catch (error: unknown) {
    console.error("Error en PATCH /api/garments:", error);
    const message = error instanceof Error ? error.message : "Error al actualizar prenda";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    let id = searchParams.get("id");

    if (!id) {
      const body = await req.json().catch(() => ({}));
      id = body.id;
    }

    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "ID de prenda requerido" }, { status: 400 });
    }

    // 1. Obtener la prenda para conocer el path de su archivo en Storage
    const { data: garment, error: fetchError } = await supabaseAdmin
      .from("garments")
      .select("id, image_url")
      .eq("id", id)
      .single();

    if (fetchError && fetchError.code !== "PGRST116") {
      throw fetchError;
    }

    // 2. Eliminar el archivo del bucket 'garments' si existe
    if (garment?.image_url) {
      const match = garment.image_url.match(/\/garments\/(.+)$/);
      if (match && match[1]) {
        const filePath = decodeURIComponent(match[1]);
        const { error: storageError } = await supabaseAdmin.storage
          .from("garments")
          .remove([filePath]);

        if (storageError) {
          console.warn("Advertencia al borrar de storage:", storageError.message);
        }
      }
    }

    // 3. Eliminar el registro en la base de datos
    const { error: dbError } = await supabaseAdmin
      .from("garments")
      .delete()
      .eq("id", id);

    if (dbError) throw dbError;

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("Error en DELETE /api/garments:", error);
    const message = error instanceof Error ? error.message : "Error al eliminar prenda";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
