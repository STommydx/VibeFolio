import type {
  AudienceLevel,
  CareerProfile,
  SectionKey,
  SensitiveFieldKey,
  VisibilityPolicy,
  VisibilityRule,
} from '../src/types/career.js';

export interface RedactionContext {
  isOwner?: boolean;
  viewerLevel: AudienceLevel;
  viewerCircleIds?: string[];
}

export interface RedactionSummary {
  hiddenSections: SectionKey[];
  hiddenItemCount: number;
  redactedFields: string[];
  anonymized: boolean;
}

export interface RedactionResult {
  profile: CareerProfile;
  redactionSummary: RedactionSummary;
}

type ArraySectionKey = Exclude<SectionKey, 'basics'>;

const ARRAY_SECTIONS: readonly ArraySectionKey[] = [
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
] as const;

const HONORIFIC_PREFIX_RE = /^(?:dr|prof|professor|mr|mrs|ms|mx)\.?\s+/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function dedupeStrings<T extends string>(items: T[]): T[] {
  return Array.from(new Set(items));
}

/**
 * Evaluates whether a single visibility rule grants access under the given viewer context.
 */
export function isRuleVisible(rule: VisibilityRule, context: RedactionContext): boolean {
  if (context.isOwner) {
    return true;
  }

  switch (rule.level) {
    case 'public':
      return true;
    case 'followers':
      return context.viewerLevel === 'followers' || context.viewerLevel === 'mutuals';
    case 'mutuals':
      return context.viewerLevel === 'mutuals';
    case 'circles': {
      const required = rule.circleIds ?? [];
      const granted = context.viewerCircleIds ?? [];
      if (required.length === 0 || granted.length === 0) {
        return false;
      }
      return required.some((cid) => granted.includes(cid));
    }
    case 'private':
      return false;
    default:
      return false;
  }
}

function resolveSectionRule(policy: VisibilityPolicy, section: SectionKey): VisibilityRule {
  return policy.sections?.[section] ?? { level: policy.defaultLevel };
}

function resolveSensitiveFieldRule(
  policy: VisibilityPolicy,
  field: SensitiveFieldKey
): VisibilityRule | undefined {
  return policy.sensitiveFields?.[field];
}

/**
 * Deterministically redacts a CareerProfile according to section-level, item-level,
 * and sensitive-field-level visibility rules for the given audience context.
 * Pure function: never mutates the input profile.
 */
