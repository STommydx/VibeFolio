import type { CareerProfile, GroundedClaim, TailoringProposal } from '../types/career';

interface TechKeywordGroup {
  canonical: string;
  patterns: RegExp[];
}

function wordPattern(literal: string, caseSensitive = false): RegExp {
  const escaped = literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![A-Za-z0-9_+#.])${escaped}(?![A-Za-z0-9_+#])`, caseSensitive ? '' : 'i');
}

const TECH_KEYWORD_GROUPS: TechKeywordGroup[] = [
  // Programming languages
  { canonical: 'Rust', patterns: [wordPattern('rust')] },
  { canonical: 'TypeScript', patterns: [wordPattern('typescript')] },
  { canonical: 'JavaScript', patterns: [wordPattern('javascript'), wordPattern('ecmascript')] },
  { canonical: 'Python', patterns: [wordPattern('python')] },
  {
    canonical: 'Go',
    patterns: [
      wordPattern('golang'),
      /(?<![A-Za-z0-9_])Go(?![A-Za-z0-9_])(?!\s+(?:to|from|through|beyond|into|with|on|for|back|out|up|down)\b)/,
    ],
  },
  { canonical: 'C++', patterns: [/(?<![A-Za-z0-9_])c\+\+(?:\d{2})?(?![A-Za-z0-9_+])/i, wordPattern('CPP', true)] },
  { canonical: 'C#', patterns: [/(?<![A-Za-z0-9_])c#(?![A-Za-z0-9_])/i, wordPattern('csharp')] },
  { canonical: '.NET', patterns: [/(?<![A-Za-z0-9_])\.net(?![A-Za-z0-9_])/i, wordPattern('dotnet')] },
  { canonical: 'Java', patterns: [wordPattern('java')] },
  { canonical: 'Kotlin', patterns: [wordPattern('kotlin')] },
  { canonical: 'Swift', patterns: [wordPattern('swift')] },
  { canonical: 'Scala', patterns: [wordPattern('scala')] },
  { canonical: 'Ruby', patterns: [wordPattern('ruby')] },
  { canonical: 'PHP', patterns: [wordPattern('php')] },
  { canonical: 'Elixir', patterns: [wordPattern('elixir')] },
  { canonical: 'Erlang', patterns: [wordPattern('erlang')] },
  { canonical: 'Haskell', patterns: [wordPattern('haskell')] },
  { canonical: 'OCaml', patterns: [wordPattern('ocaml')] },
  { canonical: 'Zig', patterns: [wordPattern('zig')] },
  { canonical: 'Solidity', patterns: [wordPattern('solidity')] },

  // Cloud & DevOps / Infra
  { canonical: 'AWS', patterns: [wordPattern('AWS', true), wordPattern('amazon web services')] },
  { canonical: 'AWS Lambda', patterns: [wordPattern('aws lambda')] },
  { canonical: 'Amazon S3', patterns: [wordPattern('S3', true), wordPattern('amazon s3')] },
  { canonical: 'Amazon EC2', patterns: [wordPattern('EC2', true), wordPattern('amazon ec2')] },
  { canonical: 'Amazon EKS', patterns: [wordPattern('EKS', true)] },
  { canonical: 'Azure', patterns: [wordPattern('azure'), wordPattern('microsoft azure')] },
  {
    canonical: 'Google Cloud',
    patterns: [wordPattern('GCP', true), wordPattern('google cloud'), wordPattern('cloud run')],
  },
  { canonical: 'Kubernetes', patterns: [wordPattern('kubernetes'), wordPattern('k8s')] },
  { canonical: 'Docker', patterns: [wordPattern('docker')] },
  { canonical: 'Terraform', patterns: [wordPattern('terraform')] },
  { canonical: 'Ansible', patterns: [wordPattern('ansible')] },
  { canonical: 'Helm', patterns: [wordPattern('helm')] },
  { canonical: 'Istio', patterns: [wordPattern('istio')] },
  { canonical: 'Envoy', patterns: [wordPattern('envoy')] },
  { canonical: 'Prometheus', patterns: [wordPattern('prometheus')] },
  { canonical: 'Grafana', patterns: [wordPattern('grafana')] },
  { canonical: 'Datadog', patterns: [wordPattern('datadog')] },
  { canonical: 'OpenTelemetry', patterns: [wordPattern('opentelemetry'), wordPattern('otel')] },
  { canonical: 'Jenkins', patterns: [wordPattern('jenkins')] },
  { canonical: 'ArgoCD', patterns: [wordPattern('argocd'), wordPattern('argo cd')] },
  { canonical: 'GitHub Actions', patterns: [wordPattern('github actions')] },
  { canonical: 'Cloudflare', patterns: [wordPattern('cloudflare')] },
  { canonical: 'Firebase', patterns: [wordPattern('firebase'), wordPattern('firestore')] },
  { canonical: 'Firestore', patterns: [wordPattern('firestore')] },

  // Web & Mobile Frameworks
  { canonical: 'React', patterns: [wordPattern('react'), wordPattern('reactjs'), wordPattern('react.js')] },
  { canonical: 'React Native', patterns: [wordPattern('react native')] },
  { canonical: 'Next.js', patterns: [wordPattern('next.js'), wordPattern('nextjs')] },
  { canonical: 'Vue', patterns: [wordPattern('vue'), wordPattern('vue.js'), wordPattern('vuejs')] },
  { canonical: 'Angular', patterns: [wordPattern('angular')] },
  { canonical: 'Svelte', patterns: [wordPattern('svelte'), wordPattern('sveltekit')] },
  { canonical: 'Node.js', patterns: [wordPattern('node.js'), wordPattern('nodejs')] },
  { canonical: 'Tailwind CSS', patterns: [wordPattern('tailwind'), wordPattern('tailwindcss')] },
  { canonical: 'Django', patterns: [wordPattern('django')] },
  { canonical: 'FastAPI', patterns: [wordPattern('fastapi')] },
  { canonical: 'Flask', patterns: [wordPattern('flask')] },
  { canonical: 'Spring Boot', patterns: [wordPattern('spring boot')] },
  { canonical: 'Ruby on Rails', patterns: [wordPattern('rails'), wordPattern('ruby on rails')] },
  { canonical: 'Laravel', patterns: [wordPattern('laravel')] },
  { canonical: 'Flutter', patterns: [wordPattern('flutter')] },
  { canonical: 'iOS', patterns: [wordPattern('iOS', true)] },
  { canonical: 'Android', patterns: [wordPattern('android')] },

  // Databases & Streaming
  { canonical: 'PostgreSQL', patterns: [wordPattern('postgresql'), wordPattern('postgres')] },
  { canonical: 'MySQL', patterns: [wordPattern('mysql')] },
  { canonical: 'MongoDB', patterns: [wordPattern('mongodb'), wordPattern('mongo')] },
  { canonical: 'Redis', patterns: [wordPattern('redis')] },
  { canonical: 'DynamoDB', patterns: [wordPattern('dynamodb')] },
  { canonical: 'Cassandra', patterns: [wordPattern('cassandra')] },
  { canonical: 'ClickHouse', patterns: [wordPattern('clickhouse')] },
  { canonical: 'CockroachDB', patterns: [wordPattern('cockroachdb')] },
  { canonical: 'Spanner', patterns: [wordPattern('spanner')] },
  { canonical: 'Elasticsearch', patterns: [wordPattern('elasticsearch')] },
  { canonical: 'Snowflake', patterns: [wordPattern('snowflake')] },
  { canonical: 'BigQuery', patterns: [wordPattern('bigquery')] },
  { canonical: 'Databricks', patterns: [wordPattern('databricks')] },
  { canonical: 'Kafka', patterns: [wordPattern('kafka')] },
  { canonical: 'RabbitMQ', patterns: [wordPattern('rabbitmq')] },
  { canonical: 'Apache Spark', patterns: [wordPattern('spark'), wordPattern('pyspark')] },
  { canonical: 'Hadoop', patterns: [wordPattern('hadoop')] },
  { canonical: 'Apache Flink', patterns: [wordPattern('flink')] },
  { canonical: 'Airflow', patterns: [wordPattern('airflow')] },
  { canonical: 'GraphQL', patterns: [wordPattern('graphql')] },
  { canonical: 'gRPC', patterns: [wordPattern('grpc')] },

  // ML / AI / Systems / Typesetting / Crypto
  { canonical: 'PyTorch', patterns: [wordPattern('pytorch')] },
  { canonical: 'TensorFlow', patterns: [wordPattern('tensorflow')] },
  { canonical: 'JAX', patterns: [wordPattern('JAX', true)] },
  { canonical: 'CUDA', patterns: [wordPattern('CUDA', true)] },
  { canonical: 'Triton', patterns: [wordPattern('triton')] },
  { canonical: 'ONNX', patterns: [wordPattern('onnx'), wordPattern('onnx runtime')] },
  { canonical: 'vLLM', patterns: [wordPattern('vllm')] },
  { canonical: 'LangChain', patterns: [wordPattern('langchain')] },
  { canonical: 'Hugging Face', patterns: [wordPattern('hugging face'), wordPattern('huggingface')] },
  { canonical: 'Scikit-learn', patterns: [wordPattern('scikit-learn'), wordPattern('sklearn')] },
  { canonical: 'Pandas', patterns: [wordPattern('pandas')] },
  { canonical: 'NumPy', patterns: [wordPattern('numpy')] },
  { canonical: 'OpenCV', patterns: [wordPattern('opencv')] },
  { canonical: 'WebAssembly', patterns: [wordPattern('webassembly'), wordPattern('wasm')] },
  { canonical: 'eBPF', patterns: [wordPattern('ebpf')] },
  { canonical: 'Raft', patterns: [wordPattern('raft')] },
  { canonical: 'Paxos', patterns: [wordPattern('paxos')] },
  { canonical: 'CRDT', patterns: [wordPattern('crdt'), wordPattern('crdts')] },
  { canonical: 'Typst', patterns: [wordPattern('typst')] },
  { canonical: 'LaTeX', patterns: [wordPattern('latex'), wordPattern('xelatex'), wordPattern('pdflatex'), wordPattern('lualatex')] },
  { canonical: 'WebCrypto', patterns: [wordPattern('webcrypto')] },
  { canonical: 'OAuth', patterns: [wordPattern('oauth'), wordPattern('oauth 2.0')] },
  { canonical: 'AT Protocol', patterns: [wordPattern('at protocol'), wordPattern('atproto')] },
  { canonical: 'LLVM', patterns: [wordPattern('LLVM', true)] },
  { canonical: 'MLIR', patterns: [wordPattern('MLIR', true)] },
  { canonical: 'FPGA', patterns: [wordPattern('FPGA', true)] },
  { canonical: 'Verilog', patterns: [wordPattern('verilog')] },
  { canonical: 'WebGL', patterns: [wordPattern('webgl')] },
  { canonical: 'WebGPU', patterns: [wordPattern('webgpu')] },
  { canonical: 'Blockchain', patterns: [wordPattern('blockchain'), wordPattern('ethereum'), wordPattern('solana')] },

  // Compliance / Security frameworks
  { canonical: 'HIPAA', patterns: [wordPattern('HIPAA', true)] },
  { canonical: 'SOC 2', patterns: [wordPattern('SOC 2', true), wordPattern('SOC2', true)] },
  { canonical: 'ISO 27001', patterns: [wordPattern('ISO 27001', true)] },
  { canonical: 'FedRAMP', patterns: [wordPattern('fedramp')] },
  { canonical: 'PCI-DSS', patterns: [wordPattern('pci-dss'), wordPattern('pci dss')] },
  { canonical: 'GDPR', patterns: [wordPattern('GDPR', true)] },
];

interface ProfileIndex {
  itemTexts: Map<string, string>;
  fullText: string;
  entailedYears: Set<number>;
}

function collectStrings(value: unknown, skipKeys: Set<string>): string[] {
  if (typeof value === 'string') {
    return value.trim() ? [value] : [];
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      out.push(...collectStrings(item, skipKeys));
    }
    return out;
  }
  if (value && typeof value === 'object') {
    const out: string[] = [];
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (skipKeys.has(k)) continue;
      out.push(...collectStrings(v, skipKeys));
    }
    return out;
  }
  return [];
}

function extractYearFromDateString(dateStr: string | undefined): number | null {
  if (!dateStr) return null;
  if (/present|current|now/i.test(dateStr)) {
    return new Date().getUTCFullYear();
  }
  const m = dateStr.match(/\b(19\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : null;
}

function addDateRangeYears(target: Set<number>, startDate?: string, endDate?: string): void {
  const start = extractYearFromDateString(startDate);
  const end = extractYearFromDateString(endDate);
  if (start !== null) {
    target.add(start);
  }
  if (end !== null) {
    target.add(end);
  }
  if (start !== null && end !== null && end >= start && end - start <= 50) {
    for (let y = start; y <= end; y++) {
      target.add(y);
    }
  }
}

function buildProfileIndex(profile: CareerProfile): ProfileIndex {
  const itemTexts = new Map<string, string>();
  const entailedYears = new Set<number>();
  const skipPrivateKeys = new Set<string>(['compensation']);

  // Index basics & social profile items
  const basicsText = collectStrings(profile.basics, skipPrivateKeys).join(' ');
  itemTexts.set('basics', basicsText);
  for (const social of profile.basics.profiles ?? []) {
    if (social.id) {
      itemTexts.set(social.id, collectStrings(social, skipPrivateKeys).join(' '));
    }
  }

  const arraySections: Array<Array<{ id?: string; startDate?: string; endDate?: string; date?: string; filingDate?: string; issueDate?: string }>> = [
    profile.work ?? [],
    profile.education ?? [],
    profile.skills ?? [],
    profile.projects ?? [],
    profile.publications ?? [],
    profile.grants ?? [],
    profile.teaching ?? [],
    profile.talks ?? [],
    profile.patents ?? [],
    profile.service ?? [],
    profile.advising ?? [],
    profile.awards ?? [],
    profile.certificates ?? [],
    profile.volunteer ?? [],
    profile.languages ?? [],
    profile.interests ?? [],
    profile.references ?? [],
  ];

  const allParts: string[] = [basicsText];

  for (const list of arraySections) {
    for (const item of list) {
      const text = collectStrings(item, skipPrivateKeys).join(' ');
      allParts.push(text);
      if (item.id) {
        itemTexts.set(item.id, text);
      }
      addDateRangeYears(entailedYears, item.startDate, item.endDate);
      addDateRangeYears(entailedYears, item.date, item.date);
      addDateRangeYears(entailedYears, item.filingDate, item.issueDate);
    }
  }

  const fullText = allParts.join('\n');
  // Also harvest any 4-digit years explicitly written in text
  for (const m of fullText.matchAll(/\b(19\d{2}|20\d{2})\b/g)) {
    entailedYears.add(Number(m[1]));
  }

  return { itemTexts, fullText, entailedYears };
}

type MetricKind = 'currency' | 'percent' | 'multiplier' | 'ratio' | 'quantity';

interface ExtractedMetric {
  raw: string;
  kind: MetricKind;
  numericValue: number;
  unit?: string;
}

function parseScaledNumber(numPart: string, suffix?: string): number {
  const base = Number(numPart.replace(/,/g, ''));
  if (!Number.isFinite(base)) return NaN;
  const s = (suffix ?? '').toLowerCase();
  if (s === 'k' || s === 'thousand') return base * 1_000;
  if (s === 'm' || s === 'million') return base * 1_000_000;
  if (s === 'b' || s === 'billion') return base * 1_000_000_000;
  return base;
}

/**
 * Extracts concrete quantitative metrics (currency, percentages, multipliers, ratios,
 * scaled figures, latencies, throughput, team/user counts) from a text snippet.
 */
function extractMetrics(text: string): ExtractedMetric[] {
  const results: ExtractedMetric[] = [];
  // Track character spans already consumed so overlapping regexes do not double-extract.
  const consumed: Array<[number, number]> = [];

  const isConsumed = (start: number, end: number): boolean =>
    consumed.some(([s, e]) => start < e && end > s);

  const mark = (start: number, end: number, metric: ExtractedMetric) => {
    if (isConsumed(start, end)) return;
    if (!Number.isFinite(metric.numericValue)) return;
    consumed.push([start, end]);
    results.push(metric);
  };

  // Mask technical identifiers containing digits so they aren't misread as metrics
  const maskedSpans: Array<[number, number]> = [];
  const techIdRegexes = [
    /\bC\+\+\d{2}\b/gi,
    /\bES20\d{2}\b/g,
    /\bISO\s*27001\b/gi,
    /\bSOC\s*2\b/gi,
    /\bOAuth\s*2(?:\.0)?\b/gi,
    /\bHTTP\/[123](?:\.\d)?\b/gi,
    /\b[A-Z]{2,4}[- ]\d{2,}[A-Z0-9-]*\b/g, // e.g., CS 244B, CNS-2410892, US-11984321-B2
    /\bp(?:50|90|95|99(?:\.\d+)?)\b/gi,
    /\b10\.\d{4,}\/\S+/g, // DOIs
    /\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/g, // ORCID
  ];
  for (const re of techIdRegexes) {
    for (const m of text.matchAll(re)) {
      if (m.index !== undefined) {
        maskedSpans.push([m.index, m.index + m[0].length]);
      }
    }
  }
  for (const span of maskedSpans) {
    consumed.push(span);
  }

  // 1. Currency: $480,000, $10M, $2.5B, $50k, 500 USD
  for (const m of text.matchAll(
    /(?:\$|USD\s?|EUR\s?|GBP\s?)\s?(\d[\d,]*(?:\.\d+)?)\s?(k|m|b|million|billion|thousand)?\+?\b/gi
  )) {
    if (m.index === undefined || m[1] === undefined) continue;
    mark(m.index, m.index + m[0].length, {
      raw: m[0].trim(),
      kind: 'currency',
      numericValue: parseScaledNumber(m[1], m[2]),
    });
  }

  // 2. Percentages: 68%, 99.995%, 41 percent
  for (const m of text.matchAll(/(?<![A-Za-z0-9.])(\d[\d,]*(?:\.\d+)?)\s?(?:%|percent\b)/gi)) {
    if (m.index === undefined || m[1] === undefined) continue;
    mark(m.index, m.index + m[0].length, {
      raw: m[0].trim(),
      kind: 'percent',
      numericValue: parseScaledNumber(m[1]),
    });
  }

  // 3. Ratios / scores: 4.9/5.0, 3.98/4.00
  for (const m of text.matchAll(/(?<![A-Za-z0-9./])(\d+(?:\.\d+)?)\s?\/\s?(\d+(?:\.\d+)?)(?![A-Za-z0-9./])/g)) {
    if (m.index === undefined || m[1] === undefined || m[2] === undefined) continue;
    mark(m.index, m.index + m[0].length, {
      raw: m[0].trim(),
      kind: 'ratio',
      numericValue: Number(m[1]),
      unit: `/${m[2]}`,
    });
  }

  // 4. Multipliers: 10x, 3.5x, 5-fold
  for (const m of text.matchAll(/(?<![A-Za-z0-9.])(\d+(?:\.\d+)?)\s?(?:x\b|-?fold\b)/gi)) {
    if (m.index === undefined || m[1] === undefined) continue;
    mark(m.index, m.index + m[0].length, {
      raw: m[0].trim(),
      kind: 'multiplier',
      numericValue: Number(m[1]),
    });
  }

  // 5. Numbers with scale suffixes or concrete units: 1.4M, 6.2ms, 18 TB/day, 400ms, 4,800+, 9+ years, 8 senior engineers
  for (const m of text.matchAll(
    /(?<![A-Za-z0-9.])(\d[\d,]*(?:\.\d+)?)\s?(k|m|b|million|billion|thousand)?\+?\s?(?:(?:senior|junior|staff|principal|production|internal|external|graduate|undergraduate|active|daily|monthly|annual|global|major|enterprise|concurrent|distributed|academic)\s+)?(tb\/day|gb\/s|mb\/s|ops\/sec|req\/s|race conditions?|microservices?|seconds|minutes|hours|months|years?|weeks?|days?|mins?|hrs?|yrs?|sec|ms|µs|us|ns|qps|rps|tps|kb|mb|gb|tb|pb|engineers?|developers?|analysts?|users?|customers?|clients?|students?|continents?|regions?|countries|services?|teams?|launches?|stars?|papers?|workshops?|clinics?|labs?|semesters?|patents?|grants?)?\b/gi
  )) {
    if (m.index === undefined || m[1] === undefined) continue;
    const raw = m[0].trim();
    const numStr = m[1];
    const scale = m[2];
    const unit = m[3];
    const hasPlus = raw.includes('+');
    const val = parseScaledNumber(numStr, scale);

    // Filter out isolated single-digit integers with no unit/scale/plus/decimal (e.g. "1" in prose)
    const isPlainSmallInt = !scale && !unit && !hasPlus && !numStr.includes('.') && !numStr.includes(',') && val < 10;
    if (isPlainSmallInt) {
      continue;
    }

    mark(m.index, m.index + m[0].length, {
      raw,
      kind: 'quantity',
      numericValue: val,
      unit: unit?.toLowerCase(),
    });
  }

  return results;
}

function numbersNearlyEqual(a: number, b: number): boolean {
  if (a === b) return true;
  const tol = Math.max(1e-6, Math.abs(b) * 1e-4);
  return Math.abs(a - b) <= tol;
}

function getUnitFamily(unit: string | undefined): string | null {
  if (!unit) return null;
  const u = unit.toLowerCase();
  if (/^(?:years?|yrs?|months?|weeks?|days?|hours?|hrs?|minutes?|mins?)$/.test(u)) return 'duration';
  if (/^(?:ms|µs|us|ns|sec|seconds)$/.test(u)) return 'latency';
  if (/^(?:kb|mb|gb|tb|pb|tb\/day|gb\/s|mb\/s)$/.test(u)) return 'data';
  if (/^(?:ops\/sec|qps|rps|tps|req\/s)$/.test(u)) return 'throughput';
  if (/^(?:engineers?|developers?|analysts?|users?|customers?|clients?|students?|teams?)$/.test(u)) return 'people';
  if (/^(?:continents?|regions?|countries)$/.test(u)) return 'geo';
  if (/^(?:launches?|services?|microservices?|workshops?|clinics?|labs?|papers?|patents?|grants?|stars?|semesters?|race conditions?)$/.test(u)) {
    return 'count';
  }
  return u;
}

const STRICT_UNIT_FAMILIES = new Set(['duration', 'latency', 'data']);

function areUnitsCompatible(claimUnit: string | undefined, candidateUnit: string | undefined): boolean {
  const claimFam = getUnitFamily(claimUnit);
  const candFam = getUnitFamily(candidateUnit);
  if (claimFam && STRICT_UNIT_FAMILIES.has(claimFam)) {
    return claimFam === candFam;
  }
  if (!claimFam || !candFam) return true;
  return claimFam === candFam;
}

function isMetricSupported(
  metric: ExtractedMetric,
  corpusMetrics: ExtractedMetric[],
  corpusText: string,
  entailedYears: Set<number>
): boolean {
  // Exact normalized substring match (handles e.g. "4.9/5.0", "68%", "6.2ms", "$480,000")
  const normRaw = metric.raw.toLowerCase().replace(/\s+/g, ' ').trim();
  const normCorpus = corpusText.toLowerCase().replace(/\s+/g, ' ');
  if (normCorpus.includes(normRaw)) {
    return true;
  }

  // Entailed 4-digit year check (e.g., 2024 inside 2023-03..Present)
  if (
    metric.kind === 'quantity' &&
    !metric.unit &&
    Number.isInteger(metric.numericValue) &&
    metric.numericValue >= 1970 &&
    metric.numericValue <= 2035 &&
    entailedYears.has(metric.numericValue)
  ) {
    return true;
  }

  // Match against extracted metrics from the master profile of compatible kind
  for (const candidate of corpusMetrics) {
    if (metric.kind === 'percent') {
      if (candidate.kind === 'percent' && numbersNearlyEqual(metric.numericValue, candidate.numericValue)) {
        return true;
      }
      continue;
    }
    if (metric.kind === 'currency') {
      if (candidate.kind === 'currency' && numbersNearlyEqual(metric.numericValue, candidate.numericValue)) {
        return true;
      }
      continue;
    }
    if (metric.kind === 'multiplier') {
      if (candidate.kind === 'multiplier' && numbersNearlyEqual(metric.numericValue, candidate.numericValue)) {
        return true;
      }
      continue;
    }
    if (metric.kind === 'ratio') {
      if (
        candidate.kind === 'ratio' &&
        numbersNearlyEqual(metric.numericValue, candidate.numericValue) &&
        candidate.unit === metric.unit
      ) {
        return true;
      }
      continue;
    }
    // Quantity: match same numeric value with compatible unit family (e.g., "1.4M" vs "1,400,000", "400ms" vs "sub-400ms")
    if (
      (candidate.kind === 'quantity' || candidate.kind === 'ratio') &&
      numbersNearlyEqual(metric.numericValue, candidate.numericValue) &&
      areUnitsCompatible(metric.unit, candidate.unit)
    ) {
      return true;
    }
  }

  return false;
}

function findUnsupportedTechKeywords(claimText: string, corpusText: string): string[] {
  const unsupported: string[] = [];
  for (const group of TECH_KEYWORD_GROUPS) {
    const mentionedInClaim = group.patterns.some((re) => re.test(claimText));
    if (!mentionedInClaim) continue;

    const supportedInProfile = group.patterns.some((re) => re.test(corpusText));
    if (!supportedInProfile) {
      unsupported.push(group.canonical);
    }
  }
  return unsupported;
}

function verifyTextAgainstProfile(
  text: string,
  index: ProfileIndex,
  corpusMetrics: ExtractedMetric[]
): { unsupportedMetrics: string[]; unsupportedTech: string[] } {
  const claimMetrics = extractMetrics(text);
  const unsupportedMetrics: string[] = [];

  for (const m of claimMetrics) {
    if (!isMetricSupported(m, corpusMetrics, index.fullText, index.entailedYears)) {
      if (!unsupportedMetrics.includes(m.raw)) {
        unsupportedMetrics.push(m.raw);
      }
    }
  }

  const unsupportedTech = findUnsupportedTechKeywords(text, index.fullText);
  return { unsupportedMetrics, unsupportedTech };
}

function verifySingleClaimWithIndex(
  index: ProfileIndex,
  corpusMetrics: ExtractedMetric[],
  text: string,
  sourceItemIds: string[]
): GroundedClaim {
  const normalizedIds = Array.isArray(sourceItemIds)
    ? sourceItemIds.map((id) => String(id).trim()).filter(Boolean)
    : [];

  const warnings: string[] = [];

  if (normalizedIds.length === 0) {
    warnings.push('Missing sourceItemIds provenance citation.');
  } else {
    const invalidIds = normalizedIds.filter((id) => !index.itemTexts.has(id));
    if (invalidIds.length > 0) {
      warnings.push(`Unknown source ID(s) not found in master profile: ${invalidIds.join(', ')}.`);
    }
  }

  const { unsupportedMetrics, unsupportedTech } = verifyTextAgainstProfile(text, index, corpusMetrics);

  if (unsupportedMetrics.length > 0) {
    warnings.push(`Unsupported metric(s): ${unsupportedMetrics.join(', ')}.`);
  }
  if (unsupportedTech.length > 0) {
    warnings.push(`Unsupported skill/technology: ${unsupportedTech.join(', ')}.`);
  }

  const grounded = warnings.length === 0;
  return {
    text,
    sourceItemIds: normalizedIds,
    grounded,
    ...(grounded ? {} : { warning: warnings.join(' ') }),
  };
}

/**
 * Verifies a single AI-generated bullet/claim against `masterProfile`:
 * 1. Confirms `sourceItemIds` is non-empty and every cited ID exists in `masterProfile`.
 * 2. Extracts concrete metrics (percentages, currency, multipliers, latencies, scale figures)
 *    and verifies they are supported by `masterProfile`.
 * 3. Extracts known technical skills/frameworks/platforms and verifies they appear in `masterProfile`.
 * Marks any ungrounded claim with `grounded: false` and a clear, actionable `warning`.
 */
export function verifySingleClaim(
  masterProfile: CareerProfile,
  text: string,
  sourceItemIds: string[]
): GroundedClaim {
  const index = buildProfileIndex(masterProfile);
  const corpusMetrics = extractMetrics(index.fullText);
  return verifySingleClaimWithIndex(index, corpusMetrics, text, sourceItemIds);
}

/**
 * Runs deterministic client-side grounding verification across an entire `TailoringProposal`,
 * checking both `suggestedSummary` and every bullet in `workRewrites[].proposedHighlights`
 * against `masterProfile` without mutating the input proposal.
 */
export function verifyTailoringGrounding(
  masterProfile: CareerProfile,
  proposal: TailoringProposal
): TailoringProposal {
  const index = buildProfileIndex(masterProfile);
  const corpusMetrics = extractMetrics(index.fullText);

  const summaryCheck = verifyTextAgainstProfile(proposal.suggestedSummary ?? '', index, corpusMetrics);
  const summaryIssues: string[] = [];
  if (summaryCheck.unsupportedMetrics.length > 0) {
    summaryIssues.push(`Unsupported metric(s): ${summaryCheck.unsupportedMetrics.join(', ')}.`);
  }
  if (summaryCheck.unsupportedTech.length > 0) {
    summaryIssues.push(`Unsupported skill/technology: ${summaryCheck.unsupportedTech.join(', ')}.`);
  }
  const summaryGrounded = summaryIssues.length === 0;

  const verifiedWorkRewrites = (proposal.workRewrites ?? []).map((rewrite) => {
    const verifiedHighlights = (rewrite.proposedHighlights ?? []).map((claim) =>
      verifySingleClaimWithIndex(index, corpusMetrics, claim.text, claim.sourceItemIds)
    );
    return {
      ...rewrite,
      originalHighlights: [...(rewrite.originalHighlights ?? [])],
      proposedHighlights: verifiedHighlights,
    };
  });

  return {
    ...proposal,
    summaryGrounded,
    ...(summaryGrounded ? { summaryWarning: undefined } : { summaryWarning: summaryIssues.join(' ') }),
    workRewrites: verifiedWorkRewrites,
    missingQualifications: [...(proposal.missingQualifications ?? [])],
    ...(proposal.sectionOrderRecommendation
      ? { sectionOrderRecommendation: [...proposal.sectionOrderRecommendation] }
      : {}),
  };
}
