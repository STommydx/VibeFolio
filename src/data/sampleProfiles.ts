import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_VISIBILITY_POLICY,
  type BranchCommit,
  type CareerProfile,
  type ResumeBranch,
} from '../types/career';

export const SAMPLE_MAIN_PROFILE: CareerProfile = {
  basics: {
    name: 'Dr. Linnea Chen',
    nativeName: '陳思涵',
    label: 'Staff Distributed Systems Engineer & Adjunct AI Researcher',
    email: 'linnea.chen@example.edu',
    phone: '+1 (415) 555-0194',
    url: 'https://linneachen.dev',
    pronouns: 'she/her',
    summary:
      'Systems architect and published ML researcher with 9+ years building low-latency inference engines, fault-tolerant consensus protocols, and multilingual developer tooling across San Francisco, Hong Kong, and Tokyo.',
    location: {
      address: '420 Townsend St, Apt 14B',
      postalCode: '94107',
      city: 'San Francisco',
      region: 'CA',
      countryCode: 'US',
    },
    profiles: [
      { id: 'soc-gh', network: 'GitHub', username: 'linneachen', url: 'https://github.com/linneachen' },
      { id: 'soc-scholar', network: 'Google Scholar', username: 'linnea-chen', url: 'https://scholar.google.com/citations?user=demo' },
      { id: 'soc-bsky', network: 'Bluesky', username: 'linnea.bsky.social', url: 'https://bsky.app/profile/linnea.bsky.social' },
      { id: 'soc-orcid', network: 'ORCID', username: '0000-0002-1825-0097', url: 'https://orcid.org/0000-0002-1825-0097' },
    ],
  },
  work: [
    {
      id: 'work-helix',
      company: 'Helix Compute Labs',
      position: 'Staff Systems Engineer',
      location: 'San Francisco, CA',
      url: 'https://helixcompute.example.com',
      startDate: '2023-03',
      endDate: 'Present',
      summary: 'Technical lead for browser-native WebAssembly runtimes and globally replicated metadata control planes.',
      highlights: [
        'Architected a multi-region Raft metadata engine handling 1.4M ops/sec at p99 latency under 6.2ms across 4 continents.',
        'Cut cold-start WASM compilation time by 68% via OPFS delta caching and streaming module instantiation.',
        'Mentored 8 senior engineers and led architecture reviews for 14 production launches with 99.995% availability.',
      ],
      compensation: '$410,000 TC (Private)',
    },
    {
      id: 'work-kuroshio',
      company: 'Kuroshio Cloud Research (黒潮クラウド研究所)',
      position: 'Senior Distributed Systems Engineer',
      location: 'Tokyo / Hong Kong',
      url: 'https://kuroshio.example.jp',
      startDate: '2020-01',
      endDate: '2023-02',
      summary: 'Built multilingual observability pipelines and compiler toolchains for APAC financial institutions.',
      highlights: [
        'Designed a zero-copy columnar trace ingester in Rust processing 18 TB/day with 41% lower memory footprint.',
        'Co-authored bilingual technical RFCs and led cross-functional launches across Hong Kong, Taipei, and Tokyo offices.',
      ],
      compensation: '$295,000 TC (Private)',
    },
    {
      id: 'work-pacific',
      company: 'Pacific Data Systems',
      position: 'Software Engineer',
      location: 'Seattle, WA',
      startDate: '2017-07',
      endDate: '2019-12',
      highlights: [
        'Implemented deterministic snapshot isolation tests uncovering 11 race conditions prior to GA release.',
        'Built an interactive query plan visualizer adopted by 1,200+ internal analysts.',
      ],
    },
  ],
  education: [
    {
      id: 'edu-phd',
      institution: 'Stanford University',
      area: 'Computer Science (Distributed Systems)',
      studyType: 'Ph.D.',
      location: 'Stanford, CA',
      startDate: '2013-09',
      endDate: '2017-06',
      score: '3.98 / 4.00',
      thesis: 'Deterministic Replicated State Machines under Asymmetric Network Partitions',
      advisor: 'Prof. Elena Rostova',
      honors: ['NSF Graduate Research Fellowship', 'Best Dissertation Finalist'],
    },
    {
      id: 'edu-bs',
      institution: 'The Hong Kong University of Science and Technology (HKUST)',
      area: 'Computer Science & Mathematics',
      studyType: 'B.Sc. (First Class Honours)',
      location: 'Hong Kong',
      startDate: '2009-09',
      endDate: '2013-06',
      score: '3.94 / 4.00',
      honors: ['Academic Achievement Medal', "Dean's List (8 Semesters)"],
    },
  ],
  skills: [
    {
      id: 'skill-sys',
      name: 'Systems & Compilers',
      level: 'Expert',
      keywords: ['Rust', 'TypeScript', 'Go', 'C++20', 'WebAssembly', 'Raft / Paxos', 'Linux eBPF'],
    },
    {
      id: 'skill-ml',
      name: 'ML Infrastructure & Typesetting',
      level: 'Advanced',
      keywords: ['PyTorch', 'ONNX Runtime', 'Typst', 'XeLaTeX', 'Distributed Tracing', 'Firestore'],
    },
    {
      id: 'skill-cloud',
      name: 'Cloud & Security',
      level: 'Expert',
      keywords: ['Google Cloud Run', 'Zero-Trust Auth', 'WebCrypto', 'AT Protocol / OAuth DPoP'],
    },
  ],
  projects: [
    {
      id: 'proj-polyglot',
      name: 'PolyglotTeX-WASM',
      description: 'Open-source streaming font subsetter and sandboxed WASM typesetting harness for CJK + Latin manuscripts.',
      highlights: [
        '4,800+ GitHub stars; used by 3 academic publishing workshops for deterministic blind-review PDFs.',
        'Zero server dependencies; achieves sub-400ms incremental re-renders on cached font atlases.',
      ],
      keywords: ['Rust', 'WebAssembly', 'Typst', 'OpenType', 'CJK'],
      startDate: '2024-01',
      url: 'https://github.com/linneachen/polyglottex-wasm',
    },
    {
      id: 'proj-veridiff',
      name: 'VeriDiff',
      description: 'Semantic AST diffing and provenance-tracking library for structured JSON documents.',
      highlights: [
        'Adopted in production compliance workflows to prove every summary statement traces to signed source records.',
      ],
      keywords: ['TypeScript', 'CRDT', 'Provenance'],
      startDate: '2022-06',
      url: 'https://github.com/linneachen/veridiff',
    },
  ],
  publications: [
    {
      id: 'pub-sosp24',
      title: 'Sub-Millisecond Speculative Consensus over Geo-Distributed Edge Relays',
      authors: ['Linnea Chen', 'Kenji Takahashi', 'Elena Rostova'],
      venue: 'ACM SOSP 2024',
      date: '2024-11',
      doi: '10.1145/3600006.3613142',
      url: 'https://doi.org/10.1145/3600006.3613142',
      type: 'conference',
      equalContribution: true,
      summary: 'Best Paper Runner-Up. Introduces adaptive quorum leases reducing cross-Pacific commit latency by 37%.',
    },
    {
      id: 'pub-tocs22',
      title: 'Formal Verification of Client-Side Cryptographic Redaction Policies',
      authors: ['Linnea Chen', 'Marcus Vance'],
      venue: 'ACM Transactions on Computer Systems (TOCS)',
      date: '2022-08',
      doi: '10.1145/3548772.100421',
      url: 'https://doi.org/10.1145/3548772.100421',
      type: 'journal',
      summary: 'Proves non-interference for hierarchical field-level redaction policies in multi-tenant document stores.',
    },
  ],
  grants: [
    {
      id: 'grant-nsf',
      title: 'Deterministic Client-Side Publishing for Open Science',
      funder: 'National Science Foundation (CISE)',
      role: 'Co-PI',
      amount: '$480,000',
      startDate: '2024-09',
      endDate: '2027-08',
      grantNumber: 'CNS-2410892',
      summary: 'Funds open-source WASM compilers and reproducible blind-review workflows.',
    },
  ],
  teaching: [
    {
      id: 'teach-cs244',
      course: 'CS 244B: Distributed Systems Engineering',
      institution: 'Stanford University (Adjunct Lecturer)',
      role: 'Co-Instructor',
      term: 'Spring 2025',
      summary: 'Designed 4 Rust/WASM lab assignments for 110 graduate students; 4.9/5.0 teaching evaluation.',
    },
  ],
  talks: [
    {
      id: 'talk-hk',
      title: 'Zero-Server Typesetting: Bringing Full CJK Compilers to the Browser',
      event: 'Asia Systems & WebAssembly Summit (Hong Kong)',
      location: 'Hong Kong',
      date: '2025-10',
      type: 'keynote',
      url: 'https://linneachen.dev/talks/wasm-cjk',
    },
  ],
  patents: [
    {
      id: 'pat-1',
      title: 'Adaptive Quorum Leasing for Multi-Region State Replication',
      patentNumber: 'US-11984321-B2',
      inventors: ['Linnea Chen', 'Kenji Takahashi'],
      filingDate: '2022-04',
      issueDate: '2024-05',
      status: 'granted',
    },
  ],
  service: [
    {
      id: 'srv-osdi',
      role: 'Program Committee Member',
      organization: 'USENIX OSDI',
      venue: 'OSDI 2025 & 2026',
      startDate: '2024-12',
      endDate: 'Present',
      type: 'pc',
    },
    {
      id: 'srv-sigcomm',
      role: 'Artifact Evaluation Chair',
      organization: 'ACM SOSP',
      venue: 'SOSP 2024',
      startDate: '2024-04',
      endDate: '2024-11',
      type: 'organizer',
    },
  ],
  advising: [
    {
      id: 'adv-1',
      studentName: 'Hana Sato',
      level: 'PhD',
      institution: 'Stanford University',
      startDate: '2023-09',
      endDate: 'Present',
      thesisTitle: 'Incremental Verification of Federated Social Protocols',
    },
  ],
  awards: [
    {
      id: 'award-sosp',
      title: 'ACM SOSP Best Paper Runner-Up',
      date: '2024-11',
      awarder: 'ACM SIGOPS',
    },
    {
      id: 'award-tr35',
      title: 'APAC Innovators Under 35 Finalist',
      date: '2023-06',
      awarder: 'MIT Technology Review APAC',
    },
  ],
  certificates: [
    {
      id: 'cert-cka',
      name: 'Certified Cloud Security Architect',
      date: '2023-01',
      issuer: 'Cloud Native Security Alliance',
    },
  ],
  volunteer: [
    {
      id: 'vol-wics',
      organization: 'Women in Systems APAC',
      position: 'Mentor & Workshop Chair',
      startDate: '2021-01',
      endDate: 'Present',
      highlights: ['Organized annual resume & PhD application blind-review clinics for 300+ students.'],
    },
  ],
  languages: [
    { id: 'lang-en', language: 'English', fluency: 'Native / Bilingual' },
    { id: 'lang-zh', language: 'Mandarin & Cantonese (中文 / 粵語)', fluency: 'Native / Bilingual' },
    { id: 'lang-ja', language: 'Japanese (日本語)', fluency: 'Professional Working (JLPT N1)' },
  ],
  interests: [
    { id: 'int-1', name: 'Typography & Open Science', keywords: ['Micro-typography', 'CJK Fonts', 'Reproducible Research'] },
  ],
  references: [
    {
      id: 'ref-1',
      name: 'Prof. Elena Rostova',
      affiliation: 'Stanford University',
      email: 'erostova@example.edu',
      reference: 'Available upon request for faculty and staff engineering roles.',
    },
  ],
};

