import type {
  CompatibilityVerdict,
  ConservativeModelProfile,
  DeviceCapabilities,
  GgufMetadataSummary,
  ModelCompatibilityAssessment,
  NativeDeviceCapabilities,
} from '@nxoff/shared-types';

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

/** Minimum physical RAM headroom reserved for Android OS, React Native, and Hermes. */
const OS_AND_APP_RESERVE_BYTES = 1536 * MIB;
/** Minimum free internal storage required beyond model file size. */
const STORAGE_HEADROOM_BYTES = 512 * MIB;

export const MOTO_G05_BASELINE_PROFILE: ConservativeModelProfile = {
  targetParams: '~0.5B',
  targetQuantization: 'Q4',
  recommendedContextLength: 1024,
  recommendedThreads: 4,
  cpuOnly: true,
  gpuOffload: false,
};

export function normalizeDeviceCapabilities(raw: NativeDeviceCapabilities): DeviceCapabilities {
  const totalRamMb = Math.floor(raw.totalPhysicalRamBytes / MIB);
  const availableRamMb = Math.floor(raw.availableRamBytes / MIB);
  const freeStorageMb = Math.floor(raw.availableInternalStorageBytes / MIB);
  const hasArm64 = raw.supportedAbis.includes('arm64-v8a');

  let recommendedMaxContext = 1024;
  if (totalRamMb >= 7500) {
    recommendedMaxContext = 4096;
  } else if (totalRamMb >= 5500) {
    recommendedMaxContext = 2048;
  }

  return {
    totalRamMb,
    availableRamMb,
    freeStorageMb,
    cpuCores: Math.max(1, raw.cpuCoreCount),
    abi: hasArm64 ? 'arm64-v8a' : (raw.supportedAbis[0] ?? 'unknown'),
    recommendedMaxContext,
  };
}

export function getConservativeProfile(capabilities: NativeDeviceCapabilities): ConservativeModelProfile {
  const totalGb = capabilities.totalPhysicalRamBytes / GIB;
  const recommendedThreads = Math.max(2, Math.min(4, Math.max(2, capabilities.cpuCoreCount - 2)));

  if (totalGb <= 4.5) {
    return {
      ...MOTO_G05_BASELINE_PROFILE,
      recommendedThreads,
    };
  }

  if (totalGb <= 6.5) {
    return {
      targetParams: '~1.0B-1.7B',
      targetQuantization: 'Q4_K_M',
      recommendedContextLength: 2048,
      recommendedThreads,
      cpuOnly: true,
      gpuOffload: false,
    };
  }

  return {
    targetParams: '~1.7B-3B',
    targetQuantization: 'Q4_K_M',
    recommendedContextLength: 4096,
    recommendedThreads,
    cpuOnly: true,
    gpuOffload: false,
  };
}

export interface ModelAssessmentInput {
  fileSizeBytes: number;
  metadata?: GgufMetadataSummary | null;
  requestedContextLength?: number;
}

/**
 * Estimates KV-cache + compute buffer overhead conservatively.
 * Never relies on file size or parameter count alone.
 */
function estimateRuntimeOverheadBytes(contextLength: number, fileSizeBytes: number): number {
  const kvPerTokenBytes = fileSizeBytes > 1.2 * GIB ? 128 * 1024 : 64 * 1024;
  const kvCacheBytes = contextLength * kvPerTokenBytes;
  const llamaRuntimeScratchBytes = 256 * MIB;
  return kvCacheBytes + llamaRuntimeScratchBytes;
}

