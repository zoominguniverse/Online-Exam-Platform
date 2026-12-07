import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { closeSync, existsSync, linkSync, mkdirSync, mkdtempSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { args, compose, docker, projectName, root, sql, until } from './lib/compose.mjs'
import { exportSource, revisions } from './lib/revision.mjs'

const options = args()
if (Object.keys(options).some(key => !['project', 'port'].includes(key))) throw new Error('Use --project NAME or --port PORT')
const project = projectName(options.project ?? 'exam-delivery')
// An ephemeral Docker-assigned loopback port also works on Windows hosts with reserved port ranges.
let port = Number(options.port ?? 0)
if (!Number.isInteger(port) || port < 0 || port > 65535 || (options.port && port === 0)) throw new Error('Invalid port')
const version = revisions()
const directory = join(root, 'tmp', project)
mkdirSync(directory, { recursive: true, mode: 0o700 })
const envFile = join(root, 'deploy', '.env.delivery-' + project)
const gradeId = '62f9b743-a13e-4267-8810-3f41c8120110'
const lock = join(directory, 'deploy.lock')
const fd = openSync(lock, 'wx', 0o600)
const report = { ...version, project, port, startedAt: new Date().toISOString(), passed: false, steps: [] }
const run = (...argv) => compose(project, argv, envFile)
const ready = name => { report.steps.push(name); console.log(name) }
const label = 'org.opencontainers.image.revision'
const tags = (sha) => ({ api: 'exam-api:' + sha, web: 'exam-web:' + sha })
const probe = async path => {
  const response = await fetch('http://127.0.0.1:' + port + path, {
    headers: { Connection: 'close' }, signal: AbortSignal.timeout(4000)
  })
  assert.equal(response.status, 200, path)
  return response
}

try {
  const filter = 'label=com.docker.compose.project=' + project
  report.initial = {
    containers: docker(['ps', '-aq', '--filter', filter]).split(/\s+/).filter(Boolean).length,
    volumes: docker(['volume', 'ls', '-q', '--filter', filter]).split(/\s+/).filter(Boolean).length
  }
  if (!existsSync(envFile)) {
    assert.equal(report.initial.containers + report.initial.volumes, 0, 'Existing deployment needs its original configuration')
    const secret = () => randomBytes(24).toString('hex')
    const config = [
      'EXAM_MIGRATION_PASSWORD=' + secret(), 'EXAM_APP_PASSWORD=' + secret(),
      'EXAM_BOOTSTRAP_ADMIN_PASSWORD=' + secret(), 'EXAM_BOOTSTRAP_ADMIN_USERNAME=admin',
      'EXAM_INITIAL_GRADES_JSON=' + "'" + JSON.stringify([{ id: gradeId, name: '2026级' }]) + "'"
    ]
    const pending = envFile + '.new-' + process.pid
    try {
      writeFileSync(pending, config.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
      linkSync(pending, envFile)
    } finally { rmSync(pending, { force: true }) }
  }
  // Compose gives the shell precedence over --env-file. Keep credentials and routing project-local.
  for (const key of Object.keys(process.env).filter(key => key.startsWith('EXAM_'))) delete process.env[key]
  const candidate = tags(version.commit)
  const previous = tags(version.previousCommit)
  const config = { EXAM_BLUE_IMAGE: previous.api, EXAM_GREEN_IMAGE: candidate.api, EXAM_WEB_IMAGE: candidate.web,
    EXAM_ACTIVE_API: 'api-green', EXAM_WEB_PORT: String(port) }
  let content = readFileSync(envFile, 'utf8').split(/\r?\n/).filter(line => line && !Object.hasOwn(config, line.split('=')[0]))
  content.push(...Object.entries(config).map(([key, value]) => key + '=' + value))
  const next = envFile + '.next'
  writeFileSync(next, content.join('\n') + '\n', { mode: 0o600 })
  renameSync(next, envFile)
  run('config', '--quiet')
  ready('configuration')
  report.images = {}
  for (const [role, sha] of Object.entries({ previous: version.previousCommit, candidate: version.commit })) {
    const context = mkdtempSync(join(directory, 'build-'))
    try {
      exportSource(sha, context)
      const images = tags(sha)
      docker(['build', '--label', label + '=' + sha, '-t', images.api, join(context, 'backend')])
      docker(['build', '--label', label + '=' + sha, '-t', images.web, '-f', join(context, 'web/Dockerfile'), context])
      report.images[role] = Object.fromEntries(Object.entries(images).map(([key, tag]) =>
        [key, { tag, id: docker(['image', 'inspect', '--format', '{{.Id}}', tag]) }]))
    } finally { rmSync(context, { recursive: true, force: true }) }
    ready(role + ' images built')
  }
  run('up', '-d', '--pull', 'missing', 'web', 'api-green')
  const binding = /^127\.0\.0\.1:(\d+)$/.exec(run('port', 'web', '80'))
  assert.ok(binding, 'Expected an assigned loopback port')
  port = Number(binding[1])
  report.port = port
  report.origin = 'http://127.0.0.1:' + port
  const migration = run('ps', '-aq', 'migrate')
  assert.equal(docker(['inspect', '--format', '{{.State.Status}} {{.State.ExitCode}}', migration]), 'exited 0')
  report.enabledAdmins = Number(sql(project, "SELECT count(*) FROM users WHERE role='ADMIN' AND status='ENABLED'", envFile))
  assert.ok(report.enabledAdmins > 0, 'Bootstrap requires an enabled administrator')
  ready('migration and initialization')
  await until(async () => (await (await probe('/readyz')).json()).status === 'UP', 'edge readiness', 180)
  const liveVersion = async () => {
    let result
    await until(async () => {
      const response = await probe('/api/v1/version')
      result = { upstream: response.headers.get('X-Exam-Upstream'), apiVersion: (await response.json()).data.apiVersion }
      return true
    }, 'edge version', 30)
    return result
  }
  let response = await liveVersion()
  if (response.upstream === 'api-blue:8080') {
    execFileSync(process.execPath, [join(root, 'scripts/release.mjs'), '--project', project,
      '--env-file', envFile, '--target', 'api-green'], { cwd: root, stdio: 'inherit' })
    response = await liveVersion()
  }
  assert.equal(response.upstream, 'api-green:8080')
  assert.equal(response.apiVersion, 'v1')
  const grades = (await (await probe('/api/v1/catalog/grades')).json()).data
  assert.ok(grades.length > 0, 'Registration requires an enabled grade')
  report.gradeCount = grades.length
  for (const path of ['/admin/login', '/student/login']) assert.match(await (await probe(path)).text(), /<div id="root"|<div id="app"/)
  for (const [service, built] of [['api-blue', report.images.previous.api], ['api-green', report.images.candidate.api], ['web', report.images.candidate.web]]) {
    const container = run('ps', '-q', service)
    built.runningId = docker(['inspect', '--format', '{{.Image}}', container])
    if (built.runningId !== built.id) {
      // Build attestations can change the OCI index while Compose keeps the identical platform image.
      const manifest = JSON.parse(docker(['inspect', '--format', '{{json .ImageManifestDescriptor}}', container]))
      const platform = [manifest.platform.os, manifest.platform.architecture, manifest.platform.variant].filter(Boolean).join('/')
      const expected = docker(['image', 'inspect', '--platform', platform, '--format', '{{.Id}}', built.tag])
      assert.equal(manifest.digest, expected, service)
      built.platformManifest = manifest.digest
    }
  }
  ready('edge readiness, version, grades, both Web clients and running image IDs')
  report.passed = true
  console.log('Ready at http://127.0.0.1:' + port + '/student/ ; administrator credentials in deploy/.env.delivery-' + project)
} catch (error) {
  report.error = error.message
  process.exitCode = 1
  console.error(report.error)
} finally {
  report.finishedAt = new Date().toISOString()
  try { writeFileSync(join(directory, 'deployment.json'), JSON.stringify(report, null, 2) + '\n') }
  finally { closeSync(fd); rmSync(lock) }
}
