/**
 * Local IndexedDB evidence vault for storing full receipt images, cleaned PNGs,
 * QR audit certificates, and PDFs.
 * Keeps Firestore documents strictly lightweight (metadata + SHA-256 hash only)
 * while allowing full-resolution viewing and embedding receipts in exported PDF reports.
 */
import jsQR from 'jsqr';
import { type CurrencyCode, formatCurrency, type ParsedQrInvoiceResult } from '../types/audit';

export interface StoredEvidence {
  id: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  hash: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ProcessedReceiptPhoto {
  cleanedDataUrl: string;
  originalDataUrl: string;
  mimeType: string;
  sizeBytes: number;
  backgroundRemoved: boolean;
  detectedQrText: string | null;
}

const DB_NAME = 'claricuenta_evidence_vault';
const DB_VERSION = 1;
const STORE_NAME = 'evidences';

function openVault(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Lightweight deterministic fallback when crypto.subtle is unavailable
  const bytes = new Uint8Array(buffer);
  let hash = 2166136261;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(16, '0');
}

export async function computeTextSha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  return computeSha256Hex(encoded.buffer);
}

/**
 * Automatically removes the surrounding surface/background of a receipt photo
 * using border-seeded 4-connected flood-fill with paper-tone preservation,
 * soft edge feathering, and tight auto-cropping to a transparent PNG.
 */