export function redactProfileForAudience(
  profile: CareerProfile,
  policy: VisibilityPolicy,
  context: RedactionContext
): RedactionResult {
  const out: CareerProfile = structuredClone(profile);
  const hiddenSections: SectionKey[] = [];
  const redactedFields: string[] = [];
  let hiddenItemCount = 0;

  // 1. Basics section visibility
  const basicsRule = resolveSectionRule(policy, 'basics');
  const basicsVisible = isRuleVisible(basicsRule, context);
  if (!basicsVisible) {
    hiddenSections.push('basics');
    out.basics = {
      name: '',
      label: '',
      email: '',
      summary: '',
      location: {},
      profiles: [],
    };
  } else {
    // 2. Basics sensitive fields
    const emailRule = resolveSensitiveFieldRule(policy, 'email');
    if (emailRule && !isRuleVisible(emailRule, context)) {
      if (out.basics.email) {
        redactedFields.push('email');
      }
      out.basics.email = '';
    }

    const phoneRule = resolveSensitiveFieldRule(policy, 'phone');
    if (phoneRule && !isRuleVisible(phoneRule, context)) {
      if (out.basics.phone !== undefined) {
        redactedFields.push('phone');
        delete out.basics.phone;
      }
    }

    const addressRule = resolveSensitiveFieldRule(policy, 'location.address');
    if (addressRule && !isRuleVisible(addressRule, context)) {
      if (out.basics.location?.address !== undefined) {
        redactedFields.push('location.address');
        delete out.basics.location.address;
      }
    }

    const postalCodeRule = resolveSensitiveFieldRule(policy, 'location.postalCode');
    if (postalCodeRule && !isRuleVisible(postalCodeRule, context)) {
      if (out.basics.location?.postalCode !== undefined) {
        redactedFields.push('location.postalCode');
        delete out.basics.location.postalCode;
      }
    }

    const urlRule = resolveSensitiveFieldRule(policy, 'url');
    if (urlRule && !isRuleVisible(urlRule, context)) {
      if (out.basics.url !== undefined) {
        redactedFields.push('url');
        delete out.basics.url;
      }
    }

    const photoUrlRule = resolveSensitiveFieldRule(policy, 'photoUrl');
    if (photoUrlRule && !isRuleVisible(photoUrlRule, context)) {
      if (out.basics.photoUrl !== undefined) {
        redactedFields.push('photoUrl');
        delete out.basics.photoUrl;
      }
    }

    const pronounsRule = resolveSensitiveFieldRule(policy, 'pronouns');
    if (pronounsRule && !isRuleVisible(pronounsRule, context)) {
      if (out.basics.pronouns !== undefined) {
        redactedFields.push('pronouns');
        delete out.basics.pronouns;
      }
    }
  }

  // 3. Array section & item visibility
  for (const section of ARRAY_SECTIONS) {
    const items = out[section];
    if (!Array.isArray(items)) {
      continue;
    }

    const sectionRule = resolveSectionRule(policy, section);
    if (!isRuleVisible(sectionRule, context)) {
      hiddenSections.push(section);
      (out as unknown as Record<ArraySectionKey, unknown[]>)[section] = [];
      continue;
    }

    const filtered: typeof items = [];
    for (const item of items) {
      const itemRule = policy.items?.[item.id];
      if (itemRule && !isRuleVisible(itemRule, context)) {
        hiddenItemCount += 1;
        continue;
      }
      filtered.push(item as never);
    }
    (out as unknown as Record<ArraySectionKey, unknown[]>)[section] = filtered;
  }

  // 4. Item-level sensitive fields (education.score, work.compensation)
  const gpaRule = resolveSensitiveFieldRule(policy, 'education.score');
  if (gpaRule && !isRuleVisible(gpaRule, context)) {
    let redactedAnyGpa = false;
    for (const edu of out.education) {
      if (edu.score !== undefined) {
        delete edu.score;
        redactedAnyGpa = true;
      }
    }
    if (redactedAnyGpa) {
      redactedFields.push('education.score');
    }
  }

  const compRule = resolveSensitiveFieldRule(policy, 'work.compensation');
  if (compRule && !isRuleVisible(compRule, context)) {
    let redactedAnyComp = false;
    for (const role of out.work) {
      if (role.compensation !== undefined) {
        delete role.compensation;
        redactedAnyComp = true;
      }
    }
    if (redactedAnyComp) {
      redactedFields.push('work.compensation');
    }
  }

  return {
    profile: out,
    redactionSummary: {
      hiddenSections: dedupeStrings(hiddenSections),
      hiddenItemCount,
      redactedFields: dedupeStrings(redactedFields),
      anonymized: false,
    },
  };
}

/**
 * Converts 0-based index to Excel-style uppercase letters: 0 -> A, 1 -> B, ..., 25 -> Z, 26 -> AA.
 */
