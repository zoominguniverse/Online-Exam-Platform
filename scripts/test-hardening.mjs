import assert from 'node:assert/strict'
import { randomBytes, randomUUID, createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Api } from './lib/http.mjs'

if (process.versions.node !== '22.22.2') throw new Error('Use Node 22.22.2')
const arg = (key, fallback) => process.argv.find(v => v.startsWith(`--${key}=`))?.slice(key.length + 3) ?? fallback
const image = arg('image', 'exam-hardening:local')
const baseline = process.argv.includes('--baseline')
const previous = arg('previous-image', '')
const cases = arg('case', 'grades,proxy,scores,migration').split(',')
if (cases.some(v => !['grades', 'proxy', 'scores', 'migration'].includes(v))) throw new Error('Unknown case')
const root = resolve(import.meta.dirname, '..')
const output = resolve(root, arg('output', 'reports/security/hardening.json'))
const prefix = `exam-hardening-${randomBytes(5).toString('hex')}`
const containers = [], networks = []
const password = randomBytes(24).toString('hex')
const grade = '62f9b743-a13e-4267-8810-3f41c8120110'
const report = { startedAt: new Date().toISOString(), image, previous, node: process.version, cases: [] }
const redact = s => s.replaceAll(password, '[REDACTED]')
function docker(args, allowFailure = false) {
  const r = spawnSync('docker', args, { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 240000 })
  if (!allowFailure && (r.error || r.status !== 0)) throw new Error(redact(`docker ${args[0]} failed: ${r.error?.message ?? r.stderr.slice(-1500)}`))
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' }
}
const delay = ms => new Promise(r => setTimeout(r, ms))
function start(name, args) { containers.push(name); docker(['run', '-d', '--name', name, ...args]); return name }
function remove(name) { docker(['rm', '-fv', name], true) }
function sql(db, query) { return docker(['exec', db, 'psql', '-U', 'exam_migrator', '-d', 'exam', '-At', '-v', 'ON_ERROR_STOP=1', '-c', query]).stdout.trim() }
async function database(label) {
  const network = `${prefix}-${label}`; networks.push(network); docker(['network', 'create', network])
  const db = start(`${network}-db`, ['--network', network, '--network-alias', 'db', '-e', 'POSTGRES_DB=exam', '-e', 'POSTGRES_USER=exam_migrator', '-e', `POSTGRES_PASSWORD=${password}`, '-e', `DATABASE_APP_PASSWORD=${password}`, '-v', `${root}/deploy/postgres/init-app-role.sql:/docker-entrypoint-initdb.d/10-app.sql:ro`, 'postgres:17.11'])
  for (let i = 0; i < 60; i++) { if (docker(['exec', db, 'pg_isready', '-U', 'exam_migrator', '-d', 'exam'], true).status === 0) return { network, db }; await delay(500) }
  throw new Error('Database readiness timeout')
}
const env = user => ['-e', 'DATABASE_URL=jdbc:postgresql://db:5432/exam', '-e', `DATABASE_USER=${user}`, '-e', `DATABASE_PASSWORD=${password}`]
function migrate(ctx, { target = image, json = JSON.stringify([{ id: grade, name: '交付年级' }]), required = true, seed = false } = {}) {
  return docker(['run', '--rm', '--network', ctx.network, ...env('exam_migrator'), '-e', 'BOOTSTRAP_ADMIN_USERNAME=MainAdmin', '-e', `BOOTSTRAP_ADMIN_PASSWORD=${password}`, '-e', `EXAM_INITIAL_GRADES_JSON=${json}`, '-e', `EXAM_REQUIRE_GRADES=${required}`, '-e', `EXAM_SEED_DEV_GRADE=${seed}`, target, '--migrate'], true)
}
async function api(ctx, target = image, extra = []) {
  const name = `${ctx.network}-api`; remove(name)
  start(name, ['--network', ctx.network, '--network-alias', 'api', ...env('exam_app'), '-e', 'EXAM_DEADLINES_ENABLED=false', '-p', '127.0.0.1::8080', ...extra, target])
  const binding = docker(['port', name, '8080/tcp']).stdout.trim()
  const origin = `http://${binding}`
  for (let i = 0; i < 100; i++) { try { const res = await fetch(origin + '/actuator/health/readiness'); if (res.ok) return { name, origin } } catch {} await delay(500) }
  throw new Error('API readiness timeout')
}
async function grades() {
  const ctx = await database('grades')
  assert.equal(migrate(ctx).status, 0, 'configured migration must succeed')
  const app = await api(ctx); const client = new Api(app.origin)
  assert.deepEqual((await client.get('/catalog/grades')).map(g => g.id), [grade], 'fresh production must expose configured grade')
  await client.write('POST', '/auth/register', { username: 'FreshStudent', password, gradeId: grade })
  const user = sql(ctx.db, "SELECT id FROM users WHERE username_normalized='freshstudent'")
  assert.equal(migrate(ctx).status, 0)
  assert.equal(sql(ctx.db, 'SELECT count(*) FROM grades'), '1')
  assert.equal(sql(ctx.db, "SELECT id FROM users WHERE username_normalized='freshstudent'"), user)
  assert.equal(migrate(ctx, { json: '' }).status, 0, 'existing enabled grades allow empty config')
  const second = randomUUID()
  for (const invalid of [
    [{ id: second, name: 'valid' }, { id: 'bad', name: 'invalid' }],
    [{ id: second, name: '' }], [{ id: second, name: 'a'.repeat(101) }], [{ id: second, name: 'a\nb' }],
    [{ id: second, name: 'valid' }, { id: second, name: 'duplicate' }],
    [{ id: second, name: '交付年级' }], [{ id: grade, name: 'changed' }],
  ]) {
    assert.notEqual(migrate(ctx, { json: JSON.stringify(invalid) }).status, 0, 'invalid config must fail')
    assert.equal(sql(ctx.db, 'SELECT count(*) FROM grades'), '1', 'no partial insert')
    assert.equal(sql(ctx.db, 'SELECT count(*) FROM users'), '2', 'accounts preserved')
  }
  sql(ctx.db, 'UPDATE grades SET enabled=false')
  assert.equal(migrate(ctx, { required: false }).status, 0)
  assert.equal(sql(ctx.db, 'SELECT enabled FROM grades'), 'f', 'repeat does not enable disabled grade')
  const empty = await database('empty')
  assert.notEqual(migrate(empty, { json: '' }).status, 0, 'fresh production without grades must fail')
  assert.equal(sql(empty.db, 'SELECT count(*) FROM users'), '0', 'admin creation must roll back')
  assert.equal(migrate(empty, { json: JSON.stringify([{ id: second, name: 'a'.repeat(100) }]) }).status, 0)
  report.cases.at(-1).observations={configuredGradeCount:1,studentIdPreserved:true,invalidConfigurationsRejected:7,disabledGradePreserved:true,emptyConfigurationRejected:true,maxNameLengthAccepted:100}
}
async function proxy() {
  const ctx = await database('proxy'); assert.equal(migrate(ctx, { seed: true }).status, 0)
  // Start the edge first to configure exactly its IP as the trusted proxy.
  const edge = start(`${ctx.network}-edge`, ['--network', ctx.network, '--network-alias', 'edge', '-e', 'EXAM_UPSTREAM=api:8080', '-v', `${root}/deploy/nginx/default.conf.template:/etc/nginx/templates/default.conf.template:ro`, 'nginx:alpine'])
  const edgeIp = docker(['inspect', '-f', '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}', edge]).stdout.trim()
  const app = await api(ctx, image, baseline ? [] : ['-e', 'SERVER_FORWARD_HEADERS_STRATEGY=NATIVE', '-e', `EXAM_TRUSTED_PROXY_REGEX=${edgeIp.replaceAll('.', '\\.')}`])
  const a = start(`${ctx.network}-a`, ['--network', ctx.network, '-v', `${root}/scripts/lib:/work:ro`, '-e', `PROBE_PASSWORD=${password}`, 'node:22.22.2-bookworm-slim', 'sleep', 'infinity'])
  const b = start(`${ctx.network}-b`, ['--network', ctx.network, '-v', `${root}/scripts/lib:/work:ro`, '-e', `PROBE_PASSWORD=${password}`, 'node:22.22.2-bookworm-slim', 'sleep', 'infinity'])
  const other = new Api(app.origin); await other.write('POST', '/auth/register', { username: 'ProxyStudent', password, gradeId: grade })
  function probe(client, origin, username, count = 1, forged = '') { return JSON.parse(docker(['exec', client, 'node', '/work/login-probe.mjs', origin, username, String(count), forged]).stdout) }
  assert.deepEqual(probe(a, 'http://edge', 'MissingUser', 5), [401,401,401,401,401])
  assert.deepEqual(probe(a, 'http://edge', 'MainAdmin', 1, '198.51.100.9'), [429], 'forged edge header cannot reset IP limit')
  assert.deepEqual(probe(b, 'http://edge', 'ProxyStudent'), [200], 'independent client must not share edge IP limit')
  assert.deepEqual(probe(b, 'http://edge', 'MissingUser'), [429], 'account limit must survive source change')
  sql(ctx.db, 'DELETE FROM login_limits')
  assert.deepEqual(probe(a, 'http://api:8080', 'DirectMissing', 5, '198.51.100.10'), [401,401,401,401,401])
  assert.deepEqual(probe(a, 'http://api:8080', 'MainAdmin', 1, '198.51.100.11'), [429], 'untrusted direct caller cannot spoof IP')
  sql(ctx.db, "UPDATE login_limits SET window_start=CURRENT_TIMESTAMP-interval '6 minutes'")
  assert.deepEqual(probe(a, 'http://api:8080', 'MainAdmin'), [200], 'five-minute window expires')
  report.cases.at(-1).observations={edgeIp,firstClientBlocked:429,secondClientLogin:200,crossClientAccountLimit:429,forgedEdgeAndDirectHeadersBlocked:true,expiredWindowLogin:200}
}
async function fixture(origin, count, mixed = false, suffix = 'A', score = '999999.99') {
  const admin = new Api(origin); await admin.login('MainAdmin', password)
  const student = new Api(origin); await student.write('POST', '/auth/register', { username: 'ScoreStudent' + suffix, password, gradeId: grade }); await student.login('ScoreStudent' + suffix, password)
  const subject = await admin.write('POST', '/admin/subjects', { gradeId: grade, name: '分数测试' + suffix })
  const questions = [], answers = [], scores = []
  for (let i = 0; i < count; i++) {
    const subjective = mixed && i >= 1
    const q = await admin.write('POST', '/admin/questions', { subjectId: subject.id, type: subjective ? 'SHORT' : 'SINGLE', score, difficulty: 3, stemHtml: '题目' + i, options: subjective ? [] : [{ id: 'A', text: '甲' }, { id: 'B', text: '乙' }], answer: subjective ? { text: '参考' } : { optionIds: ['A'] } })
    questions.push(q.id)
    if (!(mixed && i === count - 1)) answers.push({ questionId: q.id, answer: subjective ? { text: '作答' } : { optionId: 'A' } })
    if (subjective) scores.push({ questionId: q.id, score: i === count - 1 ? '0.00' : score })
  }
  const paper = await admin.write('POST', '/admin/papers', { subjectId: subject.id, type: 'FIXED', draft: { name: '边界卷', durationMinutes: 60, groups: [{ name: '题组', questionIds: questions }] } })
  const id = paper.paper.id; await admin.write('POST', `/admin/papers/${id}/publish`, { expectedVersion: 1 })
  const attempt = await student.write('POST', `/me/papers/${id}/attempts`, null, randomUUID())
  return { admin, student, attempt: attempt.id, answers, scores }
}
async function finish(f, mixed, expected) {
  const body = { expectedVersion: 1, answerItems: f.answers }, path = `/me/attempts/${f.attempt}`
  const result = await f.student.write('POST', path + '/submit', body, 'submit')
  assert.equal(result.status, mixed ? 'WAIT_SELF_GRADE' : 'COMPLETED')
  if (mixed) {
    for (const scores of [[...f.scores.slice(1)], [{ questionId: f.answers[0].questionId, score: '0.00' }, ...f.scores], f.scores.map((s,i)=> i ? s : {...s,score:'1000000.00'}), f.scores.map((s,i)=> i ? s : {...s,score:'-1.00'})]) {
      await assert.rejects(f.student.write('POST', path + '/self-grade', { expectedVersion: 2, scores }, randomUUID()), /HTTP 400/)
      assert.equal((await f.student.get(path + '/review')).attempt.status, 'WAIT_SELF_GRADE')
    }
    const payload = { expectedVersion: 2, scores: f.scores }
    await f.student.write('POST', path + '/self-grade', payload, 'grade')
    await f.student.write('POST', path + '/self-grade', payload, 'grade')
  }
  await f.student.write('POST', path + '/submit', body, 'submit')
  assert.equal((await f.student.get(path)).finalScore, expected)
  assert.equal((await f.student.get(path + '/review')).attempt.finalScore, expected)
  assert.equal((await f.admin.get('/admin/attempts/' + f.attempt)).attempt.finalScore, expected)
  assert.equal((await f.student.get('/me/attempts')).items.find(v => v.id === f.attempt).finalScore, expected)
  assert.equal((await f.admin.get('/admin/attempts')).items.find(v => v.id === f.attempt).finalScore, expected)
}
async function scores() {
  const ctx = await database('scores'); assert.equal(migrate(ctx, { seed: true }).status, 0)
  const app = await api(ctx)
  await finish(await fixture(app.origin, 22), false, '21999999.78')
  await finish(await fixture(app.origin, 24, true, 'B'), true, '22999999.77')
  await finish(await fixture(app.origin, 200, false, 'C'), false, '199999998.00')
  assert.equal(sql(ctx.db, "SELECT count(*) FROM attempts WHERE status='COMPLETED'"), '3')
  assert.equal(sql(ctx.db, 'SELECT count(*) FROM gradings'), '1')
  report.cases.at(-1).observations={objective22:'21999999.78',mixed24WithEmptyLastAnswer:'22999999.77',objective200:'199999998.00',completedAttempts:3,gradings:1,illegalScoreCases:4,studentAndAdminReads:true,idempotentSubmitAndSelfGrade:true}
}
async function migration() {
  if (!previous) throw new Error('--previous-image=<V13 image> required for migration verification')
  const ctx = await database('migration'); assert.equal(migrate(ctx, { target: previous, seed: true }).status, 0)
  const old = await api(ctx, previous)
  await finish(await fixture(old.origin, 1, false, 'Old', '1.00'), false, '1.00')
  const pending = await fixture(old.origin, 22, false, 'Pending')
  remove(old.name)
  const checksums = sql(ctx.db, 'SELECT version,checksum FROM flyway_schema_history ORDER BY installed_rank')
  assert.equal(migrate(ctx, { json: '' }).status, 0)
  assert.equal(sql(ctx.db, "SELECT version,checksum FROM flyway_schema_history WHERE version<>'14' ORDER BY installed_rank"), checksums)
  const current = await api(ctx)
  pending.student = new Api(current.origin); await pending.student.login('ScoreStudentPending', password)
  pending.admin = new Api(current.origin); await pending.admin.login('MainAdmin', password)
  await finish(pending, false, '21999999.78')
  assert.equal(sql(ctx.db, "SELECT final_score_minor FROM attempts WHERE final_score_minor=100"), '100')
  assert.equal(sql(ctx.db, "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND data_type='bigint' AND ((table_name='attempts' AND column_name IN ('automatic_score_minor','final_score_minor')) OR (table_name='gradings' AND column_name='final_score_minor'))"), '3')
  report.cases.at(-1).observations={priorMigrationChecksums:checksums,priorScorePreserved:'1.00',existingAttemptCompleted:'21999999.78',bigintColumns:3}
}
try {
  report.imageId = docker(['image', 'inspect', '--format', '{{.Id}}', image]).stdout.trim()
  report.sourceCommit=spawnSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim()
  report.command=['node','scripts/test-hardening.mjs',...process.argv.slice(2)]
  report.java=docker(['run','--rm','--entrypoint','java',image,'-version']).stderr.trim()
  report.postgres=docker(['run','--rm','postgres:17.11','postgres','--version']).stdout.trim()
  const sources = spawnSync('git', ['ls-files', '-co', '--exclude-standard', 'backend', 'deploy', 'scripts'], { encoding: 'utf8' }).stdout.trim().split('\n').sort()
  report.worktreeAtTestSha256 = createHash('sha256').update(sources.map(p => p + '\0' + createHash('sha256').update(readFileSync(resolve(root,p))).digest('hex')).join('\n')).digest('hex')
  for (const name of cases) {
    const entry = { name, startedAt: new Date().toISOString() }; report.cases.push(entry)
    try { await ({ grades, proxy, scores, migration })[name](); entry.passed = true; console.log(`${name}: PASS`) }
    catch (error) { entry.passed = false; entry.error = redact(error.message); entry.integerOverflowObserved = containers.filter(n=>n.endsWith('-api')).some(n=>docker(['logs',n],true).stderr.includes('integer overflow') || docker(['logs',n],true).stdout.includes('integer overflow')); console.error(`${name}: FAIL ${entry.error}`) }
  }
} finally {
  for (const name of containers.reverse()) remove(name)
  for (const name of networks.reverse()) docker(['network', 'rm', name], true)
  report.finishedAt = new Date().toISOString(); report.passed = report.cases.length === cases.length && report.cases.every(c => c.passed)
  mkdirSync(resolve(output, '..'), { recursive: true }); writeFileSync(output, JSON.stringify(report, null, 2) + '\n')
}
process.exitCode = report.passed ? 0 : 1
