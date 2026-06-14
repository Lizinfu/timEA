import { join } from 'path'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import TurndownService from 'turndown'
import * as turndownPluginGfm from 'turndown-plugin-gfm'
import { ZipArchive } from 'archiver'
import {
  sortTimelineEvents,
  type TimelineProject
} from '../shared/timeline'
import {
  detectExtFromDataUrl,
  escapeHtml,
  escapeRegExp,
  normalizeImageExt,
  replaceImgAttributeTag
} from './utils'

// ---------------------------------------------------------------------------
// Types & constants
// ---------------------------------------------------------------------------

export interface ExportManifest {
  exportedAt: string
  projectId: string
  projectName: string
  schemaVersion: number
  isFictional: boolean
  eventCount: number
  tagCount: number
  coverImageRefs: string[]
  inlineImageRefs: string[]
  artifacts: {
    json: string
    html: string
    markdown: string
    manifest: string
  }
  assetFiles?: string[]
  imageStrategy?: 'inline' | 'linked'
}

type ExportImageStrategy = 'inline' | 'linked'

const EXPORT_IMAGE_STRATEGY: ExportImageStrategy = 'linked'

// Re-export normalization functions for backward compatibility
export { normalizeProjectForStorage, normalizeProjectForRenderer } from './normalization'

// ---------------------------------------------------------------------------
// Export asset preparation
// ---------------------------------------------------------------------------

export async function prepareExportProjectAssets(
  project: TimelineProject,
  exportDir: string,
  strategy: ExportImageStrategy
): Promise<{ project: TimelineProject; assetFiles: string[] }> {
  if (strategy === 'inline') {
    return { project, assetFiles: [] }
  }

  const assetDir = join(exportDir, 'assets', 'images')
  await mkdir(assetDir, { recursive: true })

  const assetFiles: string[] = []
  let imageIndex = 0

  const nextEvents = await Promise.all(
    project.events.map(async (event) => {
      const html = event.content || ''
      const imgTagRegex = /<img\b[^>]*>/gi
      const tags = html.match(imgTagRegex)
      if (!tags || tags.length === 0) return event

      let nextHtml = html
      for (const tag of tags) {
        const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i)
        if (!srcMatch?.[1]) continue

        const src = srcMatch[1]
        const localPathMatch = tag.match(/\bdata-local-path=["']([^"']+)["']/i)
        const localPath = localPathMatch?.[1]

        let fileBuffer: Buffer | null = null
        let ext = '.bin'

        if (localPath) {
          try {
            fileBuffer = await readFile(localPath)
            ext = normalizeImageExt(localPath)
          } catch {
            fileBuffer = null
          }
        }

        if (!fileBuffer && /^data:image\//i.test(src)) {
          const base64 = src.replace(/^data:[^;]+;base64,/i, '')
          try {
            fileBuffer = Buffer.from(base64, 'base64')
            ext = detectExtFromDataUrl(src)
          } catch {
            fileBuffer = null
          }
        }

        if (!fileBuffer) {
          continue
        }

        const fileName = `img-${String(imageIndex++).padStart(4, '0')}${ext}`
        const targetPath = join(assetDir, fileName)
        await writeFile(targetPath, fileBuffer)
        const relativeSrc = `assets/images/${fileName}`
        assetFiles.push(relativeSrc)

        const replacedTag = replaceImgAttributeTag(tag, 'src', relativeSrc)
        nextHtml = nextHtml.replace(new RegExp(escapeRegExp(tag), 'g'), replacedTag)
      }

      return {
        ...event,
        content: nextHtml
      }
    })
  )

  return {
    project: {
      ...project,
      events: nextEvents
    },
    assetFiles
  }
}

// ---------------------------------------------------------------------------
// Export manifest
// ---------------------------------------------------------------------------

function collectCoverImageRefs(project: TimelineProject): string[] {
  const refs = new Set<string>()
  for (const event of project.events) {
    const path = event.coverImagePath?.trim()
    if (path) refs.add(path)
  }
  return [...refs]
}

function collectInlineImageRefs(project: TimelineProject): string[] {
  const refs = new Set<string>()
  const regex = /<img\b[^>]*\bdata-local-path=["']([^"']+)["'][^>]*>/gi

  for (const event of project.events) {
    const html = event.content || ''
    let match: RegExpExecArray | null
    while ((match = regex.exec(html)) !== null) {
      const value = match[1]?.trim()
      if (value) refs.add(value)
    }
  }

  return [...refs]
}

export function buildExportManifest(project: TimelineProject, artifacts: ExportManifest['artifacts']): ExportManifest {
  const tags = new Set<string>()
  for (const event of project.events) {
    for (const tag of event.tags) {
      if (tag.trim()) tags.add(tag)
    }
  }

  return {
    exportedAt: new Date().toISOString(),
    projectId: project.id,
    projectName: project.name,
    schemaVersion: project.schemaVersion,
    isFictional: project.isFictional,
    eventCount: project.events.length,
    tagCount: tags.size,
    coverImageRefs: collectCoverImageRefs(project),
    inlineImageRefs: collectInlineImageRefs(project),
    artifacts,
    imageStrategy: EXPORT_IMAGE_STRATEGY
  }
}

