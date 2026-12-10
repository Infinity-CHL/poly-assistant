import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const layers = ['shared', 'entities', 'features', 'widgets', 'pages', 'app']
const normalize = (value) => value.split(path.sep).join('/')
const root = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim()
const relative = (value) => normalize(path.relative(root, value))
const tracked = execFileSync('git', ['ls-files', '-z', '--', 'src', 'server'], {
  cwd: root,
  encoding: 'utf8',
  maxBuffer: 8 * 1024 * 1024,
}).split('\0').filter(Boolean).sort()
const files = tracked.filter((file) => /\.(?:[cm]?ts|tsx|[cm]?js|jsx)$/.test(file))
const known = new Set(files)
const config = ts.readConfigFile(path.join(root, 'tsconfig.json'), ts.sys.readFile)
if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'))
const parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
if (parsed.errors.length) throw new Error(parsed.errors.map((error) => ts.flattenDiagnosticMessageText(error.messageText, '\n')).join('\n'))
const graph = new Map(files.map((file) => [file, new Set()]))
const findings = []
const imports = []
const external = new Set()
const counts = Object.fromEntries(layers.map((layer) => [layer, 0]))
const sourceLayer = (file) => file.startsWith('src/') ? file.split('/')[1] : undefined
const slice = (file) => file.split('/')[2]
const isSliceLayer = (layer) => ['entities', 'features', 'widgets', 'pages'].includes(layer)
const report = (kind, from, to, line) => findings.push({ kind, from, to, line })
const cache = ts.createModuleResolutionCache(root, (name) => ts.sys.useCaseSensitiveFileNames ? name : name.toLowerCase(), parsed.options)

for (const from of files) {
  const layer = sourceLayer(from)
  if (layers.includes(layer)) counts[layer] += 1
  const absolute = path.join(root, from)
  const source = ts.createSourceFile(absolute, readFileSync(absolute, 'utf8'), ts.ScriptTarget.Latest, true)
  function record(node, specifier, typeOnly = false) {
    if (!specifier || !ts.isStringLiteralLike(specifier)) return
    const name = specifier.text
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1
    const internal = name.startsWith('.') || name.startsWith('@/')
    if (!internal) {
      external.add(name)
      return
    }
    const resolved = ts.resolveModuleName(name, absolute, parsed.options, ts.sys, cache).resolvedModule
    if (!resolved) {
      // CSS and assets are handled by Vite rather than TypeScript.
      if (!/\.(?:css|scss|svg|png|jpe?g|webp|json|woff2?)(?:\?.*)?$/.test(name)) report('unresolved-internal', from, name, line)
      return
    }
    const to = relative(resolved.resolvedFileName)
    if (!known.has(to)) {
      report('outside-inventory', from, to, line)
      return
    }
    imports.push({ from, to, line, typeOnly })
    graph.get(from).add(to)
    const targetLayer = sourceLayer(to)
    if (from.startsWith('server/') !== to.startsWith('server/')) report('cross-runtime', from, to, line)
    if (layers.includes(layer) && layers.includes(targetLayer)) {
      if (layers.indexOf(targetLayer) > layers.indexOf(layer)) report('upward-layer', from, to, line)
      if (layer === targetLayer && isSliceLayer(layer) && slice(from) !== slice(to)) report('same-layer-cross-slice', from, to, line)
      if (layer !== targetLayer && isSliceLayer(targetLayer) && slice(to) && to.split('/').length > 3 && !/\/index\.[^.]+$/.test(to)) report('deep-slice-import', from, to, line)
      if (layer !== targetLayer && !name.startsWith('@/')) report('relative-cross-layer', from, to, line)
    }
  }
  function visit(node) {
    if (ts.isImportDeclaration(node)) record(node, node.moduleSpecifier, Boolean(node.importClause?.isTypeOnly))
    else if (ts.isExportDeclaration(node)) record(node, node.moduleSpecifier, node.isTypeOnly)
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) record(node, node.argument.literal, true)
    else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) record(node, node.arguments[0])
    ts.forEachChild(node, visit)
  }
  visit(source)
}

// Tarjan SCC: report groups of mutually reachable files, not every possible cycle.
let next = 0
const index = new Map()
const low = new Map()
const stack = []
const active = new Set()
const cycles = []
function connect(file) {
  index.set(file, next)
  low.set(file, next++)
  stack.push(file)
  active.add(file)
  for (const to of graph.get(file)) {
    if (!index.has(to)) {
      connect(to)
      low.set(file, Math.min(low.get(file), low.get(to)))
    } else if (active.has(to)) low.set(file, Math.min(low.get(file), index.get(to)))
  }
  if (low.get(file) !== index.get(file)) return
  const component = []
  let member
  do {
    member = stack.pop()
    active.delete(member)
    component.push(member)
  } while (member !== file)
  if (component.length > 1 || graph.get(file).has(file)) cycles.push(component.sort())
}
for (const file of files) if (!index.has(file)) connect(file)
const result = {
  revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
  sourceFiles: files.length,
  layerCodeFiles: counts,
  serverCodeFiles: files.filter((file) => file.startsWith('server/')).length,
  sharedUiFiles: files.filter((file) => file.startsWith('src/shared/ui/')),
  internalImports: imports.length,
  externalSpecifiers: [...external].sort(),
  findingCounts: findings.reduce((totals, item) => ({ ...totals, [item.kind]: (totals[item.kind] ?? 0) + 1 }), {}),
  findings,
  cycles,
}
process.stdout.write(JSON.stringify(result, null, 2) + '\n')
