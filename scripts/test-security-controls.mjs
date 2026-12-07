import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { checkedCommand } from './lib/security-policy.mjs'

if (process.versions.node !== '22.22.2') throw new Error('Use Node 22.22.2')
const root=resolve(import.meta.dirname,'..'), directory=resolve(root,'tmp/security-negative-'+randomBytes(6).toString('hex'))
mkdirSync(directory,{recursive:true})
const report={startedAt:new Date().toISOString(),controls:[]}
try {
  const unit=checkedCommand(process.execPath,['--test','tests/security-policy.test.cjs'],{cwd:root})
  assert.equal(unit.exitCode,0); report.controls.push({name:'assertion-scanner-advisory-negative-controls',passed:true,exitCode:unit.exitCode})
  // Generate a nonfunctional synthetic token at runtime, never persist it in reports or Git.
  writeFileSync(resolve(directory,'fixture.txt'),'github_token = "ghp_'+randomBytes(18).toString('hex')+'"\n')
  mkdirSync(resolve(directory,'deploy'),{recursive:true})
  // Use a stable high-entropy synthetic value so the generic rule's entropy threshold cannot make the test intermittent.
  const syntheticPassword = createHash('sha256').update('exam platform public scanner control v1').digest('base64url')
  writeFileSync(resolve(directory,'deploy/.env.prod.example'),'EXAM_BOOTSTRAP_ADMIN_PASSWORD='+syntheticPassword+'\n')
  const image='ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f'
  const scan=checkedCommand('docker',['run','--rm','-v',`${directory}:/scan`,'-v',`${root}/.gitleaks.toml:/config.toml:ro`,image,'dir','/scan','--config=/config.toml','--redact=100','--no-banner','--report-format=json','--report-path=/scan/found.json'])
  assert.equal(scan.exitCode,1)
  const found=JSON.parse(readFileSync(resolve(directory,'found.json'),'utf8'))
  assert.ok(found.some(f=>f.RuleID==='github-pat'))
  assert.ok(found.some(f=>f.RuleID==='generic-api-key' && f.File.endsWith('deploy/.env.prod.example')))
  assert.ok(found.every(f=>!String(f.Secret).includes('ghp_')))
  report.controls.push({name:'real-gitleaks-synthetic-token',passed:true,exitCode:scan.exitCode,rules:found.map(f=>f.RuleID)})
  rmSync(resolve(directory,'fixture.txt'));rmSync(resolve(directory,'found.json'))
  writeFileSync(resolve(directory,'deploy/.env.prod.example'),readFileSync(resolve(root,'deploy/.env.prod.example')))
  const placeholder=checkedCommand('docker',['run','--rm','-v',`${directory}:/scan`,'-v',`${root}/.gitleaks.toml:/config.toml:ro`,image,'dir','/scan','--config=/config.toml','--redact=100','--no-banner','--report-format=json','--report-path=/scan/found.json'])
  assert.equal(placeholder.exitCode,0)
  assert.deepEqual(JSON.parse(readFileSync(resolve(directory,'found.json'),'utf8')),[])
  report.controls.push({name:'exact-placeholder-only-allowlist',passed:true,exitCode:placeholder.exitCode})
  report.passed=true
} catch(error) { report.passed=false; report.error=error.message }
finally {
  rmSync(directory,{recursive:true,force:true})
  report.finishedAt=new Date().toISOString();const output=process.env.EXAM_CI_EVIDENCE==='1'?'tmp/ci-security':'reports/security';mkdirSync(resolve(root,output),{recursive:true})
  writeFileSync(resolve(root,output,'negative-controls.json'),JSON.stringify(report,null,2)+'\n')
}
console.log(report.passed?'Security negative controls: PASS':'Security negative controls: FAIL')
process.exitCode=report.passed?0:1
