// Frozen Shared Domain Contracts for VibeFolio
// All Swarm workers import from this file; coordinate any breaking changes with @coordinator.

export type LocaleCode = 'en' | 'zh-Hans' | 'zh-Hant' | 'ja' | 'ko';

export type SectionKey =
  | 'basics'
  | 'work'
  | 'education'
  | 'skills'
  | 'projects'
  | 'publications'
  | 'grants'
  | 'teaching'
  | 'talks'
  | 'patents'
  | 'service'
  | 'advising'
  | 'awards'
  | 'certificates'
  | 'volunteer'
  | 'languages'
  | 'interests'
  | 'references';

export type SensitiveFieldKey =
  | 'email'
  | 'phone'
  | 'location.address'
  | 'location.postalCode'
  | 'url'
  | 'photoUrl'
  | 'pronouns'
  | 'education.score'
  | 'work.compensation';

export interface SocialLink {
  id: string;
  network: string;
  username: string;
  url: string;
}

export interface LocationInfo {
  address?: string;
  postalCode?: string;
  city?: string;
  countryCode?: string;
  region?: string;
}

export interface BasicsSection {
  name: string;
  nativeName?: string; // e.g., CJK name for bilingual templates
  label: string;
  email: string;
  phone?: string;
  url?: string;
  photoUrl?: string;
  pronouns?: string;
  summary: string;
  location: LocationInfo;
  profiles: SocialLink[];
}

export interface WorkItem {
  id: string;
  company: string;
  position: string;
  location?: string;
  url?: string;
  startDate: string;
  endDate?: string;
  summary?: string;
  highlights: string[];
  compensation?: string; // Sensitive / private by default
}

export interface EducationItem {
  id: string;
  institution: string;
  area: string;
  studyType: string;
  location?: string;
  startDate: string;
  endDate?: string;
  score?: string; // GPA (sensitive)
  thesis?: string;
  advisor?: string;
  courses?: string[];
  honors?: string[];
}

export interface SkillGroup {
  id: string;
  name: string;
  level?: string;
  keywords: string[];
}

export interface ProjectItem {
  id: string;
  name: string;
  description: string;
  highlights: string[];
  keywords: string[];
  startDate?: string;
  endDate?: string;
  url?: string;
  roles?: string[];
  entity?: string;
  type?: string;
}

export interface PublicationItem {
  id: string;
  title: string;
  authors: string[];
  venue: string;
  date: string;
  doi?: string;
  url?: string;
  bibtex?: string;
  type: 'journal' | 'conference' | 'preprint' | 'book' | 'workshop';
  summary?: string;
  equalContribution?: boolean;
}

export interface GrantItem {
  id: string;
  title: string;
  funder: string;
  role: string; // e.g., PI, Co-PI
  amount?: string;
  startDate: string;
  endDate?: string;
  grantNumber?: string;
  summary?: string;
}

export interface TeachingItem {
  id: string;
  course: string;
  institution: string;
  role: string;
  term: string;
  summary?: string;
  url?: string;
}

export interface TalkItem {
  id: string;
  title: string;
  event: string;
  location?: string;
  date: string;
  type: 'keynote' | 'invited' | 'seminar' | 'panel';
  url?: string;
}

export interface PatentItem {
  id: string;
  title: string;
  patentNumber: string;
  inventors: string[];
  filingDate?: string;
  issueDate?: string;
  status: 'granted' | 'pending' | 'published';
  url?: string;
}

export interface ServiceItem {
  id: string;
  role: string;
  organization: string;
  venue?: string;
  startDate: string;
  endDate?: string;
  type: 'pc' | 'reviewer' | 'editor' | 'organizer' | 'committee';
}

export interface AdvisingItem {
  id: string;
  studentName: string;
  level: 'Postdoc' | 'PhD' | 'MS' | 'BS';
  institution: string;
  startDate: string;
  endDate?: string;
  thesisTitle?: string;
  currentPlacement?: string;
}

export interface AwardItem {
  id: string;
  title: string;
  date: string;
  awarder: string;
  summary?: string;
}

export interface CertificateItem {
  id: string;
  name: string;
  date: string;
  issuer: string;
  url?: string;
}

export interface VolunteerItem {
  id: string;
  organization: string;
  position: string;
  url?: string;
  startDate: string;
  endDate?: string;
  summary?: string;
  highlights: string[];
}

export interface LanguageItem {
  id: string;
  language: string;
  fluency: string;
}

export interface InterestItem {
  id: string;
  name: string;
  keywords: string[];
}