export function assessModelCompatibility(
  capabilities: NativeDeviceCapabilities,
  input: ModelAssessmentInput
): ModelCompatibilityAssessment {
  const reasons: string[] = [];
  const profile = getConservativeProfile(capabilities);
  const contextLength = input.requestedContextLength ?? profile.recommendedContextLength;

  if (!capabilities.supportedAbis.includes('arm64-v8a')) {
    reasons.push('Device does not support arm64-v8a native execution.');
  }

  if (input.fileSizeBytes <= 0) {
    reasons.push('Model file size is invalid (0 bytes).');
  }

  if (input.metadata && !input.metadata.valid) {
    reasons.push('GGUF header validation failed; file is invalid or corrupted.');
  }

  if (input.metadata && !input.metadata.architecture) {
    reasons.push('GGUF metadata is missing model architecture (general.architecture).');
  }

  if (
    input.metadata?.contextLength &&
    contextLength > input.metadata.contextLength
  ) {
    reasons.push(
      `Requested context (${contextLength}) exceeds model trained context (${input.metadata.contextLength}).`
    );
  }

  if (capabilities.availableInternalStorageBytes < input.fileSizeBytes + STORAGE_HEADROOM_BYTES) {
    reasons.push(
      `Insufficient free internal storage (${Math.floor(
        capabilities.availableInternalStorageBytes / MIB
      )} MiB free; requires model size + 512 MiB headroom).`
    );
  }

  const overheadBytes = estimateRuntimeOverheadBytes(contextLength, input.fileSizeBytes);
  const estimatedRuntimeRamBytes = input.fileSizeBytes + overheadBytes;

  // Use physical RAM minus OS/app reserve; never count swap/RAM Boost.
  const physicalBudget = Math.max(
    0,
    capabilities.totalPhysicalRamBytes - OS_AND_APP_RESERVE_BYTES
  );
  const availableBudget = Math.min(physicalBudget, capabilities.availableRamBytes);

  if (capabilities.lowMemory) {
    reasons.push('Android reports the device is currently in a low-memory state.');
  }

  if (
    capabilities.thermalStatus === 'moderate' ||
    capabilities.thermalStatus === 'severe' ||
    capabilities.thermalStatus === 'critical'
  ) {
    reasons.push(
      `Device thermal state is ${capabilities.thermalStatus}; performance may be throttled.`
    );
  }

  const exceedsPhysicalBudget = estimatedRuntimeRamBytes > physicalBudget;
  const exceedsAvailableBudget = estimatedRuntimeRamBytes > availableBudget;
  const tightAvailableHeadroom =
    !exceedsAvailableBudget &&
    availableBudget > 0 &&
    estimatedRuntimeRamBytes > availableBudget * 0.85;

  if (exceedsPhysicalBudget) {
    reasons.push(
      `Estimated runtime RAM (${Math.ceil(
        estimatedRuntimeRamBytes / MIB
      )} MiB) exceeds safe physical RAM budget (${Math.floor(physicalBudget / MIB)} MiB).`
    );
  } else if (exceedsAvailableBudget) {
    reasons.push(
      `Estimated runtime RAM (${Math.ceil(
        estimatedRuntimeRamBytes / MIB
      )} MiB) exceeds currently available RAM (${Math.floor(availableBudget / MIB)} MiB); close background apps first.`
    );
  } else if (tightAvailableHeadroom) {
    reasons.push(
      `Available RAM headroom is tight (${Math.floor(
        availableBudget / MIB
      )} MiB free for ~${Math.ceil(estimatedRuntimeRamBytes / MIB)} MiB estimated runtime).`
    );
  }

  if (contextLength > profile.recommendedContextLength) {
    reasons.push(
      `Context length ${contextLength} exceeds conservative device target (${profile.recommendedContextLength}).`
    );
  }

  const hasStorageIssue =
    capabilities.availableInternalStorageBytes < input.fileSizeBytes + STORAGE_HEADROOM_BYTES;
  const hasUnsupportedArch = !capabilities.supportedAbis.includes('arm64-v8a');
  const hasInvalidInput =
    input.fileSizeBytes <= 0 || Boolean(input.metadata && !input.metadata.valid);

  let verdict: CompatibilityVerdict = 'compatible';
  if (hasUnsupportedArch) {
    verdict = 'unsupported_architecture';
  } else if (hasStorageIssue) {
    verdict = 'insufficient_storage';
  } else if (exceedsPhysicalBudget || exceedsAvailableBudget || hasInvalidInput) {
    verdict = 'insufficient_memory';
  } else if (reasons.length > 0) {
    verdict = 'compatible_with_limitations';
  }

  return {
    verdict,
    reasons,
    estimatedRuntimeRamBytes,
    availablePhysicalRamBudgetBytes: physicalBudget,
    recommendedContextLength: profile.recommendedContextLength,
    recommendedThreads: profile.recommendedThreads,
    profile,
  };
}

