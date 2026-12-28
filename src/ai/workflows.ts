import {
  DEFAULT_SECTION_ORDER,
  type AIProviderConfig,
  type AdvisingItem,
  type AwardItem,
  type BasicsSection,
  type CareerProfile,
  type CertificateItem,
  type EducationItem,
  type GrantItem,
  type GroundedClaim,
  type InterestItem,
  type LanguageItem,
  type PatentItem,
  type ProjectItem,
  type PublicationItem,
  type ReferenceItem,
  type SectionKey,
  type ServiceItem,
  type SkillGroup,
  type SocialLink,
  type TailoringProposal,
  type TalkItem,
  type TeachingItem,
  type VolunteerItem,
  type WorkItem,
} from '../types/career';
import { CareerProfileSchema, TailoringProposalSchema } from '../schemas/career';
import { verifyTailoringGrounding } from './grounding';
import { callByokLlm, extractJsonFromLlm, type CallByokLlmOptions } from './providers';

export type WorkflowCallOptions = Pick<CallByokLlmOptions, 'fetchImpl' | 'signal'>;

const VALID_SECTION_KEYS = new Set<SectionKey>(DEFAULT_SECTION_ORDER);

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : {};
}

function asString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val.trim() : fallback;
}

function asOptionalString(val: unknown): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
}

function makeStableId(prefix: string, rawId: unknown, index: number): string {
  const candidate = asString(rawId);
  if (candidate) return candidate;
  return `${prefix}-${index + 1}`;
}

function normalizeEnum<T extends string>(val: unknown, allowed: readonly T[], fallback: T): T {
  const s = asString(val);
  if (allowed.includes(s as T)) {
    return s as T;
  }
  const lower = s.toLowerCase();
  const ciMatch = allowed.find((opt) => opt.toLowerCase() === lower);
  return ciMatch ?? fallback;
}

function normalizeBasics(raw: unknown): BasicsSection {
  const obj = asRecord(raw);
  const loc = asRecord(obj.location);
  const rawProfiles = Array.isArray(obj.profiles) ? obj.profiles : [];
  const profiles: SocialLink[] = rawProfiles
    .map((item, idx) => {
      const p = asRecord(item);
      const network = asString(p.network);
      const username = asString(p.username);
      const url = asString(p.url);
      if (!network && !username && !url) return null;
      return {
        id: makeStableId('soc', p.id, idx),
        network: network || 'Link',
        username,
        url,
      };
    })
    .filter((x): x is SocialLink => x !== null);

  return {
    name: asString(obj.name),
    ...(asOptionalString(obj.nativeName) ? { nativeName: asOptionalString(obj.nativeName) } : {}),
    label: asString(obj.label),
    email: asString(obj.email),
    ...(asOptionalString(obj.phone) ? { phone: asOptionalString(obj.phone) } : {}),
    ...(asOptionalString(obj.url) ? { url: asOptionalString(obj.url) } : {}),
    ...(asOptionalString(obj.photoUrl) ? { photoUrl: asOptionalString(obj.photoUrl) } : {}),
    ...(asOptionalString(obj.pronouns) ? { pronouns: asOptionalString(obj.pronouns) } : {}),
    summary: asString(obj.summary),
    location: {
      ...(asOptionalString(loc.address) ? { address: asOptionalString(loc.address) } : {}),
      ...(asOptionalString(loc.postalCode) ? { postalCode: asOptionalString(loc.postalCode) } : {}),
      ...(asOptionalString(loc.city) ? { city: asOptionalString(loc.city) } : {}),
      ...(asOptionalString(loc.countryCode) ? { countryCode: asOptionalString(loc.countryCode) } : {}),
      ...(asOptionalString(loc.region) ? { region: asOptionalString(loc.region) } : {}),
    },
    profiles,
  };
}

