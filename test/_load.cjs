// Loads src/*.ts for tests: transpiles on the fly and resolves relative imports between src modules.
const fs = require('fs'), path = require('path'), ts = require('typescript'), Module = require('module')
const cache = new Map()
function load(file) {
  const f = file.endsWith('.ts') ? file : file + '.ts'
  if (cache.has(f)) return cache.get(f)
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8')
  const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const m = new Module(f); m.paths = module.paths
  const req = (r) => (r.startsWith('./') ? load(r.slice(2)) : require(r))
  cache.set(f, m.exports)
  new Function('exports', 'require', 'module', js)(m.exports, req, m)
  return m.exports
}
module.exports = { load }
