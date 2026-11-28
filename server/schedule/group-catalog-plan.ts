import { createHash } from 'node:crypto'
import { UniversityCatalog } from './university-source.ts'

const { date, groups } = await new UniversityCatalog().read()
const codes = groups.map(({ code }) => code).sort()
if (!codes.length || codes.some((code) => /^(DEMO|FIXTURE)-/i.test(code))) {
  throw new Error('Недопустимый код группы')
}
const hash = createHash('sha256').update(codes.join('\n')).digest('hex')
const values = codes.map((code) => "('" + code + "')").join(',\n')
const sql = `insert into public.academic_groups (code) values
${values}
on conflict (code) do nothing;`
if (process.argv[2] === '--sql') process.stdout.write(sql + '\n')
else if (process.argv.length === 2)
  console.log(JSON.stringify({ date, groups: codes.length, sha256: hash }))
else throw new Error('Допустимый аргумент: --sql')
