"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import {
  Camera,
  Sparkles,
  Shirt,
  Loader2,
  Tag,
  CheckCircle2,
  AlertCircle,
  WashingMachine,
  Pencil,
  Trash2,
  X,
  MapPin,
  ShoppingBag,
  Plus,
  RotateCw,
} from "lucide-react";

export type GarmentFit = "regular" | "oversized" | "slim" | "relaxed";

export interface Garment {
  id: string;
  category: "top" | "bottom" | "outerwear" | "footwear" | "accessory" | string;
  subcategory: string;
  color_primary: string;
  color_secondary?: string | null;
  formality_level?: number;
  thermal_rating?: number;
  tags?: string[];
  image_url: string;
  is_clean?: boolean;
  fit?: GarmentFit | string | null;
  created_at?: string;
}

export interface WeatherInfo {
  temp: number;
  condition: string;
  icon: string;
  range8h: string;
  summary: string;
}

export interface GapItem {
  item: string;
  reason: string;
  suggested_color: string;
  unlocked_combinations: string;
}

/**
 * Traduce códigos WMO de Open-Meteo a descripciones e iconos legibles.
 */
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

/**
 * Comprime imágenes en el cliente antes de enviarlas al servidor.
 */
async function compressImage(file: File, maxDimension = 1200, quality = 0.8): Promise<File> {
  if (!file.type.startsWith("image/")) return file;

  return new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(file);
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const compressedFile = new File(
            [blob],
            file.name.replace(/\.[^/.]+$/, ".jpg"),
            {
              type: "image/jpeg",
              lastModified: Date.now(),
            }
          );
          resolve(compressedFile);
        },
        "image/jpeg",
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export default function Home() {
  const [tab, setTab] = useState<"upload" | "chat">("chat");
  const [loadingUpload, setLoadingUpload] = useState(false);
  const [loadingRecommend, setLoadingRecommend] = useState(false);
  const [inventory, setInventory] = useState<Garment[]>([]);
  const [prompt, setPrompt] = useState("");
  const [chatResponse, setChatResponse] = useState<string | null>(null);
  const [selectedGarments, setSelectedGarments] = useState<Garment[]>([]);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Módulo 1: Edición y Modal
  const [editingGarment, setEditingGarment] = useState<Garment | null>(null);
  const [editForm, setEditForm] = useState<{
    subcategory: string;
    color_primary: string;
    formality_level: number;
    thermal_rating: number;
    tags: string[];
    fit: GarmentFit;
  }>({
    subcategory: "",
    color_primary: "",
    formality_level: 3,
    thermal_rating: 3,
    tags: [],
    fit: "regular",
  });
  const [newTagInput, setNewTagInput] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingGarment, setDeletingGarment] = useState(false);

  // Módulo 2: Clima Open-Meteo
  const [weatherInfo, setWeatherInfo] = useState<WeatherInfo | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);

  // Módulo 3: Gap Analysis
  const [loadingGap, setLoadingGap] = useState(false);
  const [gapResults, setGapResults] = useState<GapItem[] | null>(null);

  useEffect(() => {
    let ignore = false;
    async function loadInventory() {
      try {
        const { data, error } = await supabase
          .from("garments")
          .select("*")
          .order("created_at", { ascending: false });

        if (error) {
          console.error("Error al cargar inventario:", error.message);
          return;
        }

        if (!ignore && data) {
          setInventory(data as Garment[]);
        }
      } catch (err) {
        console.error("Error inesperado al cargar inventario:", err);
      }
    }

    loadInventory();
    return () => {
      ignore = true;
    };
  }, []);

  // Detección meteorológica inicial si los permisos fueron concedidos previamente
  useEffect(() => {
    if (typeof window !== "undefined" && "geolocation" in navigator) {
      navigator.permissions?.query({ name: "geolocation" }).then((perm) => {
        if (perm.state === "granted") {
          fetchLocalWeather();
        }
      }).catch(() => {
        // Fallback silencioso
      });
    }
  }, []);

  // =========================================
  // MÓDULO 1: ESTADO, EDICIÓN Y BORRADO (CRUD)
  // =========================================

  async function handleToggleClean(garment: Garment, e: React.MouseEvent) {
    e.stopPropagation();
    const newStatus = !(garment.is_clean ?? true);

    // Actualización optimista inmediata
    setInventory((prev) =>
      prev.map((g) => (g.id === garment.id ? { ...g, is_clean: newStatus } : g))
    );

    try {
      const res = await fetch("/api/garments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: garment.id, is_clean: newStatus }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo actualizar el estado de lavado.");
      }
    } catch (err: unknown) {
      // Revertir optimismo en caso de fallo
      setInventory((prev) =>
        prev.map((g) => (g.id === garment.id ? { ...g, is_clean: !newStatus } : g))
      );
      const message = err instanceof Error ? err.message : "Error al actualizar lavadero.";
      setFeedback({ type: "error", message });
    }
  }

  function openEditModal(garment: Garment) {
    setEditingGarment(garment);
    setEditForm({
      subcategory: garment.subcategory || "",
      color_primary: garment.color_primary || "",
      formality_level: garment.formality_level ?? 3,
      thermal_rating: garment.thermal_rating ?? 3,
      tags: Array.isArray(garment.tags) ? [...garment.tags] : [],
      fit: (garment.fit as GarmentFit) || "regular",
    });
    setNewTagInput("");
    setShowDeleteConfirm(false);
  }

  function closeEditModal() {
    setEditingGarment(null);
    setShowDeleteConfirm(false);
  }

  function handleAddTag() {
    const trimmed = newTagInput.trim().toLowerCase();
    if (!trimmed) return;
    if (!editForm.tags.includes(trimmed)) {
      setEditForm((prev) => ({ ...prev, tags: [...prev.tags, trimmed] }));
    }
    setNewTagInput("");
  }

  function handleRemoveTag(tagToRemove: string) {
    setEditForm((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t !== tagToRemove),
    }));
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingGarment) return;

    setSavingEdit(true);
    try {
      const res = await fetch("/api/garments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingGarment.id,
          subcategory: editForm.subcategory,
          color_primary: editForm.color_primary,
          formality_level: editForm.formality_level,
          thermal_rating: editForm.thermal_rating,
          tags: editForm.tags,
          fit: editForm.fit,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo actualizar la prenda.");
      }

      // Actualizar estado local
      setInventory((prev) =>
        prev.map((g) =>
          g.id === editingGarment.id
            ? {
                ...g,
                subcategory: editForm.subcategory,
                color_primary: editForm.color_primary,
                formality_level: editForm.formality_level,
                thermal_rating: editForm.thermal_rating,
                tags: editForm.tags,
                fit: editForm.fit,
              }
            : g
        )
      );

      setFeedback({
        type: "success",
        message: `Guardado: ${editForm.subcategory}`,
      });
      closeEditModal();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al guardar cambios.";
      setFeedback({ type: "error", message });
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteGarment() {
    if (!editingGarment) return;

    setDeletingGarment(true);
    try {
      const res = await fetch(`/api/garments?id=${editingGarment.id}`, {
        method: "DELETE",
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo eliminar la prenda.");
      }

      setInventory((prev) => prev.filter((g) => g.id !== editingGarment.id));
      setFeedback({
        type: "success",
        message: `Prenda "${editingGarment.subcategory}" eliminada.`,
      });
      closeEditModal();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al eliminar prenda.";
      setFeedback({ type: "error", message });
    } finally {
      setDeletingGarment(false);
    }
  }

  // =========================================
  // MÓDULO 2: CLIMA AUTOMÁTICO (Open-Meteo)
  // =========================================

  function fetchLocalWeather() {
    if (!("geolocation" in navigator)) {
      setFeedback({
        type: "error",
        message: "Tu navegador no soporta geolocalización.",
      });
      return;
    }

    setLoadingWeather(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const { latitude: lat, longitude: lon } = pos.coords;
          const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&hourly=temperature_2m&timezone=auto&forecast_days=1`;

          const res = await fetch(url);
          if (!res.ok) throw new Error("No se pudo obtener el pronóstico.");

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
          const summary = `Actual: ${currentTemp}°C (${cond.text}) | ${range8h}`;

          setWeatherInfo({
            temp: currentTemp,
            condition: cond.text,
            icon: cond.icon,
            range8h,
            summary,
          });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : "Error al consultar el clima.";
          setFeedback({ type: "error", message });
        } finally {
          setLoadingWeather(false);
        }
      },
      (geoErr) => {
        setLoadingWeather(false);
        setFeedback({
          type: "error",
          message: `Ubicación no disponible (${geoErr.message}).`,
        });
      },
      { timeout: 10000 }
    );
  }

  // =========================================
  // MÓDULO 3: GAP ANALYSIS ("¿Qué comprar?")
  // =========================================

  async function handleRunGapAnalysis() {
    setLoadingGap(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/gap-analysis");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "No se pudo completar el análisis.");
      }

      setGapResults(data.gaps || []);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al analizar vacíos.";
      setFeedback({ type: "error", message });
    } finally {
      setLoadingGap(false);
    }
  }

  // =========================================
  // SUBIDA Y CONSULTA A GEMINI
  // =========================================

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const originalFile = e.target.files?.[0];
    if (!originalFile) return;

    setLoadingUpload(true);
    setFeedback(null);

    try {
      const fileToUpload = await compressImage(originalFile);

      const formData = new FormData();
      formData.append("file", fileToUpload);

      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        throw new Error(data.error || "No se pudo clasificar la prenda.");
      }

      setInventory((prev) => [data.garment, ...prev]);
      setFeedback({
        type: "success",
        message: `¡Guardado! ${data.garment.subcategory} (${data.garment.color_primary}).`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al subir la prenda.";
      setFeedback({ type: "error", message });
    } finally {
      setLoadingUpload(false);
      e.target.value = "";
    }
  }

  async function handleAskStylist(customPrompt?: string) {
    const textQuery = (customPrompt || prompt).trim();
    if (!textQuery) return;

    setLoadingRecommend(true);
    setChatResponse(null);
    setSelectedGarments([]);
    setFeedback(null);

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: textQuery,
          weather: weatherInfo ? weatherInfo.summary : undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Error al consultar al asistente.");
      }

      const responseText = data.text || "";

      // Extraer bloque JSON de IDs si existe
      const jsonMatch = responseText.match(/```json\s*([\s\S]*?)\s*```/);
      if (jsonMatch) {
        try {
          const parsed = JSON.parse(jsonMatch[1]);
          if (Array.isArray(parsed.selected_ids) && Array.isArray(data.garments)) {
            const matched = data.garments.filter((g: Garment) =>
              parsed.selected_ids.includes(g.id)
            );
            setSelectedGarments(matched);
          }
        } catch (parseErr) {
          console.error("Error al parsear prendas seleccionadas:", parseErr);
        }
      }

      setChatResponse(responseText.replace(/```json[\s\S]*?```/g, "").trim());
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al obtener recomendación.";
      setFeedback({ type: "error", message });
    } finally {
      setLoadingRecommend(false);
    }
  }

  const quickPrompts = [
    "Cena informal con amigos (noche fresca)",
    "Día caluroso y cómodo de paseo",
    "Reunión de trabajo casual moderna",
  ];

  return (
    <main className="max-w-md mx-auto min-h-screen bg-black text-zinc-100 flex flex-col pb-24 border-x border-zinc-800/60 selection:bg-zinc-800 selection:text-white">
      {/* Header Premium ATELIER */}
      <header className="p-4 border-b border-zinc-800/60 flex justify-between items-center bg-black/80 backdrop-blur-md sticky top-0 z-20">
        <div className="flex items-center gap-2.5">
          {/* Isotipo minimalista en línea fina (Perchero Geométrico) */}
          <div className="w-8 h-8 rounded-lg bg-zinc-900/90 border border-zinc-800/80 flex items-center justify-center shadow-xs">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="w-4 h-4 text-zinc-200"
            >
              <path d="M12 4a2.2 2.2 0 0 0-2.2 2.2c0 1.1.7 2 1.8 2.2L4.5 15.5a1.5 1.5 0 0 0 1 2.5h13a1.5 1.5 0 0 0 1-2.5L12.4 8.4" />
              <line x1="4" y1="18" x2="20" y2="18" />
            </svg>
          </div>
          <div className="flex flex-col">
            <span className="font-semibold text-sm tracking-[0.25em] text-zinc-100 uppercase leading-none">
              ATELIER
            </span>
            <span className="text-[9px] tracking-widest text-zinc-500 font-medium uppercase mt-1">
              Armario Inteligente
            </span>
          </div>
        </div>

        {/* Chip de sincronización y conteo */}
        <div
          title="Sincronizado con Supabase"
          className="flex items-center gap-1.5 bg-zinc-900/90 border border-zinc-800/80 px-2.5 py-1 rounded-full text-xs text-zinc-300 shadow-xs"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          <span className="font-medium text-[11px] text-zinc-200">
            {inventory.length} {inventory.length === 1 ? "prenda" : "prendas"}
          </span>
        </div>
      </header>

      {/* Notificaciones de Feedback */}
      {feedback && (
        <div
          className={`mx-4 mt-4 p-3 rounded-xl flex items-start gap-2 text-xs border backdrop-blur-xs transition-all ${
            feedback.type === "success"
              ? "bg-emerald-950/30 border-emerald-800/50 text-emerald-300"
              : "bg-red-950/30 border-red-800/50 text-red-300"
          }`}
        >
          {feedback.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="flex-1">{feedback.message}</span>
          <button
            onClick={() => setFeedback(null)}
            className="text-zinc-400 hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Contenido principal */}
      <div className="flex-1 p-4 overflow-y-auto">
        {tab === "upload" ? (
          <div className="flex flex-col gap-4">
            {/* Zona de subida */}
            <label className="border border-dashed border-zinc-800 hover:border-zinc-700 bg-zinc-950/60 hover:bg-zinc-900/30 rounded-2xl p-6 flex flex-col items-center justify-center cursor-pointer transition-all duration-200 group active:scale-[0.99]">
              {loadingUpload ? (
                <div className="flex flex-col items-center gap-2 text-center">
                  <Loader2 className="w-7 h-7 animate-spin text-zinc-300" />
                  <span className="text-xs font-medium text-zinc-200">Analizando con Gemini...</span>
                  <span className="text-[10px] text-zinc-500">
                    Comprimiendo y extrayendo corte, formalidad y abrigo
                  </span>
                </div>
              ) : (
                <>
                  <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800/80 flex items-center justify-center mb-2.5 group-hover:border-zinc-700 transition-colors">
                    <Camera className="w-5 h-5 text-zinc-400 group-hover:text-zinc-200 transition-colors" />
                  </div>
                  <span className="text-xs font-semibold text-zinc-200">
                    Capturar o subir prenda
                  </span>
                  <span className="text-[10px] text-zinc-500 text-center mt-0.5">
                    Clasificación automática de color, calce, ocasión y abrigo
                  </span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                disabled={loadingUpload}
                onChange={handleFileUpload}
              />
            </label>

            {/* Módulo 3: Botón de Gap Analysis "¿Qué comprar?" */}
            <div className="bg-gradient-to-b from-zinc-900/70 to-zinc-950 border border-zinc-800/80 rounded-2xl p-3.5 flex flex-col gap-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-200">
                    <ShoppingBag className="w-4 h-4 text-zinc-300" />
                  </div>
                  <div>
                    <h3 className="text-xs font-semibold text-zinc-200">
                      ¿Qué le falta a mi armario?
                    </h3>
                    <p className="text-[10px] text-zinc-500">
                      Análisis estratégico cápsula con IA
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleRunGapAnalysis}
                  disabled={loadingGap || inventory.length === 0}
                  className="bg-white hover:bg-zinc-200 active:scale-95 disabled:opacity-50 text-black text-xs font-semibold px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  {loadingGap ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  Analizar
                </button>
              </div>

              {/* Resultados de Gap Analysis */}
              {gapResults && gapResults.length > 0 && (
                <div className="mt-2 flex flex-col gap-2 pt-3 border-t border-zinc-800/80">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">
                      3 Adquisiciones Estratégicas
                    </span>
                    <button
                      onClick={() => setGapResults(null)}
                      className="text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
                    >
                      Ocultar
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    {gapResults.map((gap, i) => (
                      <div
                        key={i}
                        className="bg-black/60 border border-zinc-800/70 rounded-xl p-3 text-xs flex flex-col gap-1 shadow-xs"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <span className="font-semibold text-zinc-100">{gap.item}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium capitalize shrink-0">
                            {gap.suggested_color}
                          </span>
                        </div>
                        <p className="text-zinc-400 text-[11px] leading-relaxed">{gap.reason}</p>
                        <p className="text-[10px] text-emerald-400/90 italic mt-0.5">
                          ✦ {gap.unlocked_combinations}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Listado de prendas en el armario */}
            <div>
              <div className="flex justify-between items-center mb-2.5 px-0.5">
                <h2 className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold">
                  Catálogo ({inventory.length})
                </h2>
                <span className="text-[10px] text-zinc-600">
                  Tocá para editar o lavar
                </span>
              </div>

              {inventory.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs border border-zinc-900 rounded-2xl bg-zinc-950/40">
                  <Shirt className="w-8 h-8 mx-auto mb-2 opacity-30 text-zinc-400" />
                  No hay prendas registradas. Capturá tu primera foto.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {inventory.map((item) => {
                    const isClean = item.is_clean ?? true;
                    return (
                      <div
                        key={item.id}
                        onClick={() => openEditModal(item)}
                        className={`relative rounded-2xl overflow-hidden border border-zinc-800/80 bg-zinc-950 aspect-square group cursor-pointer transition-all duration-200 active:scale-[0.98] ${
                          !isClean ? "opacity-40" : "hover:border-zinc-700"
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.image_url}
                          alt={item.subcategory}
                          className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />

                        {/* Badge de "En lavado" */}
                        {!isClean && (
                          <div className="absolute top-1.5 left-1.5 bg-amber-500/15 border border-amber-500/30 text-amber-300 font-semibold text-[9px] px-1.5 py-0.5 rounded-full backdrop-blur-md z-10">
                            En lavado
                          </div>
                        )}

                        {/* Botón Toggle de Lavadero */}
                        <button
                          type="button"
                          onClick={(e) => handleToggleClean(item, e)}
                          title={isClean ? "Marcar en lavadero" : "Marcar como limpia"}
                          className={`absolute top-1.5 right-1.5 p-1.5 rounded-full backdrop-blur-md transition-all z-10 cursor-pointer active:scale-90 ${
                            isClean
                              ? "bg-black/60 text-zinc-300 hover:bg-zinc-800 hover:text-white border border-zinc-700/50"
                              : "bg-amber-500 text-black hover:bg-amber-400 shadow-sm"
                          }`}
                        >
                          <WashingMachine className="w-3 h-3" />
                        </button>

                        {/* Pie con nombre y corte */}
                        <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-2 pt-5 text-[10px]">
                          <p className="font-medium truncate text-white leading-tight">
                            {item.subcategory}
                          </p>
                          <p className="text-zinc-400 truncate text-[9px] capitalize mt-0.5">
                            {item.color_primary}
                            {item.fit ? ` · ${item.fit}` : ""}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {/* Módulo 2: Widget de Clima Open-Meteo */}
            <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs shadow-xs">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <span className="text-2xl shrink-0">
                  {weatherInfo ? weatherInfo.icon : "🌤️"}
                </span>
                <div className="min-w-0 flex-1">
                  {weatherInfo ? (
                    <>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-zinc-100">
                          {weatherInfo.temp}°C
                        </span>
                        <span className="text-zinc-400 text-[11px]">
                          {weatherInfo.condition}
                        </span>
                      </div>
                      <p className="text-[10px] text-zinc-500 truncate mt-0.5">
                        {weatherInfo.range8h}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-medium text-zinc-200">Clima para tu outfit</p>
                      <p className="text-[10px] text-zinc-500">
                        Adaptar la sugerencia según el clima de hoy
                      </p>
                    </>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={fetchLocalWeather}
                disabled={loadingWeather}
                className="shrink-0 bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-zinc-200 border border-zinc-800/80 text-[11px] px-3 py-1.5 rounded-xl flex items-center gap-1.5 transition cursor-pointer"
              >
                {loadingWeather ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : weatherInfo ? (
                  <RotateCw className="w-3 h-3 text-zinc-400" />
                ) : (
                  <MapPin className="w-3 h-3 text-emerald-400" />
                )}
                {weatherInfo ? "Actualizar" : "Usar clima"}
              </button>
            </div>

            {/* Formulario de consulta al estilista */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAskStylist();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  weatherInfo
                    ? `Ej: Para salir ahora con ${weatherInfo.temp}°C...`
                    : "Ej: Cumpleaños formal, noche fresca..."
                }
                className="flex-1 bg-zinc-950 border border-zinc-800/90 rounded-xl px-3.5 py-2.5 text-xs text-zinc-100 focus:outline-none focus:border-zinc-600 placeholder:text-zinc-600 shadow-inner"
                disabled={loadingRecommend}
              />
              <button
                type="submit"
                disabled={loadingRecommend || !prompt.trim()}
                className="bg-white hover:bg-zinc-200 active:scale-95 text-black px-3.5 py-2.5 rounded-xl font-semibold text-xs flex items-center gap-1.5 transition disabled:opacity-40 cursor-pointer shadow-xs"
              >
                {loadingRecommend ? (
                  <Loader2 className="w-4 h-4 animate-spin text-black" />
                ) : (
                  <Sparkles className="w-4 h-4 text-black" />
                )}
              </button>
            </form>

            {/* Sugerencias rápidas */}
            <div className="flex flex-wrap gap-1.5">
              {quickPrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setPrompt(p);
                    handleAskStylist(p);
                  }}
                  disabled={loadingRecommend}
                  className="text-[11px] bg-zinc-950 hover:bg-zinc-900 active:scale-95 text-zinc-400 hover:text-zinc-200 border border-zinc-800/80 px-3 py-1.5 rounded-full transition text-left cursor-pointer"
                >
                  {p}
                </button>
              ))}
            </div>

            {/* Respuesta del estilista */}
            {chatResponse && (
              <div className="bg-zinc-950 border border-zinc-800/80 p-4 rounded-2xl text-xs leading-relaxed whitespace-pre-line text-zinc-200 shadow-xs">
                <div className="flex items-center gap-2 mb-2.5 pb-2 border-b border-zinc-800/80 text-zinc-400 text-xs font-semibold">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  Propuesta del Estilista
                </div>
                {chatResponse}
              </div>
            )}

            {/* Prendas sugeridas del outfit */}
            {selectedGarments.length > 0 && (
              <div>
                <h3 className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold mb-2 flex items-center gap-1.5 px-0.5">
                  <Tag className="w-3 h-3 text-emerald-400" />
                  Prendas del Outfit Sugerido
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  {selectedGarments.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl overflow-hidden border border-zinc-800/80 bg-zinc-950 flex flex-col shadow-xs"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.image_url}
                        alt={item.subcategory}
                        className="object-cover w-full aspect-square"
                        loading="lazy"
                      />
                      <div className="p-3 flex-1 flex flex-col justify-between">
                        <div>
                          <p className="text-xs font-semibold text-zinc-100">{item.subcategory}</p>
                          <p className="text-[10px] text-zinc-400 capitalize mt-0.5">
                            {item.color_primary}
                            {item.fit ? ` · ${item.fit}` : ""}
                          </p>
                        </div>
                        <span className="mt-2.5 inline-block text-[9px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-400 w-fit">
                          {item.category}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ========================================= */}
      {/* MODAL DE EDICIÓN RÁPIDA (Módulo 1)        */}
      {/* ========================================= */}
      {editingGarment && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-4 z-50">
          <div className="bg-zinc-950 border border-zinc-800/90 rounded-3xl w-full max-w-md max-h-[88vh] overflow-y-auto flex flex-col shadow-2xl">
            {/* Header del Modal */}
            <div className="p-4 border-b border-zinc-800/80 flex items-center justify-between sticky top-0 bg-zinc-950/95 backdrop-blur-md z-10">
              <div className="flex items-center gap-2">
                <Pencil className="w-3.5 h-3.5 text-zinc-400" />
                <h3 className="font-semibold text-xs text-zinc-100 tracking-wide uppercase">
                  Editar Prenda
                </h3>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Formulario de edición */}
            <form onSubmit={handleSaveEdit} className="p-4 flex flex-col gap-4">
              {/* Vista previa de foto */}
              <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-black border border-zinc-800/80">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={editingGarment.image_url}
                  alt={editingGarment.subcategory}
                  className="w-16 h-16 rounded-xl object-cover border border-zinc-800 shrink-0"
                />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="font-semibold text-zinc-200 truncate">
                    {editForm.subcategory || "Prenda"}
                  </p>
                  <p className="text-[10px] text-zinc-500 capitalize mt-0.5">
                    {editingGarment.category}
                  </p>
                  <div className="mt-1.5 flex gap-1">
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-medium ${
                        editingGarment.is_clean ?? true
                          ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                          : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                      }`}
                    >
                      {editingGarment.is_clean ?? true ? "Limpia" : "En lavado"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Subcategoría / Nombre */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zinc-300">
                  Tipo o prenda específica
                </label>
                <input
                  type="text"
                  value={editForm.subcategory}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, subcategory: e.target.value }))
                  }
                  required
                  placeholder="Ej: Remera básica, Campera de jean"
                  className="bg-black border border-zinc-800/90 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-zinc-600"
                />
              </div>

              {/* Color Principal */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zinc-300">
                  Color primario
                </label>
                <input
                  type="text"
                  value={editForm.color_primary}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, color_primary: e.target.value }))
                  }
                  required
                  placeholder="Ej: Negro, Azul marino, Beige"
                  className="bg-black border border-zinc-800/90 rounded-xl px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-zinc-600 capitalize"
                />
              </div>

              {/* Fit (Corte) */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zinc-300">
                  Calce / Corte (Fit)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(["regular", "oversized", "slim", "relaxed"] as GarmentFit[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setEditForm((prev) => ({ ...prev, fit: f }))}
                      className={`text-[11px] py-1.5 rounded-xl border capitalize font-medium transition cursor-pointer active:scale-95 ${
                        editForm.fit === f
                          ? "bg-white text-black border-white shadow-xs font-semibold"
                          : "bg-black text-zinc-400 border-zinc-800 hover:border-zinc-700"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>

              {/* Nivel de formalidad (1 a 5) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[11px] font-medium text-zinc-300">Formalidad</span>
                  <span className="text-[10px] text-zinc-500 font-medium">
                    {editForm.formality_level} / 5{" "}
                    {editForm.formality_level === 1
                      ? "(Entrecasa)"
                      : editForm.formality_level === 5
                      ? "(Gala)"
                      : ""}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        setEditForm((prev) => ({ ...prev, formality_level: lvl }))
                      }
                      className={`flex-1 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer active:scale-95 ${
                        editForm.formality_level === lvl
                          ? "bg-white text-black border-white"
                          : "bg-black text-zinc-400 border-zinc-800 hover:border-zinc-700"
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Nivel de abrigo (1 a 5) */}
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[11px] font-medium text-zinc-300">Nivel Térmico</span>
                  <span className="text-[10px] text-zinc-500 font-medium">
                    {editForm.thermal_rating} / 5{" "}
                    {editForm.thermal_rating === 1
                      ? "(Verano)"
                      : editForm.thermal_rating === 5
                      ? "(Invierno)"
                      : ""}
                  </span>
                </div>
                <div className="flex gap-1.5">
                  {[1, 2, 3, 4, 5].map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() =>
                        setEditForm((prev) => ({ ...prev, thermal_rating: lvl }))
                      }
                      className={`flex-1 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer active:scale-95 ${
                        editForm.thermal_rating === lvl
                          ? "bg-white text-black border-white"
                          : "bg-black text-zinc-400 border-zinc-800 hover:border-zinc-700"
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tags con Chips */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-medium text-zinc-300">
                  Etiquetas (Tags)
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newTagInput}
                    onChange={(e) => setNewTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="Escribí un tag y presioná Enter..."
                    className="flex-1 bg-black border border-zinc-800/90 rounded-xl px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-zinc-600"
                  />
                  <button
                    type="button"
                    onClick={handleAddTag}
                    className="bg-zinc-900 hover:bg-zinc-800 text-zinc-200 px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                </div>

                {/* Chips de tags */}
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {editForm.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] bg-black border border-zinc-800 px-2.5 py-0.5 rounded-full text-zinc-300 flex items-center gap-1"
                    >
                      #{tag}
                      <button
                        type="button"
                        onClick={() => handleRemoveTag(tag)}
                        className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>

              {/* Confirmación de borrado */}
              {showDeleteConfirm && (
                <div className="p-3.5 rounded-2xl bg-red-950/30 border border-red-800/50 flex flex-col gap-2 text-xs text-red-300">
                  <p className="font-medium">
                    ¿Eliminar esta prenda? Se borrará el registro y su archivo de Storage.
                  </p>
                  <div className="flex gap-2 justify-end">
                    <button
                      type="button"
                      onClick={() => setShowDeleteConfirm(false)}
                      disabled={deletingGarment}
                      className="px-3 py-1.5 rounded-xl bg-zinc-900 text-zinc-300 text-xs hover:bg-zinc-800 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleDeleteGarment}
                      disabled={deletingGarment}
                      className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-xs flex items-center gap-1 cursor-pointer"
                    >
                      {deletingGarment ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Trash2 className="w-3 h-3" />
                      )}
                      Sí, eliminar
                    </button>
                  </div>
                </div>
              )}

              {/* Botones de acción del Modal */}
              <div className="pt-3 border-t border-zinc-800/80 flex justify-between items-center gap-2">
                {!showDeleteConfirm ? (
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(true)}
                    className="text-red-400 hover:text-red-300 text-xs font-medium flex items-center gap-1 p-1.5 rounded-lg hover:bg-red-950/20 transition cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={closeEditModal}
                    className="px-3.5 py-2 rounded-xl border border-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-medium cursor-pointer"
                  >
                    Cerrar
                  </button>
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="bg-white hover:bg-zinc-200 active:scale-95 text-black px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 shadow-xs"
                  >
                    {savingEdit ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : null}
                    Guardar cambios
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barra de navegación inferior (Frosted Glass) */}
      <nav className="fixed bottom-0 max-w-md w-full border-t border-zinc-900 bg-black/80 backdrop-blur-md flex justify-around p-3 z-30">
        <button
          onClick={() => setTab("chat")}
          className={`flex flex-col items-center text-xs transition-colors cursor-pointer py-1 ${
            tab === "chat" ? "text-white font-semibold" : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          <Sparkles className="w-4 h-4 mb-1" />
          Outfit
        </button>
        <button
          onClick={() => setTab("upload")}
          className={`flex flex-col items-center text-xs transition-colors cursor-pointer py-1 ${
            tab === "upload" ? "text-white font-semibold" : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          <Shirt className="w-4 h-4 mb-1" />
          Armario
        </button>
      </nav>
    </main>
  );
}