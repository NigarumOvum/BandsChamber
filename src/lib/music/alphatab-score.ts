export const ALPHATAB_SCORE_FORMAT = "alphatab-score-v1";
export const MAX_ALPHATAB_SCORE_BYTES = 5 * 1024 * 1024;

const MAX_BASE64_LENGTH = Math.ceil(MAX_ALPHATAB_SCORE_BYTES / 3) * 4;
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
const SUPPORTED_EXTENSIONS = new Set([
  ".gp",
  ".gp3",
  ".gp4",
  ".gp5",
  ".gp6",
  ".gp7",
  ".gp8",
  ".gpx",
  ".musicxml",
  ".mxl",
  ".capx",
  ".atex",
]);

type StoredAlphaTabScore = {
  version: 1;
  fileName: string;
  base64: string;
};

function isSupportedFileName(fileName: string): boolean {
  const extension = fileName.slice(fileName.lastIndexOf(".")).toLowerCase();
  return SUPPORTED_EXTENSIONS.has(extension);
}

export function parseStoredAlphaTabScore(content: string): StoredAlphaTabScore | null {
  if (content.length > MAX_BASE64_LENGTH + 512) return null;

  try {
    const parsed: unknown = JSON.parse(content);
    if (!parsed || typeof parsed !== "object") return null;

    const candidate = parsed as Partial<StoredAlphaTabScore>;
    if (
      candidate.version !== 1 ||
      typeof candidate.fileName !== "string" ||
      candidate.fileName.length === 0 ||
      candidate.fileName.length > 255 ||
      !isSupportedFileName(candidate.fileName) ||
      typeof candidate.base64 !== "string" ||
      candidate.base64.length === 0 ||
      candidate.base64.length > MAX_BASE64_LENGTH ||
      !BASE64_PATTERN.test(candidate.base64)
    ) {
      return null;
    }

    return {
      version: 1,
      fileName: candidate.fileName,
      base64: candidate.base64,
    };
  } catch {
    return null;
  }
}

export function encodeAlphaTabScore(fileName: string, bytes: Uint8Array): string {
  if (!isSupportedFileName(fileName)) {
    throw new Error("Unsupported score file format");
  }
  if (fileName.length > 255) {
    throw new Error("Score filename is too long");
  }
  if (bytes.length === 0 || bytes.length > MAX_ALPHATAB_SCORE_BYTES) {
    throw new Error("Score files must be between 1 byte and 5 MB");
  }

  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }

  const stored: StoredAlphaTabScore = {
    version: 1,
    fileName,
    base64: btoa(binary),
  };
  return JSON.stringify(stored);
}

export function decodeAlphaTabScore(content: string): { fileName: string; bytes: Uint8Array } | null {
  const stored = parseStoredAlphaTabScore(content);
  if (!stored) return null;

  try {
    const binary = atob(stored.base64);
    if (binary.length === 0 || binary.length > MAX_ALPHATAB_SCORE_BYTES) return null;

    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { fileName: stored.fileName, bytes };
  } catch {
    return null;
  }
}
