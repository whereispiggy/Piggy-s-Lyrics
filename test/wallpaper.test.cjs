// The Wallpaper Engine page is generated from src/*.ts: make sure it is up to date, parses, and only uses syntax old CEF can run.
const test = require('node:test'), assert = require('node:assert/strict')
const fs = require('fs'), vm = require('vm'), ts = require('typescript')
const { build, file } = require('../scripts/sync-wallpaper.cjs')
const html = fs.readFileSync(file, 'utf8')
const script = /<script>([\s\S]*)<\/script>/.exec(html)[1]

test('wallpaper index.html is in sync with src/ (run `npm run sync` if this fails)', () => assert.equal(build(), html))
test('all four shared modules are inlined', () => { for (const m of ['FXM', 'COREM', 'SCENESM', 'CARDM']) assert.match(script, new RegExp('const ' + m + ' = \\(function')) })
test('the page script is valid JavaScript', () => { new vm.Script(script) })
test('no post-ES2018 syntax (Wallpaper Engine ships an older Chromium)', () => {
  const sf = ts.createSourceFile('wp.js', script, ts.ScriptTarget.ES2018, true, ts.ScriptKind.JS), bad = []
  ;(function walk(n) {
    if (n.kind === ts.SyntaxKind.QuestionDotToken || n.kind === ts.SyntaxKind.QuestionQuestionToken || n.kind === ts.SyntaxKind.QuestionQuestionEqualsToken || n.kind === ts.SyntaxKind.BigIntLiteral) bad.push(ts.SyntaxKind[n.kind])
    if (n.kind === ts.SyntaxKind.ClassDeclaration && n.members.some((m) => m.kind === ts.SyntaxKind.PropertyDeclaration)) bad.push('class fields')
    ts.forEachChild(n, walk)
  })(sf)
  assert.deepEqual(bad, [])
})
test('exports every module needs are present', () => {
  const win = {}, ctx = { window: win, document: { getElementById: () => null }, console }
  const src = (m) => new RegExp('const ' + m + ' = \\(function \\(\\) \\{[\\s\\S]*?return \\{([^}]*)\\}\\n\\}\\)\\(\\)').exec(script)[1]
  assert.match(src('FXM'), /playLine/); assert.match(src('FXM'), /createBeat/)
  assert.match(src('COREM'), /introVisible/); assert.match(src('COREM'), /demoState/)
  assert.match(src('SCENESM'), /createScene/); assert.match(src('SCENESM'), /createDemo/)
  assert.match(src('CARDM'), /createCard/)
})
