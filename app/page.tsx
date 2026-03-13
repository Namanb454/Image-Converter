"use client";

import { useState, useRef, useCallback } from "react";
import { IBM_Plex_Mono } from "next/font/google";
import { 
  Upload, 
  Settings2, 
  Trash2, 
  Download, 
  Check, 
  X, 
  Image as ImageIcon,
  Zap,
  Layers,
  FileDown
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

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
  { label: "ECO", q: 60, desc: "Smallest" },
  { label: "BAL", q: 80, desc: "Balanced" },
  { label: "PRO", q: 95, desc: "Pro" },
];

function formatSize(bytes: number | null | undefined): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)}MB`;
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

  const handleSelectAll = (checked: boolean) => {
    setSelectAll(checked);
    setImages(prev => prev.map(img => ({ ...img, selected: checked })));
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
  const processingCount = images.filter(i => i.status === STATUS.PROCESSING).length;
  const totalSavedSize = images
    .filter(i => i.status === STATUS.DONE && i.converted)
    .reduce((acc, i) => acc + (i.size - (i.converted?.size || 0)), 0);

  const conversionProgress = images.length > 0 ? (doneCount / images.length) * 100 : 0;

  return (
    <div className={cn("min-h-screen bg-background text-foreground flex flex-col selection:bg-primary/30", ibmPlexMono.className)}>
      <canvas ref={canvasRef} className="hidden" />

      {/* Header */}
      <header className="h-14 border-b flex items-center justify-between px-6 bg-background/50 backdrop-blur-md sticky top-0 z-50 shrink-0">
        <div className="flex items-center gap-4">
          <div className="w-8 h-8 bg-gradient-to-br from-primary to-accent rounded-lg flex items-center justify-center font-black text-primary-foreground italic shadow-lg shadow-primary/20">WF</div>
          <div>
            <h1 className="text-xs font-bold tracking-[0.2em] uppercase bg-clip-text text-transparent bg-gradient-to-r from-foreground to-foreground/60">WebP Forge</h1>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="w-1 h-1 rounded-full bg-green-500 animate-pulse" />
              <p className="text-[9px] text-muted-foreground tracking-tighter uppercase font-semibold">Engine active • v1.4.2</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-8">
          {images.length > 0 && (
            <div className="flex items-center gap-6 text-[10px] font-bold tracking-widest uppercase">
              <div className="flex flex-col items-end gap-1">
                <span className="text-muted-foreground/50 text-[8px]">Assets</span>
                <span className="text-foreground">{images.length}</span>
              </div>
              <Separator orientation="vertical" className="h-5 bg-border/50" />
              <div className="flex flex-col items-end gap-1">
                <span className="text-muted-foreground/50 text-[8px]">Saved</span>
                <span className="text-primary">{formatSize(totalSavedSize)}</span>
              </div>
            </div>
          )}
          <div className="flex items-center gap-3">
             <Button 
              variant="ghost" 
              size="sm" 
              className="h-8 text-[10px] uppercase font-bold tracking-widest hover:bg-destructive/10 hover:text-destructive text-muted-foreground"
              onClick={clearAll} 
              disabled={images.length === 0}
            >
              <Trash2 className="w-3.5 h-3.5 mr-2" />
              Reset
            </Button>
            <Separator orientation="vertical" className="h-4 bg-border/50" />
            <div className="flex items-center gap-2 px-3 py-1 bg-accent/10 border border-accent/20 rounded-full">
               <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
               <span className="text-[10px] font-bold text-accent uppercase tracking-tighter">Pro Workspace</span>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 flex overflow-hidden">
        {/* Left Sidebar: Controls */}
        <aside className="w-80 border-r bg-muted/30 flex flex-col shrink-0">
          <ScrollArea className="flex-1">
            <div className="p-6 space-y-8">
              {/* Dropzone */}
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={cn(
                  "relative group border border-dashed rounded-xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-all duration-500 overflow-hidden",
                  dragOver 
                    ? "border-primary bg-primary/10 scale-[0.98] ring-4 ring-primary/10 shadow-2xl shadow-primary/20" 
                    : "border-border hover:border-primary/40 hover:bg-accent/5 hover:shadow-xl hover:shadow-background/50"
                )}
              >
                <div className="absolute inset-0 bg-gradient-to-b from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp"
                  multiple
                  className="hidden"
                  onChange={e => e.target.files && addFiles(e.target.files)}
                />
                <div className="w-12 h-12 rounded-2xl bg-background border shadow-inner flex items-center justify-center mb-4 group-hover:scale-110 transition-transform duration-500 relative z-10">
                  <Upload className="w-6 h-6 text-primary group-hover:animate-bounce" />
                </div>
                <div className="space-y-1 relative z-10">
                  <h3 className="text-[11px] font-black uppercase tracking-[0.2em]">Drop Files</h3>
                  <p className="text-[10px] text-muted-foreground/60 leading-relaxed font-bold italic">Source Asset Upload</p>
                </div>
              </div>

              {/* Global Configuration */}
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-[10px] uppercase font-black tracking-[0.2em] text-muted-foreground/50 border-l-2 border-primary pl-3">
                  System Config
                </div>
                <Card className="glass border-none shadow-2xl">
                  <CardContent className="p-5 space-y-5">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-muted-foreground uppercase italic tracking-widest">Global Purity</span>
                        <span className="text-xs font-black text-primary font-mono bg-primary/10 px-2 py-0.5 rounded">{globalQuality}%</span>
                      </div>
                      <Slider 
                        value={[globalQuality]} 
                        min={1} 
                        max={100} 
                        step={1}
                        onValueChange={(val) => setGlobalQuality(Array.isArray(val) ? val[0] : val)}
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {QUALITY_PRESETS.map(({ label, q }) => (
                        <Button 
                          key={q} 
                          variant={globalQuality === q ? "default" : "secondary"} 
                          size="sm" 
                          className={cn(
                            "h-7 text-[9px] font-black uppercase tracking-widest transition-all duration-300",
                            globalQuality === q ? "shadow-lg shadow-primary/20" : "opacity-60 hover:opacity-100"
                          )}
                          onClick={() => setGlobalQuality(q)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                    <Button 
                      className="w-full text-[10px] uppercase font-black tracking-widest h-10 group relative overflow-hidden" 
                      onClick={applyGlobalQuality} 
                      disabled={selectedCount === 0}
                    >
                      <div className="absolute inset-x-0 bottom-0 h-0.5 bg-white/20 scale-x-0 group-hover:scale-x-100 transition-transform duration-500" />
                      <Zap className="w-3.5 h-3.5 mr-2 group-hover:text-amber-400 transition-colors" />
                      Deploy Global Config
                    </Button>
                  </CardContent>
                </Card>
              </div>

              {/* Selection Control */}
              <div className="flex items-center justify-between bg-accent/30 p-3 rounded-md border">
                <div className="flex items-center gap-2.5">
                  <Checkbox 
                    id="selectAll" 
                    checked={selectAll} 
                    onCheckedChange={(checked) => handleSelectAll(!!checked)}
                  />
                  <label htmlFor="selectAll" className="text-[10px] font-bold uppercase tracking-wider cursor-pointer">
                    Sync Selection
                  </label>
                </div>
                <span className="text-[10px] font-bold text-muted-foreground italic px-2 py-0.5 bg-background rounded">
                  {selectedCount} / {images.length}
                </span>
              </div>
            </div>
          </ScrollArea>
          
          <div className="p-5 border-t bg-accent/10 space-y-3">
             <Button 
              className="w-full h-12 uppercase font-black tracking-[0.2em] text-xs shadow-lg shadow-primary/20" 
              onClick={convertSelected}
              disabled={converting || selectedCount === 0}
            >
              {converting ? (
                <>
                  <Progress value={conversionProgress} className="h-1 absolute bottom-0 left-0 rounded-none bg-primary/20" />
                  Processing...
                </>
              ) : (
                <>Convert {selectedCount} Selected</>
              )}
            </Button>
            {doneCount > 0 && (
              <Button variant="outline" className="w-full h-11 uppercase font-bold tracking-widest text-[10px] border-primary/50 text-primary hover:bg-primary/5" onClick={downloadAll}>
                <FileDown className="w-4 h-4 mr-2" />
                Download Batch ( {doneCount} )
              </Button>
            )}
          </div>
        </aside>

        {/* Center: List Area */}
        <section className="flex-1 overflow-hidden bg-background/50 flex flex-col relative">
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]" />
          <ScrollArea className="flex-1 p-8">
            <div className="max-w-4xl mx-auto space-y-4">
              {images.length === 0 ? (
                <div className="flex flex-col items-center justify-center min-h-[500px] text-center card-hover glass rounded-3xl border-dashed border-2">
                  <div className="w-20 h-20 rounded-full bg-primary/5 flex items-center justify-center mb-6 animate-pulse">
                    <ImageIcon className="w-10 h-10 text-primary/40 stroke-[1.5]" />
                  </div>
                  <h2 className="text-sm font-black uppercase tracking-[0.3em] text-foreground/40">Studio Depleted</h2>
                  <p className="text-[10px] text-muted-foreground/30 mt-3 font-bold italic tracking-widest">Awaiting source asset ingestion...</p>
                </div>
              ) : (
                images.map(img => (
                  <div 
                    key={img.id}
                    onClick={() => { setPreviewId(img.id); setPreviewTab(img.converted ? "converted" : "original"); }}
                    className={cn(
                      "group flex items-center gap-6 p-4 rounded-2xl border transition-all duration-300 cursor-pointer relative overflow-hidden glass",
                      previewId === img.id ? "border-primary/50 shadow-2xl shadow-primary/10 ring-1 ring-primary/20 scale-[1.01]" : "border-border/50 hover:border-primary/30 hover:shadow-xl hover:shadow-background/50"
                    )}
                  >
                    {img.status === STATUS.PROCESSING && (
                      <div className="absolute bottom-0 left-0 w-full h-0.5 bg-primary animate-[shimmer_2s_infinite]" />
                    )}
                    
                    <div className="relative shrink-0 flex items-center gap-4">
                      <Checkbox 
                        checked={img.selected} 
                        onCheckedChange={() => toggleSelect(img.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-full border-primary/20"
                      />
                      <div className="w-16 h-16 rounded-xl overflow-hidden border bg-background shrink-0 relative flex items-center justify-center group-hover:scale-105 transition-transform duration-500 shadow-inner">
                        <img src={img.src} alt="" className="w-full h-full object-cover" />
                        {img.status === STATUS.DONE && (
                          <div className="absolute inset-0 bg-primary/20 backdrop-blur-[2px] flex items-center justify-center animate-in fade-in zoom-in duration-500">
                            <div className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-lg">
                              <Check className="w-5 h-5 stroke-[3]" />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex-1 min-w-0 space-y-2">
                      <div className="flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <h4 className="text-[12px] font-black uppercase truncate tracking-wide max-w-[200px]">{img.name}</h4>
                          <Badge variant={img.status === STATUS.DONE ? "default" : "secondary"} className={cn(
                             "h-4 text-[7px] uppercase font-black tracking-[0.1em] py-0 px-1.5 rounded-full border-none",
                             img.status === STATUS.DONE ? "bg-emerald-500 text-white" : "bg-muted text-muted-foreground/60"
                          )}>
                            {img.status}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-5 text-[9px] font-black italic uppercase tracking-widest text-muted-foreground/40">
                          <div className="flex flex-col items-end whitespace-nowrap">
                            <span className="text-[7px] opacity-50 not-italic">Weight</span>
                            <span>{formatSize(img.size)}</span>
                          </div>
                          {img.converted && (
                            <div className="flex flex-col items-end whitespace-nowrap text-primary">
                              <span className="text-[7px] opacity-50 not-italic">Optimized</span>
                              <span>{formatSize(img.converted.size)}</span>
                            </div>
                          )}
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-4">
                        <div className="flex-1 h-1.5 bg-muted rounded-full overflow-hidden relative border shadow-inner">
                           <div 
                             className={cn(
                               "absolute inset-y-0 left-0 bg-primary transition-all duration-1000",
                               img.status === STATUS.DONE ? "w-full" : "w-0"
                             )} 
                           />
                           {img.status === STATUS.PROCESSING && (
                              <div className="absolute inset-0 bg-primary/20 animate-pulse" />
                           )}
                        </div>
                        <span className="text-[10px] font-black text-primary/60 font-mono w-10 text-right shrink-0 tracking-tighter italic">
                          {img.status === STATUS.DONE ? "100%" : img.quality + "%"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 transform translate-x-4 opacity-0 group-hover:translate-x-0 group-hover:opacity-100 transition-all duration-500">
                      {img.converted && (
                        <Button size="icon" variant="secondary" className="h-9 w-9 rounded-xl text-primary hover:bg-primary/20" onClick={(e) => { e.stopPropagation(); downloadSingle(img); }}>
                          <Download className="w-4 h-4" />
                        </Button>
                      )}
                      <Button size="icon" variant="ghost" className="h-9 w-9 rounded-xl text-muted-foreground hover:text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); removeImage(img.id); }}>
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </ScrollArea>
        </section>

        {/* Right Sidebar: Preview Area */}
        <aside className="w-[450px] border-l bg-muted/30 flex flex-col shrink-0 relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-64 h-64 bg-primary/10 rounded-full blur-[120px]" />
          {!previewImage ? (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center relative z-10">
              <div className="w-20 h-20 rounded-3xl bg-accent/5 border flex items-center justify-center mb-8 rotate-3 shadow-2xl">
                <Layers className="w-10 h-10 text-accent/20 stroke-[1.5]" />
              </div>
              <h3 className="text-xs font-black uppercase tracking-[0.3em] italic text-muted-foreground/50">Spectral Analyser</h3>
              <p className="text-[10px] text-muted-foreground/30 mt-4 font-bold tracking-tighter leading-relaxed">
                SELECT A PROCESSED NODE <br/> TO ACTIVATE RADIANT INSPECTION
              </p>
            </div>
          ) : (
            <div className="flex-1 flex flex-col relative z-10">
              <header className="px-6 py-5 border-b bg-background/20 backdrop-blur-sm flex items-center justify-between shrink-0">
                <div className="min-w-0 space-y-1">
                  <h3 className="text-[12px] font-black uppercase truncate pr-4">{previewImage.name}</h3>
                  <div className="flex items-center gap-3">
                    <span className="text-[8px] font-black uppercase text-primary tracking-widest bg-primary/10 px-1.5 py-0.5 rounded">
                      {formatSize(previewImage.size)}
                    </span>
                    <Separator orientation="vertical" className="h-2 bg-muted-foreground/20" />
                    <span className="text-[8px] font-black uppercase text-muted-foreground tracking-widest">
                       {previewImage.type.split('/')[1]} Base
                    </span>
                  </div>
                </div>
                {previewImage.converted && (
                  <Button size="sm" className="h-9 text-[10px] font-black uppercase tracking-widest gap-2 shadow-lg shadow-primary/20" onClick={() => downloadSingle(previewImage)}>
                    <Download className="w-4 h-4" />
                    Export
                  </Button>
                )}
              </header>

              <div className="p-6 flex-1 flex flex-col min-h-0 bg-background/10">
                <Tabs value={previewTab} onValueChange={setPreviewTab} className="flex-1 flex flex-col min-h-0">
                  <TabsList className="w-full grid grid-cols-3 h-10 mb-6 bg-accent/10 border p-1 rounded-xl">
                    <TabsTrigger value="original" className="text-[9px] uppercase font-black tracking-widest rounded-lg data-[state=active]:bg-background data-[state=active]:text-primary">Source</TabsTrigger>
                    <TabsTrigger value="converted" disabled={!previewImage.converted} className="text-[9px] uppercase font-black tracking-widest rounded-lg data-[state=active]:bg-background data-[state=active]:text-primary">Refined</TabsTrigger>
                    <TabsTrigger value="compare" disabled={!previewImage.converted} className="text-[9px] uppercase font-black tracking-widest rounded-lg data-[state=active]:bg-background data-[state=active]:text-primary">Parallel</TabsTrigger>
                  </TabsList>

                  <div className="flex-1 bg-muted/20 rounded-2xl border-2 border-dashed border-muted flex items-center justify-center p-6 min-h-0 relative group/preview overflow-hidden shadow-inner">
                    <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.03)_0%,transparent_100%)] opacity-0 group-hover/preview:opacity-100 transition-opacity duration-1000" />
                    
                    <TabsContent value="original" className="mt-0 w-full h-full flex items-center justify-center animate-in fade-in slide-in-from-bottom-4 duration-500">
                      <img src={previewImage.src} alt="" className="max-w-full max-h-full object-contain rounded-lg shadow-2xl border" />
                    </TabsContent>
                    
                    <TabsContent value="converted" className="mt-0 w-full h-full flex items-center justify-center animate-in fade-in slide-in-from-bottom-4 duration-500">
                      {previewImage.converted && (
                        <img src={previewImage.converted.url} alt="" className="max-w-full max-h-full object-contain rounded-lg shadow-2xl border-primary/20 border-2" />
                      )}
                    </TabsContent>

                    <TabsContent value="compare" className="mt-0 w-full h-full animate-in fade-in zoom-in duration-500">
                      {previewImage.converted && (
                         <div className="grid grid-cols-2 gap-6 w-full h-full items-center">
                            <div className="relative space-y-3">
                              <span className="absolute -top-3 left-2 px-2 py-0.5 bg-background border text-[7px] font-black uppercase tracking-widest rounded-full z-10 shadow-sm">Source</span>
                              <div className="rounded-lg overflow-hidden border bg-background shadow-xl">
                                <img src={previewImage.src} alt="" className="w-full h-full object-contain" />
                              </div>
                            </div>
                            <div className="relative space-y-3">
                              <span className="absolute -top-3 left-2 px-2 py-0.5 bg-primary/20 border-primary/30 border text-[7px] font-black uppercase tracking-widest text-primary rounded-full z-10 shadow-sm backdrop-blur-sm">WebP</span>
                              <div className="rounded-lg overflow-hidden border-2 border-primary/30 bg-background shadow-2xl">
                                <img src={previewImage.converted.url} alt="" className="w-full h-full object-contain" />
                              </div>
                            </div>
                         </div>
                      )}
                    </TabsContent>
                  </div>
                </Tabs>

                <div className="mt-8 space-y-6 shrink-0">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between border-l-2 border-primary pl-4">
                      <div className="flex flex-col">
                        <span className="text-[9px] font-black uppercase tracking-[0.2em] text-muted-foreground/50 italic">Fine-Tune Quality</span>
                        <p className="text-[8px] text-muted-foreground/30 font-bold uppercase tracking-tighter">Adjust output purity for this block</p>
                      </div>
                      <span className="text-2xl font-black text-primary font-mono tracking-tighter">{previewImage.quality}%</span>
                    </div>
                    <Slider 
                      value={[previewImage.quality]} 
                      min={1} 
                      max={100} 
                      step={1}
                      onValueChange={(val) => updateQuality(previewImage.id, Array.isArray(val) ? val[0] : val)}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {QUALITY_PRESETS.map(({ label, q, desc }) => (
                      <Button 
                        key={q} 
                        variant={previewImage.quality === q ? "default" : "secondary"}
                        className={cn(
                          "flex flex-col h-auto py-3 gap-0.5 rounded-xl transition-all duration-300",
                          previewImage.quality === q ? "shadow-lg shadow-primary/20 ring-1 ring-primary/20" : "opacity-60 grayscale-[0.5] hover:opacity-100 hover:grayscale-0"
                        )}
                        onClick={() => updateQuality(previewImage.id, q)}
                      >
                        <span className="text-[10px] uppercase font-black tracking-widest">{label}</span>
                        <span className="text-[7px] opacity-40 font-black italic tracking-tighter">{desc}</span>
                      </Button>
                    ))}
                  </div>

                  <Button className="w-full py-7 uppercase font-black tracking-[0.3em] text-[11px] rounded-2xl shadow-xl shadow-primary/10 relative overflow-hidden group/btn" onClick={async () => {
                    const result = await convertSingle({ ...previewImage });
                    setImages(prev => prev.map(i => i.id === previewImage.id ? result : i));
                    setPreviewTab("converted");
                  }}>
                    <div className="absolute inset-0 bg-primary/10 translate-y-full group-hover/btn:translate-y-0 transition-transform duration-500" />
                    <Zap className="w-5 h-5 mr-3 group-hover:text-amber-400 transition-colors z-10" />
                    <span className="z-10">PROCESS ASSET NODE</span>
                  </Button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </main>

      <footer className="h-8 border-t bg-background/50 backdrop-blur-sm shrink-0 flex items-center justify-between px-6 text-[9px] font-black uppercase tracking-[0.2em] text-muted-foreground/40 italic">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-primary/20 border border-primary/40" />
            <span>Engine: WebP-Canvas-v1.4.2</span>
          </div>
          <Separator orientation="vertical" className="h-3 bg-border/50" />
          <span>Architecture: Isolated Node v1.0.4</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.5)]" />
            <span>Secure Tunnel Active</span>
          </div>
          <Separator orientation="vertical" className="h-3 bg-border/50" />
          <span>EST. Processing Latency: 4ms</span>
        </div>
      </footer>

      <style>{`
        @keyframes shimmer {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100%); }
        }
        input[type=range]::-webkit-slider-thumb {
          appearance: none; width: 14px; height: 14px;
          background: #38bdf8; border-radius: 50%; cursor: pointer;
          box-shadow: 0 0 10px rgba(56,189,248,0.5);
          transition: transform 0.2s cubic-bezier(0.175, 0.885, 0.32, 1.275);
        }
        input[type=range]::-webkit-slider-thumb:hover {
          transform: scale(1.35);
        }
        ::-webkit-scrollbar { width: 4px; height: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: rgba(56,189,248,0.1); border-radius: 10px; }
        ::-webkit-scrollbar-thumb:hover { background: rgba(56,189,248,0.2); }
      `}</style>
    </div>
  );
}