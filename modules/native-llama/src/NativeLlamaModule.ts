import { requireNativeModule } from 'expo-modules-core';
import type {
  ChatMessage,
  DownloadProgressEvent,
  EngineStatus,
  GenerationOptions,
  GenerationResult,
  GgufMetadataSummary,
  ImportedModelInfo,
  ImportProgressEvent,
  ModelOptions,
  NativeDeviceCapabilities,
} from './types';

export interface EventSubscription {
  remove(): void;
}

export interface NativeLlamaBinding {
  initialize(): Promise<void>;
  loadModel(path: string, options: ModelOptions): Promise<void>;
  generate(messages: ChatMessage[], options: GenerationOptions): Promise<GenerationResult>;
  stopGeneration(): Promise<void>;
  unloadModel(): Promise<void>;
  getStatus(): Promise<EngineStatus>;
  getSystemInfo(): Promise<string>;
  getDeviceCapabilities(): Promise<NativeDeviceCapabilities>;
  importGgufModel(): Promise<ImportedModelInfo>;
  cancelModelImport(): Promise<void>;
  listImportedModels(): Promise<ImportedModelInfo[]>;
  deleteImportedModel(filenameOrPath: string): Promise<boolean>;
  validateGgufFile(path: string): Promise<GgufMetadataSummary>;
  downloadModel(
    modelId: string,
    url: string,
    filename: string,
    expectedSha256?: string | null
  ): Promise<ImportedModelInfo>;
  cancelModelDownload(): Promise<void>;
  copyToClipboard(text: string): Promise<void>;
  addListener(eventName: 'onToken', listener: (event: { token: string }) => void): EventSubscription;
  addListener(eventName: 'onStatusChange', listener: (event: EngineStatus) => void): EventSubscription;
  addListener(eventName: 'onImportProgress', listener: (event: ImportProgressEvent) => void): EventSubscription;
  addListener(eventName: 'onDownloadProgress', listener: (event: DownloadProgressEvent) => void): EventSubscription;
}

let cachedBinding: NativeLlamaBinding | null = null;

export function getNativeLlamaBinding(): NativeLlamaBinding {
  if (!cachedBinding) {
    cachedBinding = requireNativeModule<NativeLlamaBinding>('NxOffNativeLlama');
  }
  return cachedBinding;
}