function normalizeWorkItems(raw: unknown): WorkItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const company = asString(o.company);
      const position = asString(o.position);
      if (!company && !position) return null;
      return {
        id: makeStableId('work', o.id, idx),
        company,
        position,
        ...(asOptionalString(o.location) ? { location: asOptionalString(o.location) } : {}),
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
        startDate: asString(o.startDate),
        ...(asOptionalString(o.endDate) ? { endDate: asOptionalString(o.endDate) } : {}),
        ...(asOptionalString(o.summary) ? { summary: asOptionalString(o.summary) } : {}),
        highlights: asStringArray(o.highlights),
        ...(asOptionalString(o.compensation) ? { compensation: asOptionalString(o.compensation) } : {}),
      };
    })
    .filter((x): x is WorkItem => x !== null);
}

function normalizeEducationItems(raw: unknown): EducationItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const institution = asString(o.institution);
      const area = asString(o.area);
      const studyType = asString(o.studyType);
      if (!institution && !area && !studyType) return null;
      const courses = asStringArray(o.courses);
      const honors = asStringArray(o.honors);
      return {
        id: makeStableId('edu', o.id, idx),
        institution,
        area,
        studyType,
        ...(asOptionalString(o.location) ? { location: asOptionalString(o.location) } : {}),
        startDate: asString(o.startDate),
        ...(asOptionalString(o.endDate) ? { endDate: asOptionalString(o.endDate) } : {}),
        ...(asOptionalString(o.score) ? { score: asOptionalString(o.score) } : {}),
        ...(asOptionalString(o.thesis) ? { thesis: asOptionalString(o.thesis) } : {}),
        ...(asOptionalString(o.advisor) ? { advisor: asOptionalString(o.advisor) } : {}),
        ...(courses.length > 0 ? { courses } : {}),
        ...(honors.length > 0 ? { honors } : {}),
      };
    })
    .filter((x): x is EducationItem => x !== null);
}

function normalizeSkillGroups(raw: unknown): SkillGroup[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const name = asString(o.name);
      const keywords = asStringArray(o.keywords);
      if (!name && keywords.length === 0) return null;
      return {
        id: makeStableId('skill', o.id, idx),
        name: name || 'Skills',
        ...(asOptionalString(o.level) ? { level: asOptionalString(o.level) } : {}),
        keywords,
      };
    })
    .filter((x): x is SkillGroup => x !== null);
}

function normalizeProjectItems(raw: unknown): ProjectItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const name = asString(o.name);
      const description = asString(o.description);
      if (!name && !description) return null;
      const roles = asStringArray(o.roles);
      return {
        id: makeStableId('proj', o.id, idx),
        name,
        description,
        highlights: asStringArray(o.highlights),
        keywords: asStringArray(o.keywords),
        ...(asOptionalString(o.startDate) ? { startDate: asOptionalString(o.startDate) } : {}),
        ...(asOptionalString(o.endDate) ? { endDate: asOptionalString(o.endDate) } : {}),
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
        ...(roles.length > 0 ? { roles } : {}),
        ...(asOptionalString(o.entity) ? { entity: asOptionalString(o.entity) } : {}),
        ...(asOptionalString(o.type) ? { type: asOptionalString(o.type) } : {}),
      };
    })
    .filter((x): x is ProjectItem => x !== null);
}

function normalizePublicationItems(raw: unknown): PublicationItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const title = asString(o.title);
      if (!title) return null;
      return {
        id: makeStableId('pub', o.id, idx),
        title,
        authors: asStringArray(o.authors),
        venue: asString(o.venue),
        date: asString(o.date),
        ...(asOptionalString(o.doi) ? { doi: asOptionalString(o.doi) } : {}),
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
        ...(asOptionalString(o.bibtex) ? { bibtex: asOptionalString(o.bibtex) } : {}),
        type: normalizeEnum(o.type, ['journal', 'conference', 'preprint', 'book', 'workshop'] as const, 'conference'),
        ...(asOptionalString(o.summary) ? { summary: asOptionalString(o.summary) } : {}),
        ...(typeof o.equalContribution === 'boolean' ? { equalContribution: o.equalContribution } : {}),
      };
    })
    .filter((x): x is PublicationItem => x !== null);
}

