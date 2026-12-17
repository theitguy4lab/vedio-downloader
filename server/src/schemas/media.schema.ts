import { z } from 'zod';

export const inspectMediaSchema = z.object({
  url: z
    .string({ required_error: 'URL is required' })
    .url('Please provide a valid HTTP or HTTPS URL')
    .trim(),
});

export type InspectMediaInput = z.infer<typeof inspectMediaSchema>;

export const guestDownloadSchema = z.object({
  url: z
    .string({ required_error: 'URL is required' })
    .url('Please provide a valid HTTP or HTTPS URL')
    .trim(),
  title: z.string().trim().max(200).optional(),
});

export type GuestDownloadInput = z.infer<typeof guestDownloadSchema>;
