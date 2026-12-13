/**
 * Noise detection — the code/log/path/URL detector shared by the beat selector
 * and the reaction scorer. Coding sessions are full of raw output; a post-worthy
 * beat is prose, not a lint error or a git status line.
 */

const URL_LIKE = /https?:\/\/|www\.|^\/\/|[\w.-]+\.(com|ai|dev|io|ly|net|co|org)([/?#]|$)/i
const PATH_LIKE = /(^|\s)(~\/|\.\/|\/|\.\.\/)[\w@./-]*[/][\w@./-]+|\b[\w.-]*\/[\w./-]+\.[a-z]{1,4}\b/i
const FILE_EXT = /\b[\w@./-]+\.(ts|tsx|js|jsx|mjs|json|md|py|rs|go|css|scss|html|png|svg|toml|ya?ml|sql|sh|c|h|cpp|java)\b/i
const CODE_FENCE = /`|```|^\s*[-*]\s|\*\*|\|/
const ERROR_LIKE = /\b(error|warning|exception|traceback|uncaught|failed to|missing space|unexpected|invalid|undefined is not|syntaxerror|typeerror|referenceerror)\b/i
const GIT_LIKE = /\b(commits?|refs\/heads|files changed|insertions|deletions|merge conflict|rebase|stash|diff|fast-forward|checkout)\b/i
const DIFF_LIKE = /[+−-]\d+[/−-]\d+|\b\d+ insertions?\b|\b\d+ deletions?\b/
const HASH_LIKE = /\b[0-9a-f]{7,}\b/i
const BULLET_OR_TABLE = /^\s*[-*|#]|\|\s|\s\||^\s*\d+\.\s/
const CLI_LIKE = /\s--[a-z][\w-]*|\\$|\b[a-z]+_[a-z_]+\b/
const SECRET_LIKE = /\b(?:sk|pk|ghp|xox|ak)[-_][a-z0-9-]{6,}/i

export function codeLike(text: string): boolean {
  return (
    URL_LIKE.test(text) ||
    PATH_LIKE.test(text) ||
    FILE_EXT.test(text) ||
    CODE_FENCE.test(text) ||
    ERROR_LIKE.test(text) ||
    GIT_LIKE.test(text) ||
    DIFF_LIKE.test(text) ||
    HASH_LIKE.test(text) ||
    CLI_LIKE.test(text) ||
    SECRET_LIKE.test(text)
  )
}

export function isNoise(text: string): boolean {
  if (codeLike(text)) return true
  if (BULLET_OR_TABLE.test(text)) return true
  // a line that is mostly punctuation / brackets / numbers is not prose
  const letters = (text.match(/[a-z]/gi) ?? []).length
  if (text.length > 8 && letters / text.length < 0.35) return true
  return false
}

const HUMAN_VERBS = /\b(i|we|you|they|he|she)\s+(want|need|have|had|got|use|used|think|thought|found|find|made|make|deleted|fixed|broke|built|tried|asked|checked|ran|saw|see|like|hate|can'?t|never|did|do|should|would)\b/i
const FIRST_PERSON = /\b(i|me|my|we|our|us|i'm|i've|i'd|i'll)\b/i
const CONTRAST = /\b(no|not|never|nothing|nobody|exactly|only|but|instead|actually|already|still|yet|without|against|unlike|rather)\b/i

export function humanLike(text: string): boolean {
  return FIRST_PERSON.test(text) || HUMAN_VERBS.test(text) || /\?$/.test(text.trim())
}

export function hasContrast(text: string): boolean {
  return CONTRAST.test(text)
}
