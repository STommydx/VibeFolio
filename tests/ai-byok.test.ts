import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ByokKeyVault,
  PBKDF2_ITERATIONS,
  VAULT_STORAGE_KEY,
  clearSessionConfig,
  decryptStringAesGcm,
  deleteEncryptedVault,
  encryptStringAesGcm,
  getSessionConfig,
  hasEncryptedVault,
  setSessionConfig,
  unlockEncryptedConfig,
  type EncryptedVaultEnvelope,
  type KeyValueStorage,
} from '../src/ai/vault';
import {
  ANTHROPIC_VERSION,
  DEFAULT_MODELS,
  buildProviderRequest,
  callByokLlm,
  extractJsonFromLlm,
} from '../src/ai/providers';
import { verifySingleClaim, verifyTailoringGrounding } from '../src/ai/grounding';
import {
  applyApprovedTailoring,
  generateGuidedFollowUp,
  parseResumeWithAI,
  tailorResumeToJobDescription,
} from '../src/ai/workflows';
import { SAMPLE_MAIN_PROFILE } from '../src/data/sampleProfiles';
import type { AIProviderConfig, TailoringProposal } from '../src/types/career';

function createMemoryStorage(): KeyValueStorage & { dump: () => Record<string, string> } {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    dump: () => Object.fromEntries(store.entries()),
  };
}

describe('BYOK WebCrypto AES-GCM Key Vault', () => {
  beforeEach(() => {
    clearSessionConfig();
  });

  afterEach(() => {
    clearSessionConfig();
  });

  it('round-trips strings via PBKDF2 (120k iterations) + AES-GCM with fresh random salt & IV', async () => {
    const secret = 'sk-test-secret-key-with-unicode-陳思涵-9942';
    const passphrase = 'correct-horse-battery-staple';

    const encrypted1 = await encryptStringAesGcm(secret, passphrase);
    const encrypted2 = await encryptStringAesGcm(secret, passphrase);

    expect(encrypted1).not.toContain(secret);
    expect(encrypted1).not.toBe(encrypted2);

    const env1 = JSON.parse(encrypted1) as EncryptedVaultEnvelope;
    const env2 = JSON.parse(encrypted2) as EncryptedVaultEnvelope;

    expect(env1.v).toBe(1);
    expect(env1.alg).toBe('AES-GCM');
    expect(env1.kdf).toBe('PBKDF2-SHA256');
    expect(env1.iterations).toBe(PBKDF2_ITERATIONS);
    expect(env1.iterations).toBe(120_000);
    expect(env1.salt).not.toBe(env2.salt);
    expect(env1.iv).not.toBe(env2.iv);
    expect(Buffer.from(env1.salt, 'base64').byteLength).toBe(16);
    expect(Buffer.from(env1.iv, 'base64').byteLength).toBe(12);

    const decrypted1 = await decryptStringAesGcm(encrypted1, passphrase);
    const decrypted2 = await decryptStringAesGcm(encrypted2, passphrase);
    expect(decrypted1).toBe(secret);
    expect(decrypted2).toBe(secret);
  });

  it('rejects wrong passphrase and tampered ciphertext', async () => {
    const encrypted = await encryptStringAesGcm('sk-ant-api03-very-secret', 'right-passphrase');

    await expect(decryptStringAesGcm(encrypted, 'wrong-passphrase')).rejects.toThrow(
      /incorrect passphrase|corrupted/i
    );

    const env = JSON.parse(encrypted) as EncryptedVaultEnvelope;
    const rawBytes = Buffer.from(env.ciphertext, 'base64');
    if (rawBytes[0] === undefined) {
      throw new Error('Expected non-empty ciphertext buffer');
    }
    rawBytes[0] ^= 0xff;
    env.ciphertext = rawBytes.toString('base64');

    await expect(decryptStringAesGcm(JSON.stringify(env), 'right-passphrase')).rejects.toThrow(
      /incorrect passphrase|corrupted/i
    );
  });

  it('manages session memory by default and opt-in encrypted storage persistence', async () => {
    const storage = createMemoryStorage();
    const config: AIProviderConfig = {
      provider: 'anthropic',
      model: DEFAULT_MODELS.anthropic,
      apiKey: 'sk-ant-live-1234567890',
    };

    // Session memory only
    setSessionConfig(config);
    const loaded = getSessionConfig();
    expect(loaded).toEqual(config);
    expect(hasEncryptedVault(storage)).toBe(false);

    // Mutating returned object does not mutate vault state
    if (loaded) loaded.apiKey = 'mutated';
    expect(getSessionConfig()?.apiKey).toBe('sk-ant-live-1234567890');

    // Opt-in encrypted persistence
    await ByokKeyVault.saveEncryptedConfig(config, 'my-vault-passphrase', storage);
    expect(hasEncryptedVault(storage)).toBe(true);
    const rawStored = storage.getItem(VAULT_STORAGE_KEY);
    expect(rawStored).toBeTruthy();
    expect(rawStored).not.toContain('sk-ant-live-1234567890');

    // Simulate reload: clear session memory, then unlock with passphrase
    clearSessionConfig();
    expect(getSessionConfig()).toBeNull();

    await expect(unlockEncryptedConfig('wrong-pass', storage)).rejects.toThrow();
    expect(getSessionConfig()).toBeNull();

    const unlocked = await unlockEncryptedConfig('my-vault-passphrase', storage);
    expect(unlocked).toEqual(config);
    expect(getSessionConfig()).toEqual(config);

    // Delete encrypted vault
    deleteEncryptedVault(storage);
    expect(hasEncryptedVault(storage)).toBe(false);
  });
});