function normalizeGrantItems(raw: unknown): GrantItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const title = asString(o.title);
      if (!title) return null;
      return {
        id: makeStableId('grant', o.id, idx),
        title,
        funder: asString(o.funder),
        role: asString(o.role),
        ...(asOptionalString(o.amount) ? { amount: asOptionalString(o.amount) } : {}),
        startDate: asString(o.startDate),
        ...(asOptionalString(o.endDate) ? { endDate: asOptionalString(o.endDate) } : {}),
        ...(asOptionalString(o.grantNumber) ? { grantNumber: asOptionalString(o.grantNumber) } : {}),
        ...(asOptionalString(o.summary) ? { summary: asOptionalString(o.summary) } : {}),
      };
    })
    .filter((x): x is GrantItem => x !== null);
}

function normalizeTeachingItems(raw: unknown): TeachingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const course = asString(o.course);
      if (!course) return null;
      return {
        id: makeStableId('teach', o.id, idx),
        course,
        institution: asString(o.institution),
        role: asString(o.role),
        term: asString(o.term),
        ...(asOptionalString(o.summary) ? { summary: asOptionalString(o.summary) } : {}),
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
      };
    })
    .filter((x): x is TeachingItem => x !== null);
}

function normalizeTalkItems(raw: unknown): TalkItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const title = asString(o.title);
      if (!title) return null;
      return {
        id: makeStableId('talk', o.id, idx),
        title,
        event: asString(o.event),
        ...(asOptionalString(o.location) ? { location: asOptionalString(o.location) } : {}),
        date: asString(o.date),
        type: normalizeEnum(o.type, ['keynote', 'invited', 'seminar', 'panel'] as const, 'invited'),
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
      };
    })
    .filter((x): x is TalkItem => x !== null);
}

function normalizePatentItems(raw: unknown): PatentItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const title = asString(o.title);
      if (!title) return null;
      return {
        id: makeStableId('pat', o.id, idx),
        title,
        patentNumber: asString(o.patentNumber),
        inventors: asStringArray(o.inventors),
        ...(asOptionalString(o.filingDate) ? { filingDate: asOptionalString(o.filingDate) } : {}),
        ...(asOptionalString(o.issueDate) ? { issueDate: asOptionalString(o.issueDate) } : {}),
        status: normalizeEnum(o.status, ['granted', 'pending', 'published'] as const, 'pending'),
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
      };
    })
    .filter((x): x is PatentItem => x !== null);
}

function normalizeServiceItems(raw: unknown): ServiceItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const role = asString(o.role);
      const organization = asString(o.organization);
      if (!role && !organization) return null;
      return {
        id: makeStableId('srv', o.id, idx),
        role,
        organization,
        ...(asOptionalString(o.venue) ? { venue: asOptionalString(o.venue) } : {}),
        startDate: asString(o.startDate),
        ...(asOptionalString(o.endDate) ? { endDate: asOptionalString(o.endDate) } : {}),
        type: normalizeEnum(o.type, ['pc', 'reviewer', 'editor', 'organizer', 'committee'] as const, 'committee'),
      };
    })
    .filter((x): x is ServiceItem => x !== null);
}

function normalizeAdvisingItems(raw: unknown): AdvisingItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const studentName = asString(o.studentName);
      if (!studentName) return null;
      return {
        id: makeStableId('adv', o.id, idx),
        studentName,
        level: normalizeEnum(o.level, ['Postdoc', 'PhD', 'MS', 'BS'] as const, 'PhD'),
        institution: asString(o.institution),
        startDate: asString(o.startDate),
        ...(asOptionalString(o.endDate) ? { endDate: asOptionalString(o.endDate) } : {}),
        ...(asOptionalString(o.thesisTitle) ? { thesisTitle: asOptionalString(o.thesisTitle) } : {}),
        ...(asOptionalString(o.currentPlacement) ? { currentPlacement: asOptionalString(o.currentPlacement) } : {}),
      };
    })
    .filter((x): x is AdvisingItem => x !== null);
}

function normalizeAwardItems(raw: unknown): AwardItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const title = asString(o.title);
      if (!title) return null;
      return {
        id: makeStableId('award', o.id, idx),
        title,
        date: asString(o.date),
        awarder: asString(o.awarder),
        ...(asOptionalString(o.summary) ? { summary: asOptionalString(o.summary) } : {}),
      };
    })
    .filter((x): x is AwardItem => x !== null);
}

