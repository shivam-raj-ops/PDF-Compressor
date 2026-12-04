import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  decodePDFRawStream,
} from 'pdf-lib';
import sharp from 'sharp';
import {
  computeEffectiveDpi,
  computeResampleDimensions,
  extractXObjectRenderedSizes,
} from '../math/dpiCalculator.js';
import { calculateShannonEntropy } from '../math/entropy.js';
import { computeSsimFromLuma } from '../math/ssim.js';

export interface MathEngineOptions {
  lossless: boolean;
  targetDpi: number;
  jpegQuality: number;
  minSsim: number;
  grayscale: boolean;
  stripMetadata: boolean;
}

export interface MathEngineResult {
  bytes: Uint8Array;
  pageCount: number;
  imagesProcessed: number;
  imagesDownsampled: number;
  duplicatesRemoved: number;
  avgSsim: number | null;
  avgEffectiveDpi: number | null;
  shannonEntropyBefore: number;
  shannonEntropyAfter: number;
}

function getDictNumber(dict: PDFDict, key: string): number | null {
  const val = dict.lookup(PDFName.of(key));
  if (val instanceof PDFNumber) return val.asNumber();
  return null;
}

function getFilterNames(dict: PDFDict): string[] {
  const filter = dict.lookup(PDFName.of('Filter'));
  if (filter instanceof PDFName) return [filter.decodeText()];
  if (filter instanceof PDFArray) {
    const names: string[] = [];
    for (let i = 0; i < filter.size(); i++) {
      const item = filter.lookup(i);
      if (item instanceof PDFName) names.push(item.decodeText());
    }
    return names;
  }
  return [];
}

function getColorSpaceName(dict: PDFDict): string {
  const cs = dict.lookup(PDFName.of('ColorSpace'));
  if (cs instanceof PDFName) return cs.decodeText();
  if (cs instanceof PDFArray && cs.size() > 0) {
    const first = cs.lookup(0);
    if (first instanceof PDFName) return first.decodeText();
  }
  return 'DeviceRGB';
}

