// Part of Beecomb Agents (Apache-2.0); see NOTICE.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as path from 'node:path'
import { ENGLISH } from './english'
import { plural, setLanguage, t, tLabel } from './i18n'

const ROOT = path.join(__dirname, '..', '..')

function sources(folder: string): Array<[string, string]> {
  return fs.readdirSync(path.join(ROOT, folder), { recursive: true, encoding: 'utf8' })
    .filter(f => /\.tsx?$/.test(f) && !/\.test\.ts$|scenario|english\.ts$/.test(f))
    .map(f => [f, fs.readFileSync(path.join(ROOT, folder, f), 'utf8')])
}
const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, '')
const web = ['web/lib', 'web/components', 'web/hooks'].flatMap(sources)

test('every text asked for has its English', () => {
  const missing: string[] = []
  const check = (file: string, text: string) => { if (!Object.hasOwn(ENGLISH, text)) missing.push(`${file}: ${text}`) }
  for (const [file, source] of web) {
    let text = source
    if (file === 'activity.ts') text = text.replace(/\.replace\(\/_\/g, ' '\)|\.split\('__'\)/g, '')
    for (const [, args] of text.matchAll(/\b(?:t|plural)\(((?:[^()]|\([^()]*\))*)\)/g)) {
      for (const [, literal] of args.replace(/===? '[^']*'/g, '').matchAll(/'([^']+)'/g)) check(file, literal)
    }
    if (file.endsWith('legend-panel.tsx')) {
      for (const [, name] of text.matchAll(/(?:name|title)="([^"]+)"/g)) check(file, name)
      for (const [, child] of text.matchAll(/<Row [^\n]*?>([^<>{}\n]+)<\/Row>/g)) check(file, child)
      for (const [, , description] of text.matchAll(/\['([^']+)', '([^']+)'\]/g)) check(file, description)
    }
  }
  const relaunch = fs.readFileSync(path.join(ROOT, 'extension/src/relaunch.ts'), 'utf8')
  for (const [, message] of relaunch.matchAll(/'([A-ZÁÉÍÓÚ][^'\n]+\.)'/g)) if (!/ the user/.test(message)) check('relaunch.ts', message)
  assert.deepEqual([...new Set(missing)], [])
})

test('no Spanish text is left without translation', () => {
  const loose = web.flatMap(([file, text]) => [...code(text).matchAll(/'([^'\n]*[áéíóúñ¿¡«][^'\n]*)'|>([^<>{}\n]*[áéíóúñ¿¡«][^<>{}\n]*)</gi)]
    .map(m => m[1] ?? m[2]).filter(found => !Object.hasOwn(ENGLISH, found)).map(found => `${file}: ${found}`))
  assert.deepEqual(loose.filter(l => !/Español/.test(l)), [])
})

test('both languages ask for the same values', () => {
  const values = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join()
  for (const [spanish, english] of Object.entries(ENGLISH)) assert.equal(values(english), values(spanish), spanish)
})

test('changes language and leaves what is not ours as it is', () => {
  assert.equal(t('Listo en {time}', { time: '0:42' }), 'Listo en 0:42')
  setLanguage('en')
  try {
    assert.equal(t('Listo en {time}', { time: '0:42' }), 'Done in 0:42')
    assert.equal(plural(1, 'agente', 'agentes'), '1 agent')
    assert.equal(tLabel('Bash: falló'), 'Bash: failed')
    assert.equal(tLabel('Read: src/a.ts'), 'Read: src/a.ts')
    assert.equal(t('constructor'), 'constructor')
  } finally {
    setLanguage('es')
  }
})
