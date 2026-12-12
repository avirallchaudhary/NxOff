import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  MOTO_G05_BASELINE_PROFILE,
  assessModelCompatibility,
  formatDeviceSummary,
  getConservativeProfile,
  normalizeDeviceCapabilities,
} = require('../.test-dist/index.js');

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

function motoG05Capabilities(overrides = {}) {
  return {
    totalPhysicalRamBytes: 4 * GIB,
    availableRamBytes: 2100 * MIB,
    memoryClassMb: 256,
    largeMemoryClassMb: 512,
    lowMemory: false,
    availableInternalStorageBytes: 20 * GIB,
    totalInternalStorageBytes: 64 * GIB,
    cpuArchitecture: 'aarch64',
    supportedAbis: ['arm64-v8a'],
    supported64BitAbis: ['arm64-v8a'],
    cpuCoreCount: 8,
    androidVersion: '15',
    apiLevel: 35,
    manufacturer: 'motorola',
    model: 'moto g05',
    cpuFeatures: ['fp', 'asimd', 'dotprod'],
    ...overrides,
  };
}

test('normalizes device capabilities and sets conservative Moto G05 profile', () => {
  const raw = motoG05Capabilities();
  const norm = normalizeDeviceCapabilities(raw);

  assert.equal(norm.totalRamMb, 4096);
  assert.equal(norm.availableRamMb, 2100);
  assert.equal(norm.abi, 'arm64-v8a');
  assert.equal(norm.recommendedMaxContext, 1024);

  const profile = getConservativeProfile(raw);
  assert.equal(profile.targetParams, MOTO_G05_BASELINE_PROFILE.targetParams);
  assert.equal(profile.targetQuantization, 'Q4');
  assert.equal(profile.recommendedContextLength, 1024);
  assert.equal(profile.cpuOnly, true);
  assert.equal(profile.gpuOffload, false);
});

test('marks 0.5B Q4 model compatible on Moto G05 with sufficient RAM and storage', () => {
  const raw = motoG05Capabilities();
  const res = assessModelCompatibility(raw, {
    fileSizeBytes: 420 * MIB,
    metadata: {
      valid: true,
      version: 3,
      tensorCount: 200,
      kvCount: 20,
      architecture: 'qwen2',
      modelName: 'test-0.5b-q4',
      fileType: 15,
      contextLength: 32768,
    },
  });

  assert.equal(res.verdict, 'compatible');
  assert.equal(res.reasons.length, 0);
  assert.equal(res.recommendedContextLength, 1024);
});

test('rejects models when storage is insufficient', () => {
  const raw = motoG05Capabilities({ availableInternalStorageBytes: 300 * MIB });
  const res = assessModelCompatibility(raw, {
    fileSizeBytes: 400 * MIB,
    metadata: {
      valid: true,
      version: 3,
      tensorCount: 200,
      kvCount: 20,
      architecture: 'qwen2',
      modelName: 'test',
      fileType: 15,
      contextLength: 4096,
    },
  });

  assert.equal(res.verdict, 'insufficient_storage');
  assert.ok(res.reasons.some((r) => r.includes('Insufficient free internal storage')));
});

test('rejects unsupported ABI as unsupported_architecture', () => {
  const raw = motoG05Capabilities({ supportedAbis: ['armeabi-v7a'] });
  const res = assessModelCompatibility(raw, {
    fileSizeBytes: 271 * MIB,
  });

  assert.equal(res.verdict, 'unsupported_architecture');
  assert.ok(res.reasons.some((r) => r.includes('arm64-v8a')));
});

test('rejects oversized models and invalid GGUF headers on 4GB device', () => {
  const raw = motoG05Capabilities();
  const oversized = assessModelCompatibility(raw, {
    fileSizeBytes: 3 * GIB,
    metadata: {
      valid: true,
      version: 3,
      tensorCount: 300,
      kvCount: 25,
      architecture: 'llama',
      modelName: 'too-big',
      fileType: 15,
      contextLength: 8192,
    },
  });
  assert.equal(oversized.verdict, 'insufficient_memory');
  assert.ok(oversized.reasons.some((r) => r.includes('exceeds safe physical RAM budget')));

  const lowAvailRam = assessModelCompatibility(
    motoG05Capabilities({ availableRamBytes: 850 * MIB }),
    {
      fileSizeBytes: 771 * MIB,
      metadata: {
        valid: true,
        version: 3,
        tensorCount: 200,
        kvCount: 20,
        architecture: 'llama',
        modelName: 'Llama-3.2-1B-Instruct',
        fileType: 15,
        contextLength: 131072,
      },
    }
  );
  assert.equal(lowAvailRam.verdict, 'insufficient_memory');
  assert.ok(lowAvailRam.reasons.some((r) => r.includes('exceeds currently available RAM')));

  const invalidGguf = assessModelCompatibility(raw, {
    fileSizeBytes: 400 * MIB,
    metadata: {
      valid: false,
      version: 0,
      tensorCount: 0,
      kvCount: 0,
      architecture: null,
      modelName: null,
      fileType: null,
      contextLength: null,
    },
  });
  assert.equal(invalidGguf.verdict, 'insufficient_memory');
  assert.ok(invalidGguf.reasons.some((r) => r.includes('GGUF header validation failed')));
});

test('flags low-memory and elevated thermal devices as compatible_with_limitations', () => {
  const raw = motoG05Capabilities({
    lowMemory: true,
    availableRamBytes: 1800 * MIB,
    thermalStatus: 'moderate',
  });
  const res = assessModelCompatibility(raw, {
    fileSizeBytes: 400 * MIB,
    metadata: {
      valid: true,
      version: 3,
      tensorCount: 200,
      kvCount: 20,
      architecture: 'qwen2',
      modelName: 'small',
      fileType: 15,
      contextLength: 4096,
    },
  });

  assert.equal(res.verdict, 'compatible_with_limitations');
  assert.ok(res.reasons.some((r) => r.includes('low-memory state')));
  assert.ok(res.reasons.some((r) => r.includes('thermal state is moderate')));
});

test('formats installed RAM, available RAM, decimal storage, and SoC summary accurately', () => {
  const raw = motoG05Capabilities({
    totalPhysicalRamBytes: 3708 * MIB,
    availableRamBytes: 1415 * MIB,
    storageTotalBytes: 64 * 1000 * 1000 * 1000,
    storageFreeBytes: 25 * 1000 * 1000 * 1000,
    socModel: 'MT6769Z',
    socManufacturer: 'MediaTek',
  });

  const summary = formatDeviceSummary(raw);
  assert.equal(summary.deviceName, 'motorola moto g05');
  assert.equal(summary.androidLabel, 'Android 15 (API 35)');
  assert.equal(summary.socLabel, 'MediaTek MT6769Z');
  assert.equal(summary.installedRamLabel, '4 GB (3.6 GiB usable)');
  assert.equal(summary.availableRamLabel, '1.4 GiB');
  assert.equal(summary.totalStorageLabel, '64 GB');
  assert.equal(summary.freeStorageLabel, '25.0 GB');

  const noSoc = formatDeviceSummary(motoG05Capabilities({ socModel: 'Unavailable' }));
  assert.equal(noSoc.socLabel, 'Unavailable');
});
