/**
 * Computes Structural Similarity Index (SSIM) on two equal-length grayscale
 * byte buffers (values 0..255) representing original vs. compressed images:
 *
 *   SSIM(x,y) = ((2*mu_x*mu_y + C1)*(2*sigma_xy + C2)) /
 *               ((mu_x^2 + mu_y^2 + C1)*(sigma_x^2 + sigma_y^2 + C2))
 *
 * Where C1 = (0.01 * 255)^2 = 6.5025 and C2 = (0.03 * 255)^2 = 58.5225.
 */
export function computeSsimFromLuma(orig: Uint8Array, comp: Uint8Array): number {
  const n = Math.min(orig.length, comp.length);
  if (n === 0) return 1;

  const C1 = 6.5025;
  const C2 = 58.5225;

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += orig[i];
    sumY += comp[i];
  }
  const muX = sumX / n;
  const muY = sumY / n;

  let varX = 0;
  let varY = 0;
  let covXY = 0;
  for (let i = 0; i < n; i++) {
    const dx = orig[i] - muX;
    const dy = comp[i] - muY;
    varX += dx * dx;
    varY += dy * dy;
    covXY += dx * dy;
  }
  varX /= n;
  varY /= n;
  covXY /= n;

  const numerator = (2 * muX * muY + C1) * (2 * covXY + C2);
  const denominator = (muX * muX + muY * muY + C1) * (varX + varY + C2);

  if (denominator === 0) return 1;
  return Number(Math.max(0, Math.min(1, numerator / denominator)).toFixed(4));
}
