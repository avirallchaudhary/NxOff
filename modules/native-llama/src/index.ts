import { getNativeLlamaBinding, type NativeLlamaBinding } from './NativeLlamaModule';
import {
  NativeLlamaError,
  type ChatMessage,
  type DownloadProgressEvent,
  type EngineErrorCode,
  type EngineStatus,
  type GenerationOptions,
  type GenerationResult,
  type GgufMetadataSummary,
  type ImportedModelInfo,
  type ImportProgressEvent,
  type LocalAIEngine,
  type ModelOptions,
  type NativeDeviceCapabilities,
} from './types';

export * from './types';

const KNOWN_CODES: ReadonlySet<string> = new Set<EngineErrorCode>([
  'NOT_INITIALIZED',
  'INIT_FAILED',
  'INVALID_MODEL_PATH',
  'MODEL_NOT_FOUND',
  'MODEL_UNREADABLE',
  'MODEL_LOAD_FAILED',
  'MODEL_NOT_LOADED',
  'OUT_OF_MEMORY',
  'CONTEXT_OVERFLOW',
  'INVALID_ARGUMENT',
  'BUSY',
  'GENERATION_FAILED',
  'INVALID_GGUF',
  'IMPORT_CANCELLED',
  'IMPORT_FAILED',
  'DOWNLOAD_CANCELLED',
  'DOWNLOAD_FAILED',
  'CHECKSUM_MISMATCH',
  'INSUFFICIENT_STORAGE',
  'SIZE_MISMATCH',
  'DUPLICATE_MODEL',
  'INTERNAL_ERROR',
  'UNAVAILABLE',
]);

function toNativeLlamaError(err: unknown): NativeLlamaError {
  if (err instanceof NativeLlamaError) {
    return err;
  }
  const maybeObj = err as { code?: string; message?: string } | null;
  const rawCode = maybeObj?.code ?? 'INTERNAL_ERROR';
  const code: EngineErrorCode = KNOWN_CODES.has(rawCode)
    ? (rawCode as EngineErrorCode)
    : 'INTERNAL_ERROR';
  const message = maybeObj?.message ?? String(err ?? 'Unknown native error');
  return new NativeLlamaError(code, message);
}