function removeReceiptBackgroundOnCanvas(
  sourceCanvas: HTMLCanvasElement
): { dataUrl: string; backgroundRemoved: boolean } {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w < 20 || h < 20) {
    return { dataUrl: sourceCanvas.toDataURL('image/png'), backgroundRemoved: false };
  }

  const imageData = ctx.getImageData(0, 0, w, h);
  const data = imageData.data;
  const totalPixels = w * h;

  // Sample border strips (3px thick around perimeter) to estimate background color distribution
  const borderSamples: [number, number, number][] = [];
  const stepX = Math.max(1, Math.floor(w / 60));
  const stepY = Math.max(1, Math.floor(h / 60));

  for (let x = 0; x < w; x += stepX) {
    for (const y of [0, 1, 2, h - 1, h - 2, h - 3]) {
      const idx = (y * w + x) * 4;
      borderSamples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }
  for (let y = 0; y < h; y += stepY) {
    for (const x of [0, 1, 2, w - 1, w - 2, w - 3]) {
      const idx = (y * w + x) * 4;
      borderSamples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  }

  if (borderSamples.length === 0) {
    return { dataUrl: sourceCanvas.toDataURL('image/png'), backgroundRemoved: false };
  }

  // Median border color is robust against shadows or fingers near one corner
  const rs = borderSamples.map((s) => s[0]).sort((a, b) => a - b);
  const gs = borderSamples.map((s) => s[1]).sort((a, b) => a - b);
  const bs = borderSamples.map((s) => s[2]).sort((a, b) => a - b);
  const mid = Math.floor(borderSamples.length / 2);
  const bgR = rs[mid];
  const bgG = gs[mid];
  const bgB = bs[mid];
  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  const bgSat = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);

  // Measure border color variance to adapt tolerance safely
  let distSum = 0;
  for (const [r, g, b] of borderSamples) {
    distSum += Math.hypot(r - bgR, g - bgG, b - bgB);
  }
  const avgBorderSpread = distSum / borderSamples.length;
  const colorThreshold = Math.min(72, Math.max(30, avgBorderSpread * 1.9 + 18));
  const localDiffLimit = 26;

  // Detect if the background is darker or warmer/colored than typical white receipt paper
  const bgIsNonWhitePaper = bgLum < 205 || bgSat > 24;

  const isBackgroundCandidate = (pIdx: number): boolean => {
    const o = pIdx * 4;
    const r = data[o];
    const g = data[o + 1];
    const b = data[o + 2];
    const a = data[o + 3];
    if (a < 20) return true;

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = Math.max(r, g, b) - Math.min(r, g, b);

    // Protect bright low-saturation paper pixels when table/surface background is darker or colored
    if (bgIsNonWhitePaper && lum > 218 && sat < 22) {
      return false;
    }

    const distToMedian = Math.hypot(r - bgR, g - bgG, b - bgB);
    return distToMedian <= colorThreshold;
  };

  // BFS flood-fill strictly from image perimeter so interior white paper of the receipt stays untouched
  const isBg = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const trySeed = (x: number, y: number) => {
    const idx = y * w + x;
    if (!isBg[idx] && isBackgroundCandidate(idx)) {
      isBg[idx] = 1;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < w; x++) {
    trySeed(x, 0);
    trySeed(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    trySeed(0, y);
    trySeed(w - 1, y);
  }

  while (head < tail) {
    const curr = queue[head++];
    const cx = curr % w;
    const cy = (curr - cx) / w;
    const co = curr * 4;
    const cr = data[co];
    const cg = data[co + 1];
    const cb = data[co + 2];

    const neighbors = [
      cx > 0 ? curr - 1 : -1,
      cx < w - 1 ? curr + 1 : -1,
      cy > 0 ? curr - w : -1,
      cy < h - 1 ? curr + w : -1,
    ];

    for (const next of neighbors) {
      if (next < 0 || isBg[next]) continue;
      if (!isBackgroundCandidate(next)) continue;

      const no = next * 4;
      const stepDiff =
        Math.abs(data[no] - cr) +
        Math.abs(data[no + 1] - cg) +
        Math.abs(data[no + 2] - cb);
      if (stepDiff <= localDiffLimit * 3) {
        isBg[next] = 1;
        queue[tail++] = next;
      }
    }
  }

  const removedRatio = tail / totalPixels;

  // Guardrails: if image is already tight-cropped (<2% background) or flood-fill ate >88% (e.g. blank white page), skip aggressive wipe
  if (removedRatio < 0.02 || removedRatio > 0.88) {
    return { dataUrl: sourceCanvas.toDataURL('image/png'), backgroundRemoved: false };
  }

  // Apply transparency to background pixels and gentle 1px feathering on boundary pixels
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      if (isBg[idx]) {
        data[o + 3] = 0;
      } else {
        // Count how many 4-neighbors are background for subtle edge smoothing
        let bgNeighbors = 0;
        if (x > 0 && isBg[idx - 1]) bgNeighbors++;
        if (x < w - 1 && isBg[idx + 1]) bgNeighbors++;
        if (y > 0 && isBg[idx - w]) bgNeighbors++;
        if (y < h - 1 && isBg[idx + w]) bgNeighbors++;
        if (bgNeighbors >= 2) {
          data[o + 3] = Math.round(data[o + 3] * 0.65);
        }
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  ctx.putImageData(imageData, 0, 0);

  // Tightly crop around the foreground receipt with a small transparent padding
  const pad = 12;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(h - cropY, maxY - minY + 1 + pad * 2);

  if (cropW < 30 || cropH < 30) {
    return { dataUrl: sourceCanvas.toDataURL('image/png'), backgroundRemoved: true };
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = cropW;
  outCanvas.height = cropH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) {
    return { dataUrl: sourceCanvas.toDataURL('image/png'), backgroundRemoved: true };
  }
  outCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

  return {
    dataUrl: outCanvas.toDataURL('image/png'),
    backgroundRemoved: true,
  };
}

/**
 * Processes an uploaded or captured receipt file:
 * - For PDFs: preserves the original file data URL.
 * - For images: resizes to max 1400px, scans for any embedded QR code via jsQR,
 *   and automatically removes the photo background into a clean transparent PNG.
 */
export async function processReceiptPhotoWithBgRemoval(
  file: File
): Promise<ProcessedReceiptPhoto> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });

  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    return {
      cleanedDataUrl: rawDataUrl,
      originalDataUrl: rawDataUrl,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: file.size,
      backgroundRemoved: false,
      detectedQrText: null,
    };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1400;
      let width = img.naturalWidth;
      let height = img.naturalHeight;
      if (width > maxDim || height > maxDim) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        resolve({
          cleanedDataUrl: rawDataUrl,
          originalDataUrl: rawDataUrl,
          mimeType: file.type,
          sizeBytes: file.size,
          backgroundRemoved: false,
          detectedQrText: null,
        });
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      const originalCompressed = canvas.toDataURL('image/jpeg', 0.85);

      // Scan uploaded photo for any embedded QR code before background removal
      let detectedQrText: string | null = null;
      try {
        const scanImgData = ctx.getImageData(0, 0, width, height);
        const decoded = jsQR(scanImgData.data, width, height, {
          inversionAttempts: 'attemptBoth',
        });
        if (decoded?.data && decoded.data.trim().length >= 8) {
          detectedQrText = decoded.data.trim();
        }
      } catch {
        // Ignore QR scan failure on image
      }

      const { dataUrl: cleanedPng, backgroundRemoved } = removeReceiptBackgroundOnCanvas(canvas);
      const finalDataUrl = backgroundRemoved ? cleanedPng : originalCompressed;
      const finalMime = backgroundRemoved ? 'image/png' : 'image/jpeg';

      resolve({
        cleanedDataUrl: finalDataUrl,
        originalDataUrl: originalCompressed,
        mimeType: finalMime,
        sizeBytes: Math.round((finalDataUrl.length * 3) / 4),
        backgroundRemoved,
        detectedQrText,
      });
    };

    img.onerror = () => {
      resolve({
        cleanedDataUrl: rawDataUrl,
        originalDataUrl: rawDataUrl,
        mimeType: file.type,
        sizeBytes: file.size,
        backgroundRemoved: false,
        detectedQrText: null,
      });
    };
    img.src = rawDataUrl;
  });
}

