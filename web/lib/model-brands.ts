// Part of Beecomb Agents (Apache-2.0); see NOTICE.
/** Which maker's logo and name go with each model. */

import type { ModelBrand } from './model-logos'

const word = (names: string) => new RegExp(`(?:^|[^a-z0-9])(?:${names})`)

/** First match wins. Fine-tunes go before the family they are built on. */
const BRAND_PATTERNS: ReadonlyArray<{ pattern: RegExp; brand: ModelBrand }> = [
  { pattern: /claude|anthropic/, brand: 'claude' },
  { pattern: /gpt-|gptoss|codex|openai/, brand: 'openai' },
  { pattern: word('muse'), brand: 'muse' },
  { pattern: word('deepseek'), brand: 'deepseek' },
  { pattern: word('r1-1776|sonar'), brand: 'perplexity' },
  { pattern: word('(?:open|nous-)?hermes|nous'), brand: 'nousresearch' },
  { pattern: word('cogito'), brand: 'cogito' },
  { pattern: word('nemotron'), brand: 'nvidia' },
  { pattern: word('(?:open)?arcee|trinity|afm-'), brand: 'arcee' },
  { pattern: word('skywork'), brand: 'skywork' },
  { pattern: word('wizard|phi(?:-?[0-9]|[^a-z]|$)|phimoe|orca'), brand: 'microsoft' },
  { pattern: word('qwen|qwq|qvq'), brand: 'qwen' },
  { pattern: word('(?:code|pali|shield|function|embedding|t5)?gemma'), brand: 'gemma' },
  { pattern: word('mistral|ministral|mixtral|devstral|codestral|magistral|mathstral|pixtral|voxtral'), brand: 'mistral' },
  { pattern: word('granite'), brand: 'ibm' },
  { pattern: word('command-?(?:r|a)|cohere|aya'), brand: 'cohere' },
  { pattern: word('(?:chat)?glm|codegeex'), brand: 'zhipu' },
  { pattern: word('kimi|moonshot|moonlight'), brand: 'kimi' },
  { pattern: word('minimax'), brand: 'minimax' },
  { pattern: word('olmo|tulu|molmo'), brand: 'ai2' },
  { pattern: word('falcon'), brand: 'tii' },
  { pattern: word('yi(?:[^a-z]|$)'), brand: 'yi' },
  { pattern: word('internlm|internvl'), brand: 'internlm' },
  { pattern: word('smollm|smolvlm|zephyr|starcoder'), brand: 'huggingface' },
  { pattern: word('stable-?(?:lm|code|beluga)'), brand: 'stability' },
  { pattern: word('solar'), brand: 'upstage' },
  { pattern: word('lfm'), brand: 'liquid' },
  { pattern: word('baichuan'), brand: 'baichuan' },
  { pattern: word('step-?[0-9]|stepfun'), brand: 'stepfun' },
  { pattern: word('longcat'), brand: 'longcat' },
  { pattern: word('hunyuan|hy-mt'), brand: 'hunyuan' },
  { pattern: word('mimo'), brand: 'mimo' },
  { pattern: word('seed-?(?:oss|coder)|bytedance'), brand: 'bytedance' },
  { pattern: word('grok'), brand: 'grok' },
  { pattern: word('rnj'), brand: 'essentialai' },
  { pattern: word('dbrx'), brand: 'dbrx' },
  { pattern: word('exaone'), brand: 'lg' },
  { pattern: word('(?:snowflake-)?arctic'), brand: 'snowflake' },
  { pattern: word('ling-|ring-|bailing'), brand: 'ling' },
  { pattern: word('ernie'), brand: 'wenxin' },
  { pattern: word('rwkv'), brand: 'rwkv' },
  { pattern: word('reka'), brand: 'reka' },
  { pattern: word('(?:code|tiny)?-?llama'), brand: 'meta' },
]

/** Local model apps, shown when the maker is unknown. */
const PROVIDER = /^(ollama|lmstudio|llama\.cpp|llamacpp|mlx)\//

/**
 * Brand of a model: by its name, or else by the family its server reports,
 * which tells what a model with a name of your own is. Undefined when neither
 * is known.
 */
export function modelBrand(model: string | undefined, family?: string): ModelBrand | undefined {
  if (!model) return undefined
  const id = model.toLowerCase()
  const provider = PROVIDER.exec(id)?.[1]
  for (const text of [provider ? id.slice(provider.length + 1) : id, family?.toLowerCase()]) {
    const match = text && BRAND_PATTERNS.find(({ pattern }) => pattern.test(text))
    if (match) return match.brand
  }
  if (provider === 'lmstudio') return 'lmstudio'
  return provider ? 'ollama' : undefined
}

/** Whether the model runs on this machine. Claude Code reports Ollama models by
 *  their bare name ("qwen3.6:35b", "muse-dev"), OpenCode with the provider in front. */
export function isLocalModel(model: string | undefined): boolean {
  if (!model) return false
  const id = model.toLowerCase()
  return PROVIDER.test(id) || (!/[/<]/.test(id) && !/claude|anthropic|gpt-(?!oss)|codex|^o\d/.test(id))
}

const BRAND_LABELS: Partial<Record<ModelBrand, string>> = {
  ollama: 'MODELO LOCAL', lmstudio: 'MODELO LOCAL', nousresearch: 'HERMES', huggingface: 'HUGGING FACE', wenxin: 'ERNIE',
}

/** Who speaks in an agent's messages. */
export function speakerLabel(agent: { model?: string; modelFamily?: string; runtime?: string } | undefined): string {
  if (agent?.runtime === 'codex') return 'CODEX'
  const brand = modelBrand(agent?.model, agent?.modelFamily) ?? (agent?.model ? 'ollama' : 'claude')
  return BRAND_LABELS[brand] ?? brand.toUpperCase()
}
