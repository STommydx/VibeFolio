import type { SanitizerFinding, SanitizerResult } from '../types/career.js';

const MAX_TEMPLATE_CHARS = 100_000;

interface ForbiddenRule {
  code: string;
  pattern: RegExp;
  message: string;
  severity: 'error' | 'warning';
}

const LATEX_FORBIDDEN_RULES: ForbiddenRule[] = [
  {
    code: 'TEX_SHELL_ESCAPE',
    pattern: /\\(?:immediate\s*)?\\?write\s*18(?![0-9])|\\ShellEscape(?![a-zA-Z@])/i,
    message: 'Shell execution (\\write18 / \\ShellEscape) is strictly forbidden.',
    severity: 'error',
  },
  {
    code: 'TEX_FILE_IO',
    pattern: /\\(?:openin|openout|closein|closeout|readline|read|write|newwrite|newread|immediate)(?![a-zA-Z@])/i,
    message: 'Direct TeX file I/O primitives (\\openin, \\openout, \\read, \\write, \\immediate) are blocked.',
    severity: 'error',
  },
  {
    code: 'TEX_FILE_INCLUDE',
    pattern: /\\(?:input|include|includeonly|verbatiminput|lstinputlisting|InputIfFileExists|IfFileExists|open@file)(?![a-zA-Z@])/i,
    message: 'External file inclusion (\\input, \\include, \\IfFileExists) is blocked in sandboxed templates.',
    severity: 'error',
  },
  {
    code: 'TEX_LUA_EXEC',
    pattern: /\\(?:directlua|latelua|luaexec|luadirect|luacode)(?![a-zA-Z@])/i,
    message: 'Embedded Lua execution primitives are blocked.',
    severity: 'error',
  },
  {
    code: 'TEX_CATCODE_MUTATION',
    pattern: /\\(?:catcode|lccode|uccode|mathcode|delcode|sfcode|active)(?![a-zA-Z@])/i,
    message: 'Category code mutation (\\catcode) is blocked to prevent macro smuggling.',
    severity: 'error',
  },
  {
    code: 'TEX_CSNAME_SMUGGLING',
    pattern: /\\(?:csname|endcsname|@namedef|@nameuse|expandafter\s*\\csname|scantokens)(?![a-zA-Z@])/i,
    message: 'Dynamic control sequence synthesis (\\csname / \\scantokens) is blocked.',
    severity: 'error',
  },
  {
    code: 'TEX_PDF_RAW_INJECTION',
    pattern: /\\(?:special|pdfliteral|pdfobj|pdfannot|pdfcatalog|pdfnames|pdftrailer|pdfpageattr)(?![a-zA-Z@])/i,
    message: 'Raw PDF/DVI object injection primitives (\\special, \\pdfliteral, \\pdfobj) are blocked.',
    severity: 'error',
  },
  {
    code: 'TEX_LOWLEVEL_DEF_ABUSE',
    pattern: /\\(?:let\s*\\[a-zA-Z@]+\s*\\(?:write|input|openin|openout|catcode|csname|directlua)|global\s*\\def\s*\\output)(?![a-zA-Z@])/i,
    message: 'Aliasing restricted primitives via \\let or hijacking \\output is blocked.',
    severity: 'error',
  },
  {
    code: 'TEX_DANGEROUS_PACKAGES',
    pattern: /\\usepackage(?:\[[^\]]*\])?\{[^}]*(?:shellesc|minted|pythontex|catchfile|filecontents|luacode|bashful|write18|newfile)[^}]*\}/i,
    message: 'Packages enabling shell execution or filesystem access are blocked.',
    severity: 'error',
  },
  {
    code: 'TEX_CARET_OBFUSCATION',
    pattern: /\^\^[0-9a-f]{2}/i,
    message: 'TeX hex character escape sequences (^^xx) are blocked to prevent keyword obfuscation.',
    severity: 'error',
  },
];

