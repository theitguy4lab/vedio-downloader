import { BaseAdapter, MediaInspectionResult } from './base.adapter.js';
import { ValidatedUrl } from '../utils/urlValidator.js';
import { AppError } from '../middlewares/errorHandler.js';

interface PlatformRule {
  name: string;
  displayName: string;
  hostPatterns: RegExp[];
}

const CONDITIONAL_PLATFORMS: PlatformRule[] = [
  {
    name: 'youtube',
    displayName: 'YouTube',
    hostPatterns: [/(^|\.)youtube\.com$/i, /(^|\.)youtu\.be$/i, /(^|\.)youtube-nocookie\.com$/i],
  },
  {
    name: 'tiktok',
    displayName: 'TikTok',
    hostPatterns: [/(^|\.)tiktok\.com$/i, /(^|\.)vm\.tiktok\.com$/i],
  },
  {
    name: 'instagram',
    displayName: 'Instagram',
    hostPatterns: [/(^|\.)instagram\.com$/i, /(^|\.)instagr\.am$/i],
  },
  {
    name: 'facebook',
    displayName: 'Facebook',
    hostPatterns: [/(^|\.)facebook\.com$/i, /(^|\.)fb\.watch$/i, /(^|\.)fb\.com$/i],
  },
];

/**
 * Identifies conditional third-party platforms (YouTube, TikTok, Instagram, Facebook)
 * and returns an explicit unsupported/conditional-integration error instead of
 * attempting to inspect an HTML webpage as a direct media stream.
 */
export class ConditionalPlatformAdapter extends BaseAdapter {
  readonly name = 'conditional_platforms';
  readonly displayName = 'Third-Party Platforms (YouTube, TikTok, Instagram, Facebook)';
  readonly description =
    'Conditional integrations requiring authorized platform APIs or expressly permitted access methods.';
  readonly status = 'conditional' as const;

  private matchPlatform(url: string): PlatformRule | null {
    try {
      const hostname = new URL(url).hostname.toLowerCase();
      for (const platform of CONDITIONAL_PLATFORMS) {
        if (platform.hostPatterns.some((pattern) => pattern.test(hostname))) {
          return platform;
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  supports(url: string): boolean {
    return this.matchPlatform(url) !== null;
  }

  async inspect(validated: ValidatedUrl): Promise<MediaInspectionResult> {
    const platform = this.matchPlatform(validated.parsedUrl.toString());
    const label = platform ? platform.displayName : 'This platform';

    throw new AppError(
      `${label} URLs require an authorized platform integration and cannot be downloaded via direct stream extraction. Please submit a direct media URL (e.g., .mp4, .mp3, .webm).`,
      422,
      'PLATFORM_UNSUPPORTED'
    );
  }
}