function normalizeCertificateItems(raw: unknown): CertificateItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const name = asString(o.name);
      if (!name) return null;
      return {
        id: makeStableId('cert', o.id, idx),
        name,
        date: asString(o.date),
        issuer: asString(o.issuer),
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
      };
    })
    .filter((x): x is CertificateItem => x !== null);
}

function normalizeVolunteerItems(raw: unknown): VolunteerItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const organization = asString(o.organization);
      const position = asString(o.position);
      if (!organization && !position) return null;
      return {
        id: makeStableId('vol', o.id, idx),
        organization,
        position,
        ...(asOptionalString(o.url) ? { url: asOptionalString(o.url) } : {}),
        startDate: asString(o.startDate),
        ...(asOptionalString(o.endDate) ? { endDate: asOptionalString(o.endDate) } : {}),
        ...(asOptionalString(o.summary) ? { summary: asOptionalString(o.summary) } : {}),
        highlights: asStringArray(o.highlights),
      };
    })
    .filter((x): x is VolunteerItem => x !== null);
}

function normalizeLanguageItems(raw: unknown): LanguageItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const language = asString(o.language);
      if (!language) return null;
      return {
        id: makeStableId('lang', o.id, idx),
        language,
        fluency: asString(o.fluency),
      };
    })
    .filter((x): x is LanguageItem => x !== null);
}

function normalizeInterestItems(raw: unknown): InterestItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const name = asString(o.name);
      if (!name) return null;
      return {
        id: makeStableId('int', o.id, idx),
        name,
        keywords: asStringArray(o.keywords),
      };
    })
    .filter((x): x is InterestItem => x !== null);
}

function normalizeReferenceItems(raw: unknown): ReferenceItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const o = asRecord(item);
      const name = asString(o.name);
      if (!name) return null;
      return {
        id: makeStableId('ref', o.id, idx),
        name,
        ...(asOptionalString(o.affiliation) ? { affiliation: asOptionalString(o.affiliation) } : {}),
        ...(asOptionalString(o.email) ? { email: asOptionalString(o.email) } : {}),
        reference: asString(o.reference),
      };
    })
    .filter((x): x is ReferenceItem => x !== null);
}

function normalizeCareerProfile(raw: unknown): CareerProfile {
  const obj = asRecord(raw);
  return {
    basics: normalizeBasics(obj.basics),
    work: normalizeWorkItems(obj.work),
    education: normalizeEducationItems(obj.education),
    skills: normalizeSkillGroups(obj.skills),
    projects: normalizeProjectItems(obj.projects),
    publications: normalizePublicationItems(obj.publications),
    grants: normalizeGrantItems(obj.grants),
    teaching: normalizeTeachingItems(obj.teaching),
    talks: normalizeTalkItems(obj.talks),
    patents: normalizePatentItems(obj.patents),
    service: normalizeServiceItems(obj.service),
    advising: normalizeAdvisingItems(obj.advising),
    awards: normalizeAwardItems(obj.awards),
    certificates: normalizeCertificateItems(obj.certificates),
    volunteer: normalizeVolunteerItems(obj.volunteer),
    languages: normalizeLanguageItems(obj.languages),
    interests: normalizeInterestItems(obj.interests),
    references: normalizeReferenceItems(obj.references),
  };
}

