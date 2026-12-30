// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/**
 * What must not be repeated without asking the user: a command that was cut
 * short may have already pushed, deployed, migrated, sent or deleted something.
 * When in doubt it counts as delicate: the only cost is a question.
 */
const DELICATE = [
  /\bgit\s(?:[^|;&\n]*\s)?(?:push|clean|rebase|merge|filter-branch)\b/i,
  /\bgit\s[^|;&\n]*(?:reset\s+--hard|branch\s+-d|checkout\s+--|stash\s+(?:drop|clear))/i,
  /(?<![\w-])(?:rm|rmdir|unlink|shred|trash|truncate|dd|mkfs)(?![\w-])/,
  /\s-delete\b/,
  /deploy|publish|release|migrat|rollback|\bseed\b|\bprisma\s+db\b|\bdb\s+(?:push|reset)\b/i,
  /\b(?:drop|delete\s+from|truncate|update\s+\S+\s+set|insert\s+into|alter)\b/i,
  /\b(?:psql|mysql|sqlite3|mongosh?|redis-cli|pg_restore|pg_dump)\b/,
  /\b(?:kubectl|helm|terraform|tofu|pulumi|ansible\S*|vercel|netlify|flyctl|fly|heroku|wrangler|firebase|aws|gcloud|az)\s/,
  /\bdocker\s[^|;&\n]*(?:push|(?<![\w-])rm|rmi|prune|down)\b/,
  /\b(?:ssh|scp|rsync|sftp|sendmail|mail)\s/,
  /\bgh\s+(?:api|\w+\s+(?:create|merge|close|delete|edit|comment|run|rerun))\b/,
  /\b(?:curl|wget|https?)\s[^|;&\n]*(?:-X\s*['"]?(?:post|put|patch|delete)|--request|--data|\s-d\s|\s-F\s|--form|--post|--upload|\s-T\s)/i,
]

/** A run of a local model: what it says is a request, not a command. */
export const LOCAL_RUN = /\bopencode\s+(?:[^|;&\n]*\s)?run\b/

export function isDelicateCommand(command: string): boolean {
  const text = LOCAL_RUN.test(command) ? command.replace(/"(?:\\.|[^"\\])*"|'[^']*'/gs, '""') : command
  return DELICATE.some(pattern => pattern.test(text))
}

const LOOKS_ONLY = /(?:^|_|-)(?:get|list|read|search|query|find|fetch|describe|status|view|show|screenshot|snapshot|guide|docs?)(?:_|-|$)/i

/** Tools of connected services may write outside this computer. */
export function isDelicateTool(tool: string): boolean {
  return tool.startsWith('mcp__') && !LOOKS_ONLY.test(tool.split('__').slice(2).join('__'))
}