export async function runMathJsCompression(
  inputBytes: Uint8Array,
  opts: MathEngineOptions
): Promise<MathEngineResult> {
  const shannonEntropyBefore = calculateShannonEntropy(
    inputBytes.subarray(0, Math.min(inputBytes.length, 262_144))
  );

  const pdfDoc = await PDFDocument.load(inputBytes, {
    ignoreEncryption: true,
    updateMetadata: false,
  });

  const pages = pdfDoc.getPages();
  const pageCount = pages.length;

  // 1. Strip bloat metadata if requested
  if (opts.stripMetadata) {
    pdfDoc.setTitle('');
    pdfDoc.setAuthor('');
    pdfDoc.setSubject('');
    pdfDoc.setKeywords([]);
    pdfDoc.setCreator('');
    pdfDoc.setProducer('');
    const catalog = pdfDoc.catalog;
    catalog.delete(PDFName.of('Metadata'));
  }

  // 2. Map each XObject Ref -> max rendered size (pt) across all pages
  const refRenderedSize = new Map<string, { widthPt: number; heightPt: number }>();

  for (const page of pages) {
    const { width: pageW, height: pageH } = page.getSize();
    const resources = page.node.Resources();
    if (!resources) continue;

    const xObjects = resources.lookup(PDFName.of('XObject'));
    if (!(xObjects instanceof PDFDict)) continue;

    // Decode page content stream to read CTM transforms
    let contentText = '';
    const contents = page.node.Contents();
    try {
      if (contents instanceof PDFRawStream) {
        contentText = Buffer.from(decodePDFRawStream(contents).decode()).toString('latin1');
      } else if (contents instanceof PDFArray) {
        const parts: string[] = [];
        for (let i = 0; i < contents.size(); i++) {
          const item = contents.lookup(i);
          if (item instanceof PDFRawStream) {
            parts.push(Buffer.from(decodePDFRawStream(item).decode()).toString('latin1'));
          }
        }
        contentText = parts.join('\n');
      }
    } catch {
      // Fallback to page dimensions if content stream cannot be decoded
    }

    const nameSizes = extractXObjectRenderedSizes(contentText, pageW, pageH);

    for (const [keyObj, valObj] of xObjects.entries()) {
      const ref = valObj instanceof PDFRef ? valObj : null;
      if (!ref) continue;
      const keyName = keyObj instanceof PDFName ? `/${keyObj.decodeText()}` : '';
      const sz = nameSizes.get(keyName) ?? { widthPt: pageW, heightPt: pageH };
      const refKey = ref.toString();
      const prev = refRenderedSize.get(refKey);
      if (!prev || sz.widthPt * sz.heightPt > prev.widthPt * prev.heightPt) {
        refRenderedSize.set(refKey, sz);
      }
    }
  }

  // 3. Deduplicate identical XObject streams by SHA-256 hash & re-encode images
  const seenHashes = new Map<string, PDFRef>();
  const refRemap = new Map<string, PDFRef>();
  let duplicatesRemoved = 0;
  let imagesProcessed = 0;
  let imagesDownsampled = 0;
  const ssimScores: number[] = [];
  const dpiValues: number[] = [];

  const indirectObjects = pdfDoc.context.enumerateIndirectObjects();

  for (const [ref, obj] of indirectObjects) {
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    const subtype = dict.lookup(PDFName.of('Subtype'));
    const isImage = subtype instanceof PDFName && subtype.decodeText() === 'Image';

    // Deduplicate identical streams (Images & Form XObjects)
    if (isImage) {
      const hash = crypto.createHash('sha256').update(obj.contents).digest('hex');
      const canonicalRef = seenHashes.get(hash);
      if (canonicalRef && canonicalRef.toString() !== ref.toString()) {
        refRemap.set(ref.toString(), canonicalRef);
        duplicatesRemoved++;
        continue;
      }
      seenHashes.set(hash, ref);
    } else {
      // Non-image stream: apply Shannon entropy check & Flate level 9 if uncompressed
      const filters = getFilterNames(dict);
      if (filters.length === 0 && obj.contents.length > 128) {
        const h = calculateShannonEntropy(obj.contents);
        if (h < 7.8) {
          const deflated = zlib.deflateSync(obj.contents, { level: 9 });
          if (deflated.length < obj.contents.length) {
            const newDict = dict.clone(pdfDoc.context);
            newDict.set(PDFName.of('Filter'), PDFName.of('FlateDecode'));
            newDict.set(PDFName.of('Length'), PDFNumber.of(deflated.length));
            pdfDoc.context.assign(ref, PDFRawStream.of(newDict, deflated));
          }
        }
      }
      continue;
    }

    if (opts.lossless) continue;

    // Skip images with SMask / Alpha masks or 1-bit masks to preserve transparency & crispness
    if (dict.has(PDFName.of('SMask')) || dict.has(PDFName.of('ImageMask'))) {
      continue;
    }
    const bpc = getDictNumber(dict, 'BitsPerComponent') ?? 8;
    if (bpc !== 8) continue;

    const width = getDictNumber(dict, 'Width');
    const height = getDictNumber(dict, 'Height');
    if (!width || !height || width < 32 || height < 32) continue;

    const filters = getFilterNames(dict);
    const colorSpace = getColorSpaceName(dict);
    const channels =
      colorSpace === 'DeviceGray'
        ? 1
        : colorSpace === 'DeviceRGB' || colorSpace === 'ICCBased'
        ? 3
        : 0;
    if (channels === 0) continue;

    imagesProcessed++;

    const rendered = refRenderedSize.get(ref.toString()) ?? { widthPt: 595, heightPt: 842 };
    const effDpi = computeEffectiveDpi(width, height, rendered.widthPt, rendered.heightPt);
    dpiValues.push(effDpi);

    const resample = computeResampleDimensions(width, height, effDpi, opts.targetDpi);

    try {
      let pipeline: sharp.Sharp | null = null;
      let origForSsimPipeline: sharp.Sharp | null = null;

      if (filters.length === 1 && filters[0] === 'DCTDecode') {
        pipeline = sharp(Buffer.from(obj.contents));
        origForSsimPipeline = sharp(Buffer.from(obj.contents));
      } else if (filters.length === 0 || (filters.length === 1 && filters[0] === 'FlateDecode')) {
        const rawPixels =
          filters[0] === 'FlateDecode'
            ? Buffer.from(decodePDFRawStream(obj).decode())
            : Buffer.from(obj.contents);
        const expectedLen = width * height * channels;
        if (rawPixels.length < expectedLen) continue;

        const rawOpts = {
          raw: {
            width,
            height,
            channels: channels as 1 | 3,
          },
        };
        pipeline = sharp(rawPixels.subarray(0, expectedLen), rawOpts);
        origForSsimPipeline = sharp(rawPixels.subarray(0, expectedLen), rawOpts);
      }

      if (!pipeline || !origForSsimPipeline) continue;

      let outW = width;
      let outH = height;
      if (resample) {
        pipeline = pipeline.resize(resample.width, resample.height, {
          kernel: sharp.kernel.lanczos3,
          fit: 'fill',
        });
        outW = resample.width;
        outH = resample.height;
        imagesDownsampled++;
      }

      if (opts.grayscale || channels === 1) {
        pipeline = pipeline.grayscale();
      }

      // MozJPEG: YCbCr 4:2:0 chroma subsampling + trellis quantization + Huffman optimization
      const jpegBuffer = await pipeline
        .jpeg({
          quality: opts.jpegQuality,
          mozjpeg: true,
          chromaSubsampling: '4:2:0',
          progressive: false,
        })
        .toBuffer();

      // Only accept if strictly smaller than existing stream
      if (jpegBuffer.length >= obj.contents.length) {
        continue;
      }

      // Perceptual Quality Guardrail: compute SSIM on 128x128 luma thumbnail
      const [origLuma, compLuma] = await Promise.all([
        origForSsimPipeline.resize(128, 128, { fit: 'fill' }).grayscale().raw().toBuffer(),
        sharp(jpegBuffer).resize(128, 128, { fit: 'fill' }).grayscale().raw().toBuffer(),
      ]);
      const ssim = computeSsimFromLuma(origLuma, compLuma);
      if (ssim < opts.minSsim) {
        continue;
      }
      ssimScores.push(ssim);

      const newDict = dict.clone(pdfDoc.context);
      newDict.set(PDFName.of('Width'), PDFNumber.of(outW));
      newDict.set(PDFName.of('Height'), PDFNumber.of(outH));
      newDict.set(
        PDFName.of('ColorSpace'),
        PDFName.of(opts.grayscale || channels === 1 ? 'DeviceGray' : 'DeviceRGB')
      );
      newDict.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
      newDict.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
      newDict.delete(PDFName.of('DecodeParms'));
      newDict.set(PDFName.of('Length'), PDFNumber.of(jpegBuffer.length));

      pdfDoc.context.assign(ref, PDFRawStream.of(newDict, jpegBuffer));
    } catch {
      // Skip malformed/unsupported image stream safely
    }
  }

  // Apply XObject reference deduplication across all page Resource dictionaries
  if (refRemap.size > 0) {
    for (const page of pages) {
      const resources = page.node.Resources();
      if (!resources) continue;
      const xObjects = resources.lookup(PDFName.of('XObject'));
      if (!(xObjects instanceof PDFDict)) continue;
      for (const [keyObj, valObj] of xObjects.entries()) {
        if (valObj instanceof PDFRef) {
          const target = refRemap.get(valObj.toString());
          if (target && keyObj instanceof PDFName) {
            xObjects.set(keyObj, target);
          }
        }
      }
    }
  }

  const savedBytes = await pdfDoc.save({
    useObjectStreams: true,
    addDefaultPage: false,
  });

  const shannonEntropyAfter = calculateShannonEntropy(
    savedBytes.subarray(0, Math.min(savedBytes.length, 262_144))
  );

  const avgSsim =
    ssimScores.length > 0
      ? Number((ssimScores.reduce((a, b) => a + b, 0) / ssimScores.length).toFixed(4))
      : null;

  const avgEffectiveDpi =
    dpiValues.length > 0
      ? Math.round(dpiValues.reduce((a, b) => a + b, 0) / dpiValues.length)
      : null;

  return {
    bytes: savedBytes,
    pageCount,
    imagesProcessed,
    imagesDownsampled,
    duplicatesRemoved,
    avgSsim,
    avgEffectiveDpi,
    shannonEntropyBefore,
    shannonEntropyAfter,
  };
}