function normalizePartialProfilePatch(raw: unknown): Partial<CareerProfile> | undefined {
  const obj = asRecord(raw);
  if (Object.keys(obj).length === 0) return undefined;

  const patch: Partial<CareerProfile> = {};
  if (obj.basics !== undefined) patch.basics = normalizeBasics(obj.basics);
  if (obj.work !== undefined) patch.work = normalizeWorkItems(obj.work);
  if (obj.education !== undefined) patch.education = normalizeEducationItems(obj.education);
  if (obj.skills !== undefined) patch.skills = normalizeSkillGroups(obj.skills);
  if (obj.projects !== undefined) patch.projects = normalizeProjectItems(obj.projects);
  if (obj.publications !== undefined) patch.publications = normalizePublicationItems(obj.publications);
  if (obj.grants !== undefined) patch.grants = normalizeGrantItems(obj.grants);
  if (obj.teaching !== undefined) patch.teaching = normalizeTeachingItems(obj.teaching);
  if (obj.talks !== undefined) patch.talks = normalizeTalkItems(obj.talks);
  if (obj.patents !== undefined) patch.patents = normalizePatentItems(obj.patents);
  if (obj.service !== undefined) patch.service = normalizeServiceItems(obj.service);
  if (obj.advising !== undefined) patch.advising = normalizeAdvisingItems(obj.advising);
  if (obj.awards !== undefined) patch.awards = normalizeAwardItems(obj.awards);
  if (obj.certificates !== undefined) patch.certificates = normalizeCertificateItems(obj.certificates);
  if (obj.volunteer !== undefined) patch.volunteer = normalizeVolunteerItems(obj.volunteer);
  if (obj.languages !== undefined) patch.languages = normalizeLanguageItems(obj.languages);
  if (obj.interests !== undefined) patch.interests = normalizeInterestItems(obj.interests);
  if (obj.references !== undefined) patch.references = normalizeReferenceItems(obj.references);

  return Object.keys(patch).length > 0 ? patch : undefined;
}

/**
 * Strips private fields (such as work.compensation) before sending profile context to any external LLM.
 */
function sanitizeProfileForLlmPrompt(profile: CareerProfile): CareerProfile {
  const cloned = JSON.parse(JSON.stringify(profile)) as CareerProfile;
  for (const w of cloned.work ?? []) {
    delete w.compensation;
  }
  return cloned;
}

/**
 * Parses unstructured resume/CV text (pasted or extracted client-side from PDF) into
 * a structured VibeFolio `CareerProfile` plus actionable parse warnings.
 */
export async function parseResumeWithAI(
  config: AIProviderConfig,
  rawResumeText: string,
  options: WorkflowCallOptions = {}
): Promise<{ profile: CareerProfile; warnings: string[] }> {
  const trimmedText = rawResumeText.trim();
  if (!trimmedText) {
    throw new Error('Cannot parse an empty resume text.');
  }

  const systemPrompt = [
    'You are a strict, high-precision resume and academic CV parser for VibeFolio.',
    'Convert the user-supplied resume text into a JSON object with keys: "profile" and "warnings".',
    'Rules:',
    '1. NEVER invent, extrapolate, or fabricate dates, metrics, degrees, skills, or companies not explicitly in the source text.',
    '2. Populate all applicable sections of CareerProfile: basics, work, education, skills, projects, publications, grants, teaching, talks, patents, service, advising, awards, certificates, volunteer, languages, interests, references.',
    '3. Assign concise kebab-case "id" strings to every array item (e.g., "work-1", "edu-1", "skill-1", "proj-1", "pub-1").',
    '4. Preserve CJK / multilingual names in basics.nativeName when present.',
    '5. Add concise strings to "warnings" for any ambiguous dates, missing contact info, or sections that could not be cleanly mapped.',
    '6. Output ONLY valid JSON — no markdown prose outside JSON.',
  ].join('\n');

  const userPrompt = `Parse the following resume text into { "profile": CareerProfile, "warnings": string[] }:\n\n${trimmedText}`;

  const rawResponse = await callByokLlm(config, systemPrompt, userPrompt, {
    ...options,
    temperature: 0.1,
    jsonMode: true,
  });

  const parsed = asRecord(extractJsonFromLlm(rawResponse));
  const rawProfile = parsed.profile ?? parsed;
  const profile = CareerProfileSchema.parse(normalizeCareerProfile(rawProfile));
  const warnings = asStringArray(parsed.warnings);

  if (!profile.basics.name) {
    warnings.push('Candidate name could not be detected; please fill in basics.name.');
  }
  if (profile.work.length === 0 && profile.education.length === 0 && profile.publications.length === 0) {
    warnings.push('No work, education, or publication entries were extracted; verify raw text formatting.');
  }

  return { profile, warnings };
}

/**
 * Generates a grounded, provenance-cited job-description tailoring proposal and
 * automatically runs `verifyTailoringGrounding` so every ungrounded metric, skill,
 * or invalid source ID is flagged with an explicit warning before user approval.
 */
