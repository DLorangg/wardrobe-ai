"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { Camera, Sparkles, Shirt, Loader2 } from "lucide-react";

export default function Home() {
  const [tab, setTab] = useState<"upload" | "chat">("chat");
  const [loading, setLoading] = useState(false);
  const [inventory, setInventory] = useState<any[]>([]);
  const [prompt, setPrompt] = useState("");
  const [chatResponse, setChatResponse] = useState<string | null>(null);
  const [selectedGarments, setSelectedGarments] = useState<any[]>([]);

  useEffect(() => {
    fetchInventory();
  }, []);

  async function fetchInventory() {
    const { data } = await supabase.from("garments").select("*").order("created_at", { ascending: false });
    if (data) setInventory(data);
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setLoading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (data.success) {
        setInventory((prev) => [data.garment, ...prev]);
        alert(`Guardado: ${data.garment.subcategory} (${data.garment.color_primary})`);
      }
    } catch (err) {
      alert("Error al procesar prenda.");
    } finally {
      setLoading(false);
    }
  }

  async function handleAskStylist(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;

    setLoading(true);
    setChatResponse(null);
    setSelectedGarments([]);

    try {
      const res = await fetch("/api/recommend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
      });
      const data = await res.json();

      // Extraer bloque JSON de IDs si existe
      const jsonMatch = data.text.match(/```json\n([\s\S]*?)\n```/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[1]);
        const matched = data.garments.filter((g: any) => parsed.selected_ids.includes(g.id));
        setSelectedGarments(matched);
      }

      setChatResponse(data.text.replace(/```json[\s\S]*?```/, ""));
    } catch (err) {
      alert("Error al consultar al asistente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="max-w-md mx-auto min-h-screen bg-neutral-950 text-neutral-100 flex flex-col pb-24 border-x border-neutral-800">
      <header className="p-4 border-b border-neutral-800 flex justify-between items-center">
        <h1 className="font-bold text-lg tracking-tight">Wardrobe AI</h1>
        <span className="text-xs bg-neutral-800 px-2 py-1 rounded-full text-neutral-400">
          {inventory.length} prendas
        </span>
      </header>

      <div className="flex-1 p-4 overflow-y-auto">
        {tab === "upload" ? (
          <div className="flex flex-col gap-4">
            <label className="border-2 border-dashed border-neutral-700 hover:border-neutral-500 rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition">
              {loading ? (
                <Loader2 className="w-8 h-8 animate-spin text-neutral-400" />
              ) : (
                <>
                  <Camera className="w-8 h-8 text-neutral-400 mb-2" />
                  <span className="text-sm font-medium">Sacar foto o subir prenda</span>
                  <span className="text-xs text-neutral-500">Gemini la etiqueta solo</span>
                </>
              )}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                disabled={loading}
                onChange={handleFileUpload}
              />
            </label>

            <div className="grid grid-cols-3 gap-2 mt-4">
              {inventory.map((item) => (
                <div key={item.id} className="relative rounded-lg overflow-hidden border border-neutral-800 bg-neutral-900 aspect-square">
                  <img src={item.image_url} alt={item.subcategory} className="object-cover w-full h-full" />
                  <div className="absolute bottom-0 inset-x-0 bg-black/60 p-1 text-[10px] truncate text-center">
                    {item.subcategory}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <form onSubmit={handleAskStylist} className="flex gap-2">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Ej: Cumpleaños formal, 18°C baja a 8°C"
                className="flex-1 bg-neutral-900 border border-neutral-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-neutral-600"
              />
              <button
                type="submit"
                disabled={loading}
                className="bg-neutral-100 text-neutral-900 px-3 py-2 rounded-lg font-medium text-sm flex items-center gap-1 disabled:opacity-50"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              </button>
            </form>

            {chatResponse && (
              <div className="bg-neutral-900 border border-neutral-800 p-4 rounded-xl text-sm leading-relaxed whitespace-pre-line">
                {chatResponse}
              </div>
            )}

            {selectedGarments.length > 0 && (
              <div>
                <h3 className="text-xs uppercase tracking-wider text-neutral-400 font-bold mb-2">Outfit Sugerido</h3>
                <div className="grid grid-cols-2 gap-2">
                  {selectedGarments.map((item) => (
                    <div key={item.id} className="rounded-lg overflow-hidden border border-neutral-800 bg-neutral-900">
                      <img src={item.image_url} alt={item.subcategory} className="object-cover w-full aspect-square" />
                      <div className="p-2">
                        <p className="text-xs font-semibold">{item.subcategory}</p>
                        <p className="text-[10px] text-neutral-400 capitalize">{item.color_primary}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <nav className="fixed bottom-0 max-w-md w-full border-t border-neutral-800 bg-neutral-950/90 backdrop-blur flex justify-around p-3">
        <button
          onClick={() => setTab("chat")}
          className={`flex flex-col items-center text-xs ${tab === "chat" ? "text-neutral-100 font-bold" : "text-neutral-500"}`}
        >
          <Sparkles className="w-5 h-5 mb-1" />
          Outfit
        </button>
        <button
          onClick={() => setTab("upload")}
          className={`flex flex-col items-center text-xs ${tab === "upload" ? "text-neutral-100 font-bold" : "text-neutral-500"}`}
        >
          <Shirt className="w-5 h-5 mb-1" />
          Armario
        </button>
      </nav>
    </main>
  );
}