const STANDARD_RAM_TIERS_GB = [2, 3, 4, 6, 8, 12, 16, 24, 32];
const STANDARD_STORAGE_TIERS_GB = [16, 32, 64, 128, 256, 512, 1024];

export interface FormattedDeviceSummary {
  deviceName: string;
  androidLabel: string;
  socLabel: string;
  installedRamLabel: string;
  availableRamLabel: string;
  totalStorageLabel: string;
  freeStorageLabel: string;
}

export function formatDeviceSummary(capabilities: NativeDeviceCapabilities): FormattedDeviceSummary {
  const mfg = capabilities.manufacturer && capabilities.manufacturer !== 'unknown'
    ? capabilities.manufacturer
    : '';
  const model = capabilities.model && capabilities.model !== 'unknown'
    ? capabilities.model
    : 'Android Device';
  const deviceName = mfg && !model.toLowerCase().startsWith(mfg.toLowerCase())
    ? `${mfg} ${model}`
    : model;

  const androidLabel = `Android ${capabilities.androidVersion} (API ${capabilities.apiLevel})`;

  const socModel = capabilities.socModel && capabilities.socModel !== 'Unavailable'
    ? capabilities.socModel
    : null;
  const socMfg = capabilities.socManufacturer && capabilities.socManufacturer !== 'Unavailable'
    ? capabilities.socManufacturer
    : null;
  const socLabel = socModel
    ? (socMfg && !socModel.toLowerCase().includes(socMfg.toLowerCase()) ? `${socMfg} ${socModel}` : socModel)
    : 'Unavailable';

  const usableGiB = capabilities.totalPhysicalRamBytes / GIB;
  const matchedRamTier = STANDARD_RAM_TIERS_GB.find(
    (tier) => usableGiB >= tier * 0.8 && usableGiB <= tier * 1.05
  );
  const installedRamLabel = matchedRamTier
    ? `${matchedRamTier} GB (${usableGiB.toFixed(1)} GiB usable)`
    : `${usableGiB.toFixed(1)} GiB`;

  const availGiB = capabilities.availableRamBytes / GIB;
  const availableRamLabel = availGiB >= 1
    ? `${availGiB.toFixed(1)} GiB`
    : `${Math.round(capabilities.availableRamBytes / MIB)} MiB`;

  // Use decimal GB (1000^3) for storage to match Android Settings / About Phone.
  const DECIMAL_GB = 1000 * 1000 * 1000;
  const rawTotal = capabilities.storageTotalBytes ?? capabilities.totalInternalStorageBytes;
  const rawFree = capabilities.storageFreeBytes ?? capabilities.availableInternalStorageBytes;

  const totalDecGb = rawTotal / DECIMAL_GB;
  const matchedStorageTier = STANDARD_STORAGE_TIERS_GB.find(
    (tier) => totalDecGb >= tier * 0.72 && totalDecGb <= tier * 1.05
  );
  const totalStorageLabel = rawTotal > 0
    ? (matchedStorageTier ? `${matchedStorageTier} GB` : `${totalDecGb.toFixed(1)} GB`)
    : 'Unavailable';

  const freeDecGb = rawFree / DECIMAL_GB;
  const freeStorageLabel = rawFree >= 0
    ? `${freeDecGb.toFixed(1)} GB`
    : 'Unavailable';

  return {
    deviceName,
    androidLabel,
    socLabel,
    installedRamLabel,
    availableRamLabel,
    totalStorageLabel,
    freeStorageLabel,
  };
}
