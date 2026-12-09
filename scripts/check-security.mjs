import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, rmSync, realpathSync } from 'node:fs'
import { resolve, dirname, relative } from 'node:path'
import { assess, npmFindings, osvFinding, checkedCommand, recordStep, complete } from './lib/security-policy.mjs'

if (process.versions.node !== '22.22.2') throw new Error('Use Node 22.22.2')
const root = resolve(import.meta.dirname, '..')
process.chdir(root)
const all = ['regression', 'npm', 'maven', 'secrets']
const steps = process.argv.find(v => v.startsWith('--steps='))?.slice(8).split(',') ?? all
if (!steps.length || new Set(steps).size !== steps.length || steps.some(v => !all.includes(v)) || process.argv.slice(2).some(v => !v.startsWith('--steps='))) throw new Error('Use --steps=regression,npm,maven,secrets (partial runs are labelled TARGETED)')
const output = process.env.EXAM_CI_EVIDENCE === '1' ? 'tmp/ci-security' : 'reports/security'
const directory = resolve(root, output)
mkdirSync(directory, { recursive: true })
const run = (cmd, args, options) => checkedCommand(cmd, args, { cwd: root, ...options })
const save = (name, value) => writeFileSync(resolve(directory, name), JSON.stringify(value, null, 2) + '\n')
const required = (cmd, args, options) => {
  const result = run(cmd,args,options)
  if (result.exitCode !== 0) throw new Error(`${cmd} ${args[0]} failed (exit ${result.exitCode})${result.error ? ': ' + result.error : ''}`)
  return result.stdout
}
const paths = required('git', ['ls-files','-co','--exclude-standard','-z','backend','web','deploy','scripts','tests','package.json','package-lock.json','.gitleaks.toml']).split('\0').filter(Boolean).sort()
const sha = createHash('sha256')
for (const p of paths) sha.update(p + '\0' + createHash('sha256').update(readFileSync(p)).digest('hex') + '\n')
const report = { startedAt: new Date().toISOString(), mode: steps.length === all.length ? 'FULL' : 'TARGETED', requested: steps, commit: required('git',['rev-parse','HEAD']).trim(),
  worktree: required('git',['status','--porcelain']).trim(), sourceSha256: sha.digest('hex'), sourceFiles: paths, node: process.version, checks: [] }
