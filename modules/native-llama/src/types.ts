import type {
  DownloadProgressEvent,
  GgufMetadataSummary,
  ImportedModelInfo,
  ImportProgressEvent,
  NativeDeviceCapabilities,
} from '@nxoff/shared-types';

export type {
  DownloadProgressEvent,
  GgufMetadataSummary,
  ImportedModelInfo,
  ImportProgressEvent,
  NativeDeviceCapabilities,
};

export type EngineState =
  | 'uninitialized'
  | 'initializing'
  | 'idle'
  | 'loading'
  | 'ready'
  | 'generating'
  | 'stopping'
  | 'unloading'
  | 'error';

export type EngineErrorCode =
  | 'NOT_INITIALIZED'
  | 'INIT_FAILED'
  | 'INVALID_MODEL_PATH'
  | 'MODEL_NOT_FOUND'
  | 'MODEL_UNREADABLE'
  | 'MODEL_LOAD_FAILED'
  | 'MODEL_NOT_LOADED'
  | 'OUT_OF_MEMORY'
  | 'CONTEXT_OVERFLOW'
  | 'INVALID_ARGUMENT'
  | 'BUSY'
  | 'GENERATION_FAILED'
  | 'INVALID_GGUF'
  | 'IMPORT_CANCELLED'
  | 'IMPORT_FAILED'
  | 'DOWNLOAD_CANCELLED'
  | 'DOWNLOAD_FAILED'
  | 'CHECKSUM_MISMATCH'
  | 'INSUFFICIENT_STORAGE'
  | 'SIZE_MISMATCH'
  | 'DUPLICATE_MODEL'
  | 'INTERNAL_ERROR'
  | 'UNAVAILABLE';

export class NativeLlamaError extends Error {
  readonly code: EngineErrorCode;

  constructor(code: EngineErrorCode, message: string) {
    super(message);
    this.name = 'NativeLlamaError';
    this.code = code;
  }
}

export interface ModelOptions {
  /** Maximum context length (defaults to 2048). */
  contextLength?: number;
  /** Number of CPU inference threads (defaults to auto). */
  threads?: number;
  /** Memory-map GGUF weights instead of eager read (defaults to true). */
  useMmap?: boolean;
}

export interface GenerationOptions {
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  topK?: number;
  repeatPenalty?: number;
  stopSequences?: string[];
  enableThinking?: boolean;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface GenerationResult {
  text: string;
  tokensGenerated: number;
  promptTokens: number;
  durationMs: number;
  timeToFirstTokenMs?: number;
  tokensPerSecond: number;
  stoppedByUser: boolean;
  finishReason: 'stop' | 'length' | 'cancelled';
}

export interface EngineStatus {
  state: EngineState;
  modelPath: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  lastLoadDurationMs?: number | null;
  lastUnloadDurationMs?: number | null;
}

export interface LocalAIEngine {
  initialize(): Promise<void>;
  loadModel(path: string, options?: ModelOptions): Promise<void>;
  generate(
    messages: ChatMessage[],
    options: GenerationOptions,
    onToken: (token: string) => void
  ): Promise<GenerationResult>;
  stopGeneration(): Promise<void>;
  unloadModel(): Promise<void>;
  getStatus(): Promise<EngineStatus>;
  getSystemInfo(): Promise<string>;
  getDeviceCapabilities(): Promise<NativeDeviceCapabilities>;
  importGgufModel(onProgress?: (event: ImportProgressEvent) => void): Promise<ImportedModelInfo>;
  cancelModelImport(): Promise<void>;
  listImportedModels(): Promise<ImportedModelInfo[]>;
  deleteImportedModel(filenameOrPath: string): Promise<boolean>;
  validateGgufFile(path: string): Promise<GgufMetadataSummary>;
  downloadModel(
    modelId: string,
    url: string,
    filename: string,
    expectedSha256?: string | null,
    onProgress?: (event: DownloadProgressEvent) => void
  ): Promise<ImportedModelInfo>;
  cancelModelDownload(): Promise<void>;
  copyToClipboard(text: string): Promise<void>;
}
