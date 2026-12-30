#!/usr/bin/env node
// Modified from Agent Flow 0.9.7 (Apache-2.0); see NOTICE.
/**
 * Builds the standalone web app package:
 *   1. Builds the webview UI via Vite (into app/dist/webview/)
 *   2. Bundles the app entry via esbuild (into app/dist/app.js)
 *   3. Copies the README and the licenses into the package
 */
'use strict'

const { execSync } = require('child_process')
const esbuild = require('esbuild')
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const APP_DIR = __dirname
const APP_PKG = require(path.join(APP_DIR, 'package.json'))

console.log('Building Beecomb Agents app...\n')

// 1. Build the webview UI
console.log('[1/3] Building webview...')
execSync('node_modules/.bin/vite build --config vite.config.app.ts', {
  cwd: path.join(ROOT, 'web'),
  stdio: 'inherit',
})

// 2. Bundle the app
console.log('\n[2/3] Bundling app...')
esbuild.buildSync({
  entryPoints: [path.join(APP_DIR, 'src', 'app.ts')],
  bundle: true,
  platform: 'node',
  target: 'node18',
  outfile: path.join(APP_DIR, 'dist', 'app.js'),
  alias: {
    'vscode': path.join(ROOT, 'scripts', 'vscode-shim.js'),
  },
  define: {
    BEECOMB_APP_VERSION: JSON.stringify(APP_PKG.version),
  },
  banner: {
    js: '#!/usr/bin/env node',
  },
  sourcemap: false,
  logLevel: 'warning',
})

fs.copyFileSync(path.join(APP_DIR, 'media', 'icon.svg'), path.join(APP_DIR, 'dist', 'webview', 'icon.svg'))

// 3. README for the npm package page
console.log('\n[3/3] Copying README and licenses...')
for (const file of ['README.md', 'LICENSE', 'NOTICE', 'THIRD_PARTY_NOTICES.md']) {
  fs.copyFileSync(path.join(ROOT, file), path.join(APP_DIR, file))
}

console.log('\nDone! Package ready in app/dist/')
