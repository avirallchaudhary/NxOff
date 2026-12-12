import * as SQLite from 'expo-sqlite';
import type {
  BenchmarkRecord,
  ChatMessage,
  Conversation,
  DeviceThermalStatus,
  MessageRole,
} from '@nxoff/shared-types';

let dbInstance: SQLite.SQLiteDatabase | null = null;

function getDb(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync('nxoff.db');
    dbInstance.execSync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY NOT NULL,
        title TEXT NOT NULL,
        model_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY NOT NULL,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        tokens_per_second REAL,
        FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_messages_conv_time ON messages(conversation_id, created_at);
      CREATE TABLE IF NOT EXISTS preferences (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS benchmarks (
        id TEXT PRIMARY KEY NOT NULL,
        model_id TEXT NOT NULL,
        model_name TEXT NOT NULL,
        gguf_size_bytes INTEGER NOT NULL,
        context_length INTEGER NOT NULL,
        threads INTEGER NOT NULL,
        download_duration_ms REAL,
        validation_duration_ms REAL,
        load_duration_ms REAL NOT NULL,
        ttft_ms REAL NOT NULL,
        tokens_per_second REAL NOT NULL,
        total_duration_ms REAL NOT NULL,
        unload_duration_ms REAL,
        available_ram_before_bytes REAL,
        available_ram_after_load_bytes REAL,
        available_ram_after_gen_bytes REAL,
        thermal_status TEXT,
        prompt_id TEXT,
        error TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_benchmarks_model_time ON benchmarks(model_id, created_at);
    `);
  }
  return dbInstance;
}

export function getPreference(key: string): string | null {
  const row = getDb().getFirstSync<{ value: string }>(
    'SELECT value FROM preferences WHERE key = ?',
    [key]
  );
  return row?.value ?? null;
}

export function setPreference(key: string, value: string): void {
  getDb().runSync(
    'INSERT INTO preferences (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value]
  );
}

export function listConversations(): Conversation[] {
  return getDb().getAllSync<Conversation>(
    'SELECT id, title, model_id AS modelId, created_at AS createdAt, updated_at AS updatedAt FROM conversations ORDER BY updated_at DESC'
  );
}

export function createConversation(id: string, title: string, modelId: string): Conversation {
  const now = Date.now();
  getDb().runSync(
    'INSERT INTO conversations (id, title, model_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    [id, title, modelId, now, now]
  );
  return { id, title, modelId, createdAt: now, updatedAt: now };
}

export function updateConversationTitle(id: string, title: string): void {
  getDb().runSync('UPDATE conversations SET title = ?, updated_at = ? WHERE id = ?', [
    title,
    Date.now(),
    id,
  ]);
}

export function deleteConversation(id: string): void {
  getDb().runSync('DELETE FROM messages WHERE conversation_id = ?', [id]);
  getDb().runSync('DELETE FROM conversations WHERE id = ?', [id]);
}

export function clearConversationMessages(conversationId: string): void {
  getDb().runSync('DELETE FROM messages WHERE conversation_id = ?', [conversationId]);
  getDb().runSync('UPDATE conversations SET updated_at = ? WHERE id = ?', [
    Date.now(),
    conversationId,
  ]);
}

export function getMessages(conversationId: string): ChatMessage[] {
  const rows = getDb().getAllSync<{
    id: string;
    conversationId: string;
    role: string;
    content: string;
    createdAt: number;
    tokensPerSecond: number | null;
  }>(
    'SELECT id, conversation_id AS conversationId, role, content, created_at AS createdAt, tokens_per_second AS tokensPerSecond FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
    [conversationId]
  );
  return rows.map((r) => ({
    id: r.id,
    conversationId: r.conversationId,
    role: r.role as MessageRole,
    content: r.content,
    createdAt: r.createdAt,
    tokensPerSecond: r.tokensPerSecond ?? undefined,
  }));
}

export function saveMessage(msg: ChatMessage): void {
  getDb().runSync(
    'INSERT OR REPLACE INTO messages (id, conversation_id, role, content, created_at, tokens_per_second) VALUES (?, ?, ?, ?, ?, ?)',
    [
      msg.id,
      msg.conversationId,
      msg.role,
      msg.content,
      msg.createdAt,
      msg.tokensPerSecond ?? null,
    ]
  );
  getDb().runSync('UPDATE conversations SET updated_at = ? WHERE id = ?', [
    msg.createdAt,
    msg.conversationId,
  ]);
}

export function deleteMessage(id: string): void {
  getDb().runSync('DELETE FROM messages WHERE id = ?', [id]);
}

export function saveBenchmark(record: BenchmarkRecord): void {
  getDb().runSync(
    `INSERT OR REPLACE INTO benchmarks (
      id, model_id, model_name, gguf_size_bytes, context_length, threads,
      download_duration_ms, validation_duration_ms, load_duration_ms, ttft_ms,
      tokens_per_second, total_duration_ms, unload_duration_ms,
      available_ram_before_bytes, available_ram_after_load_bytes,
      available_ram_after_gen_bytes, thermal_status, prompt_id, error, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.modelId,
      record.modelName,
      record.ggufSizeBytes,
      record.contextLength,
      record.threads,
      record.downloadDurationMs ?? null,
      record.validationDurationMs ?? null,
      record.loadDurationMs,
      record.ttftMs,
      record.tokensPerSecond,
      record.totalDurationMs,
      record.unloadDurationMs ?? null,
      record.availableRamBeforeBytes ?? null,
      record.availableRamAfterLoadBytes ?? null,
      record.availableRamAfterGenBytes ?? null,
      record.thermalStatus ?? null,
      record.promptId ?? null,
      record.error ?? null,
      record.createdAt,
    ]
  );
}

export function listBenchmarks(modelId?: string): BenchmarkRecord[] {
  const query = modelId
    ? `SELECT id, model_id AS modelId, model_name AS modelName, gguf_size_bytes AS ggufSizeBytes,
       context_length AS contextLength, threads, download_duration_ms AS downloadDurationMs,
       validation_duration_ms AS validationDurationMs, load_duration_ms AS loadDurationMs,
       ttft_ms AS ttftMs, tokens_per_second AS tokensPerSecond, total_duration_ms AS totalDurationMs,
       unload_duration_ms AS unloadDurationMs, available_ram_before_bytes AS availableRamBeforeBytes,
       available_ram_after_load_bytes AS availableRamAfterLoadBytes,
       available_ram_after_gen_bytes AS availableRamAfterGenBytes, thermal_status AS thermalStatus,
       prompt_id AS promptId, error, created_at AS createdAt
       FROM benchmarks WHERE model_id = ? ORDER BY created_at DESC`
    : `SELECT id, model_id AS modelId, model_name AS modelName, gguf_size_bytes AS ggufSizeBytes,
       context_length AS contextLength, threads, download_duration_ms AS downloadDurationMs,
       validation_duration_ms AS validationDurationMs, load_duration_ms AS loadDurationMs,
       ttft_ms AS ttftMs, tokens_per_second AS tokensPerSecond, total_duration_ms AS totalDurationMs,
       unload_duration_ms AS unloadDurationMs, available_ram_before_bytes AS availableRamBeforeBytes,
       available_ram_after_load_bytes AS availableRamAfterLoadBytes,
       available_ram_after_gen_bytes AS availableRamAfterGenBytes, thermal_status AS thermalStatus,
       prompt_id AS promptId, error, created_at AS createdAt
       FROM benchmarks ORDER BY created_at DESC`;

  const rows = modelId
    ? getDb().getAllSync<BenchmarkRecord & { thermalStatus: string | null }>(query, [modelId])
    : getDb().getAllSync<BenchmarkRecord & { thermalStatus: string | null }>(query);

  return rows.map((r) => ({
    ...r,
    thermalStatus: (r.thermalStatus as DeviceThermalStatus | null) ?? undefined,
  }));
}

export function clearBenchmarks(): void {
  getDb().runSync('DELETE FROM benchmarks');
}