// ---------------------------------------------------------------------------
// Export HTML generation
// ---------------------------------------------------------------------------

export function buildExportHtml(project: TimelineProject): string {
  const sortedEvents = sortTimelineEvents(project.events)

  const segments = project.rangeSegments ?? []
  const segmentSection = segments.length > 0
    ? `<section class="segments">
      <h2>时间区段</h2>
      ${segments
        .map((seg) => {
          const color = seg.color || '#CFE0FF'
          const trackName = project.tracks.find((t) => t.id === seg.trackId)?.name ?? '未知轨道'
          return `<div class="segment" style="border-left: 3px solid ${color}; background: ${color}18;">
        <strong>${escapeHtml(seg.name)}</strong>
        <span class="segment-meta">${escapeHtml(trackName)}</span>
        ${seg.summary ? `<p>${escapeHtml(seg.summary)}</p>` : ''}
      </div>`
        })
        .join('\n')}
    </section>`
    : ''

  const sections = sortedEvents
    .map((event) => {
      const tags = event.tags.length > 0 ? event.tags.map((tag) => `#${escapeHtml(tag)}`).join(' ') : ''
      return `
      <article class="event-card">
        <header>
          <h2>${escapeHtml(event.title)}</h2>
          <div class="meta">${escapeHtml(event.date.displayLabel)} ${tags ? `· ${tags}` : ''}</div>
          <p>${escapeHtml(event.summary)}</p>
        </header>
        <section class="content">${event.content}</section>
      </article>`
    })
    .join('\n')

  return `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(project.name)} - 导出时间线</title>
    <style>
      body { font-family: "Segoe UI", "PingFang SC", sans-serif; margin: 24px; color: #111827; }
      h1 { margin-bottom: 8px; }
      .sub { color: #6b7280; margin-bottom: 20px; }
      .segments { margin-bottom: 24px; }
      .segments h2 { font-size: 16px; margin-bottom: 10px; color: #374151; }
      .segment { padding: 10px 14px; border-radius: 8px; margin-bottom: 8px; }
      .segment strong { display: block; font-size: 14px; }
      .segment-meta { font-size: 12px; color: #6b7280; }
      .segment p { margin: 4px 0 0; font-size: 13px; color: #4b5563; }
      .event-card { border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px; margin-bottom: 14px; }
      .event-card h2 { margin: 0 0 6px; }
      .meta { font-size: 13px; color: #6b7280; margin-bottom: 8px; }
      .content p { line-height: 1.7; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(project.name)}</h1>
    <div class="sub">模式：${project.isFictional ? '架空纪元' : '公历模式'} · 事件数：${project.events.length}</div>
    ${segmentSection}
    ${sections}
  </body>
</html>`
}

// ---------------------------------------------------------------------------
// Export Markdown generation
// ---------------------------------------------------------------------------

const turndown = new TurndownService({
  headingStyle: 'atx',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '*',
  strongDelimiter: '**'
})

turndown.use((turndownPluginGfm as { gfm: TurndownService.Plugin }).gfm)

turndown.addRule('imagePreserve', {
  filter: 'img',
  replacement: (_content, node) => {
    const element = node as HTMLImageElement
    const src = element.getAttribute('src') || ''
    const alt = element.getAttribute('alt') || 'image'
    if (!src) return ''
    return `![${alt}](${src})`
  }
})

export function buildExportMarkdown(project: TimelineProject): string {
  const sortedEvents = sortTimelineEvents(project.events)
  const header = `# ${project.name}\n\n- 模式：${project.isFictional ? '架空纪元' : '公历模式'}\n- 事件数：${project.events.length}\n`

  const segments = project.rangeSegments ?? []
  const segmentSection = segments.length > 0
    ? `\n---\n\n## 时间区段\n\n${segments
        .map((seg) => {
          const trackName = project.tracks.find((t) => t.id === seg.trackId)?.name ?? '未知轨道'
          const summary = seg.summary ? `\n> ${seg.summary}\n` : ''
          return `### 🔹 ${seg.name}\n\n轨道：${trackName}${summary}`
        })
        .join('\n\n')}\n\n---\n`
    : '\n---\n'

  const body = sortedEvents
    .map((event) => {
      const tags = event.tags.length > 0 ? `\n标签：${event.tags.map((tag) => `#${tag}`).join(' ')}` : ''
      const content = turndown.turndown(event.content || '<p></p>')
      return `\n## ${event.title}\n\n时间：${event.date.displayLabel}${tags}\n\n${event.summary}\n\n${content}\n`
    })
    .join('\n---\n')

  return `${header}${segmentSection}${body}`
}

// ---------------------------------------------------------------------------
// ZIP creation (cross-platform via archiver)
// ---------------------------------------------------------------------------

export function createZipFromDirectory(sourceDir: string, zipPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const output = createWriteStream(zipPath)
    const archive = new ZipArchive({ zlib: { level: 9 } })

    output.on('close', resolve)
    archive.on('error', reject)

    archive.pipe(output)
    archive.directory(sourceDir, false)
    void archive.finalize()
  })
}
