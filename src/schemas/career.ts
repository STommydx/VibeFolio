import { z } from 'zod';
import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';

extendZodWithOpenApi(z);

export const LocaleCodeSchema = z
  .enum(['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko'])
  .openapi('LocaleCode');

export const SectionKeySchema = z
  .enum([
    'basics',
    'work',
    'education',
    'skills',
    'projects',
    'publications',
    'grants',
    'teaching',
    'talks',
    'patents',
    'service',
    'advising',
    'awards',
    'certificates',
    'volunteer',
    'languages',
    'interests',
    'references',
  ])
  .openapi('SectionKey');

export const SensitiveFieldKeySchema = z
  .enum([
    'email',
    'phone',
    'location.address',
    'location.postalCode',
    'url',
    'photoUrl',
    'pronouns',
    'education.score',
    'work.compensation',
  ])
  .openapi('SensitiveFieldKey');

export const SocialLinkSchema = z
  .object({
    id: z.string(),
    network: z.string(),
    username: z.string(),
    url: z.string(),
  })
  .openapi('SocialLink');

export const LocationInfoSchema = z
  .object({
    address: z.string().optional(),
    postalCode: z.string().optional(),
    city: z.string().optional(),
    countryCode: z.string().optional(),
    region: z.string().optional(),
  })
  .openapi('LocationInfo');

export const BasicsSectionSchema = z
  .object({
    name: z.string(),
    nativeName: z.string().optional(),
    label: z.string(),
    email: z.string(),
    phone: z.string().optional(),
    url: z.string().optional(),
    photoUrl: z.string().optional(),
    pronouns: z.string().optional(),
    summary: z.string(),
    location: LocationInfoSchema,
    profiles: z.array(SocialLinkSchema),
  })
  .openapi('BasicsSection');

export const WorkItemSchema = z
  .object({
    id: z.string(),
    company: z.string(),
    position: z.string(),
    location: z.string().optional(),
    url: z.string().optional(),
    startDate: z.string(),
    endDate: z.string().optional(),
    summary: z.string().optional(),
    highlights: z.array(z.string()),
    compensation: z.string().optional(),
  })
  .openapi('WorkItem');

export const EducationItemSchema = z
  .object({
    id: z.string(),
    institution: z.string(),
    area: z.string(),
    studyType: z.string(),
    location: z.string().optional(),
    startDate: z.string(),
    endDate: z.string().optional(),
    score: z.string().optional(),
    thesis: z.string().optional(),
    advisor: z.string().optional(),
    courses: z.array(z.string()).optional(),
    honors: z.array(z.string()).optional(),
  })
  .openapi('EducationItem');

export const SkillGroupSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    level: z.string().optional(),
    keywords: z.array(z.string()),
  })
  .openapi('SkillGroup');

export const ProjectItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    highlights: z.array(z.string()),
    keywords: z.array(z.string()),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    url: z.string().optional(),
    roles: z.array(z.string()).optional(),
    entity: z.string().optional(),
    type: z.string().optional(),
  })
  .openapi('ProjectItem');

export const PublicationItemSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    authors: z.array(z.string()),
    venue: z.string(),
    date: z.string(),
    doi: z.string().optional(),
    url: z.string().optional(),
    bibtex: z.string().optional(),
    type: z.enum(['journal', 'conference', 'preprint', 'book', 'workshop']),
    summary: z.string().optional(),
    equalContribution: z.boolean().optional(),
  })
  .openapi('PublicationItem');

export const GrantItemSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    funder: z.string(),
    role: z.string(),
    amount: z.string().optional(),
    startDate: z.string(),
    endDate: z.string().optional(),
    grantNumber: z.string().optional(),
    summary: z.string().optional(),
  })
  .openapi('GrantItem');

export const TeachingItemSchema = z
  .object({
    id: z.string(),
    course: z.string(),
    institution: z.string(),
    role: z.string(),
    term: z.string(),
    summary: z.string().optional(),
    url: z.string().optional(),
  })
  .openapi('TeachingItem');

export const TalkItemSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    event: z.string(),
    location: z.string().optional(),
    date: z.string(),
    type: z.enum(['keynote', 'invited', 'seminar', 'panel']),
    url: z.string().optional(),
  })
  .openapi('TalkItem');

