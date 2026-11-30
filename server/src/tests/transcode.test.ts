import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TranscodeService } from '../services/transcode.service.js';

describe('Transcode Service Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('should reject probe inspection if input file does not exist', async () => {
    await expect(
      TranscodeService.probeMedia('non-existent-input-file.mp4')
    ).rejects.toThrow('Media file not found for probe inspection');
  });

  it('should reject audio extraction if input file does not exist', async () => {
    await expect(
      TranscodeService.extractAudio('non-existent-video.mp4', 'output.mp3')
    ).rejects.toThrow('Input file for audio extraction does not exist');
  });

  it('should reject remuxing if input file does not exist', async () => {
    await expect(
      TranscodeService.remuxToMp4('non-existent-video.webm', 'output.mp4')
    ).rejects.toThrow('Input file for remuxing does not exist');
  });

  it('should reject thumbnail generation if input file does not exist', async () => {
    await expect(
      TranscodeService.generateThumbnail('non-existent-video.mp4', './storage/thumbs', 'thumb.jpg')
    ).rejects.toThrow('Input file for thumbnail generation does not exist');
  });
});
