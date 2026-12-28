import type { CareerProfile, PublicationItem } from '../types/career.js';
import { CareerProfileSchema } from '../schemas/career.js';

function uid(prefix: string, idx: number): string {
  return `${prefix}-${idx + 1}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyProfile(): CareerProfile {
  return {
    basics: {
      name: '',
      label: '',
      email: '',
      phone: '',
      url: '',
      summary: '',
      location: {},
      profiles: [],
    },
    work: [],
    education: [],
    skills: [],
    projects: [],
    publications: [],
    grants: [],
    teaching: [],
    talks: [],
    patents: [],
    service: [],
    advising: [],
    awards: [],
    certificates: [],
    volunteer: [],
    languages: [],
    interests: [],
    references: [],
  };
}

/**
 * Import a standard JSON Resume (v1.0.0) document (plus optional x-vibefolio academic extension).
 */
export function importJsonResume(raw: unknown): CareerProfile {
  const input = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Record<string, unknown>;
  if (!input || typeof input !== 'object') {
    throw new Error('Invalid JSON Resume payload: expected an object.');
  }

  const base = createEmptyProfile();
  const b = (input.basics as Record<string, unknown>) || {};
  const loc = (b.location as Record<string, unknown>) || {};

  base.basics = {
    name: String(b.name ?? ''),
    nativeName: b.nativeName ? String(b.nativeName) : undefined,
    label: String(b.label ?? ''),
    email: String(b.email ?? ''),
    phone: b.phone ? String(b.phone) : undefined,
    url: b.url ? String(b.url) : b.website ? String(b.website) : undefined,
    photoUrl: b.image ? String(b.image) : b.photoUrl ? String(b.photoUrl) : undefined,
    pronouns: b.pronouns ? String(b.pronouns) : undefined,
    summary: String(b.summary ?? ''),
    location: {
      address: loc.address ? String(loc.address) : undefined,
      postalCode: loc.postalCode ? String(loc.postalCode) : undefined,
      city: loc.city ? String(loc.city) : undefined,
      countryCode: loc.countryCode ? String(loc.countryCode) : undefined,
      region: loc.region ? String(loc.region) : undefined,
    },
    profiles: Array.isArray(b.profiles)
      ? b.profiles.map((p: Record<string, unknown>, i: number) => ({
          id: String(p.id ?? uid('soc', i)),
          network: String(p.network ?? ''),
          username: String(p.username ?? ''),
          url: String(p.url ?? ''),
        }))
      : [],
  };

  if (Array.isArray(input.work)) {
    base.work = input.work.map((w: Record<string, unknown>, i: number) => ({
      id: String(w.id ?? uid('work', i)),
      company: String(w.name ?? w.company ?? ''),
      position: String(w.position ?? ''),
      location: w.location ? String(w.location) : undefined,
      url: w.url ? String(w.url) : undefined,
      startDate: String(w.startDate ?? ''),
      endDate: w.endDate ? String(w.endDate) : undefined,
      summary: w.summary ? String(w.summary) : undefined,
      highlights: Array.isArray(w.highlights) ? w.highlights.map(String) : [],
      compensation: w.compensation ? String(w.compensation) : undefined,
    }));
  }

  if (Array.isArray(input.education)) {
    base.education = input.education.map((e: Record<string, unknown>, i: number) => ({
      id: String(e.id ?? uid('edu', i)),
      institution: String(e.institution ?? ''),
      area: String(e.area ?? ''),
      studyType: String(e.studyType ?? ''),
      location: e.location ? String(e.location) : undefined,
      startDate: String(e.startDate ?? ''),
      endDate: e.endDate ? String(e.endDate) : undefined,
      score: e.score ? String(e.score) : e.gpa ? String(e.gpa) : undefined,
      thesis: e.thesis ? String(e.thesis) : undefined,
      advisor: e.advisor ? String(e.advisor) : undefined,
      courses: Array.isArray(e.courses) ? e.courses.map(String) : [],
      honors: Array.isArray(e.honors) ? e.honors.map(String) : [],
    }));
  }

  if (Array.isArray(input.skills)) {
    base.skills = input.skills.map((s: Record<string, unknown>, i: number) => ({
      id: String(s.id ?? uid('skill', i)),
      name: String(s.name ?? ''),
      level: s.level ? String(s.level) : undefined,
      keywords: Array.isArray(s.keywords) ? s.keywords.map(String) : [],
    }));
  }

  if (Array.isArray(input.projects)) {
    base.projects = input.projects.map((p: Record<string, unknown>, i: number) => ({
      id: String(p.id ?? uid('proj', i)),
      name: String(p.name ?? ''),
      description: String(p.description ?? ''),
      highlights: Array.isArray(p.highlights) ? p.highlights.map(String) : [],
      keywords: Array.isArray(p.keywords) ? p.keywords.map(String) : [],
      startDate: p.startDate ? String(p.startDate) : undefined,
      endDate: p.endDate ? String(p.endDate) : undefined,
      url: p.url ? String(p.url) : undefined,
      roles: Array.isArray(p.roles) ? p.roles.map(String) : undefined,
      entity: p.entity ? String(p.entity) : undefined,
      type: p.type ? String(p.type) : undefined,
    }));
  }

  if (Array.isArray(input.publications)) {
    base.publications = input.publications.map((pub: Record<string, unknown>, i: number) => ({
      id: String(pub.id ?? uid('pub', i)),
      title: String(pub.title ?? pub.name ?? ''),
      authors: Array.isArray(pub.authors) ? pub.authors.map(String) : [],
      venue: String(pub.venue ?? pub.publisher ?? ''),
      date: String(pub.date ?? pub.releaseDate ?? ''),
      doi: pub.doi ? String(pub.doi) : undefined,
      url: pub.url ? String(pub.url) : undefined,
      bibtex: pub.bibtex ? String(pub.bibtex) : undefined,
      type: (pub.type as PublicationItem['type']) || 'conference',
      summary: pub.summary ? String(pub.summary) : undefined,
      equalContribution: Boolean(pub.equalContribution),
    }));
  }

  if (Array.isArray(input.awards)) {
    base.awards = input.awards.map((a: Record<string, unknown>, i: number) => ({
      id: String(a.id ?? uid('award', i)),
      title: String(a.title ?? ''),
      date: String(a.date ?? ''),
      awarder: String(a.awarder ?? ''),
      summary: a.summary ? String(a.summary) : undefined,
    }));
  }

  if (Array.isArray(input.certificates)) {
    base.certificates = input.certificates.map((c: Record<string, unknown>, i: number) => ({
      id: String(c.id ?? uid('cert', i)),
      name: String(c.name ?? ''),
      date: String(c.date ?? ''),
      issuer: String(c.issuer ?? ''),
      url: c.url ? String(c.url) : undefined,
    }));
  }

  if (Array.isArray(input.volunteer)) {
    base.volunteer = input.volunteer.map((v: Record<string, unknown>, i: number) => ({
      id: String(v.id ?? uid('vol', i)),
      organization: String(v.organization ?? ''),
      position: String(v.position ?? ''),
      url: v.url ? String(v.url) : undefined,
      startDate: String(v.startDate ?? ''),
      endDate: v.endDate ? String(v.endDate) : undefined,
      summary: v.summary ? String(v.summary) : undefined,
      highlights: Array.isArray(v.highlights) ? v.highlights.map(String) : [],
    }));
  }

  if (Array.isArray(input.languages)) {
    base.languages = input.languages.map((l: Record<string, unknown>, i: number) => ({
      id: String(l.id ?? uid('lang', i)),
      language: String(l.language ?? ''),
      fluency: String(l.fluency ?? ''),
    }));
  }

  if (Array.isArray(input.interests)) {
    base.interests = input.interests.map((x: Record<string, unknown>, i: number) => ({
      id: String(x.id ?? uid('int', i)),
      name: String(x.name ?? ''),
      keywords: Array.isArray(x.keywords) ? x.keywords.map(String) : [],
    }));
  }

  if (Array.isArray(input.references)) {
    base.references = input.references.map((r: Record<string, unknown>, i: number) => ({
      id: String(r.id ?? uid('ref', i)),
      name: String(r.name ?? ''),
      affiliation: r.affiliation ? String(r.affiliation) : undefined,
      email: r.email ? String(r.email) : undefined,
      reference: String(r.reference ?? ''),
    }));
  }

  // Restore VibeFolio academic extension namespace if present
  const ext = (input['x-vibefolio'] as Record<string, unknown>) || input;
  if (Array.isArray(ext.grants)) base.grants = ext.grants as CareerProfile['grants'];
  if (Array.isArray(ext.teaching)) base.teaching = ext.teaching as CareerProfile['teaching'];
  if (Array.isArray(ext.talks)) base.talks = ext.talks as CareerProfile['talks'];
  if (Array.isArray(ext.patents)) base.patents = ext.patents as CareerProfile['patents'];
  if (Array.isArray(ext.service)) base.service = ext.service as CareerProfile['service'];
  if (Array.isArray(ext.advising)) base.advising = ext.advising as CareerProfile['advising'];

  return CareerProfileSchema.parse(base);
}

/**
 * Export CareerProfile to standard JSON Resume v1.0.0 with lossless x-vibefolio academic extension.
 */
export function exportJsonResume(profile: CareerProfile): Record<string, unknown> {
  return {
    $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
    basics: {
      name: profile.basics.name,
      ...(profile.basics.nativeName ? { nativeName: profile.basics.nativeName } : {}),
      label: profile.basics.label,
      image: profile.basics.photoUrl || '',
      email: profile.basics.email,
      phone: profile.basics.phone || '',
      url: profile.basics.url || '',
      summary: profile.basics.summary,
      location: profile.basics.location,
      profiles: profile.basics.profiles.map((p) => ({
        network: p.network,
        username: p.username,
        url: p.url,
      })),
    },
    work: profile.work.map((w) => ({
      id: w.id,
      name: w.company,
      position: w.position,
      location: w.location,
      url: w.url,
      startDate: w.startDate,
      endDate: w.endDate,
      summary: w.summary,
      highlights: w.highlights,
    })),
    education: profile.education.map((e) => ({
      id: e.id,
      institution: e.institution,
      area: e.area,
      studyType: e.studyType,
      startDate: e.startDate,
      endDate: e.endDate,
      score: e.score,
      courses: e.courses || [],
      ...(e.thesis ? { thesis: e.thesis } : {}),
      ...(e.advisor ? { advisor: e.advisor } : {}),
    })),
    skills: profile.skills.map((s) => ({
      id: s.id,
      name: s.name,
      level: s.level,
      keywords: s.keywords,
    })),
    projects: profile.projects.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      highlights: p.highlights,
      keywords: p.keywords,
      startDate: p.startDate,
      endDate: p.endDate,
      url: p.url,
      roles: p.roles,
      entity: p.entity,
      type: p.type,
    })),
    publications: profile.publications.map((pub) => ({
      id: pub.id,
      name: pub.title,
      publisher: pub.venue,
      releaseDate: pub.date,
      url: pub.url,
      summary: pub.summary,
      authors: pub.authors,
      doi: pub.doi,
      type: pub.type,
      bibtex: pub.bibtex,
    })),
    awards: profile.awards,
    certificates: profile.certificates,
    volunteer: profile.volunteer,
    languages: profile.languages,
    interests: profile.interests,
    references: profile.references,
    'x-vibefolio': {
      grants: profile.grants,
      teaching: profile.teaching,
      talks: profile.talks,
      patents: profile.patents,
      service: profile.service,
      advising: profile.advising,
    },
  };
}

/**
 * Parse one or more BibTeX entries into PublicationItem[] for academic CVs.
 */
export function parseBibtex(bibtexText: string): PublicationItem[] {
  const results: PublicationItem[] = [];
  const entryRegex = /@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,([\s\S]*?)\n\}/g;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = entryRegex.exec(bibtexText + '\n')) !== null) {
    const rawTypeMatch = match[1];
    const citeKeyMatch = match[2];
    const body = match[3];
    if (rawTypeMatch === undefined || citeKeyMatch === undefined || body === undefined) continue;
    const rawType = rawTypeMatch.toLowerCase();
    const citeKey = citeKeyMatch.trim();
    const fields: Record<string, string> = {};

    const fieldRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:\{((?:[^{}]|\{[^{}]*\})*)\}|"([^"]*)"|([0-9]+))/g;
    let fm: RegExpExecArray | null;
    while ((fm = fieldRegex.exec(body)) !== null) {
      const keyMatch = fm[1];
      if (keyMatch === undefined) continue;
      const key = keyMatch.toLowerCase();
      const val = (fm[2] ?? fm[3] ?? fm[4] ?? '').replace(/\s+/g, ' ').replace(/[{}]/g, '').trim();
      fields[key] = val;
    }

    const typeMap: Record<string, PublicationItem['type']> = {
      article: 'journal',
      inproceedings: 'conference',
      proceedings: 'conference',
      book: 'book',
      incollection: 'book',
      misc: 'preprint',
      unpublished: 'preprint',
    };

    const authors = (fields.author || '')
      .split(/\s+and\s+/i)
      .map((a) => a.trim())
      .filter(Boolean);

    results.push({
      id: `pub-bib-${citeKey}-${idx++}`,
      title: fields.title || citeKey,
      authors,
      venue: fields.booktitle || fields.journal || fields.publisher || fields.howpublished || '',
      date: fields.year ? (fields.month ? `${fields.year}-${fields.month}` : fields.year) : '',
      doi: fields.doi || undefined,
      url: fields.url || (fields.doi ? `https://doi.org/${fields.doi}` : undefined),
      bibtex: match[0].trim(),
      type: typeMap[rawType] || 'conference',
      summary: fields.note || undefined,
    });
  }

  return results;
}

export function exportPublicationsToBibtex(publications: PublicationItem[]): string {
  return publications
    .map((pub, i) => {
      if (pub.bibtex && pub.bibtex.trim().startsWith('@')) return pub.bibtex.trim();
      const bibType =
        pub.type === 'journal'
          ? 'article'
          : pub.type === 'book'
            ? 'book'
            : pub.type === 'preprint'
              ? 'misc'
              : 'inproceedings';
      const firstAuthor = (pub.authors[0] || 'author').split(/\s+/).pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'ref';
      const year = (pub.date.match(/\d{4}/) || ['2026'])[0];
      const key = `${firstAuthor}${year}_${i + 1}`;
      const venueField = bibType === 'article' ? 'journal' : 'booktitle';
      const lines = [
        `@${bibType}{${key},`,
        `  title = {${pub.title}},`,
        `  author = {${pub.authors.join(' and ')}},`,
        `  ${venueField} = {${pub.venue}},`,
        `  year = {${year}},`,
      ];
      if (pub.doi) lines.push(`  doi = {${pub.doi}},`);
      if (pub.url) lines.push(`  url = {${pub.url}},`);
      lines.push('}');
      return lines.join('\n');
    })
    .join('\n\n');
}