export interface ReferenceItem {
  id: string;
  name: string;
  affiliation?: string;
  email?: string;
  reference: string;
}

export interface CareerProfile {
  basics: BasicsSection;
  work: WorkItem[];
  education: EducationItem[];
  skills: SkillGroup[];
  projects: ProjectItem[];
  publications: PublicationItem[];
  grants: GrantItem[];
  teaching: TeachingItem[];
  talks: TalkItem[];
  patents: PatentItem[];
  service: ServiceItem[];
  advising: AdvisingItem[];
  awards: AwardItem[];
  certificates: CertificateItem[];
  volunteer: VolunteerItem[];
  languages: LanguageItem[];
  interests: InterestItem[];
  references: ReferenceItem[];
}

// --- Design Tokens (Strictly separated from profile content) ---

export type PageSize = 'letter' | 'a4';
export type MarginPreset = 'compact' | 'balanced' | 'airy';

export interface DesignTokens {
  fontFamily: 'inter' | 'georgia' | 'source-serif' | 'jetbrains' | 'noto-cjk';
  headingFont: 'inter' | 'newsreader' | 'georgia' | 'jetbrains' | 'noto-cjk';
  accentColor: string; // hex #RRGGBB
  textColor: string; // hex #RRGGBB
  pageSize: PageSize;
  marginPreset: MarginPreset;
  fontSizePt: number; // 8.5 - 12
  lineHeight: number; // 1.15 - 1.65
  sectionSpacingPt: number; // 6 - 18
  sectionOrder: SectionKey[];
  showIcons: boolean;
}

export const DEFAULT_SECTION_ORDER: SectionKey[] = [
  'basics',
  'work',
  'education',
  'publications',
  'projects',
  'skills',
  'grants',
  'teaching',
  'talks',
  'patents',
  'advising',
  'service',
  'awards',
  'certificates',
  'volunteer',
  'languages',
  'interests',
  'references',
];

export const DEFAULT_DESIGN_TOKENS: DesignTokens = {
  fontFamily: 'inter',
  headingFont: 'newsreader',
  accentColor: '#1e3a5f',
  textColor: '#1c1917',
  pageSize: 'letter',
  marginPreset: 'balanced',
  fontSizePt: 10,
  lineHeight: 1.35,
  sectionSpacingPt: 10,
  sectionOrder: [...DEFAULT_SECTION_ORDER],
  showIcons: true,
};

// --- Visibility & Redaction ---

export type AudienceLevel = 'public' | 'followers' | 'mutuals' | 'circles' | 'private';

export interface VisibilityRule {
  level: AudienceLevel;
  circleIds?: string[]; // Used when level === 'circles'
}

export interface VisibilityPolicy {
  defaultLevel: AudienceLevel;
  sections: Partial<Record<SectionKey, VisibilityRule>>;
  items: Record<string, VisibilityRule>; // keyed by item.id
  sensitiveFields: Partial<Record<SensitiveFieldKey, VisibilityRule>>;
}

export const DEFAULT_VISIBILITY_POLICY: VisibilityPolicy = {
  defaultLevel: 'public',
  sections: {
    references: { level: 'private' },
  },
  items: {},
  sensitiveFields: {
    email: { level: 'followers' },
    phone: { level: 'private' },
    'location.address': { level: 'private' },
    'location.postalCode': { level: 'private' },
    'education.score': { level: 'mutuals' },
    'work.compensation': { level: 'private' },
  },
};

// --- Git-Like Branching & Commits ---

export interface BranchCommit {
  commitId: string;
  ownerId: string;
  branchId: string;
  parentCommitId?: string;
  message: string;
  locale: LocaleCode;
  templateId: string;
  designTokens: DesignTokens;
  data: CareerProfile;
  createdAt: string;
}

export interface ResumeBranch {
  docId?: string; // `${ownerId}__${branchId}` in Firestore
  ownerId: string;
  branchId: string;
  name: string;
  description?: string;
  isMain: boolean;
  parentBranchId?: string;
  headCommitId: string;
  locale: LocaleCode;
  templateId: string;
  designTokens: DesignTokens;
  data: CareerProfile;
  visibility: VisibilityPolicy;
  createdAt: string;
  updatedAt: string;
}

export interface ItemDiffEntry {
  section: SectionKey;
  itemId: string;
  label: string;
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  before?: unknown;
  after?: unknown;
  changedFields?: string[];
}