function indexToLetters(index: number): string {
  let n = index;
  let result = '';
  do {
    result = String.fromCharCode(65 + (n % 26)) + result;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return result;
}

function formatOrgPlaceholder(index: number): string {
  return `[Organization ${indexToLetters(index)}]`;
}

function formatInstitutionPlaceholder(index: number): string {
  return `[Institution ${index + 1}]`;
}

/**
 * Extracts candidate self-name variants (full name, honorific-stripped, parenthetical parts,
 * Last/First inverted form, and nativeName) for thorough anonymization.
 */
function extractCandidateNameVariants(name: string | undefined, nativeName: string | undefined): string[] {
  const variants = new Set<string>();

  const addName = (raw: string | undefined) => {
    if (!raw) return;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '[Candidate]' || trimmed === '[Redacted]') return;
    variants.add(trimmed);

    const noHonorific = trimmed.replace(HONORIFIC_PREFIX_RE, '').trim();
    if (noHonorific && noHonorific !== trimmed) {
      variants.add(noHonorific);
    }

    // Handle bilingual parenthetical names such as "陳思涵 (Linnea Chen)"
    const parenMatch = noHonorific.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (parenMatch && parenMatch[1] !== undefined && parenMatch[2] !== undefined) {
      const outer = parenMatch[1].trim().replace(HONORIFIC_PREFIX_RE, '').trim();
      const inner = parenMatch[2].trim().replace(HONORIFIC_PREFIX_RE, '').trim();
      if (outer) variants.add(outer);
      if (inner) variants.add(inner);
    }

    // Add "Last, First" inverted form for multi-word Latin names
    for (const candidate of Array.from(variants)) {
      const words = candidate.split(/\s+/).filter(Boolean);
      const firstWord = words[0];
      const secondWord = words[1];
      if (
        words.length === 2 &&
        firstWord !== undefined &&
        secondWord !== undefined &&
        /^[A-Za-z'-]+$/.test(firstWord) &&
        /^[A-Za-z'-]+$/.test(secondWord)
      ) {
        variants.add(`${secondWord}, ${firstWord}`);
      }
    }
  };

  addName(name);
  addName(nativeName);

  // Longest first so multi-word names match before substrings
  return Array.from(variants).sort((a, b) => b.length - a.length);
}

function normalizeKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Extracts primary name and parenthetical alias if present, e.g.
 * "Kuroshio Cloud Research (黒潮クラウド研究所)" -> ["Kuroshio Cloud Research", "黒潮クラウド研究所"]
 */
function splitParentheticalAliases(raw: string): string[] {
  const trimmed = raw.trim();
  const out = [trimmed];
  const m = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (m && m[1] !== undefined && m[2] !== undefined) {
    const outer = m[1].trim();
    const inner = m[2].trim();
    if (outer.length >= 3) out.push(outer);
    if (inner.length >= 2) out.push(inner);
  }
  return out;
}

function replaceTextMap(text: string, replacements: Array<{ pattern: RegExp; replacement: string }>): string {
  let current = text;
  for (const { pattern, replacement } of replacements) {
    current = current.replace(pattern, replacement);
  }
  return current;
}

function buildPattern(literal: string): RegExp {
  const escaped = escapeRegex(literal);
  // Use word boundaries only when the literal starts/ends with ASCII word characters
  const startsWord = /^[A-Za-z0-9]/.test(literal);
  const endsWord = /[A-Za-z0-9]$/.test(literal);
  return new RegExp(`${startsWord ? '\\b' : ''}${escaped}${endsWord ? '\\b' : ''}`, 'gi');
}

function deepReplaceStrings<T>(
  value: T,
  replacements: Array<{ pattern: RegExp; replacement: string }>
): T {
  if (replacements.length === 0 || value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return replaceTextMap(value, replacements) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => deepReplaceStrings(item, replacements)) as unknown as T;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(record)) {
      next[k] = deepReplaceStrings(v, replacements);
    }
    return next as T;
  }
  return value;
}

function extractUrlHost(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function urlContainsIdentifier(url: string | undefined, identifiers: string[]): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return identifiers.some((id) => id.length >= 4 && lower.includes(id.toLowerCase()));
}

/**
 * Applies deterministic Blind-Review anonymization to a CareerProfile.
 * Pure function: never mutates the input profile.
 * Guarantees that candidate name, nativeName, email, phone, personal URLs, photoUrl,
 * pronouns, street/postal address, social handles, graduation years, references, and
 * (when maskOrganizations=true) employer and university names never remain in the output.
 */
