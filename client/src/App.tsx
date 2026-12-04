import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileUp,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useDropzone } from 'react-dropzone';
import { compressPdfFile, fetchStats } from './api/compressApi';
import { InspectorRail } from './components/InspectorRail';
import { SplitInspector } from './components/SplitInspector';
import {
  formatBytes,
  type CompressionPreset,
  type GlobalStats,
  type QueueItem,
} from './types/compression';

export function App() {
  const [preset, setPreset] = useState<CompressionPreset>('balanced');
  const [targetSizeKb, setTargetSizeKb] = useState<number>(200);
  const [grayscale, setGrayscale] = useState(false);
  const [stripMetadata, setStripMetadata] = useState(true);
  const [linearize, setLinearize] = useState(true);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [stats, setStats] = useState<GlobalStats | null>(null);

  const refreshStats = useCallback(async () => {
    try {
      const s = await fetchStats();
      setStats(s);
    } catch {
      // Ignore transient stats error
    }
  }, []);

  useEffect(() => {
    void refreshStats();
  }, [refreshStats]);

  const processItem = useCallback(
    async (localId: string, file: File) => {
      setQueue((prev) =>
        prev.map((q) =>
          q.localId === localId ? { ...q, status: 'uploading', progress: 0, error: undefined } : q
        )
      );

      try {
        const result = await compressPdfFile(
          file,
          { preset, targetSizeKb, grayscale, stripMetadata, linearize },
          (pct) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.localId === localId
                  ? { ...q, progress: pct, status: pct >= 100 ? 'compressing' : 'uploading' }
                  : q
              )
            );
          }
        );

        setQueue((prev) =>
          prev.map((q) =>
            q.localId === localId ? { ...q, status: 'done', progress: 100, result } : q
          )
        );
        void refreshStats();
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.localId === localId
              ? { ...q, status: 'error', error: (err as Error).message }
              : q
          )
        );
      }
    },
    [preset, targetSizeKb, grayscale, stripMetadata, linearize, refreshStats]
  );

  const handleFilesAdded = useCallback(
    (files: File[]) => {
      const newItems: QueueItem[] = files.map((file) => ({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        status: 'queued',
        progress: 0,
      }));

      setQueue((prev) => [...prev, ...newItems]);
      setSelectedId((prev) => prev ?? newItems[0]?.localId ?? null);

      void (async () => {
        for (const item of newItems) {
          await processItem(item.localId, item.file);
        }
      })();
    },
    [processItem]
  );

  const handleRecompressAll = useCallback(() => {
    if (queue.length === 0) return;
    void (async () => {
      for (const item of queue) {
        await processItem(item.localId, item.file);
      }
    })();
  }, [queue, processItem]);

  const removeItem = useCallback((id: string) => {
    setQueue((prev) => {
      const next = prev.filter((q) => q.localId !== id);
      setSelectedId((curr) => (curr === id ? next[0]?.localId ?? null : curr));
      return next;
    });
  }, []);

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    accept: { 'application/pdf': ['.pdf'] },
    multiple: true,
    noClick: queue.length > 0,
    onDrop: (accepted) => {
      if (accepted.length > 0) handleFilesAdded(accepted);
    },
  });

  const activeItem = useMemo(
    () => queue.find((q) => q.localId === selectedId) ?? queue[0] ?? null,
    [queue, selectedId]
  );

  const doneItems = queue.filter((q) => q.status === 'done' && q.result);
  const totalOrig = queue.reduce((s, q) => s + q.file.size, 0);
  const totalComp = queue.reduce(
    (s, q) => s + (q.result ? q.result.metrics.compressedBytes : q.file.size),
    0
  );
  const totalSavedPct =
    totalOrig > 0 ? Math.max(0, ((totalOrig - totalComp) / totalOrig) * 100).toFixed(1) : '0.0';

  return (
    <div
      {...getRootProps()}
      className="relative flex h-screen w-screen flex-col overflow-hidden bg-[#0A0A0B] text-[#EDEDEF]"
    >
      <input {...getInputProps()} />

      {/* Full-Window Drag Overlay */}
      {isDragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#0A0A0B]/85 backdrop-blur-sm">
          <div className="flex flex-col items-center rounded-xl border border-dashed border-[#FF4F1F] bg-[#111113] px-12 py-10 text-center shadow-2xl">
            <FileUp className="h-8 w-8 text-[#FF4F1F]" />
            <p className="mt-3 text-base font-semibold text-white">Drop PDFs to compress</p>
            <p className="mt-1 font-mono-tabular text-xs text-[#8E8E93]">
              Up to 10 files · 50 MB max per file
            </p>
          </div>
        </div>
      )}

      {/* Top Studio Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#111113] px-4">
        <div className="flex items-center gap-3">
          <div className="flex h-6 w-6 items-center justify-center rounded bg-[#FF4F1F] font-mono-tabular text-[11px] font-bold text-white">
            P
          </div>
          <span className="text-sm font-semibold tracking-tight text-white">PRESS.PDF</span>
          <span className="hidden rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#8E8E93] sm:inline">
            {stats?.dbMode === 'mongodb' ? 'ATLAS' : 'LOCAL'} ·{' '}
            {formatBytes(stats?.totalSavedBytes ?? 0)} SAVED
          </span>
        </div>

        <div className="flex items-center gap-2">
          {queue.length > 0 && (
            <>
              <div className="hidden items-center gap-2 rounded-md border border-white/[0.08] bg-[#18181B] px-2.5 py-1 font-mono-tabular text-[11px] md:flex">
                <span className="text-[#8E8E93]">{queue.length} PDF</span>
                <span className="text-[#52525B]">·</span>
                <span className="text-[#10B981]">-{totalSavedPct}%</span>
              </div>

              <button
                type="button"
                onClick={open}
                className="flex items-center gap-1.5 rounded-md border border-white/10 bg-[#18181B] px-2.5 py-1 font-mono-tabular text-[11px] text-[#EDEDEF] hover:border-white/25"
              >
                <Plus className="h-3.5 w-3.5" />
                Add PDF
              </button>

              {doneItems.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    doneItems.forEach((d, idx) => {
                      if (!d.result) return;
                      setTimeout(() => {
                        const a = document.createElement('a');
                        a.href = d.result!.downloadUrl;
                        a.download = d.file.name.replace(/\.pdf$/i, '_compressed.pdf');
                        a.click();
                      }, idx * 200);
                    });
                  }}
                  className="flex items-center gap-1.5 rounded-md bg-[#FF4F1F] px-2.5 py-1 font-mono-tabular text-[11px] font-medium text-white hover:bg-[#E64316]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download All ({doneItems.length})
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setQueue([]);
                  setSelectedId(null);
                }}
                className="rounded-md p-1.5 text-[#8E8E93] hover:bg-white/[0.06] hover:text-white"
                title="Clear all"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex flex-1 flex-col overflow-hidden lg:flex-row">
        {/* Center Canvas */}
        <main className="relative flex flex-1 flex-col overflow-hidden">
          {queue.length === 0 ? (
            /* Empty Studio Drop Target */
            <div className="studio-grid flex flex-1 flex-col items-center justify-center p-6">
              <div className="w-full max-w-lg rounded-xl border border-white/[0.1] bg-[#111113]/95 p-8 text-center shadow-2xl backdrop-blur">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#18181B] text-[#FF4F1F]">
                  <FileUp className="h-5 w-5" />
                </div>

                <h1 className="mt-4 text-lg font-semibold tracking-tight text-white">
                  Drop PDFs anywhere to compress
                </h1>
                <p className="mt-1.5 font-mono-tabular text-xs text-[#8E8E93]">
                  CTM-DPI · Lanczos-3 · MozJPEG 4:2:0 · SSIM Guard · MuPDF WASM
                </p>

                <button
                  type="button"
                  onClick={open}
                  className="mt-6 inline-flex items-center gap-2 rounded-md bg-[#FF4F1F] px-5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#E64316]"
                >
                  <Plus className="h-4 w-4" />
                  Select PDF Files
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Horizontal File Queue Strip */}
              <div className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/[0.08] bg-[#0E0E10] px-3 py-2">
                {queue.map((item) => {
                  const selected = activeItem?.localId === item.localId;
                  return (
                    <div
                      key={item.localId}
                      onClick={() => setSelectedId(item.localId)}
                      className={`group flex shrink-0 cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                        selected
                          ? 'border-[#FF4F1F]/60 bg-[#18181B] text-white'
                          : 'border-white/[0.06] bg-[#111113] text-[#A1A1AA] hover:border-white/15 hover:text-white'
                      }`}
                    >
                      {item.status === 'uploading' || item.status === 'compressing' ? (
                        <Loader2 className="h-3 w-3 animate-spin text-[#FF4F1F]" />
                      ) : item.status === 'error' ? (
                        <AlertTriangle className="h-3 w-3 text-[#EF4444]" />
                      ) : (
                        <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                      )}

                      <span className="max-w-[140px] truncate font-medium">{item.file.name}</span>

                      {item.status === 'done' && item.result && (
                        <span className="rounded bg-[#10B981]/15 px-1.5 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#10B981]">
                          -{item.result.metrics.reductionPercent}%
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeItem(item.localId);
                        }}
                        className="rounded p-0.5 text-[#52525B] hover:bg-white/10 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Split-Screen Visual Inspector */}
              {activeItem && <SplitInspector item={activeItem} />}

              {/* Bottom Floating Telemetry & Download Bar */}
              {activeItem && (
                <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#111113] px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-3 font-mono-tabular text-xs">
                    <span className="text-[#8E8E93]">{formatBytes(activeItem.file.size)}</span>

                    {(activeItem.status === 'uploading' || activeItem.status === 'compressing') && (
                      <span className="flex items-center gap-1.5 text-[#FF4F1F]">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {activeItem.status === 'uploading'
                          ? `Uploading ${activeItem.progress}%`
                          : 'Running math + MuPDF pipeline...'}
                      </span>
                    )}

                    {activeItem.status === 'error' && (
                      <span className="text-[#EF4444]">{activeItem.error}</span>
                    )}

                    {activeItem.status === 'done' && activeItem.result && (
                      <>
                        <ArrowRight className="h-3.5 w-3.5 text-[#52525B]" />
                        <span className="font-semibold text-white">
                          {formatBytes(activeItem.result.metrics.compressedBytes)}
                        </span>
                        <span className="rounded bg-[#10B981]/15 px-1.5 py-0.5 text-[11px] font-semibold text-[#10B981]">
                          -{activeItem.result.metrics.reductionPercent}%
                        </span>
                        <span className="hidden text-[#52525B] sm:inline">|</span>
                        {activeItem.result.metrics.avgSsim !== null && (
                          <span className="hidden text-[11px] text-[#8E8E93] sm:inline">
                            SSIM {activeItem.result.metrics.avgSsim}
                          </span>
                        )}
                        <span className="hidden text-[11px] text-[#8E8E93] md:inline">
                          {activeItem.result.metrics.durationMs} ms
                        </span>
                      </>
                    )}
                  </div>

                  {activeItem.status === 'done' && activeItem.result && (
                    <a
                      href={activeItem.result.downloadUrl}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#FF4F1F] px-3.5 py-1.5 font-mono-tabular text-xs font-semibold text-white transition-colors hover:bg-[#E64316]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </a>
                  )}
                </div>
              )}
            </>
          )}
        </main>

        {/* Right Inspector Rail */}
        <InspectorRail
          preset={preset}
          onPresetChange={setPreset}
          targetSizeKb={targetSizeKb}
          onTargetSizeKbChange={setTargetSizeKb}
          grayscale={grayscale}
          onGrayscaleChange={setGrayscale}
          stripMetadata={stripMetadata}
          onStripMetadataChange={setStripMetadata}
          linearize={linearize}
          onLinearizeChange={setLinearize}
          hasFiles={queue.length > 0}
          onRecompressAll={handleRecompressAll}
        />
      </div>
    </div>
  );
}

export default App;
