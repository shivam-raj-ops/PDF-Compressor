import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { formatBytes, type QueueItem } from '../types/compression';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface VisualDiffModalProps {
  item: QueueItem;
  onClose: () => void;
}

export function VisualDiffModal({ item, onClose }: VisualDiffModalProps) {
  const [pageNum, setPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(item.result?.metrics.pageCount ?? 1);
  const [splitPct, setSplitPct] = useState(50);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function renderComparison() {
      if (!item.result) return;
      setLoading(true);
      setError(null);

      try {
        const [origBuf, compResp] = await Promise.all([
          item.file.arrayBuffer(),
          fetch(item.result.previewUrl),
        ]);
        if (!compResp.ok) throw new Error('Compressed preview expired or unavailable.');
        const compBuf = await compResp.arrayBuffer();

        const [origDoc, compDoc] = await Promise.all([
          pdfjsLib.getDocument({ data: origBuf }).promise,
          pdfjsLib.getDocument({ data: compBuf }).promise,
        ]);

        if (cancelled) return;
        setTotalPages(Math.min(origDoc.numPages, compDoc.numPages));

        const targetPage = Math.max(1, Math.min(pageNum, origDoc.numPages));
        const [origPage, compPage] = await Promise.all([
          origDoc.getPage(targetPage),
          compDoc.getPage(targetPage),
        ]);

        const scale = 1.5;
        const origVp = origPage.getViewport({ scale });
        const compVp = compPage.getViewport({ scale });

        const origCanvas = origCanvasRef.current;
        const compCanvas = compCanvasRef.current;
        if (!origCanvas || !compCanvas || cancelled) return;

        origCanvas.width = origVp.width;
        origCanvas.height = origVp.height;
        compCanvas.width = compVp.width;
        compCanvas.height = compVp.height;

        const origCtx = origCanvas.getContext('2d');
        const compCtx = compCanvas.getContext('2d');
        if (!origCtx || !compCtx) return;

        await Promise.all([
          origPage.render({ canvasContext: origCtx, viewport: origVp }).promise,
          compPage.render({ canvasContext: compCtx, viewport: compVp }).promise,
        ]);
      } catch (err) {
        if (!cancelled) {
          setError((err as Error).message || 'Could not render PDF comparison.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void renderComparison();
    return () => {
      cancelled = true;
    };
  }, [item, pageNum]);

  if (!item.result) return null;
  const { metrics } = item.result;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141413]/75 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col border border-[#141413] bg-[#F4F1EA]">
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D8D3C8] bg-[#FAF8F4] px-5 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-mono-tabular text-[11px] uppercase tracking-wider text-[#E04F26]">
                Visual Diff Inspector
              </span>
              <span className="text-[#D8D3C8]">/</span>
              <span className="max-w-md truncate text-sm font-semibold text-[#141413]">
                {item.file.name}
              </span>
            </div>
            <div className="mt-0.5 font-mono-tabular text-[11px] text-[#5E5B54]">
              Original: {formatBytes(metrics.originalBytes)} · Compressed:{' '}
              {formatBytes(metrics.compressedBytes)} (-{metrics.reductionPercent}%)
              {metrics.avgSsim !== null ? ` · SSIM ${metrics.avgSsim}` : ''}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center border border-[#D8D3C8] bg-white">
              <button
                type="button"
                disabled={pageNum <= 1}
                onClick={() => setPageNum((p) => Math.max(1, p - 1))}
                className="p-1.5 text-[#141413] disabled:opacity-30 hover:bg-[#EFECE4]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="px-2.5 font-mono-tabular text-xs">
                Page {pageNum} / {totalPages}
              </span>
              <button
                type="button"
                disabled={pageNum >= totalPages}
                onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 text-[#141413] disabled:opacity-30 hover:bg-[#EFECE4]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="border border-[#141413] bg-white p-1.5 text-[#141413] hover:bg-[#141413] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Curtain Slider Control */}
        <div className="flex items-center justify-between border-b border-[#D8D3C8] bg-[#FAF8F4] px-5 py-2 font-mono-tabular text-[11px]">
          <span className="font-semibold text-[#141413]">← LEFT: ORIGINAL</span>
          <div className="flex items-center gap-3">
            <span className="text-[#5E5B54]">SPLIT {splitPct}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={splitPct}
              onChange={(e) => setSplitPct(Number(e.target.value))}
              className="w-44 accent-[#E04F26]"
            />
          </div>
          <span className="font-semibold text-[#176B42]">RIGHT: COMPRESSED →</span>
        </div>

        {/* Canvas Viewport */}
        <div className="relative flex-1 overflow-auto bg-[#E5E0D5] p-6">
          {error ? (
            <div className="border border-[#B91C1C] bg-white p-4 font-mono-tabular text-xs text-[#B91C1C]">
              {error}
            </div>
          ) : (
            <div className="relative mx-auto w-fit border border-[#141413] bg-white shadow-sm">
              {loading && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/80 font-mono-tabular text-xs">
                  Rendering PDF pages...
                </div>
              )}
              {/* Compressed Layer (Base) */}
              <canvas ref={compCanvasRef} className="block max-w-full" />

              {/* Original Layer (Clipped by splitPct) */}
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <canvas ref={origCanvasRef} className="block max-w-full" />
              </div>

              {/* Divider Hairline */}
              <div
                className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#E04F26]"
                style={{ left: `${splitPct}%` }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