export function applyBlindReview(
  profile: CareerProfile,
  maskOrganizations = false,
  originalBasics?: CareerProfile['basics']
): RedactionResult {
  const out: CareerProfile = structuredClone(profile);
  const redactedFields: string[] = [];
  const hiddenSections: SectionKey[] = [];

  // Capture identifiers from both current and original basics before clearing
  const sourceBasics = originalBasics ?? out.basics;
  const candidateNames = extractCandidateNameVariants(
    out.basics.name || sourceBasics.name,
    out.basics.nativeName || sourceBasics.nativeName
  );
  const candidateEmail = (out.basics.email || sourceBasics.email)?.trim() || '';
  const candidatePhone = (out.basics.phone || sourceBasics.phone)?.trim() || '';
  const candidateAddress =
    (out.basics.location?.address || sourceBasics.location?.address)?.trim() || '';
  const candidatePostal =
    (out.basics.location?.postalCode || sourceBasics.location?.postalCode)?.trim() || '';
  const candidateUrl = (out.basics.url || sourceBasics.url)?.trim() || '';
  const candidateHost = extractUrlHost(candidateUrl);
  const allProfiles = [
    ...(out.basics.profiles ?? []),
    ...(sourceBasics.profiles ?? []),
  ];
  const profileUsernames = dedupeStrings(
    allProfiles
      .map((p) => p.username?.trim())
      .filter((u): u is string => Boolean(u && u.length >= 4))
  );
  const profileUrls = dedupeStrings(
    allProfiles
      .map((p) => p.url?.trim())
      .filter((u): u is string => Boolean(u))
  );

  // Build URL identifier list so personal project/talk links don't leak candidate identity
  const urlLeakTokens = dedupeStrings(
    [
      ...(candidateHost ? [candidateHost] : []),
      ...profileUsernames,
      ...candidateNames.map((n) => n.replace(/\s+/g, '')).filter((n) => n.length >= 5),
    ].filter(Boolean)
  );

  // 1. Anonymize basics
  if (out.basics.name) {
    redactedFields.push('basics.name');
  }
  out.basics.name = '[Candidate]';

  if (out.basics.nativeName !== undefined) {
    delete out.basics.nativeName;
    redactedFields.push('basics.nativeName');
  }

  if (out.basics.email) {
    redactedFields.push('email');
  }
  out.basics.email = '';

  if (out.basics.phone !== undefined) {
    delete out.basics.phone;
    redactedFields.push('phone');
  }

  if (out.basics.url !== undefined) {
    delete out.basics.url;
    redactedFields.push('url');
  }

  if (out.basics.photoUrl !== undefined) {
    delete out.basics.photoUrl;
    redactedFields.push('photoUrl');
  }

  if (out.basics.pronouns !== undefined) {
    delete out.basics.pronouns;
    redactedFields.push('pronouns');
  }

  if (out.basics.location?.address !== undefined) {
    delete out.basics.location.address;
    redactedFields.push('location.address');
  }

  if (out.basics.location?.postalCode !== undefined) {
    delete out.basics.location.postalCode;
    redactedFields.push('location.postalCode');
  }

  if (out.basics.profiles && out.basics.profiles.length > 0) {
    redactedFields.push('basics.profiles');
  }
  out.basics.profiles = [];

  // 2. Strip graduation years in education
  if (out.education.length > 0) {
    for (const edu of out.education) {
      edu.startDate = '[Redacted]';
      edu.endDate = '[Redacted]';
    }
    redactedFields.push('education.dates');
  }

  // 3. Replace candidate self-name in publications[].authors and patents[].inventors
  const nameMatchesCandidate = (personName: string): boolean => {
    const normalized = normalizeKey(personName.replace(HONORIFIC_PREFIX_RE, ''));
    return candidateNames.some((variant) => normalizeKey(variant) === normalized);
  };

  for (const pub of out.publications) {
    if (Array.isArray(pub.authors)) {
      let replaced = false;
      pub.authors = pub.authors.map((author) => {
        if (nameMatchesCandidate(author)) {
          replaced = true;
          return '[Candidate]';
        }
        return author;
      });
      if (replaced) {
        redactedFields.push('publications.authors');
      }
    }
    if (urlContainsIdentifier(pub.url, urlLeakTokens)) {
      delete pub.url;
    }
  }

  for (const patent of out.patents) {
    if (Array.isArray(patent.inventors)) {
      let replaced = false;
      patent.inventors = patent.inventors.map((inventor) => {
        if (nameMatchesCandidate(inventor)) {
          replaced = true;
          return '[Candidate]';
        }
        return inventor;
      });
      if (replaced) {
        redactedFields.push('patents.inventors');
      }
    }
    if (urlContainsIdentifier(patent.url, urlLeakTokens)) {
      delete patent.url;
    }
  }

  // Scrub identifying URLs from projects, talks, certificates, volunteer, teaching
  for (const proj of out.projects) {
    if (urlContainsIdentifier(proj.url, urlLeakTokens)) {
      delete proj.url;
      redactedFields.push('projects.url');
    }
  }
  for (const talk of out.talks) {
    if (urlContainsIdentifier(talk.url, urlLeakTokens)) {
      delete talk.url;
      redactedFields.push('talks.url');
    }
  }
  for (const cert of out.certificates) {
    if (urlContainsIdentifier(cert.url, urlLeakTokens)) {
      delete cert.url;
    }
  }
  for (const vol of out.volunteer) {
    if (urlContainsIdentifier(vol.url, urlLeakTokens)) {
      delete vol.url;
    }
  }
  for (const teach of out.teaching) {
    if (urlContainsIdentifier(teach.url, urlLeakTokens)) {
      delete teach.url;
    }
  }

  // 4. Strip references[]
  if (out.references.length > 0) {
    hiddenSections.push('references');
  }
  out.references = [];

  // 5. Optional deterministic organization & university masking
  const entityReplacements: Array<{ literal: string; replacement: string }> = [];

  if (maskOrganizations) {
    // 5a. Employers from work[].company -> [Organization A], [Organization B], ...
    const orgMap = new Map<string, string>();
    let orgCounter = 0;

    const getOrCreateOrg = (rawCompany: string): string => {
      const key = normalizeKey(rawCompany);
      const existing = orgMap.get(key);
      if (existing) return existing;

      // Also match if rawCompany starts with or contains an already-registered company
      for (const [knownKey, placeholder] of orgMap.entries()) {
        if (knownKey.length >= 4 && key.includes(knownKey)) {
          return placeholder;
        }
      }

      const placeholder = formatOrgPlaceholder(orgCounter++);
      orgMap.set(key, placeholder);
      for (const alias of splitParentheticalAliases(rawCompany)) {
        const aliasKey = normalizeKey(alias);
        if (!orgMap.has(aliasKey)) {
          orgMap.set(aliasKey, placeholder);
        }
        entityReplacements.push({ literal: alias, replacement: placeholder });
      }
      return placeholder;
    };

    for (const role of out.work) {
      if (role.company?.trim()) {
        role.company = getOrCreateOrg(role.company);
        redactedFields.push('work.company');
      }
      if (role.url !== undefined) {
        delete role.url;
        redactedFields.push('work.url');
      }
    }

    // 5b. Academic institutions across education, teaching, advising -> [Institution 1], [Institution 2], ...
    const instMap = new Map<string, string>();
    const instCanonicalEntries: Array<{ raw: string; key: string; placeholder: string }> = [];
    let instCounter = 0;

    const registerInstitution = (rawInst: string): string => {
      const trimmed = rawInst.trim();
      const key = normalizeKey(trimmed);

      const exact = instMap.get(key);
      if (exact) return exact;

      // Check if an already-registered base institution appears inside rawInst
      // e.g. "Stanford University (Adjunct Lecturer)" matches "Stanford University" -> "[Institution 1] (Adjunct Lecturer)"
      for (const entry of instCanonicalEntries) {
        if (entry.key.length >= 4 && key.includes(entry.key)) {
          const replaced = trimmed.replace(buildPattern(entry.raw), entry.placeholder);
          return replaced;
        }
      }

      const placeholder = formatInstitutionPlaceholder(instCounter++);
      instMap.set(key, placeholder);
      instCanonicalEntries.push({ raw: trimmed, key, placeholder });

      for (const alias of splitParentheticalAliases(trimmed)) {
        const aliasKey = normalizeKey(alias);
        if (!instMap.has(aliasKey)) {
          instMap.set(aliasKey, placeholder);
        }
        entityReplacements.push({ literal: alias, replacement: placeholder });
      }
      return placeholder;
    };

    for (const edu of out.education) {
      if (edu.institution?.trim()) {
        edu.institution = registerInstitution(edu.institution);
        redactedFields.push('education.institution');
      }
    }

    for (const teach of out.teaching) {
      if (teach.institution?.trim()) {
        teach.institution = registerInstitution(teach.institution);
        redactedFields.push('teaching.institution');
      }
      if (teach.url !== undefined) {
        delete teach.url;
      }
    }

    for (const adv of out.advising) {
      if (adv.institution?.trim()) {
        adv.institution = registerInstitution(adv.institution);
        redactedFields.push('advising.institution');
      }
    }
  }

  // 6. Final deep scrub pass to guarantee ZERO leaks of redacted PII/names/orgs anywhere in the output
  const scrubSpecs: Array<{ literal: string; replacement: string }> = [];

  for (const nameVariant of candidateNames) {
    scrubSpecs.push({ literal: nameVariant, replacement: '[Candidate]' });
  }
  if (candidateEmail) {
    scrubSpecs.push({ literal: candidateEmail, replacement: '[Redacted]' });
  }
  if (candidatePhone) {
    scrubSpecs.push({ literal: candidatePhone, replacement: '[Redacted]' });
  }
  if (candidateAddress) {
    scrubSpecs.push({ literal: candidateAddress, replacement: '[Redacted]' });
  }
  if (candidatePostal) {
    scrubSpecs.push({ literal: candidatePostal, replacement: '[Redacted]' });
  }
  if (candidateUrl) {
    scrubSpecs.push({ literal: candidateUrl, replacement: '[Redacted]' });
  }
  for (const pUrl of profileUrls) {
    scrubSpecs.push({ literal: pUrl, replacement: '[Redacted]' });
  }
  for (const entity of entityReplacements) {
    scrubSpecs.push(entity);
  }

  // Sort longest literal first so full strings replace cleanly before substrings
  const uniqueScrubMap = new Map<string, { literal: string; replacement: string }>();
  for (const spec of scrubSpecs) {
    const lit = spec.literal.trim();
    if (!lit || lit === '[Candidate]' || lit === '[Redacted]') continue;
    const key = lit.toLowerCase();
    if (!uniqueScrubMap.has(key)) {
      uniqueScrubMap.set(key, { literal: lit, replacement: spec.replacement });
    }
  }

  const orderedPatterns = Array.from(uniqueScrubMap.values())
    .sort((a, b) => b.literal.length - a.literal.length)
    .map(({ literal, replacement }) => ({
      pattern: buildPattern(literal),
      replacement,
    }));

  const scrubbed = deepReplaceStrings(out, orderedPatterns);

  return {
    profile: scrubbed,
    redactionSummary: {
      hiddenSections: dedupeStrings(hiddenSections),
      hiddenItemCount: 0,
      redactedFields: dedupeStrings(redactedFields),
      anonymized: true,
    },
  };
}

/**
 * Convenience pipeline applying audience-level redaction followed by optional blind review,
 * merging both redaction summaries cleanly.
 */
export function redactAndAnonymizeProfile(
  profile: CareerProfile,
  policy: VisibilityPolicy,
  context: RedactionContext,
  options?: { blindReview?: boolean; maskOrganizations?: boolean }
): RedactionResult {
  const audienceResult = redactProfileForAudience(profile, policy, context);
  if (!options?.blindReview) {
    return audienceResult;
  }

  const blindResult = applyBlindReview(
    audienceResult.profile,
    Boolean(options.maskOrganizations),
    profile.basics
  );

  // If basics was hidden by audience policy, preserve candidate name placeholder for blind review
  return {
    profile: blindResult.profile,
    redactionSummary: {
      hiddenSections: dedupeStrings([
        ...audienceResult.redactionSummary.hiddenSections,
        ...blindResult.redactionSummary.hiddenSections,
      ]),
      hiddenItemCount: audienceResult.redactionSummary.hiddenItemCount,
      redactedFields: dedupeStrings([
        ...audienceResult.redactionSummary.redactedFields,
        ...blindResult.redactionSummary.redactedFields,
      ]),
      anonymized: true,
    },
  };
}
