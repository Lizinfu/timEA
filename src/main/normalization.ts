import type { TimelineProject } from '../shared/timeline'
import { isLikelyLocalFilePath, replaceImgAttributeTag, toFileUrl } from './utils'

/**
 * 将内联图片的 src 从 data:/file: URL 还原为本地路径（用于存储）
 */
function normalizeInlineImageHtmlForStorage(html: string): string {
  const imgTagRegex = /<img\b[^>]*>/gi
  return (html || '').replace(imgTagRegex, (tag) => {
    const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i)
    const localPathMatch = tag.match(/\bdata-local-path=["']([^"']+)["']/i)
    const localPath = localPathMatch?.[1]
    const src = srcMatch?.[1]

    if (!localPath || !src || (!/^data:image\//i.test(src) && !/^file:/i.test(src) && !isLikelyLocalFilePath(src))) {
      return tag
    }

    return replaceImgAttributeTag(tag, 'src', localPath)
  })
}

/**
 * 将内联图片的 src 从本地路径转换为 file:// URL（用于编辑器显示）
 */
function normalizeInlineImageHtmlForEditing(html: string): string {
  const imgTagRegex = /<img\b[^>]*>/gi
  return (html || '').replace(imgTagRegex, (tag) => {
    const srcMatch = tag.match(/\bsrc=["']([^"']+)["']/i)
    const localPathMatch = tag.match(/\bdata-local-path=["']([^"']+)["']/i)
    const localPath = localPathMatch?.[1]
    const src = srcMatch?.[1]

    if (!localPath || !src || !isLikelyLocalFilePath(src)) {
      return tag
    }

    return replaceImgAttributeTag(tag, 'src', toFileUrl(localPath))
  })
}

function mapProjectEventContent(
  project: TimelineProject,
  mapper: (html: string) => string
): TimelineProject {
  return {
    ...project,
    events: project.events.map((event) => ({
      ...event,
      content: mapper(event.content || '<p></p>')
    }))
  }
}

/**
 * 规范化项目用于存储：将编辑器的 file:// URL 还原为本地路径
 */
export function normalizeProjectForStorage(project: TimelineProject): TimelineProject {
  return mapProjectEventContent(project, normalizeInlineImageHtmlForStorage)
}

/**
 * 规范化项目用于渲染：将本地路径转换为 file:// URL 供编辑器显示
 */
export function normalizeProjectForRenderer(project: TimelineProject): TimelineProject {
  return mapProjectEventContent(project, normalizeInlineImageHtmlForEditing)
}
