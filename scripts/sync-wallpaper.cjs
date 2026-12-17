// Inlines the shared TypeScript modules (src/fx.ts, core.ts, scenes.ts, card.ts) into the wallpaper's index.html,
// transpiled to ES2018 for Wallpaper Engine's older Chromium. Each module is wrapped in its own function scope so helper
// names can't clash, and exposes its `export`s as FXM / COREM / SCENESM / CARDM. Runs automatically as part of `npm run build`.
const fs = require('fs'), path = require('path'), ts = require('typescript')
const root = path.join(__dirname, '..')
const MODULES = [['FX', 'fx.ts', 'FXM'], ['CORE', 'core.ts', 'COREM'], ['SCENES', 'scenes.ts', 'SCENESM'], ['CARD', 'card.ts', 'CARDM']]

function wrap(file, varName) {
  const src = fs.readFileSync(path.join(root, 'src', file), 'utf8')
  const out = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2018, module: ts.ModuleKind.ESNext } }).outputText
  const names = [...out.matchAll(/^export (?:async )?(?:function|const|let|var|class) ([A-Za-z_$][\w$]*)/gm)].map((m) => m[1])
  if (/^import /m.test(out)) throw new Error(file + ' must not import anything (it is inlined into the wallpaper)')
  return 'const ' + varName + ' = (function () {\n' + out.replace(/^export /gm, '').trim() + '\nreturn { ' + names.join(', ') + ' }\n})()'
}

const file = path.join(root, 'wallpaper', 'PiggyLyrics', 'index.html')
function build() {
  let html = fs.readFileSync(file, 'utf8')
  for (const [mark, f, v] of MODULES) {
    const re = new RegExp('/\\*' + mark + ':BEGIN\\*/[\\s\\S]*?/\\*' + mark + ':END\\*/')
    if (!re.test(html)) throw new Error(mark + ' markers not found in wallpaper index.html')
    const code = wrap(f, v)
    html = html.replace(re, () => '/*' + mark + ':BEGIN*/\n' + code + '\n/*' + mark + ':END*/')
  }
  return html
}
module.exports = { build, file }
if (require.main === module) {
  const html = build()
  if (process.argv.includes('--check')) { if (html !== fs.readFileSync(file, 'utf8')) { console.error('wallpaper index.html is out of date: run npm run sync'); process.exit(1) } console.log('wallpaper is up to date') }
  else { fs.writeFileSync(file, html); console.log('wallpaper modules synced: ' + MODULES.map((m) => m[1]).join(', ')) }
}
