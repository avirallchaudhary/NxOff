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
  /** SPDX or upstream licence identifier */
  licenceName: string;
  /** Upstream licence URL */
  licenceUrl: string;
  /** Chat template formatting requirement */
  chatTemplate: ChatTemplateKind;
  /** Whether the model emits reasoning/thinking blocks */
  supportsThinking?: boolean;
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