describe('BYOK Provider Request Builders, Client Calls & JSON Extractor', () => {
  it('builds OpenAI browser-direct chat completions request', () => {
    const spec = buildProviderRequest(
      { provider: 'openai', model: '', apiKey: 'sk-openai-123' },
      'sys prompt',
      'user prompt',
      { jsonMode: true }
    );
    expect(spec.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(spec.method).toBe('POST');
    expect(spec.headers['Authorization']).toBe('Bearer sk-openai-123');
    expect(spec.body.model).toBe(DEFAULT_MODELS.openai);
    expect(spec.body.response_format).toEqual({ type: 'json_object' });
  });

  it('builds Anthropic browser-direct request with required browser access header', () => {
    const spec = buildProviderRequest(
      { provider: 'anthropic', model: 'claude-sonnet-4-20250514', apiKey: 'sk-ant-999' },
      'sys prompt',
      'user prompt'
    );
    expect(spec.url).toBe('https://api.anthropic.com/v1/messages');
    expect(spec.headers['x-api-key']).toBe('sk-ant-999');
    expect(spec.headers['anthropic-version']).toBe(ANTHROPIC_VERSION);
    expect(spec.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(spec.body.system).toBe('sys prompt');
  });

  it('builds Gemini generateContent request with model in endpoint path', () => {
    const spec = buildProviderRequest(
      { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: 'AIza-test-key' },
      'sys prompt',
      'user prompt',
      { jsonMode: true }
    );
    expect(spec.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(spec.headers['x-goog-api-key']).toBe('AIza-test-key');
    expect(spec.url).not.toContain('AIza-test-key');
    expect((spec.body.generationConfig as Record<string, unknown>).responseMimeType).toBe('application/json');
  });

  it('builds Custom OpenAI-compatible request normalizing base URL and optional auth', () => {
    const specWithKey = buildProviderRequest(
      {
        provider: 'custom',
        model: 'qwen-2.5-72b',
        apiKey: 'or-key-42',
        baseUrl: 'https://openrouter.ai/api/v1///',
      },
      'sys',
      'usr'
    );
    expect(specWithKey.url).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(specWithKey.headers['Authorization']).toBe('Bearer or-key-42');

    const localOllama = buildProviderRequest(
      {
        provider: 'custom',
        model: 'llama3.3',
        apiKey: '',
        baseUrl: 'http://localhost:11434/v1/chat/completions',
      },
      'sys',
      'usr'
    );
    expect(localOllama.url).toBe('http://localhost:11434/v1/chat/completions');
    expect(localOllama.headers['Authorization']).toBeUndefined();

    expect(() =>
      buildProviderRequest(
        { provider: 'custom', model: 'x', apiKey: '', baseUrl: 'javascript:alert(1)' },
        'sys',
        'usr'
      )
    ).toThrow(/http:\/\/ or https:\/\//i);
  });

  it('parses responses cleanly across providers via callByokLlm', async () => {
    const mockFetch = vi.fn<typeof fetch>();

    // Anthropic
    mockFetch.mockResolvedValueOnce(
      new Response(JSON.stringify({ content: [{ type: 'text', text: '{"ok":true}' }] }), { status: 200 })
    );
    const antRes = await callByokLlm(
      { provider: 'anthropic', model: 'claude-sonnet-4-20250514', apiKey: 'sk-ant' },
      'sys',
      'usr',
      { fetchImpl: mockFetch }
    );
    expect(antRes).toBe('{"ok":true}');

    // Gemini
    mockFetch.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"gemini":1}' }] } }] }),
        { status: 200 }
      )
    );
    const gemRes = await callByokLlm(
      { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: 'AIza-1' },
      'sys',
      'usr',
      { fetchImpl: mockFetch }
    );
    expect(gemRes).toBe('{"gemini":1}');
  });

  it('extracts JSON from raw JSON, fenced code blocks, and prose-wrapped text', () => {
    expect(extractJsonFromLlm('{"a":1,"b":[2,3]}')).toEqual({ a: 1, b: [2, 3] });
    expect(extractJsonFromLlm('Here is the result:\n```json\n{"status":"ok"}\n```\nHope this helps!')).toEqual({
      status: 'ok',
    });
    expect(
      extractJsonFromLlm('Sure! {"nested": {"text": "brace } inside string"}, "n": 42} Thanks.')
    ).toEqual({
      nested: { text: 'brace } inside string' },
      n: 42,
    });
    expect(() => extractJsonFromLlm('No JSON present here at all.')).toThrow();
  });
});

describe('Grounding Verifier (Anti-Hallucination Guardrail)', () => {
  it('passes real profile claims and valid paraphrases with real sourceItemIds', () => {
    const claim1 = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Reduced WebAssembly cold-start compilation latency by 68% through OPFS delta caching.',
      ['work-helix', 'skill-sys']
    );
    expect(claim1.grounded).toBe(true);
    expect(claim1.warning).toBeUndefined();

    const claim2 = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Engineered a Rust columnar trace ingester processing 18 TB/day while cutting memory usage by 41%.',
      ['work-kuroshio']
    );
    expect(claim2.grounded).toBe(true);
    expect(claim2.warning).toBeUndefined();

    const claim3 = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Co-PI on a $480,000 NSF grant advancing open-source WebAssembly compilers.',
      ['grant-nsf']
    );
    expect(claim3.grounded).toBe(true);
    expect(claim3.warning).toBeUndefined();
  });

  it('flags hallucinated metrics, percentages, currency, and mismatched units', () => {
    const inflatedPercent = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Cut cold-start WebAssembly compilation time by 92% via caching.',
      ['work-helix']
    );
    expect(inflatedPercent.grounded).toBe(false);
    expect(inflatedPercent.warning).toContain('92%');

    const fabricatedRevenue = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Generated $10M in annual recurring revenue and achieved 50x speedup.',
      ['work-helix']
    );
    expect(fabricatedRevenue.grounded).toBe(false);
    expect(fabricatedRevenue.warning).toContain('$10M');
    expect(fabricatedRevenue.warning).toContain('50x');

    // Profile has "14 production launches" — must NOT ground "14 years"
    const unitMismatch = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Distributed systems leader with 14 years of production engineering leadership.',
      ['work-helix']
    );
    expect(unitMismatch.grounded).toBe(false);
    expect(unitMismatch.warning).toContain('14 years');
  });

  it('flags hallucinated technologies/skills not present in master profile', () => {
    const hallucinatedTech = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Deployed microservices on Kubernetes and AWS Lambda managed with Terraform and Kafka.',
      ['work-helix']
    );
    expect(hallucinatedTech.grounded).toBe(false);
    expect(hallucinatedTech.warning).toContain('Kubernetes');
    expect(hallucinatedTech.warning).toContain('AWS');
    expect(hallucinatedTech.warning).toContain('Terraform');
    expect(hallucinatedTech.warning).toContain('Kafka');
  });

  it('flags non-existent or missing sourceItemIds', () => {
    const fakeId = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Architected a multi-region Raft metadata engine handling 1.4M ops/sec.',
      ['work-does-not-exist']
    );
    expect(fakeId.grounded).toBe(false);
    expect(fakeId.warning).toContain('work-does-not-exist');

    const missingId = verifySingleClaim(
      SAMPLE_MAIN_PROFILE,
      'Mentored 8 senior engineers.',
      []
    );
    expect(missingId.grounded).toBe(false);
    expect(missingId.warning).toMatch(/missing sourceItemIds/i);
  });

  it('verifies full TailoringProposal summary and workRewrites without mutating input', () => {
    const rawProposal: TailoringProposal = {
      targetRole: 'Principal Platform Engineer',
      suggestedSummary:
        'Staff systems architect with 9+ years of Rust, WebAssembly, and Kubernetes experience.',
      summaryGrounded: true,
      workRewrites: [
        {
          workId: 'work-helix',
          company: 'Helix Compute Labs',
          position: 'Staff Systems Engineer',
          originalHighlights: SAMPLE_MAIN_PROFILE.work[0]?.highlights ?? [],
          proposedHighlights: [
            {
              text: 'Led multi-region Raft engine at 1.4M ops/sec and under 6.2ms p99 across 4 continents.',
              sourceItemIds: ['work-helix'],
              grounded: true,
            },
            {
              text: 'Reduced cloud bill by 75% using AWS EKS and Terraform.',
              sourceItemIds: ['work-helix', 'fake-src-9'],
              grounded: true,
            },
          ],
        },
      ],
      missingQualifications: ['Kubernetes / EKS administration'],
    };

    const verified = verifyTailoringGrounding(SAMPLE_MAIN_PROFILE, rawProposal);

    // Original input remains unmutated
    expect(rawProposal.summaryGrounded).toBe(true);
    expect(rawProposal.workRewrites[0]?.proposedHighlights[1]?.grounded).toBe(true);

    // Summary flagged for hallucinated Kubernetes
    expect(verified.summaryGrounded).toBe(false);
    expect(verified.summaryWarning).toContain('Kubernetes');

    // First bullet grounded, second bullet flagged for fake ID, metric, and skills
    const [b1, b2] = verified.workRewrites[0]?.proposedHighlights ?? [];
    expect(b1?.grounded).toBe(true);
    expect(b1?.warning).toBeUndefined();

    expect(b2?.grounded).toBe(false);
    expect(b2?.warning).toContain('fake-src-9');
    expect(b2?.warning).toContain('75%');
    expect(b2?.warning).toContain('AWS');
    expect(b2?.warning).toContain('Terraform');
  });
});

