import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  NXOFF_SYSTEM_PROMPT,
  DEFAULT_GENERATION_OPTIONS,
  buildPromptMessages,
} = require('../.test-dist/chatConfig.js');

test('system prompt and generation options enforce offline conversational behaviour', () => {
  assert.match(NXOFF_SYSTEM_PROMPT, /no internet access/i);
  assert.match(NXOFF_SYSTEM_PROMPT, /Never repeat the user's question/i);
  assert.ok(DEFAULT_GENERATION_OPTIONS.repeatPenalty >= 1.1);
  assert.ok(DEFAULT_GENERATION_OPTIONS.temperature > 0 && DEFAULT_GENERATION_OPTIONS.temperature <= 0.6);
});

test('buildPromptMessages prepends system prompt and caps history to last 8 turns', () => {
  const history = Array.from({ length: 12 }, (_, idx) => ({
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `msg-${idx}`,
  }));

  const prompt = buildPromptMessages(history);
  assert.equal(prompt[0].role, 'system');
  assert.equal(prompt.length, 9);
  assert.equal(prompt[1].content, 'msg-4');
  assert.equal(prompt[8].content, 'msg-11');
});