const scanner = 'ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f'
async function jsonRequest(url, data) {
  const response = await fetch(url, { ...(data ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)} : {}), signal: AbortSignal.timeout(45000) })
  if (!response.ok) throw new Error(`Official advisory service HTTP ${response.status}`)
  return response.json()
}
const operations = {
  regression() {
    const selection = 'IdentityIntegrationTest#validatesRegistrationAndKeepsCredentialsOutOfResponsesAndLogs+managesAccountsAndRevokesAllSessionsWhenDisabled+expiresIdleSessionsAndRevokesAllWebSessionsOnPasswordChange+authorizesSnapshotImagesOnlyForTheOwnerAndHidesExplanationsUntilFrozen+confirmsSelfGradesWithAtomicMistakesAndRejectsIllegalScores+acceptsOnlyWebSessionsAndRevokesHistoricalCredentialsWithoutReopeningLegacyRoutes,RuntimeAccessIntegrationTest'
    const command = ['scripts/test.mjs', '--java-test=' + selection]
    const result = run(process.execPath,command)
    // Only counts and status are persisted; credentials and raw HTTP logs are excluded.
    const counts = [...result.stdout.matchAll(/Tests run: (\d+), Failures: (\d+), Errors: (\d+), Skipped: (\d+)/g)].map(m => m.slice(1).map(Number))
    const passed = result.exitCode === 0 && counts.some(c => c[0] >= 7 && c[1] === 0 && c[2] === 0 && c[3] === 0)
    const evidence = { command: ['node', ...command], exitCode: result.exitCode, counts, passed }
    save('regression.json',evidence)
    return { ...evidence, exitCode: passed ? 0 : 1, evidence:output+'/regression.json' }
  },
  npm() {
    const args = ['audit','--package-lock-only','--json','--prefix','web']
    const result = process.platform === 'win32'
      ? run(process.execPath, [resolve(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), ...args])
      : run('npm', args)
    if (result.error) throw new Error('npm audit could not start: ' + result.error)
    if (![0,1].includes(result.exitCode)) throw new Error('npm audit could not complete')
    const body = JSON.parse(result.stdout); const decision = assess(npmFindings(body))
    if (result.exitCode===1 && !decision.findings.length) throw new Error('npm failed without a complete vulnerability result')
    save('npm-audit.json',body)
    return { ...decision, command:['npm',...args], exitCode:decision.passed ? 0 : 1, evidence:output+'/npm-audit.json' }
  },
  async maven() {
    rmSync(resolve(directory,'maven-osv.json'),{force:true})
    const tag = 'exam-security-build:' + randomBytes(6).toString('hex')
    try {
      required('docker',['build','--target','build','-t',tag,'backend'])
      const inventory = required('docker',['run','--rm','--entrypoint','sh',tag,'-c','mvn -B -ntp -Dmaven.repo.local=/opt/maven-repository dependency:list -DincludeScope=runtime -DoutputFile=/tmp/runtime.txt >/tmp/dependency-resolution.log 2>&1 && cat /tmp/runtime.txt'])
      const dependencies = inventory.split('\n').map(line => line.trim().match(/^([^ :]+):([^ :]+):jar:([^ :]+):(compile|runtime)(?:\s|$)/)).filter(Boolean).map(m => ({ name:m[1]+':'+m[2],version:m[3] }))
      if (dependencies.length < 10) throw new Error('Incomplete freshly resolved Maven runtime inventory')
      const tools=required('docker',['run','--rm','--entrypoint','sh',tag,'-c','java -version 2>&1; mvn -version']).trim()
      const findings = [], queries = []
      // Bound concurrency; preserve the detail of every returned advisory.
      for (let i=0;i<dependencies.length;i+=6) {
        await Promise.all(dependencies.slice(i,i+6).map(async dependency => {
          const body = await jsonRequest('https://api.osv.dev/v1/query',{package:{ecosystem:'Maven',name:dependency.name},version:dependency.version})
          if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).some(k=>k!=='vulns') || (body.vulns !== undefined && !Array.isArray(body.vulns))) throw new Error('Incomplete or paginated OSV query response')
          queries.push({ ...dependency, advisoryIds:(body.vulns ?? []).map(v=>v.id) })
          for (const summary of body.vulns ?? []) {
            if (typeof summary.id !== 'string') throw new Error('OSV advisory ID missing')
            const advisory = await jsonRequest('https://api.osv.dev/v1/vulns/'+encodeURIComponent(summary.id))
            if (advisory.id !== summary.id) throw new Error('OSV advisory identity mismatch')
            findings.push(osvFinding(dependency,advisory))
          }
        }))
      }
      const decision=assess(findings)
      save('maven-osv.json',{checkedAt:new Date().toISOString(),tools,dependencies,queries,findings,passed:decision.passed})
      return { dependencyCount:dependencies.length, tools, ...decision, exitCode:decision.passed ? 0 : 1, evidence:output+'/maven-osv.json' }
    } finally { run('docker',['image','rm',tag]) }
  },
  secrets() {
    required('docker',['pull',scanner])
    const version = required('docker',['run','--rm',scanner,'version']).trim()
    if (version !== 'v8.30.1') throw new Error('Unexpected Gitleaks version')
    const staging = resolve(root,'tmp','security-stage-'+randomBytes(6).toString('hex')); mkdirSync(staging,{recursive:true})
    try {
      const files = required('git',['ls-files','-co','--exclude-standard','-z']).split('\0').filter(p=>p && !p.startsWith('reports/security/'))
      for (const p of files) {
        const actual=realpathSync(p); if (relative(root,actual).startsWith('..')) throw new Error('Scan input must stay in repository')
        const target=resolve(staging,p); mkdirSync(dirname(target),{recursive:true}); copyFileSync(p,target)
      }
      const findings=[], commands=[]; let completed=true
      const gitDirectory = required('git', ['rev-parse','--path-format=absolute','--git-common-dir']).trim()
      for (const scope of ['worktree','history']) {
        const file='secrets-'+scope+'.json'; const dest=resolve(directory,file); rmSync(dest,{force:true})
        const owner = process.getuid ? ['--user', process.getuid()+':'+process.getgid()] : []
        const args=['run','--rm',...owner,'-e','GIT_CONFIG_COUNT=1','-e','GIT_CONFIG_KEY_0=safe.directory','-e','GIT_CONFIG_VALUE_0=/history','-v',`${staging}:/repo:ro`,...(scope==='history'?['-v',`${gitDirectory}:/history:ro`]:[]),'-v',`${directory}:/evidence`,scanner,scope==='history'?'git':'dir',scope==='history'?'/history':'/repo','--config=/repo/.gitleaks.toml','--redact=100','--no-banner','--report-format=json','--report-path=/evidence/'+file,...(scope==='history'?['--log-opts=--all']:[])]
        const result=run('docker',args); commands.push({scope,exitCode:result.exitCode})
        try {
          const raw=JSON.parse(readFileSync(dest,'utf8'))
          if (!Array.isArray(raw)) throw new Error('Invalid secret scan output')
          const safe=raw.map(f=>({rule:f.RuleID,file:f.File,line:f.StartLine,commit:f.Commit,scope}))
          save(file,safe); findings.push(...safe)
          if (![0,1].includes(result.exitCode) || (result.exitCode===1 && !safe.length)) completed=false
        } catch { save(file,{completed:false}); completed=false }
      }
      return { scanner,version,commands,completed,findings,passed:completed && !findings.length,exitCode:completed && !findings.length?0:1 }
    } finally { rmSync(staging,{recursive:true,force:true}) }
  },
}
for (const name of steps) {
  console.log(`Checking ${name}...`)
  const entry=await recordStep(report,name,operations[name]); console.log(`${name}: ${entry.passed?'PASS':'FAIL'}`)
}
report.finishedAt=new Date().toISOString(); report.passed=complete(report,steps)
save(report.mode==='FULL'?'security.json':'security-targeted.json',report)
console.log(`${report.mode}: ${report.passed?'PASS':'FAIL'}; ${output}/${report.mode==='FULL'?'security':'security-targeted'}.json`)
process.exitCode=report.passed?0:1
