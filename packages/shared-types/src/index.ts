export type SupportedAbi = 'arm64-v8a';

export type ChatTemplateKind = 'chatml' | 'qwen3' | 'llama3' | 'gemma' | 'jinja';

export interface ModelCatalogueEntry {
  /** Unique stable identifier, e.g. "qwen3-1.7b-q4_k_m" */
  id: string;
  /** Human-readable name shown in the UI */
  displayName: string;
  /** Concise summary of capabilities and intended use */
  description: string;
  /** Exact GGUF filename stored on device */
  filename: string;
  /** Verified HTTPS download URL */
  downloadUrl: string;
  /** Exact expected byte length for pre-flight disk check and progress */
  fileSizeBytes: number;
  /** Lowercase hex SHA-256 digest verified after download */
  sha256: string;
  /** Quantization format, e.g. "Q4_K_M" */
  quantization: string;
  /** Maximum supported context length reported by model */
  maxContextLength: number;
  /** Default safe context length for mobile devices */
  recommendedContextLength: number;
  /** Minimum recommended device RAM in MB */
  minRamMb: number;
  /** Supported Android ABI */
  supportedAbi: SupportedAbi;
  /** SPDX or upstream licence name */
  licenceName: string;
  /** Upstream licence URL */
  licenceUrl: string;
  /** Chat template formatting requirement */
  chatTemplate: ChatTemplateKind;
  /** Human-readable parameter count, e.g. "360M" or "1B" */
  parameterCount?: string;
  /** Official supported languages */
  supportedLanguages?: string[];
  /** Whether this model is the default recommended entry */
  isDefault?: boolean;
  /** Whether the model emits reasoning/thinking blocks */
  supportsThinking?: boolean;
}

export type DeviceThermalStatus =
  | 'nominal'
  | 'light'
  | 'moderate'
  | 'severe'
  | 'critical'
  | 'unavailable';

export interface NativeDeviceCapabilities {
  totalPhysicalRamBytes: number;
  availableRamBytes: number;
  memoryClassMb: number;
  largeMemoryClassMb: number;
  lowMemory: boolean;
  availableInternalStorageBytes: number;
  totalInternalStorageBytes: number;
  storageTotalBytes?: number;
  storageFreeBytes?: number;
  cpuArchitecture: string;
  supportedAbis: string[];
  supported64BitAbis: string[];
  cpuCoreCount: number;
  androidVersion: string;
  apiLevel: number;
  manufacturer: string;
  model: string;
  socModel?: string;
  socManufacturer?: string;
  cpuFeatures: string[];
  thermalStatus?: DeviceThermalStatus;
}

export interface GgufMetadataSummary {
  valid: boolean;
  version: number;
  tensorCount: number;
  kvCount: number;
  architecture: string | null;
  modelName: string | null;
  fileType: number | null;
  contextLength: number | null;
}

export interface ImportedModelInfo {
  id: string;
  filename: string;
  path: string;
  sizeBytes: number;
  importedAt: number;
  metadata: GgufMetadataSummary;
}

export interface ImportProgressEvent {
  filename: string;
  bytesCopied: number;
  totalBytes: number;
  progress: number;
}

export interface DownloadProgressEvent {
  modelId: string;
  bytesDownloaded: number;
  totalBytes: number;
  progress: number;
}

export type CompatibilityVerdict =
  | 'compatible'
  | 'compatible_with_limitations'
  | 'insufficient_memory'
  | 'insufficient_storage'
  | 'unsupported_architecture';

export interface ConservativeModelProfile {
  targetParams: string;
  targetQuantization: string;
  recommendedContextLength: number;
  recommendedThreads: number;
  cpuOnly: true;
  gpuOffload: false;
}

export interface ModelCompatibilityAssessment {
  verdict: CompatibilityVerdict;
  reasons: string[];
  estimatedRuntimeRamBytes: number;
  availablePhysicalRamBudgetBytes: number;
  recommendedContextLength: number;
  recommendedThreads: number;
  profile: ConservativeModelProfile;
}

export interface DeviceCapabilities {
  totalRamMb: number;
  availableRamMb: number;
  freeStorageMb: number;
  cpuCores: number;
  abi: string;
  recommendedMaxContext: number;
}

export type MessageRole = 'system' | 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  conversationId: string;
  role: MessageRole;
  content: string;
  thinkingContent?: string;
  createdAt: number;
  tokensPerSecond?: number;
}

export interface Conversation {
  id: string;
  title: string;
  modelId: string;
  createdAt: number;
  updatedAt: number;
}

export interface BenchmarkRecord {
  id: string;
  modelId: string;
  modelName: string;
  ggufSizeBytes: number;
  contextLength: number;
  threads: number;
  downloadDurationMs?: number;
  validationDurationMs?: number;
  loadDurationMs: number;
  ttftMs: number;
  tokensPerSecond: number;
  totalDurationMs: number;
  unloadDurationMs?: number;
  availableRamBeforeBytes?: number;
  availableRamAfterLoadBytes?: number;
  availableRamAfterGenBytes?: number;
  thermalStatus?: DeviceThermalStatus;
  promptId?: string;
  error?: string;
  createdAt: number;
}
