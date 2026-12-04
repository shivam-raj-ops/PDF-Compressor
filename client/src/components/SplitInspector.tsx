import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, GripVertical, ZoomIn, ZoomOut, Loader2 } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import type { QueueItem } from '../types/compression';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

interface SplitInspectorProps {
  item: QueueItem;
}

export function SplitInspector({ item }: SplitInspectorProps) {
  const [pageNum, setPageNum] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [zoom, setZoom] = useState(1.25);
  const [splitPct, setSplitPct] = useState(50);
  const [rendering, setRendering] = useState(true);
  const [dragging, setDragging] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Reset page to 1 when switching files
  useEffect(() => {
    setPageNum(1);
  }, [item.localId]);

  useEffect(() => {
    let cancelled = false;

    async function renderPages() {
      setRendering(true);
      try {
        const origBuf = await item.file.arrayBuffer();
        const origDoc = await pdfjsLib.getDocument({ data: origBuf }).promise;
        if (cancelled) return;

        setTotalPages(origDoc.numPages);
        const safePage = Math.max(1, Math.min(pageNum, origDoc.numPages));
        const origPage = await origDoc.getPage(safePage);
        const origVp = origPage.getViewport({ scale: zoom });

        const origCanvas = origCanvasRef.current;
        if (origCanvas && !cancelled) {
          origCanvas.width = origVp.width;
          origCanvas.height = origVp.height;
          const ctx = origCanvas.getContext('2d');
          if (ctx) {
            await origPage.render({ canvasContext: ctx, viewport: origVp }).promise;
          }
        }

        if (item.status === 'done' && item.result && !cancelled) {
          const resp = await fetch(item.result.previewUrl);
          if (resp.ok && !cancelled) {
            const compBuf = await resp.arrayBuffer();
            const compDoc = await pdfjsLib.getDocument({ data: compBuf }).promise;
            const compPage = await compDoc.getPage(Math.min(safePage, compDoc.numPages));
            const compVp = compPage.getViewport({ scale: zoom });

            const compCanvas = compCanvasRef.current;
            if (compCanvas && !cancelled) {
              compCanvas.width = compVp.width;
              compCanvas.height = compVp.height;
              const compCtx = compCanvas.getContext('2d');
              if (compCtx) {
                await compPage.render({ canvasContext: compCtx, viewport: compVp }).promise;
              }
            }
          }
        }
      } catch {
        // Ignore transient render errors
      } finally {
        if (!cancelled) setRendering(false);
      }
    }

    void renderPages();
    return () => {
      cancelled = true;
    };
  }, [item.localId, item.file, item.status, item.result, pageNum, zoom]);

  // Pointer drag for split curtain
  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: PointerEvent) => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.max(2, Math.min(98, pct)));
    };
    const handleUp = () => setDragging(false);

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragging]);

  const hasCompressed = item.status === 'done' && Boolean(item.result);

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden">
      {/* Top Canvas Toolbar */}
      <div className="flex items-center justify-between border-b border-white/[0.08] bg-[#111113]/90 px-4 py-2 backdrop-blur">
        <div className="flex items-center gap-2 font-mono-tabular text-[11px] text-[#8E8E93]">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#FF4F1F]" />
          <span className="max-w-[220px] truncate text-[#EDEDEF]">{item.file.name}</span>
          {hasCompressed && (
            <span className="hidden rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-[#A1A1AA] sm:inline">
              DRAG DIVIDER TO COMPARE
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* Page Controls */}
          <div className="flex items-center rounded-md border border-white/[0.08] bg-[#18181B]">
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30"
              title="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono-tabular text-[11px] text-[#EDEDEF]">
              {pageNum} / {totalPages}
            </span>
            <button
              type="button"
              disabled={pageNum >= totalPages}
              onClick={() => setPageNum((p) => Math.min(totalPages, p + 1))}
              className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30"
              title="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Zoom Controls */}
          <div className="flex items-center rounded-md border border-white/[0.08] bg-[#18181B]">
            <button
              type="button"
              disabled={zoom <= 0.75}
              onClick={() => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))))}
              className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30"
              title="Zoom out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono-tabular text-[11px] text-[#EDEDEF]">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              disabled={zoom >= 2.25}
              onClick={() => setZoom((z) => Math.min(2.25, Number((z + 0.25).toFixed(2))))}
              className="p-1 text-[#A1A1AA] hover:text-white disabled:opacity-30"
              title="Zoom in"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Studio Viewport */}
      <div className="studio-grid relative flex-1 overflow-auto p-6 sm:p-10">
        <div
          ref={containerRef}
          className="relative mx-auto w-fit select-none overflow-hidden rounded-sm border border-white/[0.12] bg-white shadow-2xl"
        >
          {rendering && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0A0A0B]/70 backdrop-blur-[2px]">
              <div className="flex items-center gap-2 rounded-full border border-white/10 bg-[#18181B] px-3 py-1.5 font-mono-tabular text-xs text-[#EDEDEF]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF4F1F]" />
                Rendering page...
              </div>
            </div>
          )}

          {/* Base Layer: Compressed (if ready) or Original */}
          <canvas
            ref={hasCompressed ? compCanvasRef : origCanvasRef}
            className="block"
          />

          {/* Overlay Layer: Original clipped by splitPct */}
          {hasCompressed && (
            <>
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <canvas ref={origCanvasRef} className="block" />
              </div>

              {/* Labels */}
              <div className="pointer-events-none absolute left-3 top-3 rounded bg-[#0A0A0B]/80 px-2 py-0.5 font-mono-tabular text-[10px] font-medium tracking-wider text-white backdrop-blur">
                ORIGINAL
              </div>
              <div className="pointer-events-none absolute right-3 top-3 rounded bg-[#10B981]/90 px-2 py-0.5 font-mono-tabular text-[10px] font-medium tracking-wider text-[#052E16] backdrop-blur">
                COMPRESSED
              </div>

              {/* Draggable Split Handle */}
              <div
                onPointerDown={() => setDragging(true)}
                className="absolute inset-y-0 z-20 w-0.5 cursor-ew-resize bg-[#FF4F1F]"
                style={{ left: `${splitPct}%` }}
              >
                <div className="absolute left-1/2 top-1/2 flex h-8 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-[#FF4F1F] text-white shadow-lg">
                  <GripVertical className="h-3.5 w-3.5" />
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