export async function tailorResumeToJobDescription(
  config: AIProviderConfig,
  masterProfile: CareerProfile,
  jobDescription: string,
  options: WorkflowCallOptions = {}
): Promise<TailoringProposal> {
  const trimmedJd = jobDescription.trim();
  if (!trimmedJd) {
    throw new Error('Job description cannot be empty.');
  }

  const sanitizedMaster = sanitizeProfileForLlmPrompt(masterProfile);

  const systemPrompt = [
    'You are a strictly grounded career tailoring assistant for VibeFolio.',
    'Your job is to tailor a candidate master CareerProfile to a target Job Description WITHOUT EVER HALLUCINATING.',
    'STRICT ANTI-HALLUCINATION RULES:',
    '1. NEVER invent metrics, percentages, dollar figures, latencies, team sizes, years of experience, or technologies not present in the master profile.',
    '2. Every bullet in workRewrites[].proposedHighlights MUST include "sourceItemIds": string[] citing real item IDs from the master profile (e.g., ["work-helix", "skill-sys"]).',
    '3. If the Job Description asks for skills, certifications, or experience NOT in the master profile, DO NOT claim them — list them honestly in "missingQualifications".',
    '4. Preserve every workId exactly as it appears in masterProfile.work.',
    '5. Return ONLY valid JSON matching TailoringProposal:',
    '   {',
    '     "targetRole": string,',
    '     "suggestedSummary": string,',
    '     "workRewrites": [{ "workId": string, "company": string, "position": string, "proposedHighlights": [{ "text": string, "sourceItemIds": string[] }] }],',
    '     "sectionOrderRecommendation": SectionKey[],',
    '     "missingQualifications": string[]',
    '   }',
  ].join('\n');

  const userPrompt = [
    'MASTER PROFILE JSON:',
    JSON.stringify(sanitizedMaster),
    '',
    'TARGET JOB DESCRIPTION:',
    trimmedJd,
  ].join('\n');

  const rawResponse = await callByokLlm(config, systemPrompt, userPrompt, {
    ...options,
    temperature: 0.2,
    jsonMode: true,
  });

  const parsed = asRecord(extractJsonFromLlm(rawResponse));
  const workById = new Map(masterProfile.work.map((w) => [w.id, w]));

  const rawRewrites = Array.isArray(parsed.workRewrites) ? parsed.workRewrites : [];
  const workRewrites: TailoringProposal['workRewrites'] = rawRewrites
    .map((entry) => {
      const obj = asRecord(entry);
      const workId = asString(obj.workId);
      if (!workId) return null;
      const masterWork = workById.get(workId);
      const rawHighlights = Array.isArray(obj.proposedHighlights) ? obj.proposedHighlights : [];
      const proposedHighlights: GroundedClaim[] = rawHighlights
        .map((h) => {
          if (typeof h === 'string') {
            return {
              text: h.trim(),
              sourceItemIds: [workId],
              grounded: false,
            };
          }
          const ho = asRecord(h);
          const text = asString(ho.text);
          if (!text) return null;
          return {
            text,
            sourceItemIds: asStringArray(ho.sourceItemIds),
            grounded: false,
          };
        })
        .filter((x): x is GroundedClaim => x !== null && x.text.length > 0);

      return {
        workId,
        company: masterWork?.company ?? asString(obj.company),
        position: masterWork?.position ?? asString(obj.position),
        originalHighlights: masterWork ? [...masterWork.highlights] : asStringArray(obj.originalHighlights),
        proposedHighlights,
      };
    })
    .filter((x): x is TailoringProposal['workRewrites'][number] => x !== null);

  const rawOrder = asStringArray(parsed.sectionOrderRecommendation).filter((key): key is SectionKey =>
    VALID_SECTION_KEYS.has(key as SectionKey)
  );

  const unverifiedProposal: TailoringProposal = {
    targetRole: asString(parsed.targetRole, 'Target Role'),
    suggestedSummary: asString(parsed.suggestedSummary, masterProfile.basics.summary),
    summaryGrounded: false,
    workRewrites,
    ...(rawOrder.length > 0 ? { sectionOrderRecommendation: rawOrder } : {}),
    missingQualifications: asStringArray(parsed.missingQualifications),
  };

  // Always enforce deterministic client-side grounding verification & Zod schema contract
  return TailoringProposalSchema.parse(verifyTailoringGrounding(masterProfile, unverifiedProposal));
}

