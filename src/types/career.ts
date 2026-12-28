// Single-Source-of-Truth Domain Types inferred directly from canonical Zod schemas.
// Compile-time TypeScript types and runtime validators can never drift.

import type { z } from 'zod';
import type {
  AIProviderConfigSchema,
  AIProviderIdSchema,
  ATProtoSessionSchema,
  AdvisingItemSchema,
  AudienceLevelSchema,
  AwardItemSchema,
  BasicsSectionSchema,
  BranchCommitSchema,
  CareerProfileSchema,
  CertificateItemSchema,
  CompileEngineSchema,
  DesignTokensSchema,
  EducationItemSchema,
  FollowEdgeSchema,
  GrantItemSchema,
  GroundedClaimSchema,
  InterestItemSchema,
  ItemDiffEntrySchema,
  LanguageItemSchema,
  LocaleCodeSchema,
  LocationInfoSchema,
  MarginPresetSchema,
  PageSizeSchema,
  PatentItemSchema,
  ProjectItemSchema,
  PublicProfileCardSchema,
  PublicationItemSchema,
  PullCandidateSchema,
  RedactedShareResponseSchema,
  RedactionSummarySchema,
  ReferenceItemSchema,
  ResumeBranchSchema,
  ReviewCommentSchema,
  SanitizerFindingSchema,
  SanitizerResultSchema,
  SectionKeySchema,
  SensitiveFieldKeySchema,
  ServiceItemSchema,
  ShareLinkSchema,
  SharingCircleSchema,
  SkillGroupSchema,
  SocialLinkSchema,
  TailoringProposalSchema,
  TalkItemSchema,
  TeachingItemSchema,
  TemplateArchetypeSchema,
  TemplateDefinitionSchema,
  VisibilityRuleSchema,
  VolunteerItemSchema,
  WorkItemSchema,
} from '../schemas/career.js';

export type LocaleCode = z.infer<typeof LocaleCodeSchema>;
export type SectionKey = z.infer<typeof SectionKeySchema>;
export type SensitiveFieldKey = z.infer<typeof SensitiveFieldKeySchema>;

export type SocialLink = z.infer<typeof SocialLinkSchema>;
export type LocationInfo = z.infer<typeof LocationInfoSchema>;
export type BasicsSection = z.infer<typeof BasicsSectionSchema>;
export type WorkItem = z.infer<typeof WorkItemSchema>;
export type EducationItem = z.infer<typeof EducationItemSchema>;
export type SkillGroup = z.infer<typeof SkillGroupSchema>;
export type ProjectItem = z.infer<typeof ProjectItemSchema>;
export type PublicationItem = z.infer<typeof PublicationItemSchema>;
export type GrantItem = z.infer<typeof GrantItemSchema>;
export type TeachingItem = z.infer<typeof TeachingItemSchema>;
export type TalkItem = z.infer<typeof TalkItemSchema>;
export type PatentItem = z.infer<typeof PatentItemSchema>;
export type ServiceItem = z.infer<typeof ServiceItemSchema>;
export type AdvisingItem = z.infer<typeof AdvisingItemSchema>;
export type AwardItem = z.infer<typeof AwardItemSchema>;
export type CertificateItem = z.infer<typeof CertificateItemSchema>;
export type VolunteerItem = z.infer<typeof VolunteerItemSchema>;
export type LanguageItem = z.infer<typeof LanguageItemSchema>;
export type InterestItem = z.infer<typeof InterestItemSchema>;
export type ReferenceItem = z.infer<typeof ReferenceItemSchema>;
export type CareerProfile = z.infer<typeof CareerProfileSchema>;

export type PageSize = z.infer<typeof PageSizeSchema>;
export type MarginPreset = z.infer<typeof MarginPresetSchema>;
export type DesignTokens = z.infer<typeof DesignTokensSchema>;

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

export type AudienceLevel = z.infer<typeof AudienceLevelSchema>;
export type VisibilityRule = z.infer<typeof VisibilityRuleSchema>;

export interface VisibilityPolicy {
  defaultLevel: AudienceLevel;
  sections: Partial<Record<SectionKey, VisibilityRule>>;
  items: Record<string, VisibilityRule>;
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

export type BranchCommit = z.infer<typeof BranchCommitSchema>;
export type ResumeBranch = Omit<z.infer<typeof ResumeBranchSchema>, 'visibility'> & {
  visibility: VisibilityPolicy;
};
export type ItemDiffEntry = z.infer<typeof ItemDiffEntrySchema>;
export type PullCandidate = z.infer<typeof PullCandidateSchema>;

export type CompileEngine = z.infer<typeof CompileEngineSchema>;
export type TemplateArchetype = z.infer<typeof TemplateArchetypeSchema>;
export type TemplateDefinition = z.infer<typeof TemplateDefinitionSchema>;
export type SanitizerFinding = z.infer<typeof SanitizerFindingSchema>;
export type SanitizerResult = z.infer<typeof SanitizerResultSchema>;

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

export type SharingCircle = z.infer<typeof SharingCircleSchema>;
export type ShareLink = z.infer<typeof ShareLinkSchema>;
export type ReviewComment = z.infer<typeof ReviewCommentSchema>;
export type PublicProfileCard = z.infer<typeof PublicProfileCardSchema>;
export type FollowEdge = z.infer<typeof FollowEdgeSchema>;
export type RedactionSummary = z.infer<typeof RedactionSummarySchema>;
export type RedactedShareResponse = z.infer<typeof RedactedShareResponseSchema>;

export type AIProviderId = z.infer<typeof AIProviderIdSchema>;
export type AIProviderConfig = z.infer<typeof AIProviderConfigSchema>;
export type GroundedClaim = z.infer<typeof GroundedClaimSchema>;
export type TailoringProposal = z.infer<typeof TailoringProposalSchema>;
export type ATProtoSession = z.infer<typeof ATProtoSessionSchema>;
