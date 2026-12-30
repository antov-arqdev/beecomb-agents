// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isLocalModel, modelBrand, speakerLabel } from './model-brands'
import { agentModelLines, agentTitle } from './utils'

test('each model gets its own brand', () => {
  assert.equal(modelBrand('claude-sonnet-5-6'), 'claude')
  assert.equal(modelBrand('ollama/qwen3.6:35b-a3b-coding-nvfp4'), 'qwen')
  assert.equal(modelBrand('gpt-5.3-codex'), 'openai')
  assert.equal(modelBrand('ollama/algo-nuevo:7b'), 'ollama')
  assert.equal(modelBrand('lmstudio/algo-nuevo'), 'lmstudio')
  for (const [name, brand] of Object.entries({
    'muse-dev:latest': 'muse', 'muse-glimmer-1.5:latest': 'muse', 'llama3.3:70b': 'meta', 'codellama:7b': 'meta', 'phi4-mini': 'microsoft',
    'gpt-oss:20b': 'openai', 'deepseek-r1:8b': 'deepseek', 'granite4:3b': 'ibm', 'glm-4.7-flash': 'zhipu', 'yi:34b': 'yi',
    'command-r7b': 'cohere', 'nemotron-3-nano': 'nvidia', 'kimi-k2': 'kimi', 'hermes3:8b': 'nousresearch', 'hf.co/bartowski/Qwen3-8B-GGUF:Q4': 'qwen',
  })) assert.equal(modelBrand(`ollama/${name}`), brand, name)
  assert.equal(modelBrand(undefined), undefined)
})

test('node text shows name, model and effort', () => {
  assert.deepEqual(agentModelLines({ model: 'claude-sonnet-5-6', effort: 'medium' }), ['Sonnet 5.6', 'Esfuerzo: medio'])
  assert.deepEqual(agentModelLines({ model: 'ollama/qwen3.6:35b' }), ['qwen3.6:35b'])
  assert.equal(speakerLabel({ model: 'ollama/qwen3.6:35b' }), 'QWEN')
  assert.equal(agentTitle({ name: 'Revisar diff', label: 'dt-revisor' }), 'dt-revisor')
})

test('a local model with a name of its own gets the logo of its family', () => {
  assert.equal(modelBrand('ollama/mi-programador:latest', 'qwen35moe'), 'qwen')
  assert.equal(modelBrand('ollama/mi-programador:latest', 'muse_glimmer'), 'muse')
  assert.equal(modelBrand('ollama/mi-programador:latest', 'llama'), 'meta')
  assert.equal(modelBrand('ollama/mi-programador:latest', 'familia-nueva'), 'ollama')
})

test('local models are told apart from the paid ones', () => {
  for (const id of ['ollama/qwen3.6:35b', 'qwen3.6:35b', 'muse-dev', 'gpt-oss:20b']) assert.equal(isLocalModel(id), true, id)
  for (const id of ['claude-opus-5-6', 'gpt-5.3-codex', 'anthropic/claude-opus-5-6', '<synthetic>', undefined]) assert.equal(isLocalModel(id), false, id)
})
