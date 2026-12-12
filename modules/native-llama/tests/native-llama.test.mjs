import assert from 'node:assert/strict';
import test from 'node:test';
import Module, { createRequire } from 'node:module';

const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'expo-modules-core') {
    return {
      requireNativeModule() {
        throw new Error('Native module not available in Node test');
      },
    };
  }
  return origLoad.apply(this, arguments);
};

const require = createRequire(import.meta.url);
const { createLocalAIEngine, NativeLlamaError } = require('../.test-dist/index.js');

function createMockBinding() {
  let state = 'uninitialized';
  let modelPath = null;
  let stopRequested = false;
  const activeListeners = new Set();
  const importListeners = new Set();
  const importedModels = new Map();
  let failLoadWith = null;
  let failGenerateWith = null;
  let nextImportOutcome = 'success';

  const binding = {
    async initialize() {
      if (state === 'uninitialized') {
        state = 'idle';
      }
    },
    async loadModel(path, _options) {
      if (state === 'uninitialized') {
        throw Object.assign(new Error('Not initialized'), { code: 'NOT_INITIALIZED' });
      }
      if (failLoadWith) {
        state = 'error';
        throw Object.assign(new Error(failLoadWith.message), { code: failLoadWith.code });
      }
      modelPath = path;
      state = 'ready';
    },
    async generate(messages, options) {
      if (state !== 'ready') {
        throw Object.assign(new Error('Model not loaded'), { code: 'MODEL_NOT_LOADED' });
      }
      if (failGenerateWith) {
        state = 'error';
        throw Object.assign(new Error(failGenerateWith.message), { code: failGenerateWith.code });
      }
      state = 'generating';
      stopRequested = false;

      const tokens = ['Hello', ' ', 'offline', ' ', 'world'];
      const emitted = [];
      for (const tok of tokens) {
        if (stopRequested) {
          break;
        }
        emitted.push(tok);
        for (const listener of activeListeners) {
          listener({ token: tok });
        }
        if (options.maxTokens && emitted.length >= options.maxTokens) {
          break;
        }
        await Promise.resolve();
      }

      state = 'ready';
      return {
        text: emitted.join(''),
        tokensGenerated: emitted.length,
        promptTokens: messages.length * 4,
        durationMs: 50,
        timeToFirstTokenMs: 12,
        tokensPerSecond: (emitted.length * 1000) / 50,
        stoppedByUser: stopRequested,
        finishReason: stopRequested ? 'cancelled' : 'stop',
      };
    },
    async stopGeneration() {
      stopRequested = true;
    },
    async unloadModel() {
      modelPath = null;
      if (state !== 'uninitialized') {
        state = 'idle';
      }
    },
    async getStatus() {
      return { state, modelPath, errorCode: null, errorMessage: null };
    },
    async getSystemInfo() {
      return 'ARM64 CPU mock';
    },
    async getDeviceCapabilities() {
      return {
        totalPhysicalRamBytes: 4 * 1024 * 1024 * 1024,
        availableRamBytes: 2 * 1024 * 1024 * 1024,
        memoryClassMb: 256,
        largeMemoryClassMb: 512,
        lowMemory: false,
        availableInternalStorageBytes: 20 * 1024 * 1024 * 1024,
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
    },
    async importGgufModel() {
      if (nextImportOutcome === 'cancelled') {
        throw Object.assign(new Error('Model import was cancelled'), { code: 'IMPORT_CANCELLED' });
      }
      if (nextImportOutcome === 'invalid') {
        throw Object.assign(new Error('File failed GGUF header validation'), { code: 'INVALID_GGUF' });
      }
      if (importedModels.has('tiny.gguf')) {
        throw Object.assign(new Error('Model already imported: tiny.gguf'), { code: 'DUPLICATE_MODEL' });
      }
      for (const listener of importListeners) {
        listener({ filename: 'tiny.gguf', bytesCopied: 1024, totalBytes: 1024, progress: 1 });
      }
      const info = {
        id: 'tiny',
        filename: 'tiny.gguf',
        path: '/data/user/0/com.nxoff.mobile/files/models/tiny.gguf',
        sizeBytes: 1024,
        importedAt: Date.now(),
        metadata: {
          valid: true,
          version: 3,
          tensorCount: 10,
          kvCount: 5,
          architecture: 'llama',
          modelName: 'tiny',
          fileType: 15,
          contextLength: 1024,
        },
      };
      importedModels.set('tiny.gguf', info);
      return info;
    },
    async cancelModelImport() {},
    async listImportedModels() {
      return Array.from(importedModels.values());
    },
    async deleteImportedModel(filenameOrPath) {
      const key = filenameOrPath.split('/').pop();
      return importedModels.delete(key);
    },
    async validateGgufFile(path) {
      return {
        valid: path.endsWith('.gguf'),
        version: 3,
        tensorCount: 10,
        kvCount: 5,
        architecture: 'llama',
        modelName: 'tiny',
        fileType: 15,
        contextLength: 1024,
      };
    },
    async downloadModel(modelId, url, filename, expectedSha256) {
      if (expectedSha256 === 'badhash') {
        throw Object.assign(new Error('Checksum mismatch'), { code: 'CHECKSUM_MISMATCH' });
      }
      const info = {
        id: modelId,
        filename,
        path: `/data/user/0/com.nxoff.mobile/files/models/${filename}`,
        sizeBytes: 2048,
        importedAt: Date.now(),
        metadata: {
          valid: true,
          version: 3,
          tensorCount: 10,
          kvCount: 5,
          architecture: 'llama',
          modelName: modelId,
          fileType: 15,
          contextLength: 1024,
        },
      };
      importedModels.set(filename, info);
      return info;
    },
    async cancelModelDownload() {},
    async copyToClipboard() {},
    addListener(eventName, listener) {
      if (eventName === 'onToken') {
        activeListeners.add(listener);
        return {
          remove() {
            activeListeners.delete(listener);
          },
        };
      }
      if (eventName === 'onImportProgress') {
        importListeners.add(listener);
        return {
          remove() {
            importListeners.delete(listener);
          },
        };
      }
      return { remove() {} };
    },
  };

  return {
    binding,
    getListenerCount: () => activeListeners.size,
    getImportListenerCount: () => importListeners.size,
    setNextImportOutcome: (outcome) => {
      nextImportOutcome = outcome;
    },
    setFailLoadWith: (err) => {
      failLoadWith = err;
    },
    setFailGenerateWith: (err) => {
      failGenerateWith = err;
    },
  };
}

test('initialize, repeated initialize, load, stream tokens, and unload lifecycle', async () => {
  const mock = createMockBinding();
  const engine = createLocalAIEngine(() => mock.binding);

  await engine.initialize();
  await engine.initialize();
  assert.equal((await engine.getStatus()).state, 'idle');

  await engine.loadModel('/data/local/tmp/model.gguf', { contextLength: 2048, threads: 4 });
  assert.equal((await engine.getStatus()).state, 'ready');

  const streamed = [];
  const res = await engine.generate(
    [{ role: 'user', content: 'Say hello' }],
    { maxTokens: 32 },
    (tok) => streamed.push(tok)
  );

  assert.equal(streamed.join(''), 'Hello offline world');
  assert.equal(res.text, 'Hello offline world');
  assert.equal(res.stoppedByUser, false);
  assert.equal(mock.getListenerCount(), 0);

  await engine.unloadModel();
  await engine.unloadModel();
  assert.equal((await engine.getStatus()).state, 'idle');
});

test('validates invalid model paths and generation arguments', async () => {
  const mock = createMockBinding();
  const engine = createLocalAIEngine(() => mock.binding);
  await engine.initialize();

  await assert.rejects(
    () => engine.loadModel('   '),
    (err) => err instanceof NativeLlamaError && err.code === 'INVALID_MODEL_PATH'
  );

  await assert.rejects(
    () => engine.loadModel('/data/model.gguf', { contextLength: -1 }),
    (err) => err instanceof NativeLlamaError && err.code === 'INVALID_ARGUMENT'
  );

  await assert.rejects(
    () => engine.generate([], {}, () => {}),
    (err) => err instanceof NativeLlamaError && err.code === 'INVALID_ARGUMENT'
  );
});

test('propagates native load and generation errors and cleans up listeners', async () => {
  const mock = createMockBinding();
  const engine = createLocalAIEngine(() => mock.binding);
  await engine.initialize();

  mock.setFailLoadWith({ code: 'MODEL_NOT_FOUND', message: 'Missing GGUF' });
  await assert.rejects(
    () => engine.loadModel('/missing.gguf'),
    (err) => err instanceof NativeLlamaError && err.code === 'MODEL_NOT_FOUND'
  );

  mock.setFailLoadWith(null);
  await engine.loadModel('/valid.gguf');
  mock.setFailGenerateWith({ code: 'OUT_OF_MEMORY', message: 'OOM' });

  await assert.rejects(
    () => engine.generate([{ role: 'user', content: 'Hi' }], {}, () => {}),
    (err) => err instanceof NativeLlamaError && err.code === 'OUT_OF_MEMORY'
  );
  assert.equal(mock.getListenerCount(), 0);
});

test('supports cancellation during streaming without leaving stale listeners', async () => {
  const mock = createMockBinding();
  const engine = createLocalAIEngine(() => mock.binding);
  await engine.initialize();
  await engine.loadModel('/valid.gguf');

  const tokens = [];
  const res = await engine.generate([{ role: 'user', content: 'Stream' }], {}, (tok) => {
    tokens.push(tok);
    if (tokens.length === 2) {
      void engine.stopGeneration();
    }
  });

  assert.equal(res.stoppedByUser, true);
  assert.equal(res.finishReason, 'cancelled');
  assert.equal(tokens.length, 2);
  assert.equal(mock.getListenerCount(), 0);
});

test('supports device capability query, GGUF import, duplicate rejection, and deletion', async () => {
  const mock = createMockBinding();
  const engine = createLocalAIEngine(() => mock.binding);

  const caps = await engine.getDeviceCapabilities();
  assert.equal(caps.model, 'moto g05');

  const progressEvents = [];
  const imported = await engine.importGgufModel((ev) => progressEvents.push(ev));
  assert.equal(imported.filename, 'tiny.gguf');
  assert.equal(progressEvents.length, 1);
  assert.equal(mock.getImportListenerCount(), 0);

  await assert.rejects(
    () => engine.importGgufModel(),
    (err) => err instanceof NativeLlamaError && err.code === 'DUPLICATE_MODEL'
  );

  const listed = await engine.listImportedModels();
  assert.equal(listed.length, 1);
  assert.equal(listed[0].path, '/data/user/0/com.nxoff.mobile/files/models/tiny.gguf');

  const validation = await engine.validateGgufFile(listed[0].path);
  assert.equal(validation.valid, true);

  assert.equal(await engine.deleteImportedModel('tiny.gguf'), true);
  assert.equal((await engine.listImportedModels()).length, 0);

  mock.setNextImportOutcome('cancelled');
  await assert.rejects(
    () => engine.importGgufModel(() => {}),
    (err) => err instanceof NativeLlamaError && err.code === 'IMPORT_CANCELLED'
  );
  assert.equal(mock.getImportListenerCount(), 0);

  mock.setNextImportOutcome('invalid');
  await assert.rejects(
    () => engine.importGgufModel(),
    (err) => err instanceof NativeLlamaError && err.code === 'INVALID_GGUF'
  );

  await assert.rejects(
    () => engine.deleteImportedModel('   '),
    (err) => err instanceof NativeLlamaError && err.code === 'INVALID_ARGUMENT'
  );

  await assert.rejects(
    () => engine.downloadModel('m1', 'http://insecure.example/m.gguf', 'm.gguf'),
    (err) => err instanceof NativeLlamaError && err.code === 'INVALID_ARGUMENT'
  );

  await assert.rejects(
    () => engine.downloadModel('m1', 'https://example.com/m.gguf', 'm.gguf', 'badhash'),
    (err) => err instanceof NativeLlamaError && err.code === 'CHECKSUM_MISMATCH'
  );

  const downloaded = await engine.downloadModel('m1', 'https://example.com/m.gguf', 'm.gguf', 'goodhash');
  assert.equal(downloaded.filename, 'm.gguf');
  await engine.copyToClipboard('copied text');
});
