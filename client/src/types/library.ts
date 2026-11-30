export interface MediaFileItem {
  _id: string;
  userId: string;
  jobId: string;
  title: string;
  originalFilename: string;
  storageKey: string;
  container: string;
  mimeType: string;
  fileSizeBytes: number;
  duration?: number;
  thumbnailPath?: string;
  isFavorite: boolean;
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StorageStats {
  totalFiles: number;
  totalSizeBytes: number;
  quotaBytes: number;
  usedPercentage: number;
}

export interface MediaCollection {
  _id: string;
  userId: string;
  name: string;
  description?: string;
  files: MediaFileItem[];
  createdAt: string;
  updatedAt: string;
}
