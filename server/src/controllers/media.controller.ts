import { Request, Response, NextFunction } from 'express';
import path from 'path';
import { Readable } from 'stream';
import { InspectionService } from '../services/inspection.service.js';
import { guestDownloadSchema, inspectMediaSchema } from '../schemas/media.schema.js';
import { validateSafeUrl } from '../utils/urlValidator.js';
import { adapterRegistry } from '../adapters/index.js';
import { AppError } from '../middlewares/errorHandler.js';
import { env } from '../config/env.js';

export async function inspectMedia(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { url } = inspectMediaSchema.parse(req.body);
    const inspectionResult = await InspectionService.inspectUrl(url);

    res.status(200).json({
      success: true,
      message: 'Media inspected successfully',
      data: inspectionResult,
    });
  } catch (error) {
    next(error);
  }
}

export function getSources(_req: Request, res: Response): void {
  const sources = InspectionService.listSources();
  res.status(200).json({
    success: true,
    message: 'Supported media sources retrieved',
    data: { sources },
  });
}

export async function guestDownloadMedia(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  const onClientClose = () => {
    controller.abort();
  };
  req.on('close', onClientClose);

  try {
    const { url, title } = guestDownloadSchema.parse(req.query);

    // 1. SSRF & Protocol Safety Gate
    const validated = await validateSafeUrl(url);

    // 2. Adapter Check (reject conditional platforms cleanly)
    const adapter = adapterRegistry.findAdapterForUrl(validated.originalUrl);
    if (!adapter) {
      throw new AppError(
        'No compatible source adapter found for this URL.',
        422,
        'UNSUPPORTED_SOURCE'
      );
    }
    if (adapter.name !== 'direct') {
      await adapter.inspect(validated);
    }

    // 3. Fetch upstream media stream
    const response = await fetch(validated.parsedUrl.toString(), {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'VideoDownloader/1.0 (+https://videodownloader.local)',
      },
    });

    clearTimeout(timeoutId);

    if (!response.ok || !response.body) {
      throw new AppError(
        `Target server returned HTTP ${response.status} ${response.statusText}`,
        response.status >= 500 ? 502 : 400,
        'TARGET_ERROR'
      );
    }

    // 4. Verify media Content-Type & size
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const ext = path.extname(validated.parsedUrl.pathname).toLowerCase();
    const isMedia =
      contentType.startsWith('video/') ||
      contentType.startsWith('audio/') ||
      contentType.includes('application/octet-stream') ||
      ['.mp4', '.webm', '.mkv', '.mov', '.avi', '.mp3', '.m4a', '.wav', '.aac', '.flac', '.ogg'].includes(ext);

    if (!isMedia) {
      controller.abort();
      throw new AppError(
        `Target URL does not appear to be a supported media stream (Content-Type: ${contentType || 'unknown'})`,
        422,
        'UNSUPPORTED_MEDIA_TYPE'
      );
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const sizeBytes = parseInt(contentLengthHeader, 10);
      if (!isNaN(sizeBytes) && sizeBytes > env.MAX_FILE_SIZE_BYTES) {
        controller.abort();
        throw new AppError(
          'Media file exceeds maximum allowed download size',
          413,
          'FILE_TOO_LARGE'
        );
      }
      if (!isNaN(sizeBytes)) {
        res.setHeader('Content-Length', sizeBytes);
      }
    }

    // 5. Build safe attachment filename
    const safeExt = ext || (contentType.startsWith('audio/') ? '.mp3' : '.mp4');
    const rawBase = (title || path.basename(validated.parsedUrl.pathname, ext) || 'media').trim();
    const safeBase = rawBase.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 120) || 'media';
    const filename = safeBase.endsWith(safeExt) ? safeBase : `${safeBase}${safeExt}`;
    const encodedFilename = encodeURIComponent(filename);

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"; filename*=UTF-8''${encodedFilename}`
    );
    res.setHeader('Content-Type', contentType || 'application/octet-stream');

    const nodeStream = Readable.fromWeb(response.body as any);
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  } catch (error: any) {
    clearTimeout(timeoutId);
    if (error?.name === 'AbortError') {
      if (!res.headersSent) {
        next(new AppError('Guest download request timed out or was cancelled', 504, 'DOWNLOAD_TIMEOUT'));
      }
      return;
    }
    next(error);
  } finally {
    req.off('close', onClientClose);
  }
}
