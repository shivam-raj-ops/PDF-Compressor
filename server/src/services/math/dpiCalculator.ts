/**
 * Computes the effective DPI of an embedded PDF raster image given its pixel
 * dimensions (W x H) and its rendered dimensions in PDF user-space points
 * (1 inch = 72 points), derived from the Current Transformation Matrix (CTM):
 *
 *   w_pt = sqrt(a^2 + b^2),  h_pt = sqrt(c^2 + d^2)
 *   DPI_eff = max( (72 * W) / w_pt, (72 * H) / h_pt )
 */
export function computeEffectiveDpi(
  pixelWidth: number,
  pixelHeight: number,
  renderedWidthPt: number,
  renderedHeightPt: number
): number {
  const safeW = Math.max(1, renderedWidthPt);
  const safeH = Math.max(1, renderedHeightPt);
  const dpiX = (72 * pixelWidth) / safeW;
  const dpiY = (72 * pixelHeight) / safeH;
  return Math.round(Math.max(dpiX, dpiY));
}

/**
 * Given a target DPI and effective DPI, computes the Lanczos downsampling
 * target pixel dimensions. Returns null if no downsampling is needed.
 */
export function computeResampleDimensions(
  pixelWidth: number,
  pixelHeight: number,
  effectiveDpi: number,
  targetDpi: number
): { width: number; height: number; scale: number } | null {
  if (effectiveDpi <= targetDpi * 1.05) {
    return null;
  }
  const scale = targetDpi / effectiveDpi;
  const width = Math.max(16, Math.round(pixelWidth * scale));
  const height = Math.max(16, Math.round(pixelHeight * scale));
  if (width >= pixelWidth && height >= pixelHeight) {
    return null;
  }
  return { width, height, scale };
}

/**
 * Parses a PDF page content stream to estimate the maximum rendered box (in points)
 * for each XObject name (e.g. /Im0, /X1) by tracking `q`, `Q`, and `cm` operators.
 */
export function extractXObjectRenderedSizes(
  contentStreamText: string,
  fallbackWidthPt: number,
  fallbackHeightPt: number
): Map<string, { widthPt: number; heightPt: number }> {
  const result = new Map<string, { widthPt: number; heightPt: number }>();

  type Matrix = [number, number, number, number, number, number];
  const multiply = (m1: Matrix, m2: Matrix): Matrix => [
    m1[0] * m2[0] + m1[1] * m2[2],
    m1[0] * m2[1] + m1[1] * m2[3],
    m1[2] * m2[0] + m1[3] * m2[2],
    m1[2] * m2[1] + m1[3] * m2[3],
    m1[4] * m2[0] + m1[5] * m2[2] + m2[4],
    m1[4] * m2[1] + m1[5] * m2[3] + m2[5],
  ];

  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];

  // Tokenize numbers, names (/Im0), and operators (q, Q, cm, Do)
  const tokens = contentStreamText.match(/\/[^\s\[\]<>()\/]+|[-+]?\d*\.?\d+|[a-zA-Z]+/g) ?? [];

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === 'q') {
      stack.push([...ctm]);
    } else if (tok === 'Q') {
      const prev = stack.pop();
      if (prev) ctm = prev;
    } else if (tok === 'cm' && i >= 6) {
      const a = Number(tokens[i - 6]);
      const b = Number(tokens[i - 5]);
      const c = Number(tokens[i - 4]);
      const d = Number(tokens[i - 3]);
      const e = Number(tokens[i - 2]);
      const f = Number(tokens[i - 1]);
      if ([a, b, c, d, e, f].every(Number.isFinite)) {
        ctm = multiply([a, b, c, d, e, f], ctm);
      }
    } else if (tok === 'Do' && i >= 1) {
      const name = tokens[i - 1];
      if (name.startsWith('/')) {
        const wPt = Math.hypot(ctm[0], ctm[1]) || fallbackWidthPt;
        const hPt = Math.hypot(ctm[2], ctm[3]) || fallbackHeightPt;
        const existing = result.get(name);
        if (!existing || wPt * hPt > existing.widthPt * existing.heightPt) {
          result.set(name, { widthPt: wPt, heightPt: hPt });
        }
      }
    }
  }

  return result;
}