describe('AI Workflows & Selective Tailoring Application', () => {
  it('applyApprovedTailoring updates ONLY approved work IDs and optional summary immutably', () => {
    const proposal: TailoringProposal = {
      targetRole: 'Staff Infrastructure Engineer',
      suggestedSummary: 'Tailored distributed systems summary focusing on Raft and Rust.',
      summaryGrounded: true,
      workRewrites: [
        {
          workId: 'work-helix',
          company: 'Helix Compute Labs',
          position: 'Staff Systems Engineer',
          originalHighlights: SAMPLE_MAIN_PROFILE.work[0]?.highlights ?? [],
          proposedHighlights: [
            {
              text: 'Tailored Helix bullet 1 (1.4M ops/sec).',
              sourceItemIds: ['work-helix'],
              grounded: true,
            },
            {
              text: 'Tailored Helix bullet 2 (68% faster WASM).',
              sourceItemIds: ['work-helix'],
              grounded: true,
            },
          ],
        },
        {
          workId: 'work-kuroshio',
          company: 'Kuroshio Cloud Research (黒潮クラウド研究所)',
          position: 'Senior Distributed Systems Engineer',
          originalHighlights: SAMPLE_MAIN_PROFILE.work[1]?.highlights ?? [],
          proposedHighlights: [
            {
              text: 'Tailored Kuroshio bullet should NOT be applied.',
              sourceItemIds: ['work-kuroshio'],
              grounded: true,
            },
          ],
        },
      ],
      missingQualifications: [],
    };

    const originalSummary = SAMPLE_MAIN_PROFILE.basics.summary;
    const originalHelixHighlights = [...(SAMPLE_MAIN_PROFILE.work[0]?.highlights ?? [])];
    const originalKuroshioHighlights = [...(SAMPLE_MAIN_PROFILE.work[1]?.highlights ?? [])];

    // Apply ONLY work-helix and summary
    const appliedWithSummary = applyApprovedTailoring(
      SAMPLE_MAIN_PROFILE,
      proposal,
      ['work-helix'],
      true
    );

    expect(appliedWithSummary.basics.summary).toBe(proposal.suggestedSummary);
    expect(appliedWithSummary.work[0]?.highlights).toEqual([
      'Tailored Helix bullet 1 (1.4M ops/sec).',
      'Tailored Helix bullet 2 (68% faster WASM).',
    ]);
    expect(appliedWithSummary.work[1]?.highlights).toEqual(originalKuroshioHighlights);

    // Ensure original profile was NOT mutated
    expect(SAMPLE_MAIN_PROFILE.basics.summary).toBe(originalSummary);
    expect(SAMPLE_MAIN_PROFILE.work[0]?.highlights).toEqual(originalHelixHighlights);

    // Apply with applySummary = false
    const appliedWithoutSummary = applyApprovedTailoring(
      SAMPLE_MAIN_PROFILE,
      proposal,
      ['work-helix'],
      false
    );
    expect(appliedWithoutSummary.basics.summary).toBe(originalSummary);
    expect(appliedWithoutSummary.work[0]?.highlights).toHaveLength(2);
  });

  it('tailorResumeToJobDescription automatically runs grounding verification and strips private compensation', async () => {
    let capturedBody = '';
    const mockFetch: typeof fetch = async (_input, init) => {
      capturedBody = String(init?.body ?? '');
      const llmJson = {
        targetRole: 'Staff Rust Engineer',
        suggestedSummary: 'Systems engineer with 9+ years in Rust and WebAssembly.',
        workRewrites: [
          {
            workId: 'work-helix',
            company: 'Helix Compute Labs',
            position: 'Staff Systems Engineer',
            proposedHighlights: [
              {
                text: 'Cut WebAssembly cold-start latency by 68% with OPFS delta caching.',
                sourceItemIds: ['work-helix'],
              },
              {
                text: 'Scaled Snowflake and PySpark pipelines by 99% cost savings.',
                sourceItemIds: ['work-helix'],
              },
            ],
          },
        ],
        sectionOrderRecommendation: ['basics', 'work', 'skills', 'invalid-section'],
        missingQualifications: ['Snowflake data warehousing'],
      };
      return new Response(
        JSON.stringify({ choices: [{ message: { content: JSON.stringify(llmJson) } }] }),
        { status: 200 }
      );
    };

    const result = await tailorResumeToJobDescription(
      { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'sk-test' },
      SAMPLE_MAIN_PROFILE,
      'Looking for a Staff Rust & WebAssembly engineer with Snowflake experience.',
      { fetchImpl: mockFetch }
    );

    // Private compensation must NEVER be sent in the prompt to any external LLM
    expect(capturedBody).not.toContain('$410,000');
    expect(capturedBody).not.toContain('$295,000');

    expect(result.summaryGrounded).toBe(true);
    expect(result.sectionOrderRecommendation).toEqual(['basics', 'work', 'skills']);
    expect(result.workRewrites[0]?.proposedHighlights[0]?.grounded).toBe(true);
    expect(result.workRewrites[0]?.proposedHighlights[1]?.grounded).toBe(false);
    expect(result.workRewrites[0]?.proposedHighlights[1]?.warning).toContain('Snowflake');
    expect(result.workRewrites[0]?.proposedHighlights[1]?.warning).toContain('99%');
  });

  it('parseResumeWithAI and generateGuidedFollowUp normalize structured outputs safely', async () => {
    const parseFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '```json\n{"profile":{"basics":{"name":"Ada Lovelace","email":"ada@example.org","label":"Systems Researcher","summary":"Pioneer"},"work":[{"company":"Analytical Engine Labs","position":"Lead Mathematician","startDate":"1843","highlights":["Published first algorithm"]}],"publications":[{"title":"Notes on the Analytical Engine","authors":["Ada Lovelace"],"venue":"Scientific Memoirs","date":"1843","type":"JOURNAL"}]},"warnings":["Start month missing for work entry"]}\n```',
              },
            },
          ],
        }),
        { status: 200 }
      );

    const parsed = await parseResumeWithAI(
      { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'sk-test' },
      'Ada Lovelace — Analytical Engine Labs ...',
      { fetchImpl: parseFetch }
    );

    expect(parsed.profile.basics.name).toBe('Ada Lovelace');
    expect(parsed.profile.work[0]?.id).toBe('work-1');
    expect(parsed.profile.publications[0]?.type).toBe('journal');
    expect(parsed.profile.grants).toEqual([]);
    expect(parsed.warnings).toContain('Start month missing for work entry');

    const guidedFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  reply: 'Great! I drafted a project entry for ZeroCopy-KV.',
                  suggestedPatch: {
                    projects: [
                      {
                        name: 'ZeroCopy-KV',
                        description: 'Embedded Rust key-value store',
                        highlights: ['Sub-millisecond reads'],
                        keywords: ['Rust'],
                      },
                    ],
                  },
                  nextPrompt: 'What throughput (ops/sec) or benchmark latency did ZeroCopy-KV achieve?',
                }),
              },
            },
          ],
        }),
        { status: 200 }
      );

    const followUp = await generateGuidedFollowUp(
      { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'sk-test' },
      SAMPLE_MAIN_PROFILE,
      'I built ZeroCopy-KV, an embedded Rust key-value store with sub-millisecond reads.',
      'projects',
      { fetchImpl: guidedFetch }
    );

    expect(followUp.reply).toContain('ZeroCopy-KV');
    expect(followUp.suggestedPatch?.projects?.[0]?.id).toBe('proj-1');
    expect(followUp.nextPrompt).toContain('throughput');
  });
});