export const PatentItemSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    patentNumber: z.string(),
    inventors: z.array(z.string()),
    filingDate: z.string().optional(),
    issueDate: z.string().optional(),
    status: z.enum(['granted', 'pending', 'published']),
    url: z.string().optional(),
  })
  .openapi('PatentItem');

export const ServiceItemSchema = z
  .object({
    id: z.string(),
    role: z.string(),
    organization: z.string(),
    venue: z.string().optional(),
    startDate: z.string(),
    endDate: z.string().optional(),
    type: z.enum(['pc', 'reviewer', 'editor', 'organizer', 'committee']),
  })
  .openapi('ServiceItem');

export const AdvisingItemSchema = z
  .object({
    id: z.string(),
    studentName: z.string(),
    level: z.enum(['Postdoc', 'PhD', 'MS', 'BS']),
    institution: z.string(),
    startDate: z.string(),
    endDate: z.string().optional(),
    thesisTitle: z.string().optional(),
    currentPlacement: z.string().optional(),
  })
  .openapi('AdvisingItem');

export const AwardItemSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    date: z.string(),
    awarder: z.string(),
    summary: z.string().optional(),
  })
  .openapi('AwardItem');

export const CertificateItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    date: z.string(),
    issuer: z.string(),
    url: z.string().optional(),
  })
  .openapi('CertificateItem');

export const VolunteerItemSchema = z
  .object({
    id: z.string(),
    organization: z.string(),
    position: z.string(),
    url: z.string().optional(),
    startDate: z.string(),
    endDate: z.string().optional(),
    summary: z.string().optional(),
    highlights: z.array(z.string()),
  })
  .openapi('VolunteerItem');

export const LanguageItemSchema = z
  .object({
    id: z.string(),
    language: z.string(),
    fluency: z.string(),
  })
  .openapi('LanguageItem');

export const InterestItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    keywords: z.array(z.string()),
  })
  .openapi('InterestItem');

export const ReferenceItemSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    affiliation: z.string().optional(),
    email: z.string().optional(),
    reference: z.string(),
  })
  .openapi('ReferenceItem');

export const CareerProfileSchema = z
  .object({
    basics: BasicsSectionSchema,
    work: z.array(WorkItemSchema),
    education: z.array(EducationItemSchema),
    skills: z.array(SkillGroupSchema),
    projects: z.array(ProjectItemSchema),
    publications: z.array(PublicationItemSchema),
    grants: z.array(GrantItemSchema),
    teaching: z.array(TeachingItemSchema),
    talks: z.array(TalkItemSchema),
    patents: z.array(PatentItemSchema),
    service: z.array(ServiceItemSchema),
    advising: z.array(AdvisingItemSchema),
    awards: z.array(AwardItemSchema),
    certificates: z.array(CertificateItemSchema),
    volunteer: z.array(VolunteerItemSchema),
    languages: z.array(LanguageItemSchema),
    interests: z.array(InterestItemSchema),
    references: z.array(ReferenceItemSchema),
  })
  .openapi('CareerProfile');

// --- Design Tokens ---

export const PageSizeSchema = z.enum(['letter', 'a4']).openapi('PageSize');
export const MarginPresetSchema = z.enum(['compact', 'balanced', 'airy']).openapi('MarginPreset');

export const DesignTokensSchema = z
  .object({
    fontFamily: z.enum(['inter', 'georgia', 'source-serif', 'jetbrains', 'noto-cjk']),
    headingFont: z.enum(['inter', 'newsreader', 'georgia', 'jetbrains', 'noto-cjk']),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    textColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    pageSize: PageSizeSchema,
    marginPreset: MarginPresetSchema,
    fontSizePt: z.number().min(7).max(16),
    lineHeight: z.number().min(1.0).max(2.2),
    sectionSpacingPt: z.number().min(2).max(32),
    sectionOrder: z.array(SectionKeySchema),
    showIcons: z.boolean(),
  })
  .openapi('DesignTokens');

// --- Visibility & Redaction ---

export const AudienceLevelSchema = z
  .enum(['public', 'followers', 'mutuals', 'circles', 'private'])
  .openapi('AudienceLevel');