export function createLocalAIEngine(
  resolveBinding: () => NativeLlamaBinding = getNativeLlamaBinding
): LocalAIEngine {
  let activeTokenSubscription: { remove(): void } | null = null;
  let activeImportSubscription: { remove(): void } | null = null;
  let activeDownloadSubscription: { remove(): void } | null = null;
  let activeGeneration = false;

  const cleanupTokenListener = () => {
    if (activeTokenSubscription) {
      activeTokenSubscription.remove();
      activeTokenSubscription = null;
    }
  };

  const cleanupImportListener = () => {
    if (activeImportSubscription) {
      activeImportSubscription.remove();
      activeImportSubscription = null;
    }
  };

  const cleanupDownloadListener = () => {
    if (activeDownloadSubscription) {
      activeDownloadSubscription.remove();
      activeDownloadSubscription = null;
    }
  };

  return {
    async initialize(): Promise<void> {
      try {
        await resolveBinding().initialize();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async loadModel(path: string, options: ModelOptions = {}): Promise<void> {
      if (!path || !path.trim()) {
        throw new NativeLlamaError('INVALID_MODEL_PATH', 'Model path must be a non-empty string');
      }
      const contextLength = options.contextLength ?? 2048;
      if (!Number.isInteger(contextLength) || contextLength <= 0) {
        throw new NativeLlamaError('INVALID_ARGUMENT', 'contextLength must be a positive integer');
      }
      try {
        await resolveBinding().loadModel(path, {
          contextLength,
          threads: options.threads ?? 0,
          useMmap: options.useMmap ?? true,
        });
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async generate(
      messages: ChatMessage[],
      options: GenerationOptions = {},
      onToken: (token: string) => void
    ): Promise<GenerationResult> {
      if (!Array.isArray(messages) || messages.length === 0) {
        throw new NativeLlamaError('INVALID_ARGUMENT', 'messages must be a non-empty array');
      }
      if (typeof onToken !== 'function') {
        throw new NativeLlamaError('INVALID_ARGUMENT', 'onToken callback must be a function');
      }
      if (activeGeneration) {
        throw new NativeLlamaError('BUSY', 'A generation request is already active');
      }

      const binding = resolveBinding();
      cleanupTokenListener();
      activeGeneration = true;

      activeTokenSubscription = binding.addListener('onToken', (event) => {
        if (event && typeof event.token === 'string' && event.token.length > 0) {
          onToken(event.token);
        }
      });

      try {
        return await binding.generate(messages, options);
      } catch (err) {
        throw toNativeLlamaError(err);
      } finally {
        activeGeneration = false;
        cleanupTokenListener();
      }
    },

    async stopGeneration(): Promise<void> {
      try {
        await resolveBinding().stopGeneration();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async unloadModel(): Promise<void> {
      cleanupTokenListener();
      try {
        await resolveBinding().unloadModel();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async getStatus(): Promise<EngineStatus> {
      try {
        return await resolveBinding().getStatus();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async getSystemInfo(): Promise<string> {
      try {
        return await resolveBinding().getSystemInfo();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async getDeviceCapabilities(): Promise<NativeDeviceCapabilities> {
      try {
        return await resolveBinding().getDeviceCapabilities();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async importGgufModel(onProgress?: (event: ImportProgressEvent) => void): Promise<ImportedModelInfo> {
      const binding = resolveBinding();
      cleanupImportListener();
      if (typeof onProgress === 'function') {
        activeImportSubscription = binding.addListener('onImportProgress', (event) => {
          onProgress(event);
        });
      }
      try {
        return await binding.importGgufModel();
      } catch (err) {
        throw toNativeLlamaError(err);
      } finally {
        cleanupImportListener();
      }
    },

    async cancelModelImport(): Promise<void> {
      try {
        await resolveBinding().cancelModelImport();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async listImportedModels(): Promise<ImportedModelInfo[]> {
      try {
        return await resolveBinding().listImportedModels();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async deleteImportedModel(filenameOrPath: string): Promise<boolean> {
      if (!filenameOrPath || !filenameOrPath.trim()) {
        throw new NativeLlamaError('INVALID_ARGUMENT', 'filenameOrPath must be a non-empty string');
      }
      try {
        return await resolveBinding().deleteImportedModel(filenameOrPath);
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async validateGgufFile(path: string): Promise<GgufMetadataSummary> {
      if (!path || !path.trim()) {
        throw new NativeLlamaError('INVALID_MODEL_PATH', 'GGUF path must be a non-empty string');
      }
      try {
        return await resolveBinding().validateGgufFile(path);
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async downloadModel(
      modelId: string,
      url: string,
      filename: string,
      expectedSha256?: string | null,
      onProgress?: (event: DownloadProgressEvent) => void
    ): Promise<ImportedModelInfo> {
      if (!url || !url.startsWith('https://')) {
        throw new NativeLlamaError('INVALID_ARGUMENT', 'Download URL must use HTTPS');
      }
      if (!filename || !filename.endsWith('.gguf')) {
        throw new NativeLlamaError('INVALID_ARGUMENT', 'Model filename must end with .gguf');
      }
      const binding = resolveBinding();
      cleanupDownloadListener();
      if (typeof onProgress === 'function') {
        activeDownloadSubscription = binding.addListener('onDownloadProgress', (event) => {
          onProgress(event);
        });
      }
      try {
        return await binding.downloadModel(modelId, url, filename, expectedSha256 ?? null);
      } catch (err) {
        throw toNativeLlamaError(err);
      } finally {
        cleanupDownloadListener();
      }
    },

    async cancelModelDownload(): Promise<void> {
      try {
        await resolveBinding().cancelModelDownload();
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },

    async copyToClipboard(text: string): Promise<void> {
      try {
        await resolveBinding().copyToClipboard(text);
      } catch (err) {
        throw toNativeLlamaError(err);
      }
    },
  };
}

export const localAIEngine: LocalAIEngine = createLocalAIEngine();
