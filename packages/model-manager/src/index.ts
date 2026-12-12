import { assessModelCompatibility } from '@nxoff/device-manager';
import type {
  ModelCatalogueEntry,
  ModelCompatibilityAssessment,
  NativeDeviceCapabilities,
} from '@nxoff/shared-types';

export * from './benchmark';

export interface CatalogueEntryWithMeta extends ModelCatalogueEntry {
  parameterSize: string;
  languages: string;
}

export const MODEL_CATALOGUE: readonly CatalogueEntryWithMeta[] = [
  {
    id: 'smollm2-360m-instruct-q4_k_m',
    displayName: 'SmolLM2 360M Instruct',
    parameterSize: '360M',
    parameterCount: '360M',
    quantization: 'Q4_K_M',
    languages: 'English (primary)',
    supportedLanguages: ['English'],
    description:
      'Compact on-device assistant suited for fast English Q&A and lightweight devices with 4 GB RAM.',
    filename: 'SmolLM2-360M-Instruct-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF/resolve/main/SmolLM2-360M-Instruct-Q4_K_M.gguf',
    // Approximate published size (~271 MB / ~258 MiB); exact byte length is verified from HTTP headers + SHA-256.
    fileSizeBytes: 271_000_000,
    sha256: '2fa3f013dcdd7b99f9b237717fa0b12d75bbb89984cc1274be1471a465bac9c2',
    maxContextLength: 8192,
    recommendedContextLength: 1024,
    minRamMb: 3072,
    supportedAbi: 'arm64-v8a',
    licenceName: 'Apache-2.0',
    licenceUrl: 'https://www.apache.org/licenses/LICENSE-2.0',
    chatTemplate: 'chatml',
    isDefault: true,
    supportsThinking: false,
  },
  {
    id: 'llama-3.2-1b-instruct-q4_k_m',
    displayName: 'Llama 3.2 1B Instruct',
    parameterSize: '1B',
    parameterCount: '1.24B',
    quantization: 'Q4_K_M',
    languages: 'English, Hindi, German, French, Italian, Portuguese, Spanish, Thai',
    supportedLanguages: [
      'English',
      'Hindi',
      'German',
      'French',
      'Italian',
      'Portuguese',
      'Spanish',
      'Thai',
    ],
    description:
      'Balanced 1B multilingual model with stronger reasoning and Hindi/Hinglish support. Requires ~1.1 GiB free RAM.',
    filename: 'Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    downloadUrl:
      'https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf',
    // Published bartowski Q4_K_M size (~808 MB); exact byte length is verified from HTTP headers + SHA-256.
    fileSizeBytes: 808_000_000,
    sha256: '6f85a640a97cf2bf5b8e764087b1e83da0fdb51d7c9fab7d0fece9385611df83',
    maxContextLength: 131072,
    recommendedContextLength: 1024,
    minRamMb: 3584,
    supportedAbi: 'arm64-v8a',
    licenceName: 'Llama 3.2 Community License',
    licenceUrl: 'https://www.llama.com/llama3_2/license/',
    chatTemplate: 'llama3',
    isDefault: false,
    supportsThinking: false,
  },
];

export function isCompatibilityRunnable(
  verdict: ModelCompatibilityAssessment['verdict']
): boolean {
  return verdict === 'compatible' || verdict === 'compatible_with_limitations';
}

export function getCompatibilityBadgeLabel(
  verdict: ModelCompatibilityAssessment['verdict']
): string {
  switch (verdict) {
    case 'compatible':
      return 'Compatible';
    case 'compatible_with_limitations':
      return 'Compatible with limitations';
    case 'insufficient_memory':
      return 'Insufficient memory';
    case 'insufficient_storage':
      return 'Insufficient storage';
    case 'unsupported_architecture':
      return 'Unsupported architecture';
  }
}

export interface EvaluatedCatalogueEntry {
  entry: CatalogueEntryWithMeta;
  compatibility: ModelCompatibilityAssessment;
}

export function evaluateCatalogue(
  capabilities: NativeDeviceCapabilities
): EvaluatedCatalogueEntry[] {
  return MODEL_CATALOGUE.map((entry) => ({
    entry,
    compatibility: assessModelCompatibility(capabilities, {
      fileSizeBytes: entry.fileSizeBytes,
      requestedContextLength: entry.recommendedContextLength,
    }),
  }));
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

export function getCleanModelDisplayName(
  filename?: string | null,
  rawModelName?: string | null
): string | null {
  if (filename) {
    const matched = MODEL_CATALOGUE.find(
      (entry) => entry.filename.toLowerCase() === filename.toLowerCase()
    );
    if (matched) {
      return matched.displayName;
    }
  }
  const candidate = (rawModelName || filename || '').trim();
  if (!candidate) return null;
  return candidate
    .replace(/\.gguf$/i, '')
    .replace(/[-_](Q\d+_[A-Z0-9_]+|F16|F32|BF16)$/i, '')
    .replace(/^(bartowski|unsloth|huggingfacetb|lmstudio-community)[/_-]/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

export function toFriendlyModelError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code;
  switch (code) {
    case 'INSUFFICIENT_STORAGE':
      return 'Not enough free storage space on your phone for this model.';
    case 'OUT_OF_MEMORY':
      return 'Your phone does not have enough free memory right now. Close background apps and try again.';
    case 'DOWNLOAD_CANCELLED':
    case 'IMPORT_CANCELLED':
      return 'Download was cancelled. You can resume or try again anytime.';
    case 'CHECKSUM_MISMATCH':
    case 'INVALID_GGUF':
    case 'SIZE_MISMATCH':
      return 'The downloaded model file was incomplete or corrupted. Please try downloading again.';
    case 'DOWNLOAD_FAILED':
      return 'Could not download the model. Check your internet connection and try again.';
    case 'MODEL_NOT_FOUND':
    case 'MODEL_NOT_LOADED':
      return 'No active AI model is loaded. Select or download a model in Models.';
    case 'BUSY':
      return 'The AI is currently busy. Please wait a moment and try again.';
    default:
      return 'Something went wrong on-device. Please try again.';
  }
}