export interface PullCandidate {
  section: SectionKey;
  itemId: string;
  label: string;
  changeType: 'new_in_main' | 'updated_in_main' | 'conflict';
  mainValue: unknown;
  branchValue?: unknown;
}

// --- Templates & Compilers ---

export type CompileEngine = 'typst' | 'latex';

export type TemplateArchetype =
  | 'classic-single'
  | 'modern-sidebar'
  | 'academic-cv'
  | 'swiss-grid'
  | 'executive-serif'
  | 'tech-ats'
  | 'compact-dense'
  | 'split-header'
  | 'timeline-narrative'
  | 'cjk-bilingual';

export interface TemplateDefinition {
  id: string;
  name: string;
  engine: CompileEngine;
  archetype: TemplateArchetype;
  description: string;
  tags: string[];
  supportsCjk: boolean;
  isCustom?: boolean;
  ownerId?: string;
  authorName?: string;
  isPublic?: boolean;
  forkedFrom?: string;
  defaultTokens?: Partial<DesignTokens>;
  customSource?: string; // For user-authored custom templates
}

export interface SanitizerFinding {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  line?: number;
  snippet?: string;
}

export interface SanitizerResult {
  safe: boolean;
  findings: SanitizerFinding[];
  sanitizedSource: string;
}

export interface CompileResult {
  ok: boolean;
  engine: CompileEngine;
  subEngine?: 'typst-wasm' | 'pdftex-wasm' | 'xetex-wasm' | 'svg-fallback';
  pdfBytes?: Uint8Array;
  svgPages?: string[];
  sourceCode: string;
  durationMs: number;
  cacheHit: boolean;
  warnings: string[];
  error?: string;
}

// --- Sharing, Social & ATProto ---

export interface SharingCircle {
  circleId: string;
  ownerId: string;
  name: string;
  source: 'manual' | 'bluesky-mutuals' | 'bluesky-follows';
  memberUids: string[];
  memberEmails: string[];
  memberAtprotoDids: string[];
  updatedAt: string;
}

export interface ShareLink {
  shareId: string;
  ownerId: string;
  branchId: string;
  templateId: string;
  label: string;
  audienceTier: AudienceLevel;
  allowedCircleIds: string[];
  blindReview: boolean;
  maskOrganizations: boolean;
  revoked: boolean;
  expiresAt: string;
  createdAt: string;
}

export interface ReviewComment {
  commentId: string;
  shareId: string;
  ownerId: string;
  authorUid: string;
  authorName: string;
  authorPhotoURL?: string;
  sectionKey: SectionKey;
  itemId?: string;
  body: string;
  resolved: boolean;
  createdAt: string;
}

export interface PublicProfileCard {
  uid: string;
  displayName: string;
  handle?: string;
  photoURL?: string;
  headline?: string;
  bio?: string;
  atprotoDid?: string;
  atprotoHandle?: string;
  publicBranchId?: string;
  updatedAt: string;
}

export interface FollowEdge {
  followerUid: string;
  targetUid: string;
  createdAt: string;
}

export interface RedactedShareResponse {
  shareId: string;
  ownerId: string;
  ownerDisplayName: string;
  label: string;
  templateId: string;
  locale: LocaleCode;
  designTokens: DesignTokens;
  blindReview: boolean;
  maskOrganizations: boolean;
  expiresAt: string;
  profile: CareerProfile;
  redactionSummary: {
    hiddenSections: SectionKey[];
    hiddenItemCount: number;
    redactedFields: string[];
    anonymized: boolean;
  };
}

// --- BYOK AI ---

export type AIProviderId = 'openai' | 'anthropic' | 'gemini' | 'custom';

export interface AIProviderConfig {
  provider: AIProviderId;
  model: string;
  apiKey: string;
  baseUrl?: string; // Used for 'custom' OpenAI-compatible endpoints
}

export interface GroundedClaim {
  text: string;
  sourceItemIds: string[];
  grounded: boolean;
  warning?: string;
}

export interface TailoringProposal {
  targetRole: string;
  suggestedSummary: string;
  summaryGrounded: boolean;
  summaryWarning?: string;
  workRewrites: Array<{
    workId: string;
    company: string;
    position: string;
    originalHighlights: string[];
    proposedHighlights: GroundedClaim[];
  }>;
  sectionOrderRecommendation?: SectionKey[];
  missingQualifications: string[]; // JD requirements NOT in user's profile (flagged honestly instead of hallucinated)
}

export interface ATProtoSession {
  did: string;
  handle: string;
  pdsUrl: string;
  accessJwt?: string;
  connectedAt: string;
}