const TYPST_FORBIDDEN_RULES: ForbiddenRule[] = [
  {
    code: 'TYPST_FS_READ',
    pattern: /\b(?:read|bytes|csv|json|toml|xml|yaml|cbor)\s*\(\s*["'](?:\.\.|\/|https?:)/i,
    message: 'Parent-directory, absolute path, or remote URL reads are blocked in custom Typst templates.',
    severity: 'error',
  },
  {
    code: 'TYPST_WASM_PLUGIN',
    pattern: /\bplugin\s*\(/i,
    message: 'Loading arbitrary nested WASM plugins inside user templates is blocked.',
    severity: 'error',
  },
  {
    code: 'TYPST_INFINITE_LOOP_HINT',
    pattern: /\bwhile\s+true\b/i,
    message: 'Unbounded while true loop detected; execution may time out.',
    severity: 'warning',
  },
];

/**
 * Strip LaTeX comments (unescaped % to end of line) while preserving line numbers.
 */
function stripLatexComments(source: string): string {
  return source
    .split('\n')
    .map((line) => {
      let out = '';
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '%' && (i === 0 || line[i - 1] !== '\\')) {
          break;
        }
        out += line[i];
      }
      return out;
    })
    .join('\n');
}

/**
 * Validate and sanitize user-authored LaTeX or Typst template source before compilation or sharing.
 */
export function sanitizeTemplateSource(
  engine: 'latex' | 'typst',
  source: string
): SanitizerResult {
  const findings: SanitizerFinding[] = [];

  if (!source || typeof source !== 'string') {
    return {
      safe: false,
      findings: [
        {
          severity: 'error',
          code: 'EMPTY_TEMPLATE',
          message: 'Template source must be a non-empty string.',
        },
      ],
      sanitizedSource: '',
    };
  }

  if (source.length > MAX_TEMPLATE_CHARS) {
    findings.push({
      severity: 'error',
      code: 'TEMPLATE_TOO_LARGE',
      message: `Template exceeds maximum allowed size of ${MAX_TEMPLATE_CHARS.toLocaleString()} characters.`,
    });
  }

  // Reject null bytes and bidirectional Trojan Source override chars
  if (/[\u0000\u202A-\u202E\u2066-\u2069]/.test(source)) {
    findings.push({
      severity: 'error',
      code: 'DISALLOWED_CONTROL_CHARS',
      message: 'Template contains disallowed null or Unicode bidi override control characters.',
    });
  }

  const rules = engine === 'latex' ? LATEX_FORBIDDEN_RULES : TYPST_FORBIDDEN_RULES;
  const inspected = engine === 'latex' ? stripLatexComments(source) : source;
  const lines = inspected.split('\n');

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    if (line === undefined) continue;
    for (const rule of rules) {
      const m = line.match(rule.pattern);
      if (m) {
        findings.push({
          severity: rule.severity,
          code: rule.code,
          message: rule.message,
          line: lineIdx + 1,
          snippet: m[0].slice(0, 80),
        });
      }
    }
  }

  // Also check multi-line patterns across full stripped source (e.g., split \immediate\n\write18)
  const compact = inspected.replace(/\r?\n/g, ' ');
  for (const rule of rules) {
    const m = compact.match(rule.pattern);
    if (m && !findings.some((f) => f.code === rule.code)) {
      findings.push({
        severity: rule.severity,
        code: rule.code,
        message: rule.message,
        snippet: m[0].slice(0, 80),
      });
    }
  }

  const safe = !findings.some((f) => f.severity === 'error');
  return {
    safe,
    findings,
    sanitizedSource: safe ? source : '',
  };
}

/**
 * Safely escape user profile text for LaTeX injection so hostile inputs (% $ # _ & { } ~ ^ \)
 * never break compilation or inject arbitrary TeX commands.
 */
export function escapeLatex(raw: string | undefined | null): string {
  if (!raw) return '';
  let s = String(raw);
  // Normalize control chars
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  // Escape backslash first using a temporary placeholder
  s = s.replace(/\\/g, '\uE000TEXTBACKSLASH\uE001');
  s = s
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\$/g, '\\$')
    .replace(/&/g, '\\&')
    .replace(/#/g, '\\#')
    .replace(/_/g, '\\_')
    .replace(/%/g, '\\%')
    .replace(/~/g, '\\textasciitilde{}')
    .replace(/\^/g, '\\textasciicircum{}')
    .replace(/</g, '\\textless{}')
    .replace(/>/g, '\\textgreater{}')
    .replace(/\|/g, '\\textbar{}');
  s = s.replace(/\uE000TEXTBACKSLASH\uE001/g, '\\textbackslash{}');
  return s;
}

/**
 * Safely escape URLs for LaTeX \href{url}{label} while allowing long URLs to wrap cleanly.
 */
export function escapeLatexUrl(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = String(raw).trim().replace(/[\r\n\t\s]/g, '');
  if (!/^https?:\/\/|^mailto:/i.test(cleaned)) {
    return escapeLatex(cleaned);
  }
  return cleaned
    .replace(/\\/g, '%5C')
    .replace(/\{/g, '%7B')
    .replace(/\}/g, '%7D')
    .replace(/%/g, '\\%')
    .replace(/#/g, '\\#');
}

/**
 * Safely escape user profile text for Typst markup mode so hostile inputs (# * _ ` $ < > @ \ [ ] ~)
 * never break Typst compilation or inject Typst code.
 */
export function escapeTypst(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/#/g, '\\#')
    .replace(/\$/g, '\\$')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/`/g, '\\`')
    .replace(/</g, '\\<')
    .replace(/>/g, '\\>')
    .replace(/@/g, '\\@')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/~/g, '\\~')
    .replace(/=/g, '\\=');
}

/**
 * Safely serialize a string literal inside Typst code mode ("...").
 */
export function escapeTypstString(raw: string | undefined | null): string {
  if (!raw) return '""';
  const cleaned = String(raw)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, '\\n');
  return `"${cleaned}"`;
}
