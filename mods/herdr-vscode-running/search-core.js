// The Search view (herdr-vscode-search): git grep arguments for a query, and its output parsed into files
// and matches.

// core.quotePath=false: by default git prints non-ASCII paths quoted and octal-escaped
// ("Reposit\303\263rios/..."), and that path can't be opened.
const BASE_GREP_ARGS = ["-c", "core.quotePath=false", "grep", "-n", "-I", "--column", "--no-color"];
const REPO_GREP_ARGS = ["--untracked", "--full-name"];
// A folder that is not a repository (e.g. a parent of several repos) is searched as plain files, still
// skipping what each nested repo's .gitignore ignores.
const NO_INDEX_GREP_ARGS = ["--no-index", "--exclude-standard"];
const GIT_FATAL = 128;
const NOT_A_REPO = /not a git repository/i;
const GREP_LINE = /^(.*?):(\d+):(\d+):(.*)$/;
const DEFAULT_MAX_MATCHES = 2000;
const DEFAULT_SNIPPET_BEFORE = 30;
const DEFAULT_SNIPPET_WIDTH = 160;
const ELLIPSIS = "…";

function patternFlag(regex, perl) {
  if (!regex) {
    return "-F";
  }
  return perl ? "-P" : "-E";
}

function includePathspec(glob) {
  if (glob.startsWith("*")) {
    return `:(glob)**/${glob}`;
  }
  return glob.includes("/") ? `:(glob)${glob}` : `:(glob)**/${glob}`;
}

// Regular expressions use -P (Perl-compatible, like JavaScript's) unless perl is false (a git
// built without PCRE), then -E.
export function grepArgs(query, { caseSensitive = false, word = false, regex = false, include = "", perl = true, noIndex = false } = {}) {
  const args = [...BASE_GREP_ARGS, ...(noIndex ? NO_INDEX_GREP_ARGS : REPO_GREP_ARGS)];
  if (!caseSensitive) {
    args.push("-i");
  }
  if (word) {
    args.push("-w");
  }
  args.push(patternFlag(regex, perl), "-e", query, "--");
  const globs = String(include ?? "").split(",").map((glob) => glob.trim()).filter(Boolean);
  return [...args, ...globs.map(includePathspec)];
}

export const isNotRepo = (result) => result?.code === GIT_FATAL && NOT_A_REPO.test(result.stderr ?? "");

export const LIST_FILES_ARGS = ["ls-files", "-z", "-co", "--exclude-standard"];
// ls-files needs a repository. Outside one, grep for the empty pattern lists the same files, except
// empty ones (they have no line to match).
export const LIST_FILES_NO_INDEX_ARGS = ["grep", "--no-index", "--exclude-standard", "-z", "-l", "-e", "", "--"];

// Exit code 1 only means "no match".
export function grepError(result) {
  if (result?.code === 0 || result?.code === 1) {
    return null;
  }
  return result?.stderr?.trim().split("\n")[0] || "git grep failed";
}

// "path:line:col:text" lines -> [{ rel, matches: [{ line, col, text }] }] in output order.
export function parseGrep(stdout, { maxMatches = DEFAULT_MAX_MATCHES } = {}) {
  const files = new Map();
  let total = 0;
  for (const row of String(stdout ?? "").split("\n")) {
    const match = GREP_LINE.exec(row);
    if (!match) {
      continue;
    }
    if (total >= maxMatches) {
      return { files: [...files.values()], total, truncated: true };
    }
    const [, rel, line, col, text] = match;
    const file = files.get(rel) ?? { rel, matches: [] };
    file.matches.push({ line: Number(line), col: Number(col), text });
    files.set(rel, file);
    total++;
  }
  return { files: [...files.values()], total, truncated: false };
}

// The text before, in, and after the match, trimmed around it so long lines stay readable.
export function matchSnippet(text, col, length, { before = DEFAULT_SNIPPET_BEFORE, width = DEFAULT_SNIPPET_WIDTH } = {}) {
  const start = Math.max(0, col - 1);
  const from = Math.max(0, start - before);
  const lead = text.slice(from, start).match(/^\s*/)[0].length;
  const head = (from > 0 ? ELLIPSIS : "") + text.slice(from + lead, start);
  const hit = text.slice(start, start + length);
  const tail = text.slice(start + length, start + length + width);
  // Text offsets of the parts, to colour them with the line's syntax runs.
  return { head, hit, tail, ellipsis: from > 0, headFrom: from + lead, start, end: start + length, tailEnd: start + length + width };
}
