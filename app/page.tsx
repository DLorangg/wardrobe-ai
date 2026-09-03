"use client";

import { useState, useEffect, useRef } from "react";
import {
  Camera,
  Image as ImageIcon,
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
  ChevronDown,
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
  cityName?: string;
  range8h: string;
  summary: string;
}

export interface GapItem {
  item: string;
  reason: string;
  suggested_color: string;
  unlocked_combinations: string;
}

export interface UploadQueueState {
  total: number;
  completed: number;
  failed: number;
  currentFileNames: string[];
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
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueState | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingRecommend, setLoadingRecommend] = useState(false);
  const [inventory, setInventory] = useState<Garment[]>([]);
  const [prompt, setPrompt] = useState("");
  const [chatResponse, setChatResponse] = useState<string | null>(null);
  const [selectedGarments, setSelectedGarments] = useState<Garment[]>([]);
  const [feedback, setFeedback] = useState<{ type: "success" | "error"; message: string } | null>(null);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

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

  // Módulo 2: Clima Open-Meteo & Ubicación
  const [weatherInfo, setWeatherInfo] = useState<WeatherInfo | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [showCitySelector, setShowCitySelector] = useState(false);
  const [cityQuery, setCityQuery] = useState("");

  // Módulo 3: Gap Analysis
  const [loadingGap, setLoadingGap] = useState(false);
  const [gapResults, setGapResults] = useState<GapItem[] | null>(null);

  // Carga robusta del inventario vía endpoint seguro /api/garments
  useEffect(() => {
    let ignore = false;

    async function loadInventory() {
      try {
        const res = await fetch("/api/garments");
        const data = await res.json();

        if (!ignore && data.success && Array.isArray(data.garments)) {
          setInventory(data.garments);
        }
      } catch (err: unknown) {
        if (!ignore) {
          console.error("Error al cargar inventario:", err);
          const message = err instanceof Error ? err.message : "Error al cargar prendas.";
          setFeedback({ type: "error", message });
        }
      } finally {
        if (!ignore) {
          setIsInitialLoading(false);
        }
      }
    }

    loadInventory();
    return () => {
      ignore = true;
    };
  }, []);

  // Carga inicial del clima: lee la última ciudad guardada o usa Buenos Aires
  useEffect(() => {
    let ignore = false;

    async function loadInitialWeather() {
      const savedCity =
        typeof window !== "undefined"
          ? localStorage.getItem("wardrobe_city") || "Buenos Aires"
          : "Buenos Aires";

      try {
        const res = await fetch(`/api/weather?city=${encodeURIComponent(savedCity)}`);
        const data = await res.json();
        if (!ignore && data && !data.error) {
          setWeatherInfo(data);
        }
      } catch {
        // Fallback silencioso en carga inicial
      }
    }

    loadInitialWeather();
    return () => {
      ignore = true;
    };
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
  // MÓDULO 2: CLIMA Y UBICACIÓN (API + GPS / CIUDAD)
  // =========================================

  async function fetchWeather(options?: {
    city?: string;
    lat?: number;
    lon?: number;
    silent?: boolean;
  }) {
    setLoadingWeather(true);
    try {
      const params = new URLSearchParams();
      if (options?.lat !== undefined && options?.lon !== undefined) {
        params.set("lat", options.lat.toString());
        params.set("lon", options.lon.toString());
      } else if (options?.city) {
        params.set("city", options.city);
      } else {
        const saved =
          typeof window !== "undefined"
            ? localStorage.getItem("wardrobe_city") || "Buenos Aires"
            : "Buenos Aires";
        params.set("city", saved);
      }

      const res = await fetch(`/api/weather?${params.toString()}`);
      const data = await res.json();
      if (!res.ok || data.error) {
        throw new Error(data.error || "No se pudo obtener el clima.");
      }

      setWeatherInfo(data);
      if (data.cityName && typeof window !== "undefined") {
        localStorage.setItem("wardrobe_city", data.cityName);
      }
      setShowCitySelector(false);
      setCityQuery("");

      if (!options?.silent) {
        setFeedback({
          type: "success",
          message: `Clima actualizado para ${data.cityName || "tu zona"}.`,
        });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al obtener el clima.";
      if (!options?.silent) {
        setFeedback({ type: "error", message });
      }
    } finally {
      setLoadingWeather(false);
    }
  }

  function handleWeatherButtonClick() {
    // Si estamos en un navegador seguro con GPS habilitado, intentar GPS
    if (typeof window !== "undefined" && window.isSecureContext && "geolocation" in navigator) {
      setLoadingWeather(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          fetchWeather({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        },
        () => {
          // Si el usuario rechazó el permiso o falló, abrir selector de ciudad
          setShowCitySelector(true);
          setLoadingWeather(false);
        },
        { timeout: 5000 }
      );
    } else {
      // En móvil vía HTTP local (sin HTTPS), alternar directamente el selector de ciudad
      setShowCitySelector((prev) => !prev);
    }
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
  // SUBIDA POR LOTES CON COLA Y CONCURRENCIA CONTROLADA (MÁX 2)
  // =========================================

  async function handleBatchFiles(filesInput: FileList | File[]) {
    const rawFiles = Array.from(filesInput).filter((f) => f.type.startsWith("image/"));
    if (rawFiles.length === 0) {
      setFeedback({
        type: "error",
        message: "Por favor selecciona archivos de imagen válidos.",
      });
      return;
    }

    const total = rawFiles.length;
    let completedCount = 0;
    let failedCount = 0;

    // Inicializar estado de la cola
    setUploadQueue({
      total,
      completed: 0,
      failed: 0,
      currentFileNames: [],
    });
    setFeedback(null);

    let nextIndex = 0;
    const CONCURRENCY = 2; // Límite de 2 llamadas simultáneas para respetar cuota Gemini Free Tier (15 RPM)

    async function worker() {
      while (nextIndex < rawFiles.length) {
        const file = rawFiles[nextIndex++];
        if (!file) break;

        const displayName = file.name.length > 20 ? file.name.slice(0, 17) + "..." : file.name;

        // Registrar archivo en proceso
        setUploadQueue((prev) =>
          prev
            ? {
                ...prev,
                currentFileNames: [...prev.currentFileNames, displayName].slice(-2),
              }
            : null
        );

        try {
          // 1. Compresión en el cliente
          const compressedFile = await compressImage(file);

          // 2. Envío a /api/upload
          const formData = new FormData();
          formData.append("file", compressedFile);

          const res = await fetch("/api/upload", {
            method: "POST",
            body: formData,
          });

          const data = await res.json();
          if (!res.ok || !data.success || !data.garment) {
            throw new Error(data.error || `Error al procesar ${file.name}`);
          }

          // 3. Inserción inmediata en el inventario (tiempo real sin esperar lote completo)
          setInventory((prev) => [data.garment, ...prev]);
          completedCount++;
        } catch (err: unknown) {
          console.error(`Error procesando prenda (${file.name}):`, err);
          failedCount++;
        } finally {
          setUploadQueue((prev) =>
            prev
              ? {
                  ...prev,
                  completed: completedCount,
                  failed: failedCount,
                  currentFileNames: prev.currentFileNames.filter((name) => name !== displayName),
                }
              : null
          );

          // Pequeña pausa de amortiguación para espaciar ráfagas en la API
          await new Promise((r) => setTimeout(r, 600));
        }
      }
    }

    // Lanzar hasta 2 workers concurrentes
    const workerCount = Math.min(CONCURRENCY, rawFiles.length);
    const workers = Array.from({ length: workerCount }, () => worker());
    await Promise.all(workers);

    // Finalizar cola y emitir feedback consolidado
    setUploadQueue(null);

    if (failedCount > 0) {
      setFeedback({
        type: failedCount === total ? "error" : "success",
        message:
          failedCount === total
            ? `No se pudo procesar ninguna de las ${total} prendas seleccionadas.`
            : `Lote completado: ${completedCount} ${
                completedCount === 1 ? "prenda agregada" : "prendas agregadas"
              } (${failedCount} con error).`,
      });
    } else {
      setFeedback({
        type: "success",
        message: `¡Lote completado! ${completedCount} ${
          completedCount === 1 ? "prenda agregada" : "prendas agregadas"
        } con éxito.`,
      });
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

      // Limpieza exhaustiva de markdown residual y compresión de saltos de línea
      const cleaned = responseText
        .replace(/```json[\s\S]*?```/g, "")
        .replace(/```[\s\S]*?```/g, "")
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/\*\*([^*]+)\*\*/g, "$1")
        .replace(/\*([^*]+)\*/g, "$1")
        .replace(/^[-*•]\s+/gm, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      setChatResponse(cleaned);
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
            {isInitialLoading
              ? "Cargando..."
              : `${inventory.length} ${inventory.length === 1 ? "prenda" : "prendas"}`}
          </span>
        </div>
      </header>

      {/* Selector de Pestañas Superior (Garantiza acceso táctil fluido e inmediato en móvil) */}
      <div className="px-4 pt-3 pb-1">
        <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-1 rounded-2xl border border-zinc-800/90 shadow-inner">
          <button
            type="button"
            onClick={() => setTab("chat")}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer touch-manipulation ${
              tab === "chat"
                ? "bg-white text-black shadow-xs"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Outfit</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("upload")}
            className={`flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold transition-all active:scale-95 cursor-pointer touch-manipulation ${
              tab === "upload"
                ? "bg-white text-black shadow-xs"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Shirt className="w-3.5 h-3.5" />
            <span>
              Armario {isInitialLoading ? "" : `(${inventory.length})`}
            </span>
          </button>
        </div>
      </div>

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
            {/* Zona de subida con drag & drop y selección múltiple */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  handleBatchFiles(e.dataTransfer.files);
                }
              }}
              className={`border border-dashed rounded-2xl p-5 flex flex-col items-center justify-center transition-all duration-200 ${
                isDragging
                  ? "border-white bg-zinc-900/60 scale-[1.01]"
                  : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
              }`}
            >
              {uploadQueue ? (
                <div className="flex flex-col items-center gap-3 text-center py-2 w-full">
                  <div className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                    <span className="text-xs font-semibold text-zinc-100">
                      Procesando {uploadQueue.completed + uploadQueue.failed} de {uploadQueue.total} prendas...
                    </span>
                  </div>

                  <div className="w-full max-w-xs bg-zinc-900 rounded-full h-2 overflow-hidden border border-zinc-800">
                    <div
                      className="bg-white h-full transition-all duration-300 rounded-full"
                      style={{
                        width: `${Math.round(
                          ((uploadQueue.completed + uploadQueue.failed) / uploadQueue.total) * 100
                        )}%`,
                      }}
                    />
                  </div>

                  <div className="flex flex-col items-center gap-0.5">
                    <span className="text-[10px] text-zinc-400">
                      {uploadQueue.currentFileNames.length > 0
                        ? `Analizando: ${uploadQueue.currentFileNames.join(", ")}`
                        : "Comprimiendo y extrayendo corte, formalidad y abrigo"}
                    </span>
                    <span className="text-[9px] text-zinc-600">
                      Concurrencia controlada (máx 2 en simultáneo - Gemini Free Tier)
                    </span>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center text-center w-full">
                  <div className="w-11 h-11 rounded-xl bg-zinc-900 border border-zinc-800/80 flex items-center justify-center mb-2.5">
                    <Camera className="w-5 h-5 text-zinc-400" />
                  </div>
                  <span className="text-xs font-semibold text-zinc-200">
                    Agregar prendas a tu armario
                  </span>
                  <span className="text-[10px] text-zinc-500 mt-0.5 max-w-xs">
                    Seleccioná o arrastrá múltiples fotos juntas (10, 20 o más). Gemini las clasificará automáticamente.
                  </span>

                  {/* Botones de acción directa */}
                  <div className="grid grid-cols-2 gap-2.5 w-full mt-4">
                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      className="bg-white hover:bg-zinc-200 active:scale-95 text-black py-2.5 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer shadow-xs touch-manipulation"
                    >
                      <ImageIcon className="w-4 h-4" />
                      Galería / Archivos
                    </button>

                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-zinc-200 border border-zinc-800 py-2.5 px-3 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation"
                    >
                      <Camera className="w-4 h-4 text-emerald-400" />
                      Tomar foto
                    </button>
                  </div>
                </div>
              )}

              {/* Input para Galería / Archivos con selección múltiple */}
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={!!uploadQueue}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleBatchFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />

              {/* Input para Cámara directa */}
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                disabled={!!uploadQueue}
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    handleBatchFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
            </div>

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
                  Catálogo {isInitialLoading ? "" : `(${inventory.length})`}
                </h2>
                <span className="text-[10px] text-zinc-600">
                  Tocá para editar o lavar
                </span>
              </div>

              {isInitialLoading ? (
                <div className="grid grid-cols-3 gap-2">
                  {[1, 2, 3, 4, 5, 6].map((idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-zinc-800/60 bg-zinc-950 aspect-square flex flex-col items-center justify-center animate-pulse"
                    >
                      <Shirt className="w-5 h-5 text-zinc-800" />
                    </div>
                  ))}
                </div>
              ) : inventory.length === 0 ? (
                <div className="p-8 text-center text-zinc-500 text-xs border border-zinc-900 rounded-2xl bg-zinc-950/40">
                  <Shirt className="w-8 h-8 mx-auto mb-2 opacity-30 text-zinc-400" />
                  No hay prendas registradas. Agregá tu primera foto.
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
            {/* Módulo 2: Widget de Clima Interactivo (GPS + Selector de Ciudad para móvil) */}
            <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl p-3.5 flex flex-col gap-3 text-xs shadow-xs">
              <div className="flex items-center justify-between gap-3">
                <div
                  onClick={() => setShowCitySelector((prev) => !prev)}
                  className="flex items-center gap-3 flex-1 min-w-0 cursor-pointer group"
                >
                  <span className="text-2xl shrink-0 group-hover:scale-110 transition-transform">
                    {weatherInfo ? weatherInfo.icon : "🌤️"}
                  </span>
                  <div className="min-w-0 flex-1">
                    {weatherInfo ? (
                      <>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-zinc-100 text-sm">
                            {weatherInfo.temp}°C
                          </span>
                          <span className="text-zinc-400 text-[11px] truncate">
                            {weatherInfo.condition}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <p className="text-[10px] text-zinc-500 truncate">
                            {weatherInfo.cityName || "Ubicación actual"}
                          </p>
                          <span className="text-[9px] text-zinc-600 group-hover:text-zinc-400 flex items-center">
                            (cambiar)
                          </span>
                        </div>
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

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleWeatherButtonClick}
                    disabled={loadingWeather}
                    title="Actualizar o cambiar ciudad"
                    className="shrink-0 bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-zinc-200 border border-zinc-800/80 text-[11px] px-3 py-2 rounded-xl flex items-center gap-1.5 transition cursor-pointer touch-manipulation"
                  >
                    {loadingWeather ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : weatherInfo ? (
                      <RotateCw className="w-3.5 h-3.5 text-zinc-400" />
                    ) : (
                      <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                    )}
                    <span>{weatherInfo ? "Actualizar" : "Obtener clima"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowCitySelector((prev) => !prev)}
                    className="shrink-0 p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 active:scale-95 text-zinc-400 hover:text-zinc-200 border border-zinc-800/80 transition cursor-pointer touch-manipulation"
                    title="Elegir ciudad"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform ${
                        showCitySelector ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* Rango de 8 horas si hay clima */}
              {weatherInfo && !showCitySelector && (
                <div className="pt-2 border-t border-zinc-900 flex justify-between items-center text-[10px] text-zinc-500">
                  <span>{weatherInfo.range8h}</span>
                  <button
                    type="button"
                    onClick={() => setShowCitySelector(true)}
                    className="text-zinc-400 hover:text-zinc-200 underline cursor-pointer"
                  >
                    Cambiar ciudad
                  </button>
                </div>
              )}

              {/* Desplegable de selección de ciudad (Perfecto para móvil sin GPS / LAN) */}
              {showCitySelector && (
                <div className="pt-3 border-t border-zinc-800/80 flex flex-col gap-2.5 animate-in fade-in duration-200">
                  <div className="flex justify-between items-center">
                    <span className="text-[10px] uppercase tracking-widest text-zinc-400 font-bold">
                      Seleccionar Ciudad
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCitySelector(false)}
                      className="text-[10px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
                    >
                      Cerrar
                    </button>
                  </div>

                  {/* Input de búsqueda libre */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (cityQuery.trim()) {
                        fetchWeather({ city: cityQuery.trim() });
                      }
                    }}
                    className="flex gap-1.5"
                  >
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={cityQuery}
                        onChange={(e) => setCityQuery(e.target.value)}
                        placeholder="Ej: Buenos Aires, Córdoba, Madrid..."
                        className="w-full bg-black border border-zinc-800 rounded-xl px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loadingWeather || !cityQuery.trim()}
                      className="bg-white text-black px-3 py-1.5 rounded-xl text-xs font-semibold hover:bg-zinc-200 active:scale-95 disabled:opacity-40 transition cursor-pointer shrink-0"
                    >
                      Buscar
                    </button>
                  </form>

                  {/* Ciudades frecuentes / rápidas */}
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Buenos Aires",
                      "Córdoba",
                      "Rosario",
                      "Mendoza",
                      "Montevideo",
                      "Santiago",
                      "Madrid",
                      "Barcelona",
                    ].map((city) => (
                      <button
                        key={city}
                        type="button"
                        onClick={() => fetchWeather({ city })}
                        disabled={loadingWeather}
                        className="text-[10px] px-2.5 py-1 rounded-full bg-black border border-zinc-800 text-zinc-300 hover:bg-zinc-900 active:scale-95 transition cursor-pointer touch-manipulation"
                      >
                        {city}
                      </button>
                    ))}
                  </div>
                </div>
              )}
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

            {/* Veredicto del Estilista y Prendas Seleccionadas */}
            {(chatResponse || selectedGarments.length > 0) && (
              <div className="flex flex-col gap-3">
                {/* Veredicto conciso con tipografía nítida */}
                {chatResponse && (
                  <div className="bg-zinc-950 border border-zinc-800/80 p-4 rounded-2xl shadow-xs">
                    <div className="flex items-center gap-2 mb-2.5 pb-2 border-b border-zinc-800/80 text-zinc-400 text-xs font-semibold">
                      <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Veredicto del Estilista</span>
                    </div>
                    <p className="text-sm text-zinc-300 leading-relaxed font-normal whitespace-pre-line">
                      {chatResponse}
                    </p>
                  </div>
                )}

                {/* Prendas sugeridas del outfit inmediatamente debajo */}
                {selectedGarments.length > 0 && (
                  <div>
                    <h3 className="text-[10px] uppercase tracking-widest text-zinc-500 font-bold mb-2 flex items-center gap-1.5 px-0.5">
                      <Tag className="w-3 h-3 text-emerald-400" />
                      Prendas del Outfit ({selectedGarments.length})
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

      {/* Panel Flotante de Progreso de Cola de Subida */}
      {uploadQueue && uploadQueue.total > 0 && (
        <div className="fixed bottom-22 inset-x-4 max-w-md mx-auto z-40 animate-in fade-in slide-in-from-bottom-3 duration-200">
          <div className="bg-zinc-950/95 border border-zinc-800/90 rounded-2xl p-3.5 shadow-2xl backdrop-blur-md flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-white shrink-0" />
                <span className="font-semibold text-zinc-100">
                  Subiendo lote: {uploadQueue.completed + uploadQueue.failed} de {uploadQueue.total} prendas
                </span>
              </div>
              <span className="font-mono text-xs font-bold text-zinc-200">
                {Math.round(((uploadQueue.completed + uploadQueue.failed) / uploadQueue.total) * 100)}%
              </span>
            </div>

            {/* Barra de progreso visual */}
            <div className="w-full bg-zinc-900 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-white h-full transition-all duration-300 rounded-full"
                style={{
                  width: `${Math.round(
                    ((uploadQueue.completed + uploadQueue.failed) / uploadQueue.total) * 100
                  )}%`,
                }}
              />
            </div>

            <div className="flex justify-between items-center text-[10px] text-zinc-500">
              <span className="truncate max-w-[200px]">
                {uploadQueue.currentFileNames.length > 0
                  ? `Analizando: ${uploadQueue.currentFileNames.join(", ")}`
                  : "Preparando imágenes..."}
              </span>
              <span className="shrink-0 text-zinc-400">
                {uploadQueue.failed > 0
                  ? `${uploadQueue.failed} fallida(s)`
                  : "Máx 2 simultáneas"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Barra de navegación inferior (Centrada, con Safe-Area móvil y área táctil extendida) */}
      <nav className="fixed bottom-0 inset-x-0 mx-auto max-w-md w-full border-t border-zinc-900 bg-black/90 backdrop-blur-lg flex justify-around items-center px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] z-40 shadow-2xl">
        <button
          type="button"
          onClick={() => setTab("chat")}
          className={`flex-1 flex flex-col items-center justify-center py-2 px-3 rounded-xl text-xs transition-all active:scale-95 cursor-pointer touch-manipulation min-h-[48px] ${
            tab === "chat"
              ? "text-white font-semibold bg-zinc-900/70 border border-zinc-800/80 shadow-xs"
              : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          <Sparkles className="w-4 h-4 mb-1" />
          <span>Outfit</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("upload")}
          className={`flex-1 flex flex-col items-center justify-center py-2 px-3 rounded-xl text-xs transition-all active:scale-95 cursor-pointer touch-manipulation min-h-[48px] ${
            tab === "upload"
              ? "text-white font-semibold bg-zinc-900/70 border border-zinc-800/80 shadow-xs"
              : "text-zinc-500 hover:text-zinc-300"
          }`}
        >
          <Shirt className="w-4 h-4 mb-1" />
          <span>
            Armario {isInitialLoading ? "" : `(${inventory.length})`}
          </span>
        </button>
      </nav>
    </main>
  );
}