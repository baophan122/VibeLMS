export type FileCategory =
  | "AUDIO"
  | "VIDEO"
  | "IMAGE"
  | "DOCUMENT"
  | "SPEAKING_RECORDING"
  | "CORRECTED_FILE";

export interface StoredFileInfo {
  storageKey: string;
  sizeBytes: number;
}

export interface FileStorageProvider {
  put(category: FileCategory, ext: string, buffer: Buffer): Promise<StoredFileInfo>;
  getAbsolutePath?(storageKey: string): string;
  readStream(storageKey: string, start?: number, end?: number): NodeJS.ReadableStream;
  stat(storageKey: string): Promise<{ sizeBytes: number } | null>;
  delete(storageKey: string): Promise<void>;
}
