"use client";

import { useState, useRef, useCallback } from "react";
import { IBM_Plex_Mono } from "next/font/google";

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

interface QualityPreset {
  label: string;
  q: number;
  desc: string;
}

const QUALITY_PRESETS: QualityPreset[] = [
  { label: "ECO", q: 60, desc: "Smallest file" },
  { label: "BAL", q: 80, desc: "Balanced" },
  { label: "PRO", q: 95, desc: "High quality" },
];

function formatSize(bytes: number | null | undefined): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
}

function formatExt(type: string): string {
  return (type || "").replace("image/", "").toUpperCase();
}

type StatusType = "idle" | "processing" | "done" | "error";

const STATUS: Record<string, StatusType> = {
  IDLE: "idle",
  PROCESSING: "processing",
  DONE: "done",
  ERROR: "error"
};

interface ConvertedData {
  url: string;
  blob: Blob;
  name: string;
  size: number;
}

interface ImageItem {
  id: string;
  file: File;
  name: string;
  size: number;
  type: string;
  src: string;
  quality: number;
  selected: boolean;
  status: StatusType;
  converted: ConvertedData | null;
  error: string | null;
}

export default function BulkWebPConverter() {
  const [images, setImages] = useState<ImageItem[]>([]);
  const [globalQuality, setGlobalQuality] = useState<number>(80);
  const [dragOver, setDragOver] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<string>("converted");
  const [converting, setConverting] = useState(false);
  const [selectAll, setSelectAll] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const addFiles = useCallback((files: FileList | File[]) => {
    const valid = Array.from(files).filter(f =>
      ["image/png", "image/jpeg", "image/jpg", "image/webp"].includes(f.type)
    );
    valid.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        setImages(prev => {
          const already = prev.find(img => img.name === file.name && img.size === file.size);
          if (already) return prev;
          return [...prev, {
            id: `${Date.now()}-${Math.random()}`,
            file,
            name: file.name,
            size: file.size,
            type: file.type,
            src: e.target?.result as string,
            quality: 80,
            selected: true,
            status: STATUS.IDLE,
            converted: null,
            error: null,
          }];
        });
      };
      reader.readAsDataURL(file);
    });
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files) {
      addFiles(e.dataTransfer.files);
    }
  }, [addFiles]);

  const removeImage = (id: string) => {
    setImages(prev => prev.filter(img => img.id !== id));
    if (previewId === id) setPreviewId(null);
  };

  const updateQuality = (id: string, q: number) => {
    setImages(prev => prev.map(img =>
      img.id === id ? { ...img, quality: q, status: STATUS.IDLE, converted: null } : img
    ));
  };

  const toggleSelect = (id: string) => {
    setImages(prev => prev.map(img =>
      img.id === id ? { ...img, selected: !img.selected } : img
    ));
  };

  const applyGlobalQuality = () => {
    setImages(prev => prev.map(img =>
      img.selected ? { ...img, quality: globalQuality, status: STATUS.IDLE, converted: null } : img
    ));
  };

  const handleSelectAll = () => {
    const next = !selectAll;
    setSelectAll(next);
    setImages(prev => prev.map(img => ({ ...img, selected: next })));
  };

  const convertSingle = (img: ImageItem): Promise<ImageItem> => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return resolve({ ...img, status: STATUS.ERROR, error: "Canvas unavailable" });
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) return resolve({ ...img, status: STATUS.ERROR, error: "Context unavailable" });
      ctx.drawImage(image, 0, 0);
      canvas.toBlob((blob) => {
        if (!blob) return resolve({ ...img, status: STATUS.ERROR, error: "Conversion failed" });
        const url = URL.createObjectURL(blob);
        const baseName = img.name.replace(/\.[^/.]+$/, "");
        resolve({
          ...img,
          status: STATUS.DONE,
          converted: { url, blob, name: `${baseName}.webp`, size: blob.size },
        });
      }, "image/webp", img.quality / 100);
    };
    image.onerror = () => resolve({ ...img, status: STATUS.ERROR, error: "Load failed" });
    image.src = img.src;
  });

  const convertSelected = async () => {
    const targets = images.filter(img => img.selected);
    if (!targets.length) return;
    setConverting(true);
    setImages(prev => prev.map(img =>
      img.selected ? { ...img, status: STATUS.PROCESSING } : img
    ));
    for (const img of targets) {
      const result = await convertSingle(img);
      setImages(prev => prev.map(i => i.id === img.id ? result : i));
    }
    setConverting(false);
  };

  const downloadAll = () => {
    images.filter(img => img.status === STATUS.DONE && img.converted).forEach((img, i) => {
      setTimeout(() => {
        const conv = img.converted;
        if (!conv) return;
        const a = document.createElement("a");
        a.href = conv.url;
        a.download = conv.name;
        a.click();
      }, i * 300);
    });
  };

  const downloadSingle = (img: ImageItem) => {
    if (!img.converted) return;
    const a = document.createElement("a");
    a.href = img.converted.url;
    a.download = img.converted.name;
    a.click();
  };

  const clearAll = () => {
    setImages([]);
    setPreviewId(null);
  };

  const previewImage = images.find(img => img.id === previewId);
  const doneCount = images.filter(i => i.status === STATUS.DONE).length;
  const selectedCount = images.filter(i => i.selected).length;
  const totalSaved = images
    .filter(i => i.status === STATUS.DONE && i.converted)
    .reduce((acc, i) => acc + (i.size - (i.converted?.size || 0)), 0);

  return (
    <div style={{
      minHeight: "100vh",
      background: "#080808",
      color: "#ddd",
      fontFamily: ibmPlexMono.style.fontFamily,
      display: "flex",
      flexDirection: "column",
    }}>
      <canvas ref={canvasRef} style={{ display: "none" }} />

      {/* Top Bar */}
      <div style={{
        borderBottom: "1px solid #1c1c1c",
        padding: "0 28px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        height: "56px",
        background: "#0a0a0a",
        flexShrink: 0,
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: "28px", height: "28px", background: "#aaff00",
            borderRadius: "4px", display: "flex", alignItems: "center",
            justifyContent: "center", fontSize: "14px", fontWeight: "900", color: "#000"
          }}>W</div>
          <span style={{ fontWeight: "700", fontSize: "13px", letterSpacing: "2px", color: "#eee" }}>WEBP FORGE</span>
          <span style={{
            fontSize: "9px", letterSpacing: "2px", color: "#444",
            border: "1px solid #222", padding: "2px 8px", borderRadius: "2px"
          }}>BULK</span>
        </div>
        <div style={{ display: "flex", gap: "20px", fontSize: "11px", color: "#444" }}>
          {images.length > 0 && <>
            <span><b style={{ color: "#aaff00" }}>{images.length}</b> FILES</span>
            <span><b style={{ color: "#aaff00" }}>{doneCount}</b> CONVERTED</span>
            {totalSaved > 0 && <span><b style={{ color: "#aaff00" }}>↓{formatSize(totalSaved)}</b> SAVED</span>}
          </>}
        </div>
      </div>

      <div style={{ display: "flex", flex: 1, overflow: "hidden", minHeight: 0 }}>

        {/* Left Panel */}
        <div style={{
          width: "340px",
          flexShrink: 0,
          borderRight: "1px solid #1c1c1c",
          display: "flex",
          flexDirection: "column",
          background: "#0a0a0a",
          overflow: "hidden",
        }}>
          {/* Drop Zone */}
          <div
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            style={{
              margin: "16px",
              border: `2px dashed ${dragOver ? "#aaff00" : "#1e1e1e"}`,
              borderRadius: "6px",
              padding: "24px 16px",
              textAlign: "center",
              cursor: "pointer",
              background: dragOver ? "rgba(170,255,0,0.03)" : "#0d0d0d",
              transition: "all 0.2s",
              flexShrink: 0,
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,.webp"
              multiple
              style={{ display: "none" }}
              onChange={e => e.target.files && addFiles(e.target.files)}
            />
            <div style={{ fontSize: "24px", marginBottom: "8px", opacity: 0.4 }}>⊕</div>
            <div style={{ fontSize: "11px", color: "#555", letterSpacing: "1.5px" }}>DROP IMAGES / CLICK TO ADD</div>
            <div style={{ fontSize: "10px", color: "#333", marginTop: "4px" }}>PNG · JPG · JPEG · WEBP</div>
          </div>

          {/* Global Controls */}
          {images.length > 0 && (
            <div style={{
              margin: "0 16px 12px",
              padding: "14px",
              background: "#0f0f0f",
              border: "1px solid #1a1a1a",
              borderRadius: "6px",
              flexShrink: 0,
            }}>
              <div style={{ fontSize: "9px", letterSpacing: "3px", color: "#444", marginBottom: "12px" }}>
                GLOBAL SETTINGS — {selectedCount} SELECTED
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", marginBottom: "10px" }}>
                <input
                  type="range" min="50" max="100" value={globalQuality}
                  onChange={e => setGlobalQuality(Number(e.target.value))}
                  style={{
                    flex: 1, appearance: "none", height: "2px",
                    background: `linear-gradient(to right, #aaff00 ${(globalQuality - 50) / 50 * 100}%, #222 ${(globalQuality - 50) / 50 * 100}%)`,
                    outline: "none", cursor: "pointer",
                  }}
                />
                <span style={{ fontSize: "16px", fontWeight: "900", color: "#aaff00", minWidth: "36px", textAlign: "right" }}>
                  {globalQuality}%
                </span>
              </div>
              <div style={{ display: "flex", gap: "6px", marginBottom: "10px" }}>
                {QUALITY_PRESETS.map(({ label, q }) => (
                  <button key={q} onClick={() => setGlobalQuality(q)} style={{
                    flex: 1, padding: "5px", fontSize: "9px", letterSpacing: "1px",
                    border: `1px solid ${globalQuality === q ? "#aaff00" : "#222"}`,
                    background: globalQuality === q ? "rgba(170,255,0,0.08)" : "transparent",
                    color: globalQuality === q ? "#aaff00" : "#444",
                    cursor: "pointer", borderRadius: "3px", fontFamily: "inherit",
                  }}>{label}</button>
                ))}
              </div>
              <button
                onClick={applyGlobalQuality}
                className="btn-hover"
                style={{
                  width: "100%", padding: "9px", fontSize: "10px", letterSpacing: "2px",
                  background: "#aaff00", color: "#000", border: "none",
                  borderRadius: "4px", cursor: "pointer", fontWeight: "700", fontFamily: "inherit",
                  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                }}
              >APPLY TO SELECTED</button>
            </div>
          )}

          {/* Select All + Clear */}
          {images.length > 0 && (
            <div style={{
              display: "flex", gap: "8px", margin: "0 16px 10px",
              flexShrink: 0,
            }}>
              <button onClick={handleSelectAll} style={{
                flex: 1, padding: "7px", fontSize: "9px", letterSpacing: "1.5px",
                border: "1px solid #222", background: "transparent",
                color: "#555", cursor: "pointer", borderRadius: "3px", fontFamily: "inherit",
              }}>{selectAll ? "DESELECT ALL" : "SELECT ALL"}</button>
              <button onClick={clearAll} style={{
                padding: "7px 12px", fontSize: "9px", letterSpacing: "1px",
                border: "1px solid #2a1515", background: "transparent",
                color: "#552222", cursor: "pointer", borderRadius: "3px", fontFamily: "inherit",
              }}>CLEAR</button>
            </div>
          )}

          {/* File List */}
          <div style={{ flex: 1, overflowY: "auto", padding: "0 16px 16px" }}>
            {images.length === 0 && (
              <div style={{ textAlign: "center", color: "#2a2a2a", fontSize: "11px", marginTop: "40px", letterSpacing: "1px" }}>
                NO FILES LOADED
              </div>
            )}
            {images.map(img => (
              <div
                key={img.id}
                onClick={() => { setPreviewId(img.id); setPreviewTab(img.converted ? "converted" : "original"); }}
                className="card-hover"
                style={{
                  display: "flex", alignItems: "center", gap: "10px",
                  padding: "12px", marginBottom: "8px",
                  background: previewId === img.id ? "#141414" : "#0d0d0d",
                  border: `1px solid ${previewId === img.id ? "#aaff00" : "#181818"}`,
                  borderRadius: "6px", cursor: "pointer",
                  transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                }}
              >
                {/* Checkbox */}
                <div
                  onClick={e => { e.stopPropagation(); toggleSelect(img.id); }}
                  style={{
                    width: "14px", height: "14px", border: `2px solid ${img.selected ? "#aaff00" : "#333"}`,
                    background: img.selected ? "#aaff00" : "transparent",
                    borderRadius: "2px", flexShrink: 0, display: "flex",
                    alignItems: "center", justifyContent: "center", cursor: "pointer",
                  }}
                >
                  {img.selected && <span style={{ fontSize: "9px", color: "#000", fontWeight: "900" }}>✓</span>}
                </div>

                {/* Thumb */}
                <div style={{
                  width: "36px", height: "36px", borderRadius: "3px",
                  overflow: "hidden", border: "1px solid #222", flexShrink: 0,
                  position: "relative",
                }}>
                  <img src={img.src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                  {img.status === STATUS.PROCESSING && (
                    <div style={{
                      position: "absolute", inset: 0, background: "rgba(0,0,0,0.7)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: "10px", color: "#aaff00",
                    }}>⟳</div>
                  )}
                  {img.status === STATUS.DONE && (
                    <div style={{
                      position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      fontSize: "12px",
                    }}>✓</div>
                  )}
                </div>

                {/* Info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{
                    fontSize: "10px", color: "#ccc", fontWeight: "600",
                    overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                  }}>{img.name}</div>
                  <div style={{ fontSize: "9px", color: "#444", marginTop: "2px", display: "flex", gap: "6px" }}>
                    <span>{formatSize(img.size)}</span>
                    <span style={{ color: "#333" }}>·</span>
                    <span>{formatExt(img.type)}</span>
                    {img.converted && (
                      <span style={{ color: "#aaff00" }}>→ {formatSize(img.converted.size)}</span>
                    )}
                  </div>
                  {/* Per-image quality */}
                  <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "5px" }}>
                    <input
                      type="range" min="50" max="100" value={img.quality}
                      onClick={e => e.stopPropagation()}
                      onChange={e => { e.stopPropagation(); updateQuality(img.id, Number(e.target.value)); }}
                      style={{
                        flex: 1, appearance: "none", height: "2px",
                        background: `linear-gradient(to right, #aaff00 ${(img.quality - 50) / 50 * 100}%, #222 ${(img.quality - 50) / 50 * 100}%)`,
                        outline: "none", cursor: "pointer",
                      }}
                    />
                    <span style={{ fontSize: "9px", color: "#aaff00", minWidth: "26px", textAlign: "right" }}>{img.quality}%</span>
                  </div>
                </div>

                {/* Actions */}
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", flexShrink: 0 }}>
                  {img.converted && (
                    <button onClick={e => { e.stopPropagation(); downloadSingle(img); }} style={{
                      padding: "3px 6px", fontSize: "9px", background: "#aaff00",
                      color: "#000", border: "none", borderRadius: "2px",
                      cursor: "pointer", fontFamily: "inherit", fontWeight: "700",
                    }}>↓</button>
                  )}
                  <button onClick={e => { e.stopPropagation(); removeImage(img.id); }} style={{
                    padding: "3px 6px", fontSize: "9px", background: "transparent",
                    color: "#443", border: "1px solid #221",
                    borderRadius: "2px", cursor: "pointer", fontFamily: "inherit",
                  }}>✕</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Panel */}
        <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

          {/* Action Bar */}
          {images.length > 0 && (
            <div style={{
              padding: "12px 24px",
              borderBottom: "1px solid #1c1c1c",
              display: "flex", gap: "10px", alignItems: "center",
              background: "#0a0a0a", flexShrink: 0,
            }}>
              <button
                onClick={convertSelected}
                disabled={converting || selectedCount === 0}
                className={selectedCount > 0 && !converting ? "btn-hover" : ""}
                style={{
                  padding: "12px 32px", fontSize: "11px", fontWeight: "700",
                  letterSpacing: "2px", background: selectedCount > 0 && !converting ? "#aaff00" : "#151515",
                  color: selectedCount > 0 && !converting ? "#000" : "#333",
                  border: "none", borderRadius: "6px",
                  cursor: selectedCount > 0 && !converting ? "pointer" : "not-allowed",
                  fontFamily: "inherit", transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                }}
              >
                {converting ? "CONVERTING..." : `CONVERT ${selectedCount > 0 ? selectedCount : ""} SELECTED`}
              </button>

              {doneCount > 0 && (
                <button
                  onClick={downloadAll}
                  className="btn-hover"
                  style={{
                    padding: "12px 24px", fontSize: "11px", fontWeight: "700",
                    letterSpacing: "2px", background: "transparent",
                    color: "#aaff00", border: "2px solid #aaff00",
                    borderRadius: "6px", cursor: "pointer", fontFamily: "inherit",
                    transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                  }}>↓ DOWNLOAD ALL ({doneCount})</button>
              )}

              <div style={{ marginLeft: "auto", display: "flex", gap: "16px", fontSize: "10px", color: "#333" }}>
                <span>{images.length} total</span>
                <span style={{ color: "#aaff00" }}>{doneCount} done</span>
                <span>{images.filter(i => i.status === STATUS.IDLE).length} pending</span>
              </div>
            </div>
          )}

          {/* Preview Area */}
          <div style={{ flex: 1, overflow: "auto", padding: "24px", display: "flex", flexDirection: "column" }}>
            {!previewImage ? (
              <div style={{
                flex: 1, display: "flex", flexDirection: "column",
                alignItems: "center", justifyContent: "center",
                color: "#222", textAlign: "center",
              }}>
                {images.length === 0 ? (
                  <>
                    <div style={{ fontSize: "64px", marginBottom: "16px", opacity: 0.15 }}>⬡</div>
                    <div style={{ fontSize: "13px", letterSpacing: "3px" }}>DROP IMAGES TO BEGIN</div>
                    <div style={{ fontSize: "10px", marginTop: "8px", color: "#1a1a1a" }}>
                      BULK CONVERT TO WEBP · INDIVIDUAL QUALITY CONTROL
                    </div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: "40px", marginBottom: "12px", opacity: 0.15 }}>◱</div>
                    <div style={{ fontSize: "11px", letterSpacing: "2px" }}>SELECT A FILE TO PREVIEW</div>
                  </>
                )}
              </div>
            ) : (
              <div style={{ maxWidth: "860px", width: "100%", margin: "0 auto" }}>
                {/* Preview Header */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                  <div>
                    <div style={{ fontSize: "13px", color: "#ccc", fontWeight: "700" }}>{previewImage.name}</div>
                    <div style={{ fontSize: "10px", color: "#444", marginTop: "3px" }}>
                      {formatExt(previewImage.type)} · {formatSize(previewImage.size)}
                      {previewImage.converted && (
                        <span style={{ color: "#aaff00" }}>
                          {" "} → WEBP · {formatSize(previewImage.converted.size)}
                          {" "}
                          ({Math.round((1 - previewImage.converted.size / previewImage.size) * 100) > 0
                            ? `↓${Math.round((1 - previewImage.converted.size / previewImage.size) * 100)}% smaller`
                            : `↑${Math.abs(Math.round((1 - previewImage.converted.size / previewImage.size) * 100))}% larger`})
                        </span>
                      )}
                    </div>
                  </div>
                  {previewImage.converted && (
                    <button
                      onClick={() => downloadSingle(previewImage)}
                      className="btn-hover"
                      style={{
                        padding: "10px 24px", fontSize: "10px", fontWeight: "700",
                        letterSpacing: "2px", background: "#aaff00", color: "#000",
                        border: "none", borderRadius: "6px", cursor: "pointer", fontFamily: "inherit",
                        transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
                      }}>↓ DOWNLOAD</button>
                  )}
                </div>

                {/* Tab toggle */}
                <div style={{ display: "flex", marginBottom: "12px", borderBottom: "1px solid #1a1a1a" }}>
                  {[
                    { key: "original", label: "ORIGINAL" },
                    { key: "converted", label: "CONVERTED", disabled: !previewImage.converted },
                    { key: "compare", label: "SIDE BY SIDE", disabled: !previewImage.converted },
                  ].map(({ key, label, disabled }) => (
                    <button key={key} onClick={() => !disabled && setPreviewTab(key)} style={{
                      padding: "8px 16px", fontSize: "10px", letterSpacing: "2px",
                      background: "transparent",
                      color: previewTab === key ? "#aaff00" : disabled ? "#222" : "#444",
                      border: "none",
                      borderBottom: previewTab === key ? "2px solid #aaff00" : "2px solid transparent",
                      cursor: disabled ? "not-allowed" : "pointer",
                      fontFamily: "inherit", marginBottom: "-1px",
                    }}>{label}</button>
                  ))}
                </div>

                {/* Image display */}
                <div style={{
                  background: "#0a0a0a", borderRadius: "6px",
                  border: "1px solid #1a1a1a", overflow: "hidden", padding: "16px",
                }}>
                  {previewTab === "compare" && previewImage.converted ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                      <div>
                        <div style={{ fontSize: "9px", color: "#444", letterSpacing: "2px", marginBottom: "8px", textAlign: "center" }}>
                          ORIGINAL · {formatSize(previewImage.size)}
                        </div>
                        <img src={previewImage.src} alt="original"
                          style={{ width: "100%", maxHeight: "500px", objectFit: "contain", borderRadius: "3px" }} />
                      </div>
                      <div>
                        <div style={{ fontSize: "9px", color: "#aaff00", letterSpacing: "2px", marginBottom: "8px", textAlign: "center" }}>
                          WEBP · {formatSize(previewImage.converted.size)}
                        </div>
                        <img src={previewImage.converted.url} alt="converted"
                          style={{ width: "100%", maxHeight: "500px", objectFit: "contain", borderRadius: "3px" }} />
                      </div>
                    </div>
                  ) : (
                    <img
                      src={previewTab === "converted" && previewImage.converted ? previewImage.converted.url : previewImage.src}
                      alt="preview"
                      style={{ width: "100%", maxHeight: "560px", objectFit: "contain", borderRadius: "3px", display: "block" }}
                    />
                  )}
                </div>

                {/* Per-image quality control */}
                <div style={{
                  marginTop: "16px", padding: "16px 20px",
                  background: "#0d0d0d", border: "1px solid #1a1a1a", borderRadius: "6px",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                    <span style={{ fontSize: "10px", letterSpacing: "2px", color: "#555" }}>QUALITY FOR THIS IMAGE</span>
                    <span style={{ fontSize: "20px", fontWeight: "900", color: "#aaff00" }}>{previewImage.quality}%</span>
                  </div>
                  <input
                    type="range" min="50" max="100" value={previewImage.quality}
                    onChange={e => updateQuality(previewImage.id, Number(e.target.value))}
                    style={{
                      width: "100%", appearance: "none", height: "3px",
                      background: `linear-gradient(to right, #aaff00 ${(previewImage.quality - 50) / 50 * 100}%, #222 ${(previewImage.quality - 50) / 50 * 100}%)`,
                      outline: "none", cursor: "pointer", marginBottom: "12px",
                    }}
                  />
                  <div style={{ display: "flex", gap: "8px" }}>
                    {QUALITY_PRESETS.map(({ label, q, desc }) => (
                      <button key={q} onClick={() => updateQuality(previewImage.id, q)} style={{
                        flex: 1, padding: "7px", fontSize: "9px", letterSpacing: "1.5px",
                        border: `1px solid ${previewImage.quality === q ? "#aaff00" : "#222"}`,
                        background: previewImage.quality === q ? "rgba(170,255,0,0.08)" : "transparent",
                        color: previewImage.quality === q ? "#aaff00" : "#444",
                        cursor: "pointer", borderRadius: "3px", fontFamily: "inherit",
                      }}>
                        <div>{label}</div>
                        <div style={{ fontSize: "8px", marginTop: "2px", opacity: 0.6 }}>{desc}</div>
                      </button>
                    ))}
                    <button
                      onClick={async () => {
                        setImages(prev => prev.map(i => i.id === previewImage.id ? { ...i, status: STATUS.PROCESSING } : i));
                        const result = await convertSingle({ ...previewImage });
                        setImages(prev => prev.map(i => i.id === previewImage.id ? result : i));
                        setPreviewTab("converted");
                      }}
                      style={{
                        flex: 1, padding: "7px", fontSize: "9px", letterSpacing: "1px",
                        background: "#aaff00", color: "#000", border: "none",
                        borderRadius: "3px", cursor: "pointer", fontWeight: "700", fontFamily: "inherit",
                      }}>RECONVERT</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <style>{`
        input[type=range]::-webkit-slider-thumb {
          appearance: none; width: 14px; height: 14px;
          background: #aaff00; border-radius: 50%; cursor: pointer;
          box-shadow: 0 0 6px rgba(170,255,0,0.5);
          transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }
        input[type=range]::-webkit-slider-thumb:hover {
          transform: scale(1.35);
        }
        input[type=range]::-moz-range-thumb {
          width: 14px; height: 14px; background: #aaff00;
          border-radius: 50%; cursor: pointer; border: none;
          transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }
        input[type=range]::-moz-range-thumb:hover {
          transform: scale(1.35);
        }
        .btn-hover:hover {
          background: #bbff33 !important;
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(170,255,0,0.2);
        }
        .btn-hover:active {
          transform: translateY(0);
        }
        .card-hover:hover {
          border-color: #aaff00 !important;
          background: #121212 !important;
        }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: #080808; }
        ::-webkit-scrollbar-thumb { background: #222; border-radius: 2px; }
        ::-webkit-scrollbar-thumb:hover { background: #333; }
      `}</style>
    </div>
  );
}