/**
 * Conversational guided profile builder: synthesizes the user's answer into a concise reply,
 * an optional structured `suggestedPatch` grounded strictly in what the user said,
 * and a targeted follow-up question probing for quantified impact.
 */
export async function generateGuidedFollowUp(
  config: AIProviderConfig,
  currentProfile: CareerProfile,
  userAnswer: string,
  topic: string,
  options: WorkflowCallOptions = {}
): Promise<{ reply: string; suggestedPatch?: Partial<CareerProfile>; nextPrompt: string }> {
  const trimmedAnswer = userAnswer.trim();
  if (!trimmedAnswer) {
    throw new Error('User answer cannot be empty.');
  }

  const sanitizedProfile = sanitizeProfileForLlmPrompt(currentProfile);

  const systemPrompt = [
    'You are a supportive, structured career interview coach for VibeFolio.',
    'Help the user turn conversational career notes into crisp, quantified CareerProfile entries.',
    'Rules:',
    '1. NEVER invent numbers, metrics, employers, or skills the user did not state.',
    '2. If the user gave enough structured details to add or update entries, include them in "suggestedPatch" matching Partial<CareerProfile>.',
    '3. Keep "reply" concise (1-3 sentences) confirming what was captured.',
    '4. Make "nextPrompt" a single focused question that elicits concrete scope, metrics, outcomes, or the next detail for the active topic.',
    '5. Output ONLY valid JSON: { "reply": string, "suggestedPatch"?: Partial<CareerProfile>, "nextPrompt": string }.',
  ].join('\n');

  const userPrompt = [
    `ACTIVE TOPIC: ${topic || 'general'}`,
    'CURRENT PROFILE SNAPSHOT:',
    JSON.stringify(sanitizedProfile),
    '',
    'USER ANSWER:',
    trimmedAnswer,
  ].join('\n');

  const rawResponse = await callByokLlm(config, systemPrompt, userPrompt, {
    ...options,
    temperature: 0.3,
    jsonMode: true,
  });

  const parsed = asRecord(extractJsonFromLlm(rawResponse));
  const reply = asString(parsed.reply, 'Got it — I captured those details for your profile.');
  const nextPrompt = asString(
    parsed.nextPrompt,
    'What measurable outcome, scale, or technical highlight from this experience are you most proud of?'
  );
  const suggestedPatch = parsed.suggestedPatch ? normalizePartialProfilePatch(parsed.suggestedPatch) : undefined;

  return {
    reply,
    ...(suggestedPatch ? { suggestedPatch } : {}),
    nextPrompt,
  };
}

/**
 * Pure, immutable helper that applies ONLY the user-approved work rewrites and
 * optional summary rewrite from a `TailoringProposal` onto a branch's `CareerProfile`.
 */
export function applyApprovedTailoring(
  branchProfile: CareerProfile,
  proposal: TailoringProposal,
  approvedWorkIds: string[],
  applySummary: boolean
): CareerProfile {
  const next = JSON.parse(JSON.stringify(branchProfile)) as CareerProfile;

  if (applySummary && proposal.suggestedSummary && proposal.suggestedSummary.trim().length > 0) {
    next.basics.summary = proposal.suggestedSummary.trim();
  }

  const approvedSet = new Set(approvedWorkIds);
  const rewriteByWorkId = new Map(proposal.workRewrites.map((rw) => [rw.workId, rw]));

  next.work = next.work.map((workItem) => {
    if (!approvedSet.has(workItem.id)) {
      return workItem;
    }
    const rewrite = rewriteByWorkId.get(workItem.id);
    if (!rewrite) {
      return workItem;
    }
    const updatedHighlights = rewrite.proposedHighlights
      .map((claim) => claim.text.trim())
      .filter(Boolean);
    if (updatedHighlights.length === 0) {
      return workItem;
    }
    return {
      ...workItem,
      highlights: updatedHighlights,
    };
  });

  return next;
}
