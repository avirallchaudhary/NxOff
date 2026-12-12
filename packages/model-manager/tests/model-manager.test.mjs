import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  MODEL_CATALOGUE,
  STANDARDIZED_BENCHMARK_PROMPTS,
  evaluateCatalogue,
  formatBytes,
  getCleanModelDisplayName,
  getCompatibilityBadgeLabel,
  isCompatibilityRunnable,
  summarizeBenchmarks,
  toFriendlyModelError,
} = require('../.test-dist/index.js');

test('catalogue contains verified SmolLM2-360M-Instruct and Llama-3.2-1B-Instruct entries', () => {
  assert.equal(MODEL_CATALOGUE.length, 2);

  const smol = MODEL_CATALOGUE[0];
  assert.equal(smol.id, 'smollm2-360m-instruct-q4_k_m');
  assert.equal(smol.quantization, 'Q4_K_M');
  assert.equal(smol.licenceName, 'Apache-2.0');
  assert.equal(smol.sha256.length, 64);
  assert.equal(smol.isDefault, true);
  assert.ok(smol.downloadUrl.startsWith('https://'));

  const llama = MODEL_CATALOGUE[1];
  assert.equal(llama.id, 'llama-3.2-1b-instruct-q4_k_m');
  assert.equal(llama.displayName, 'Llama 3.2 1B Instruct');
  assert.equal(llama.quantization, 'Q4_K_M');
  assert.equal(llama.chatTemplate, 'llama3');
  assert.equal(llama.licenceName, 'Llama 3.2 Community License');
  assert.equal(
    llama.sha256,
    '6f85a640a97cf2bf5b8e764087b1e83da0fdb51d7c9fab7d0fece9385611df83'
  );
  assert.equal(llama.isDefault, false);
  assert.ok(llama.downloadUrl.includes('bartowski/Llama-3.2-1B-Instruct-GGUF'));
});

test('evaluates Moto G05 compatibility for SmolLM2-360M and Llama-3.2-1B', () => {
  const motoG05 = {
    totalPhysicalRamBytes: 3708 * 1024 * 1024,
    availableRamBytes: 1415 * 1024 * 1024,
    memoryClassMb: 256,
    largeMemoryClassMb: 512,
    lowMemory: false,
    availableInternalStorageBytes: 12.6 * 1024 * 1024 * 1024,
    totalInternalStorageBytes: 64 * 1024 * 1024 * 1024,
    cpuArchitecture: 'aarch64',
    supportedAbis: ['arm64-v8a'],
    supported64BitAbis: ['arm64-v8a'],
    cpuCoreCount: 8,
    androidVersion: '15',
    apiLevel: 35,
    manufacturer: 'motorola',
    model: 'moto g05',
    cpuFeatures: ['fp', 'asimd'],
  };

  const results = evaluateCatalogue(motoG05);
  assert.equal(results.length, 2);
  assert.equal(results[0].compatibility.verdict, 'compatible');
  assert.equal(results[1].compatibility.verdict, 'compatible');

  const observedMotoG05 = { ...motoG05, availableRamBytes: 1228 * 1024 * 1024 };
  const observedResults = evaluateCatalogue(observedMotoG05);
  assert.equal(observedResults[0].compatibility.verdict, 'compatible');
  assert.equal(observedResults[1].compatibility.verdict, 'compatible_with_limitations');

  const tightMotoG05 = { ...motoG05, availableRamBytes: 950 * 1024 * 1024 };
  const tightResults = evaluateCatalogue(tightMotoG05);
  assert.equal(tightResults[0].compatibility.verdict, 'compatible');
  assert.equal(tightResults[1].compatibility.verdict, 'insufficient_memory');
  assert.equal(isCompatibilityRunnable(tightResults[1].compatibility.verdict), false);
  assert.equal(getCompatibilityBadgeLabel('insufficient_memory'), 'Insufficient memory');
});

test('formats byte sizes and maps error codes to friendly messages', () => {
  assert.equal(formatBytes(271_000_000), '258 MB');
  assert.match(toFriendlyModelError({ code: 'INSUFFICIENT_STORAGE' }), /free storage/);
  assert.match(toFriendlyModelError({ code: 'CHECKSUM_MISMATCH' }), /incomplete or corrupted/);
  assert.match(toFriendlyModelError({ code: 'DOWNLOAD_FAILED' }), /internet connection/);
});

test('cleans model display names for chat header', () => {
  assert.equal(
    getCleanModelDisplayName('SmolLM2-360M-Instruct-Q4_K_M.gguf', 'Bartowski SmolLM2-360M-Instruct'),
    'SmolLM2 360M Instruct'
  );
  assert.equal(
    getCleanModelDisplayName('Llama-3.2-1B-Instruct-Q4_K_M.gguf', null),
    'Llama 3.2 1B Instruct'
  );
  assert.equal(
    getCleanModelDisplayName('custom-model-Q4_K_M.gguf', null),
    'custom model'
  );
  assert.equal(getCleanModelDisplayName(null, null), null);
});

test('defines 8 standardized quality prompts and summarizes benchmark records', () => {
  assert.equal(STANDARDIZED_BENCHMARK_PROMPTS.length, 8);
  const summary = summarizeBenchmarks([
    {
      id: 'b1',
      modelId: 'llama-3.2-1b-instruct-q4_k_m',
      modelName: 'Llama 3.2 1B Instruct',
      ggufSizeBytes: 808_000_000,
      contextLength: 1024,
      threads: 4,
      loadDurationMs: 1200,
      ttftMs: 400,
      tokensPerSecond: 10.5,
      totalDurationMs: 2400,
      unloadDurationMs: 150,
      availableRamBeforeBytes: 1400 * 1024 * 1024,
      availableRamAfterLoadBytes: 900 * 1024 * 1024,
      availableRamAfterGenBytes: 850 * 1024 * 1024,
      thermalStatus: 'light',
      createdAt: 1,
    },
    {
      id: 'b2',
      modelId: 'llama-3.2-1b-instruct-q4_k_m',
      modelName: 'Llama 3.2 1B Instruct',
      ggufSizeBytes: 808_000_000,
      contextLength: 1024,
      threads: 4,
      loadDurationMs: 1000,
      ttftMs: 300,
      tokensPerSecond: 12.5,
      totalDurationMs: 2000,
      unloadDurationMs: 130,
      availableRamBeforeBytes: 1400 * 1024 * 1024,
      availableRamAfterLoadBytes: 920 * 1024 * 1024,
      availableRamAfterGenBytes: 880 * 1024 * 1024,
      thermalStatus: 'moderate',
      createdAt: 2,
    },
  ]);

  assert.equal(summary.sampleCount, 2);
  assert.equal(summary.avgLoadDurationMs, 1100);
  assert.equal(summary.avgTtftMs, 350);
  assert.equal(summary.avgTokensPerSecond, 11.5);
  assert.equal(summary.avgTotalDurationMs, 2200);
  assert.equal(summary.avgUnloadDurationMs, 140);
  assert.equal(summary.minAvailableRamAfterLoadBytes, 900 * 1024 * 1024);
  assert.equal(summary.peakRamDeltaBytes, 550 * 1024 * 1024);
  assert.equal(summary.worstThermalStatus, 'moderate');
  assert.equal(summary.errorCount, 0);
});
