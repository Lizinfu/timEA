import { app } from 'electron'
import { extname, join, basename } from 'path'
import { stat, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import type { TimelineStorageStatsEntry } from '../shared/timeline'

// ---------------------------------------------------------------------------
// Path utilities
// ---------------------------------------------------------------------------

export function sanitizeProjectIdForPath(projectId: string): string {
  const normalized = projectId.trim().replace(/[^a-zA-Z0-9_-]+/g, '-')
  return normalized || 'unknown-project'
}

export function getRuntimeDataRootDir(): string {
  if (app.isPackaged) {
    return join(app.getPath('userData'), 'runtime-data')
  }
  return join(process.cwd(), 'runtime-data')
}

export function getResourceManifestPath(): string {
  return join(getRuntimeDataRootDir(), 'resources-manifest.json')
}

// ---------------------------------------------------------------------------
// Image utilities
// ---------------------------------------------------------------------------

export function getMimeTypeFromPath(filePath: string): string {
  const normalized = filePath.toLowerCase()
  if (normalized.endsWith('.png')) return 'image/png'
  if (normalized.endsWith('.jpg') || normalized.endsWith('.jpeg')) return 'image/jpeg'
  if (normalized.endsWith('.webp')) return 'image/webp'
  if (normalized.endsWith('.gif')) return 'image/gif'
  return 'application/octet-stream'
}

export function normalizeImageExt(filePath: string): string {
  const ext = extname(filePath).toLowerCase()
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return ext
  return '.bin'
}

export function getBufferSha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex')
}

export function detectExtFromMime(mime: string): string {
  const lower = mime.toLowerCase()
  if (lower === 'image/png') return '.png'
  if (lower === 'image/jpeg') return '.jpg'
  if (lower === 'image/webp') return '.webp'
  if (lower === 'image/gif') return '.gif'
  return '.bin'
}

export function detectExtFromDataUrl(dataUrl: string): string {
  const match = dataUrl.match(/^data:([^;]+);base64,/i)
  if (!match) return '.bin'
  return detectExtFromMime(match[1])
}

// ---------------------------------------------------------------------------
// String / HTML utilities
// ---------------------------------------------------------------------------

export function escapeRegExp(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function replaceImgAttributeTag(tag: string, attrName: string, attrValue: string): string {
  const regex = new RegExp(`${attrName}=["'][^"']*["']`, 'i')
  if (regex.test(tag)) {
    return tag.replace(regex, `${attrName}="${attrValue}"`)
  }
  return tag.replace('<img', `<img ${attrName}="${attrValue}"`)
}

export function isLikelyLocalFilePath(src: string): boolean {
  if (!src) return false
  if (/^data:/i.test(src)) return false
  if (/^https?:\/\//i.test(src)) return false
  if (/^file:/i.test(src)) return false
  if (/^assets\//i.test(src)) return false
  if (/^[a-zA-Z]:[\\/]/.test(src)) return true
  return src.startsWith('\\\\') || src.startsWith('/')
}

export function toFileUrl(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const prefixed = normalized.startsWith('/') ? normalized : `/${normalized}`
  return `file://${prefixed}`
}

// ---------------------------------------------------------------------------
// Directory scanning
// ---------------------------------------------------------------------------

export async function scanPathStats(
  targetPath: string
): Promise<Omit<TimelineStorageStatsEntry, 'key' | 'label' | 'path'>> {
  try {
    const current = await stat(targetPath)
    if (current.isFile()) {
      return { exists: true, fileCount: 1, directoryCount: 0, sizeBytes: current.size }
    }

    if (!current.isDirectory()) {
      return { exists: true, fileCount: 0, directoryCount: 0, sizeBytes: 0 }
    }

    let fileCount = 0
    let directoryCount = 1
    let sizeBytes = 0
    const entries = await readdir(targetPath, { withFileTypes: true })
    for (const entry of entries) {
      const childPath = join(targetPath, entry.name)
      const child = await scanPathStats(childPath)
      fileCount += child.fileCount
      directoryCount += child.directoryCount
      sizeBytes += child.sizeBytes
    }

    return { exists: true, fileCount, directoryCount, sizeBytes }
  } catch {
    return { exists: false, fileCount: 0, directoryCount: 0, sizeBytes: 0 }
  }
}

// Re-export basename for use by other modules
export { basename }
