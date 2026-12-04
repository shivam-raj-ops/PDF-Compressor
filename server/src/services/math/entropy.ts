/**
 * Computes empirical Shannon Entropy H(X) in bits per byte (0..8):
 *   H(X) = - sum_{i=0}^{255} p(x_i) * log2(p(x_i))
 *
 * Used to avoid wasting CPU re-compressing streams that are already
 * near maximum entropy (e.g. encrypted or already tightly compressed).
 */
export function calculateShannonEntropy(data: Uint8Array): number {
  if (data.length === 0) return 0;

  const counts = new Uint32Array(256);
  for (let i = 0; i < data.length; i++) {
    counts[data[i]]++;
  }

  let entropy = 0;
  const n = data.length;
  for (let i = 0; i < 256; i++) {
    const c = counts[i];
    if (c === 0) continue;
    const p = c / n;
    entropy -= p * Math.log2(p);
  }

  return Number(entropy.toFixed(4));
}
