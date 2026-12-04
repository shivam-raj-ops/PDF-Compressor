import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Eye,
  Loader2,
  RotateCcw,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { compressPdfFile, fetchStats } from './api/compressApi';
import { DropZone } from './components/DropZone';
import { PresetSelector } from './components/PresetSelector';
import { VisualDiffModal } from './components/VisualDiffModal';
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
  const [stats, setStats] = useState<GlobalStats | null>(null);
  const [inspectItem, setInspectItem] = useState<QueueItem | null>(null);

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
        prev.map((q) => (q.localId === localId ? { ...q, status: 'uploading', progress: 0 } : q))
      );

      try {
        const result = await compressPdfFile(
          file,
          { preset, targetSizeKb, grayscale, stripMetadata, linearize },
          (pct) => {
            setQueue((prev) =>
              prev.map((q) =>
                q.localId === localId
                  ? {
                      ...q,
                      progress: pct,
                      status: pct >= 100 ? 'compressing' : 'uploading',
                    }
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

      setQueue((prev) => [...newItems, ...prev]);

      // Process sequentially to respect ₹0 free-tier RAM limits
      void (async () => {
        for (const item of newItems) {
          await processItem(item.localId, item.file);
        }
      })();
    },
    [processItem]
  );

  const totalSessionOrig = queue.reduce((s, q) => s + q.file.size, 0);
  const totalSessionComp = queue.reduce(
    (s, q) => s + (q.result ? q.result.metrics.compressedBytes : q.file.size),
    0
  );
  const sessionSaved = Math.max(0, totalSessionOrig - totalSessionComp);

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#141413]">
      {/* Top Precision Header */}
      <header className="border-b border-[#141413] bg-[#FAF8F4]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center border border-[#141413] bg-[#141413] font-mono-tabular text-xs font-bold text-[#F4F1EA]">
              P.
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight">PRESS.PDF</h1>
                <span className="border border-[#141413] px-1.5 py-0.5 font-mono-tabular text-[10px] uppercase tracking-wider">
                  v1.0
                </span>
              </div>
              <p className="font-mono-tabular text-[11px] text-[#5E5B54]">
                CTM-DPI · Lanczos-3 · MozJPEG DCT · SSIM · MuPDF WASM
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 font-mono-tabular text-xs">
            <div className="flex items-center gap-2 border-r border-[#D8D3C8] pr-5">
              <span className="h-2 w-2 bg-[#176B42]" />
              <span className="text-[#5E5B54]">DB:</span>
              <span className="font-semibold uppercase">
                {stats?.dbMode === 'mongodb' ? 'MONGODB ATLAS' : 'LOCAL STORE'}
              </span>
            </div>
            <div>
              <span className="text-[#5E5B54]">JOBS: </span>
              <span className="font-semibold">{stats?.totalJobs ?? 0}</span>
            </div>
            <div>
              <span className="text-[#5E5B54]">LIFETIME SAVED: </span>
              <span className="font-semibold text-[#176B42]">
                {formatBytes(stats?.totalSavedBytes ?? 0)}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main 2-Column Asymmetric Workbench */}
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-8 px-5 py-7 lg:grid-cols-12">
        {/* Left Control Rail */}
        <aside className="lg:col-span-4">
          <PresetSelector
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
          />
        </aside>

        {/* Right Dropzone & Ledger */}
        <section className="space-y-6 lg:col-span-8">
          <DropZone onFilesAdded={handleFilesAdded} />

          {/* Session Summary Strip */}
          {queue.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border border-[#D8D3C8] bg-[#FAF8F4] px-4 py-2.5 font-mono-tabular text-xs">
              <div className="flex items-center gap-4">
                <span>
                  QUEUE: <strong>{queue.length}</strong>
                </span>
                <span className="text-[#5E5B54]">
                  SESSION SAVED:{' '}
                  <strong className="text-[#176B42]">{formatBytes(sessionSaved)}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setQueue([])}
                className="flex items-center gap-1.5 text-[#5E5B54] hover:text-[#141413]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Clear List
              </button>
            </div>
          )}

          {/* Compression Ledger */}
          {queue.length === 0 ? (
            <div className="border border-[#D8D3C8] bg-[#FAF8F4] p-6">
              <div className="font-mono-tabular text-[11px] uppercase tracking-[0.14em] text-[#5E5B54]">
                Compression Telemetry Specification
              </div>
              <p className="mt-2 text-sm leading-relaxed text-[#5E5B54]">
                Drop any PDF—scanned certificates, mark sheets, receipts, or multi-page reports.
                Each document passes through effective-DPI matrix inspection, Lanczos-3 resampling,
                MozJPEG 4:2:0 DCT encoding, SSIM perceptual verification, Shannon entropy gating,
                and MuPDF structural object-stream compaction.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#D8D3C8] border border-[#141413] bg-[#FAF8F4]">
              {queue.map((item) => {
                const m = item.result?.metrics;
                return (
                  <div key={item.localId} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-[#141413]">
                            {item.file.name}
                          </span>
                          {m && (
                            <span className="shrink-0 border border-[#D8D3C8] px-1.5 py-0.5 font-mono-tabular text-[10px] text-[#5E5B54]">
                              {m.pageCount} {m.pageCount === 1 ? 'PG' : 'PGS'}
                            </span>
                          )}
                        </div>

                        {/* Status / Byte Delta Row */}
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono-tabular text-xs">
                          <span className="text-[#5E5B54]">{formatBytes(item.file.size)}</span>

                          {item.status === 'uploading' && (
                            <span className="flex items-center gap-1.5 text-[#E04F26]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Uploading {item.progress}%
                            </span>
                          )}

                          {item.status === 'compressing' && (
                            <span className="flex items-center gap-1.5 text-[#E04F26]">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Running math + MuPDF pipeline...
                            </span>
                          )}

                          {item.status === 'error' && (
                            <span className="flex items-center gap-1.5 text-[#B91C1C]">
                              <AlertTriangle className="h-3.5 w-3.5" />
                              {item.error}
                            </span>
                          )}

                          {item.status === 'done' && m && (
                            <>
                              <ArrowRight className="h-3.5 w-3.5 text-[#5E5B54]" />
                              <span className="font-semibold text-[#141413]">
                                {formatBytes(m.compressedBytes)}
                              </span>
                              <span className="bg-[#176B42] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                                -{m.reductionPercent}%
                              </span>
                            </>
                          )}
                        </div>

                        {/* Mathematical Telemetry Pills */}
                        {item.status === 'done' && m && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono-tabular text-[10.5px] text-[#5E5B54]">
                            <span className="border border-[#D8D3C8] bg-white px-2 py-0.5">
                              {m.durationMs} ms
                            </span>
                            {m.avgSsim !== null && (
                              <span className="border border-[#D8D3C8] bg-white px-2 py-0.5">
                                SSIM {m.avgSsim}
                              </span>
                            )}
                            {m.avgEffectiveDpi !== null && (
                              <span className="border border-[#D8D3C8] bg-white px-2 py-0.5">
                                SRC {m.avgEffectiveDpi} DPI
                              </span>
                            )}
                            <span className="border border-[#D8D3C8] bg-white px-2 py-0.5">
                              IMGS {m.imagesProcessed} ({m.imagesDownsampled} resampled)
                            </span>
                            {m.duplicatesRemoved > 0 && (
                              <span className="border border-[#D8D3C8] bg-white px-2 py-0.5">
                                DEDUP {m.duplicatesRemoved}
                              </span>
                            )}
                            <span className="border border-[#D8D3C8] bg-white px-2 py-0.5">
                              H(X) {m.shannonEntropyBefore}→{m.shannonEntropyAfter}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex shrink-0 items-center gap-2">
                        {item.status === 'error' && (
                          <button
                            type="button"
                            onClick={() => void processItem(item.localId, item.file)}
                            className="flex items-center gap-1.5 border border-[#141413] bg-white px-2.5 py-1.5 font-mono-tabular text-xs hover:bg-[#141413] hover:text-white"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Retry
                          </button>
                        )}

                        {item.status === 'done' && item.result && (
                          <>
                            <button
                              type="button"
                              onClick={() => setInspectItem(item)}
                              className="flex items-center gap-1.5 border border-[#D8D3C8] bg-white px-2.5 py-1.5 font-mono-tabular text-xs text-[#141413] hover:border-[#141413]"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Diff
                            </button>
                            <a
                              href={item.result.downloadUrl}
                              className="flex items-center gap-1.5 border border-[#141413] bg-[#141413] px-3 py-1.5 font-mono-tabular text-xs font-medium text-[#F4F1EA] hover:bg-[#E04F26] hover:border-[#E04F26]"
                            >
                              <Download className="h-3.5 w-3.5" />
                              Download
                            </a>
                          </>
                        )}

                        {item.status === 'done' && (
                          <span className="hidden h-7 w-7 items-center justify-center border border-[#176B42] text-[#176B42] sm:flex">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {inspectItem && (
        <VisualDiffModal item={inspectItem} onClose={() => setInspectItem(null)} />
      )}
    </div>
  );
}

export default App;
