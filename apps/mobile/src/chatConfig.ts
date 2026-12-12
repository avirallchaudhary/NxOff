import type { ChatMessage } from '@nxoff/shared-types';

export const NXOFF_SYSTEM_PROMPT =
  'You are NxOff, a helpful and concise offline AI assistant running locally on this phone with no internet access. ' +
  'Reply naturally and warmly to greetings without generic phrases like "How can I assist you today?". ' +
  'Never repeat the user\'s question. Answer directly first, keep replies concise, and match the user\'s language when you can. ' +
  'If you are unsure or do not know a fact, date, or statistic, say so honestly instead of guessing. Never claim to have internet access or live information.';

export const DEFAULT_GENERATION_OPTIONS = {
  maxTokens: 256,
  temperature: 0.4,
  topP: 0.9,
  topK: 40,
  repeatPenalty: 1.15,
} as const;

export function buildPromptMessages(
  history: readonly Pick<ChatMessage, 'role' | 'content'>[],
  systemPrompt: string = NXOFF_SYSTEM_PROMPT
): Array<{ role: 'system' | 'user' | 'assistant'; content: string }> {
  const recent = history
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .slice(-8)
    .map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));

  return [{ role: 'system', content: systemPrompt }, ...recent];
}