export const VisibilityRuleSchema = z
  .object({
    level: AudienceLevelSchema,
    circleIds: z.array(z.string()).optional(),
  })
  .openapi('VisibilityRule');

export const VisibilityPolicySchema = z
  .object({
    defaultLevel: AudienceLevelSchema,
    sections: z.record(SectionKeySchema, VisibilityRuleSchema).or(z.object({}).catchall(VisibilityRuleSchema)),
    items: z.record(z.string(), VisibilityRuleSchema),
    sensitiveFields: z
      .record(SensitiveFieldKeySchema, VisibilityRuleSchema)
      .or(z.object({}).catchall(VisibilityRuleSchema)),
  })
  .openapi('VisibilityPolicy');

// --- Git-Like Branching & Commits ---

export const BranchCommitSchema = z
  .object({
    commitId: z.string(),
    ownerId: z.string(),
    branchId: z.string(),
    parentCommitId: z.string().optional(),
    message: z.string(),
    locale: LocaleCodeSchema,
    templateId: z.string(),
    designTokens: DesignTokensSchema,
    data: CareerProfileSchema,
    createdAt: z.string(),
  })
  .openapi('BranchCommit');

export const ResumeBranchSchema = z
  .object({
    docId: z.string().optional(),
    ownerId: z.string(),
    branchId: z.string(),
    name: z.string(),
    description: z.string().optional(),
    isMain: z.boolean(),
    parentBranchId: z.string().optional(),
    headCommitId: z.string(),
    locale: LocaleCodeSchema,
    templateId: z.string(),
    designTokens: DesignTokensSchema,
    data: CareerProfileSchema,
    visibility: VisibilityPolicySchema,
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi('ResumeBranch');

export const ItemDiffEntrySchema = z
  .object({
    section: SectionKeySchema,
    itemId: z.string(),
    label: z.string(),
    status: z.enum(['added', 'removed', 'modified', 'unchanged']),
    before: z.unknown().optional(),
    after: z.unknown().optional(),
    changedFields: z.array(z.string()).optional(),
  })
  .openapi('ItemDiffEntry');

export const PullCandidateSchema = z
  .object({
    section: SectionKeySchema,
    itemId: z.string(),
    label: z.string(),
    changeType: z.enum(['new_in_main', 'updated_in_main', 'conflict']),
    mainValue: z.unknown(),
    branchValue: z.unknown().optional(),
  })
  .openapi('PullCandidate');

// --- Templates & Sanitizer ---

export const CompileEngineSchema = z.enum(['typst', 'latex']).openapi('CompileEngine');

export const TemplateArchetypeSchema = z
  .enum([
    'classic-single',
    'modern-sidebar',
    'academic-cv',
    'swiss-grid',
    'executive-serif',
    'tech-ats',
    'compact-dense',
    'split-header',
    'timeline-narrative',
    'cjk-bilingual',
  ])
  .openapi('TemplateArchetype');

export const TemplateDefinitionSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    engine: CompileEngineSchema,
    archetype: TemplateArchetypeSchema,
    description: z.string(),
    tags: z.array(z.string()),
    supportsCjk: z.boolean(),
    isCustom: z.boolean().optional(),
    ownerId: z.string().optional(),
    authorName: z.string().optional(),
    isPublic: z.boolean().optional(),
    forkedFrom: z.string().optional(),
    defaultTokens: DesignTokensSchema.partial().optional(),
    customSource: z.string().optional(),
  })
  .openapi('TemplateDefinition');

export const SanitizerFindingSchema = z
  .object({
    severity: z.enum(['error', 'warning']),
    code: z.string(),
    message: z.string(),
    line: z.number().int().positive().optional(),
    snippet: z.string().optional(),
  })
  .openapi('SanitizerFinding');

export const SanitizerResultSchema = z
  .object({
    safe: z.boolean(),
    findings: z.array(SanitizerFindingSchema),
    sanitizedSource: z.string(),
  })
  .openapi('SanitizerResult');

// --- Sharing, Social & ATProto ---

