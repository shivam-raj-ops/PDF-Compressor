import * as mupdf from 'mupdf';

export interface MupdfOptimizeOptions {
  linearize: boolean;
  subsetFonts: boolean;
}

/**
 * Runs Artifex MuPDF WASM structural optimization:
 * - garbage=4 (deduplicate objects, compact xref, prune unreferenced streams)
 * - compress (Deflate all uncompressed streams)
 * - subset-fonts (strip unused glyphs from embedded TrueType/CFF fonts)
 * - linearize (Fast Web View byte-serving layout)
 */
export function runMupdfOptimization(
  inputBytes: Uint8Array,
  opts: MupdfOptimizeOptions
): Uint8Array {
  const doc = mupdf.Document.openDocument(Buffer.from(inputBytes), 'application/pdf');
  const pdfDoc = doc.asPDF();
  if (!pdfDoc) {
    return inputBytes;
  }

  if (opts.subsetFonts && typeof (pdfDoc as unknown as { subsetFonts?: () => void }).subsetFonts === 'function') {
    try {
      (pdfDoc as unknown as { subsetFonts: () => void }).subsetFonts();
    } catch {
      // Non-fatal if a font cannot be subsetted
    }
  }

  const flags = [
    'garbage=4',
    'compress',
    'compress-images',
    'compress-fonts',
    'clean',
    'sanitize',
    opts.linearize ? 'linearize' : '',
  ]
    .filter(Boolean)
    .join(',');

  const buf = pdfDoc.saveToBuffer(flags);
  const outBytes = buf.asUint8Array();

  // Never return a larger file than input
  return outBytes.length < inputBytes.length ? new Uint8Array(outBytes) : inputBytes;
}
