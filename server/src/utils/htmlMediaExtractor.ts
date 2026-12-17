import path from 'path';
import { validateSafeUrl } from './urlValidator.js';
import { MediaFormatOption } from '../adapters/base.adapter.js';

const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB cap for HTML inspection
const MEDIA_EXT_REGEX = /\.(mp4|webm|mkv|mov|avi|mp3|m4a|wav|flac|aac|ogg|opus)(\?.*)?$/i;

export interface HtmlMediaDiscovery {
  title: string;
  thumbnail?: string;
  formats: MediaFormatOption[];
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function extractTitle(html: string, fallbackUrl: string): string {
  const ogTitleMatch = html.match(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["'][^>]*>/i
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["'][^>]*>/i
  );
  if (ogTitleMatch?.[1]) {
    return decodeHtmlEntities(ogTitleMatch[1]);
  }

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch?.[1]) {
    return decodeHtmlEntities(titleMatch[1]);
  }

  try {
    return new URL(fallbackUrl).hostname;
  } catch {
    return 'Webpage Media';
  }
}

function extractThumbnail(html: string, baseUrl: string): string | undefined {
  const ogImageMatch = html.match(
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["'][^>]*>/i
  ) || html.match(
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["'][^>]*>/i
  );
  if (!ogImageMatch?.[1]) return undefined;

  try {
    const resolved = new URL(decodeHtmlEntities(ogImageMatch[1]), baseUrl);
    return resolved.protocol.startsWith('http') ? resolved.toString() : undefined;
  } catch {
    return undefined;
  }
}

function extractCandidateMediaUrls(html: string, baseUrl: string): string[] {
  const candidates = new Set<string>();

  // 1. <video src="...">, <audio src="...">, <source src="...">
  const tagSrcRegex = /<(?:video|audio|source)\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagSrcRegex.exec(html)) !== null) {
    if (match[1]) {
      candidates.add(decodeHtmlEntities(match[1]));
    }
  }

  // 2. OpenGraph og:video / og:audio meta tags
  const ogMediaRegex =
    /<meta[^>]+property=["']og:(?:video|audio)(?::url|:secure_url)?["'][^>]+content=["']([^"']+)["'][^>]*>/gi;
  while ((match = ogMediaRegex.exec(html)) !== null) {
    if (match[1]) {
      candidates.add(decodeHtmlEntities(match[1]));
    }
  }

  const ogMediaReverseRegex =
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:(?:video|audio)(?::url|:secure_url)?["'][^>]*>/gi;
  while ((match = ogMediaReverseRegex.exec(html)) !== null) {
    if (match[1]) {
      candidates.add(decodeHtmlEntities(match[1]));
    }
  }

  const resolvedUrls: string[] = [];
  for (const raw of candidates) {
    try {
      const resolved = new URL(raw, baseUrl);
      if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
        resolvedUrls.push(resolved.toString());
      }
    } catch {
      // ignore invalid URLs
    }
  }

  return Array.from(new Set(resolvedUrls));
}

export class HtmlMediaExtractor {
  /**
   * Fetches a public HTML page (bounded to 2MB) and extracts standard HTML5
   * <video>, <audio>, <source>, and OpenGraph media URLs, re-validating each
   * extracted URL against SSRF rules.
   */
  public static async extractFromPage(pageUrl: string): Promise<HtmlMediaDiscovery | null> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      const response = await fetch(pageUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent': 'VideoDownloader/1.0 (+https://videodownloader.local)',
          Accept: 'text/html,application/xhtml+xml',
        },
      });

      if (!response.ok || typeof response.text !== 'function') {
        return null;
      }

      const contentLength = parseInt(response.headers.get('content-length') || '0', 10);
      if (contentLength > MAX_HTML_BYTES) {
        return null;
      }

      const rawHtml = await response.text();
      if (!rawHtml || rawHtml.length > MAX_HTML_BYTES) {
        return null;
      }

      const candidates = extractCandidateMediaUrls(rawHtml, pageUrl);
      if (candidates.length === 0) {
        return null;
      }

      const formats: MediaFormatOption[] = [];
      let index = 1;

      for (const candidateUrl of candidates.slice(0, 10)) {
        try {
          // Re-validate every discovered URL against SSRF rules
          const validated = await validateSafeUrl(candidateUrl);
          const parsed = validated.parsedUrl;
          const ext = path.extname(parsed.pathname).toLowerCase().replace('.', '');
          const isAudio = ['mp3', 'm4a', 'wav', 'flac', 'aac', 'ogg', 'opus'].includes(ext);

          if (!MEDIA_EXT_REGEX.test(parsed.pathname) && !ext) {
            continue;
          }

          const container = ext || (isAudio ? 'mp3' : 'mp4');
          formats.push({
            formatId: `webpage-media-${index}`,
            container,
            quality: 'Original',
            audioOnly: isAudio,
            description: `Discovered ${container.toUpperCase()} (${path.basename(parsed.pathname) || 'stream'})`,
            directUrl: validated.parsedUrl.toString(),
          });
          index++;
        } catch {
          // Skip unsafe/SSRF or unreachable candidate URLs
        }
      }

      if (formats.length === 0) {
        return null;
      }

      return {
        title: extractTitle(rawHtml, pageUrl),
        thumbnail: extractThumbnail(rawHtml, pageUrl),
        formats,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