export const SharingCircleSchema = z
  .object({
    circleId: z.string(),
    ownerId: z.string(),
    name: z.string(),
    source: z.enum(['manual', 'bluesky-mutuals', 'bluesky-follows']),
    memberUids: z.array(z.string()),
    memberEmails: z.array(z.string()),
    memberAtprotoDids: z.array(z.string()),
    updatedAt: z.string(),
  })
  .openapi('SharingCircle');

export const ShareLinkSchema = z
  .object({
    shareId: z.string(),
    ownerId: z.string(),
    branchId: z.string(),
    templateId: z.string(),
    label: z.string(),
    audienceTier: AudienceLevelSchema,
    allowedCircleIds: z.array(z.string()),
    blindReview: z.boolean(),
    maskOrganizations: z.boolean(),
    revoked: z.boolean(),
    expiresAt: z.string(),
    createdAt: z.string(),
  })
  .openapi('ShareLink');

export const ReviewCommentSchema = z
  .object({
    commentId: z.string(),
    shareId: z.string(),
    ownerId: z.string(),
    authorUid: z.string(),
    authorName: z.string(),
    authorPhotoURL: z.string().optional(),
    sectionKey: SectionKeySchema,
    itemId: z.string().optional(),
    body: z.string(),
    resolved: z.boolean(),
    createdAt: z.string(),
  })
  .openapi('ReviewComment');

export const PublicProfileCardSchema = z
  .object({
    uid: z.string(),
    displayName: z.string(),
    handle: z.string().optional(),
    photoURL: z.string().optional(),
    headline: z.string().optional(),
    bio: z.string().optional(),
    atprotoDid: z.string().optional(),
    atprotoHandle: z.string().optional(),
    publicBranchId: z.string().optional(),
    updatedAt: z.string(),
  })
  .openapi('PublicProfileCard');

export const FollowEdgeSchema = z
  .object({
    followerUid: z.string(),
    targetUid: z.string(),
    createdAt: z.string(),
  })
  .openapi('FollowEdge');

export const RedactionSummarySchema = z
  .object({
    hiddenSections: z.array(SectionKeySchema),
    hiddenItemCount: z.number().int().nonnegative(),
    redactedFields: z.array(z.string()),
    anonymized: z.boolean(),
  })
  .openapi('RedactionSummary');

export const RedactedShareResponseSchema = z
  .object({
    shareId: z.string(),
    ownerId: z.string(),
    ownerDisplayName: z.string(),
    label: z.string(),
    templateId: z.string(),
    locale: LocaleCodeSchema,
    designTokens: DesignTokensSchema,
    blindReview: z.boolean(),
    maskOrganizations: z.boolean(),
    expiresAt: z.string(),
    profile: CareerProfileSchema,
    redactionSummary: RedactionSummarySchema,
  })
  .openapi('RedactedShareResponse');

// --- BYOK AI ---

export const AIProviderIdSchema = z
  .enum(['openai', 'anthropic', 'gemini', 'custom'])
  .openapi('AIProviderId');

export const AIProviderConfigSchema = z
  .object({
    provider: AIProviderIdSchema,
    model: z.string(),
    apiKey: z.string(),
    baseUrl: z.string().optional(),
  })
  .openapi('AIProviderConfig');

export const GroundedClaimSchema = z
  .object({
    text: z.string(),
    sourceItemIds: z.array(z.string()),
    grounded: z.boolean(),
    warning: z.string().optional(),
  })
  .openapi('GroundedClaim');

export const TailoringProposalSchema = z
  .object({
    targetRole: z.string(),
    suggestedSummary: z.string(),
    summaryGrounded: z.boolean(),
    summaryWarning: z.string().optional(),
    workRewrites: z.array(
      z.object({
        workId: z.string(),
        company: z.string(),
        position: z.string(),
        originalHighlights: z.array(z.string()),
        proposedHighlights: z.array(GroundedClaimSchema),
      })
    ),
    sectionOrderRecommendation: z.array(SectionKeySchema).optional(),
    missingQualifications: z.array(z.string()),
  })
  .openapi('TailoringProposal');

export const ATProtoSessionSchema = z
  .object({
    did: z.string(),
    handle: z.string(),
    pdsUrl: z.string(),
    accessJwt: z.string().optional(),
    connectedAt: z.string(),
  })
  .openapi('ATProtoSession');
