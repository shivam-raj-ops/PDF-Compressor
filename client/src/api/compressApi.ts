import type { CompressionPreset, CompressionResponse, GlobalStats } from '../types/compression';

export interface CompressOptionsPayload {
  preset: CompressionPreset;
  targetSizeKb?: number;
  grayscale: boolean;
  stripMetadata: boolean;
  linearize: boolean;
}

export async function fetchStats(): Promise<GlobalStats> {
  const res = await fetch('/api/stats');
  if (!res.ok) throw new Error('Failed to fetch stats');
  return res.json();
}

export function compressPdfFile(
  file: File,
  options: CompressOptionsPayload,
  onUploadProgress?: (pct: number) => void
): Promise<CompressionResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    form.append('file', file);
    form.append('preset', options.preset);
    if (options.preset === 'target' && options.targetSizeKb) {
      form.append('targetSizeKb', String(options.targetSizeKb));
    }
    form.append('grayscale', String(options.grayscale));
    form.append('stripMetadata', String(options.stripMetadata));
    form.append('linearize', String(options.linearize));

    xhr.upload.addEventListener('progress', (e) => {
      if (e.lengthComputable && onUploadProgress) {
        onUploadProgress(Math.round((e.loaded / e.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
      try {
        const json = JSON.parse(xhr.responseText);
        if (xhr.status >= 200 && xhr.status < 300) {
          resolve(json as CompressionResponse);
        } else {
          reject(new Error(json.error || `Server error (${xhr.status})`));
        }
      } catch {
        reject(new Error(`Invalid server response (${xhr.status})`));
      }
    });

    xhr.addEventListener('error', () => reject(new Error('Network error while uploading PDF')));
    xhr.open('POST', '/api/compress');
    xhr.send(form);
  });
}
