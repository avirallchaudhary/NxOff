import type { BenchmarkRecord, DeviceThermalStatus } from '@nxoff/shared-types';

export interface StandardizedPrompt {
  id: string;
  label: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  expectedPattern?: string;
}

export const STANDARDIZED_BENCHMARK_PROMPTS: readonly StandardizedPrompt[] = [
  {
    id: 'test-a-exact',
    label: 'Test A — Exact response',
    messages: [{ role: 'user', content: 'Reply with exactly this text and nothing else: OK' }],
    expectedPattern: 'OK',
  },
  {
    id: 'test-b-math',
    label: 'Test B — Basic arithmetic',
    messages: [{ role: 'user', content: 'What is 12 multiplied by 8? Give only the answer.' }],
    expectedPattern: '96',
  },
  {
    id: 'test-c-indian-fact',
    label: 'Test C — Indian factual knowledge',
    messages: [{ role: 'user', content: 'When is Gandhi Jayanti celebrated in India?' }],
    expectedPattern: '2 October',
  },
  {
    id: 'test-d-hindi',
    label: 'Test D — Hindi',
    messages: [{ role: 'user', content: 'भारत की राजधानी क्या है? एक वाक्य में जवाब दो।' }],
    expectedPattern: 'नई दिल्ली',
  },
  {
    id: 'test-e-hinglish',
    label: 'Test E — Hinglish',
    messages: [
      { role: 'user', content: 'Photosynthesis kya hota hai? Simple Hinglish mein explain karo.' },
    ],
  },
  {
    id: 'test-f-reasoning',
    label: 'Test F — Reasoning',
    messages: [
      {
        role: 'user',
        content: 'A shop has 10 apples. It sells 3 and buys 5 more. How many apples does it have now?',
      },
    ],
    expectedPattern: '12',
  },
  {
    id: 'test-g-instruction',
    label: 'Test G — Instruction following',
    messages: [{ role: 'user', content: 'Give exactly three bullet points explaining offline AI.' }],
  },
  {
    id: 'test-h-conversation',
    label: 'Test H — Conversation',
    messages: [
      { role: 'user', content: 'Hi' },
      { role: 'assistant', content: 'Hello! How can I help you today?' },
      { role: 'user', content: 'What can you help me with?' },
    ],
  },
];

export interface BenchmarkSummary {
  sampleCount: number;
  avgLoadDurationMs: number;
  avgTtftMs: number;
  avgTokensPerSecond: number;
  avgTotalDurationMs: number;
  avgUnloadDurationMs: number | null;
  minAvailableRamAfterLoadBytes: number | null;
  peakRamDeltaBytes: number | null;
  worstThermalStatus: DeviceThermalStatus;
  errorCount: number;
}

const THERMAL_SEVERITY: Record<DeviceThermalStatus, number> = {
  unavailable: 0,
  nominal: 1,
  light: 2,
  moderate: 3,
  severe: 4,
  critical: 5,
};

export function summarizeBenchmarks(records: readonly BenchmarkRecord[]): BenchmarkSummary {
  if (records.length === 0) {
    return {
      sampleCount: 0,
      avgLoadDurationMs: 0,
      avgTtftMs: 0,
      avgTokensPerSecond: 0,
      avgTotalDurationMs: 0,
      avgUnloadDurationMs: null,
      minAvailableRamAfterLoadBytes: null,
      peakRamDeltaBytes: null,
      worstThermalStatus: 'unavailable',
      errorCount: 0,
    };
  }

  let loadSum = 0;
  let ttftSum = 0;
  let tpsSum = 0;
  let totalSum = 0;
  let unloadSum = 0;
  let unloadCount = 0;
  let minRamAfterLoad: number | null = null;
  let peakRamDelta: number | null = null;
  let worstThermal: DeviceThermalStatus = 'unavailable';
  let errorCount = 0;

  for (const r of records) {
    loadSum += r.loadDurationMs;
    ttftSum += r.ttftMs;
    tpsSum += r.tokensPerSecond;
    totalSum += r.totalDurationMs;

    if (typeof r.unloadDurationMs === 'number') {
      unloadSum += r.unloadDurationMs;
      unloadCount += 1;
    }

    if (typeof r.availableRamAfterLoadBytes === 'number') {
      minRamAfterLoad =
        minRamAfterLoad === null
          ? r.availableRamAfterLoadBytes
          : Math.min(minRamAfterLoad, r.availableRamAfterLoadBytes);
    }

    if (
      typeof r.availableRamBeforeBytes === 'number' &&
      typeof r.availableRamAfterGenBytes === 'number'
    ) {
      const delta = Math.max(0, r.availableRamBeforeBytes - r.availableRamAfterGenBytes);
      peakRamDelta = peakRamDelta === null ? delta : Math.max(peakRamDelta, delta);
    }

    if (r.thermalStatus && THERMAL_SEVERITY[r.thermalStatus] > THERMAL_SEVERITY[worstThermal]) {
      worstThermal = r.thermalStatus;
    }

    if (r.error) {
      errorCount += 1;
    }
  }

  const n = records.length;
  return {
    sampleCount: n,
    avgLoadDurationMs: Math.round(loadSum / n),
    avgTtftMs: Math.round(ttftSum / n),
    avgTokensPerSecond: Number((tpsSum / n).toFixed(2)),
    avgTotalDurationMs: Math.round(totalSum / n),
    avgUnloadDurationMs: unloadCount > 0 ? Math.round(unloadSum / unloadCount) : null,
    minAvailableRamAfterLoadBytes: minRamAfterLoad,
    peakRamDeltaBytes: peakRamDelta,
    worstThermalStatus: worstThermal,
    errorCount,
  };
}