/**
 * Generates a crisp audit certificate PNG from a scanned electronic invoice QR
 * so it can be stored in IndexedDB, viewed in the ledger, and embedded in PDF reports.
 */
export function generateQrCertificateImage(
  qr: ParsedQrInvoiceResult,
  hashHex: string,
  currency: CurrencyCode = 'COP'
): string {
  const width = 760;
  const rows = qr.specifications.slice(0, 12);
  const height = Math.max(360, 210 + rows.length * 34);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Clean white card with emerald accent header
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#065F46';
  ctx.fillRect(0, 0, width, 74);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
  ctx.fillText('CONSTANCIA DE FACTURA ELECTRÓNICA (QR)', 28, 34);

  ctx.fillStyle = '#D1FAE5';
  ctx.font = '13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`ClariCuenta · ${qr.merchant} · ${qr.date}`, 28, 56);

  // Highlight total banner
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(28, 92, width - 56, 56);
  ctx.strokeStyle = '#E2E8F0';
  ctx.strokeRect(28, 92, width - 56, 56);

  ctx.fillStyle = '#475569';
  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('VALOR TOTAL VERIFICADO EN QR', 44, 114);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 22px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(formatCurrency(qr.amount, currency), 44, 138);

  if (qr.invoiceNumber) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#065F46';
    ctx.font = 'bold 14px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`Factura: ${qr.invoiceNumber}`, width - 44, 126);
    ctx.textAlign = 'left';
  }

  // Specification rows
  let y = 178;
  for (const spec of rows) {
    ctx.fillStyle = '#64748B';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.fillText(spec.label.slice(0, 32), 28, y);

    ctx.fillStyle = '#0F172A';
    ctx.font = '12px ui-monospace, SFMono-Regular, monospace';
    const valStr = spec.value.length > 54 ? `${spec.value.slice(0, 51)}...` : spec.value;
    ctx.textAlign = 'right';
    ctx.fillText(valStr, width - 28, y);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#F1F5F9';
    ctx.beginPath();
    ctx.moveTo(28, y + 10);
    ctx.lineTo(width - 28, y + 10);
    ctx.stroke();

    y += 32;
  }

  // Footer integrity hash
  ctx.fillStyle = '#64748B';
  ctx.font = '11px ui-monospace, SFMono-Regular, monospace';
  ctx.fillText(`Huella SHA-256 QR: ${hashHex}`, 28, height - 18);

  return canvas.toDataURL('image/png');
}

export async function saveEvidenceToVault(item: StoredEvidence): Promise<void> {
  try {
    const db = await openVault();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('No se pudo almacenar en IndexedDB:', err);
  }
}

export async function getEvidenceFromVault(id: string): Promise<StoredEvidence | null> {
  if (!id) return null;
  try {
    const db = await openVault();
    const result = await new Promise<StoredEvidence | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as StoredEvidence) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function getAllEvidencesFromVault(): Promise<Record<string, StoredEvidence>> {
  try {
    const db = await openVault();
    const list = await new Promise<StoredEvidence[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredEvidence[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const map: Record<string, StoredEvidence> = {};
    for (const item of list) {
      map[item.id] = item;
    }
    return map;
  } catch {
    return {};
  }
}

export async function deleteEvidenceFromVault(id: string): Promise<void> {
  if (!id) return;
  try {
    const db = await openVault();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore cleanup error
  }
}