export const SAMPLE_CJK_PROFILE: CareerProfile = {
  ...JSON.parse(JSON.stringify(SAMPLE_MAIN_PROFILE)),
  basics: {
    ...SAMPLE_MAIN_PROFILE.basics,
    name: '陳思涵 (Linnea Chen)',
    nativeName: '陳思涵',
    label: '首席分散式系統架構師 / 兼任研究員',
    summary:
      '擁有 9 年以上分散式系統、WebAssembly 瀏覽器端編譯器與多語系 AI 基礎設施研發經驗，曾主導橫跨舊金山、香港與東京的高可靠雲端控制平面架構。',
    location: {
      ...SAMPLE_MAIN_PROFILE.basics.location,
      city: '香港 / 舊金山',
      region: 'HK / CA',
    },
  },
};

export function createInitialStudioState(ownerId = 'demo-playground'): {
  branches: ResumeBranch[];
  commits: BranchCommit[];
} {
  const now = new Date().toISOString();
  const mainCommitId = 'cmt-main-init';
  const academicCommitId = 'cmt-academic-init';
  const cjkCommitId = 'cmt-cjk-init';

  const mainBranch: ResumeBranch = {
    ownerId,
    branchId: 'main',
    name: 'Master Career Profile',
    description: 'Canonical source of truth across industry & academic roles',
    isMain: true,
    headCommitId: mainCommitId,
    locale: 'en',
    templateId: 'typst-swiss-grid',
    designTokens: { ...DEFAULT_DESIGN_TOKENS },
    data: JSON.parse(JSON.stringify(SAMPLE_MAIN_PROFILE)),
    visibility: JSON.parse(JSON.stringify(DEFAULT_VISIBILITY_POLICY)),
    createdAt: now,
    updatedAt: now,
  };

  const academicBranch: ResumeBranch = {
    ownerId,
    branchId: 'academic-cv',
    name: 'Academic Research CV',
    description: 'Tailored multi-page CV emphasizing SOSP/TOCS publications, NSF grant, and advising',
    isMain: false,
    parentBranchId: 'main',
    headCommitId: academicCommitId,
    locale: 'en',
    templateId: 'latex-academic-cv',
    designTokens: {
      ...DEFAULT_DESIGN_TOKENS,
      fontFamily: 'source-serif',
      headingFont: 'newsreader',
      accentColor: '#7c2d12',
      sectionOrder: [
        'basics',
        'education',
        'publications',
        'grants',
        'teaching',
        'advising',
        'talks',
        'service',
        'work',
        'patents',
        'awards',
        'skills',
        'projects',
        'certificates',
        'volunteer',
        'languages',
        'interests',
        'references',
      ],
    },
    data: JSON.parse(JSON.stringify(SAMPLE_MAIN_PROFILE)),
    visibility: JSON.parse(JSON.stringify(DEFAULT_VISIBILITY_POLICY)),
    createdAt: now,
    updatedAt: now,
  };

  const cjkBranch: ResumeBranch = {
    ownerId,
    branchId: 'apac-bilingual-zh',
    name: '亞太雙語履歷 (繁中 / EN)',
    description: 'Bilingual Traditional Chinese & English variant for Hong Kong / APAC roles',
    isMain: false,
    parentBranchId: 'main',
    headCommitId: cjkCommitId,
    locale: 'zh-Hant',
    templateId: 'typst-cjk-bilingual',
    designTokens: {
      ...DEFAULT_DESIGN_TOKENS,
      fontFamily: 'noto-cjk',
      headingFont: 'noto-cjk',
      accentColor: '#0f766e',
      pageSize: 'a4',
    },
    data: JSON.parse(JSON.stringify(SAMPLE_CJK_PROFILE)),
    visibility: JSON.parse(JSON.stringify(DEFAULT_VISIBILITY_POLICY)),
    createdAt: now,
    updatedAt: now,
  };

  const commits: BranchCommit[] = [
    {
      commitId: mainCommitId,
      ownerId,
      branchId: 'main',
      message: 'Initial master career profile snapshot',
      locale: mainBranch.locale,
      templateId: mainBranch.templateId,
      designTokens: JSON.parse(JSON.stringify(mainBranch.designTokens)),
      data: JSON.parse(JSON.stringify(mainBranch.data)),
      createdAt: now,
    },
    {
      commitId: academicCommitId,
      ownerId,
      branchId: 'academic-cv',
      parentCommitId: mainCommitId,
      message: 'Forked academic CV branch from main',
      locale: academicBranch.locale,
      templateId: academicBranch.templateId,
      designTokens: JSON.parse(JSON.stringify(academicBranch.designTokens)),
      data: JSON.parse(JSON.stringify(academicBranch.data)),
      createdAt: now,
    },
    {
      commitId: cjkCommitId,
      ownerId,
      branchId: 'apac-bilingual-zh',
      parentCommitId: mainCommitId,
      message: 'Forked zh-Hant bilingual branch from main',
      locale: cjkBranch.locale,
      templateId: cjkBranch.templateId,
      designTokens: JSON.parse(JSON.stringify(cjkBranch.designTokens)),
      data: JSON.parse(JSON.stringify(cjkBranch.data)),
      createdAt: now,
    },
  ];

  return {
    branches: [mainBranch, academicBranch, cjkBranch],
    commits,
  };
}
