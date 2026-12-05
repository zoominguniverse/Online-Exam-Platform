import { spawnSync } from 'node:child_process'

export function severity(value) {
  const normalized = String(value ?? '').toUpperCase()
  return ({ MODERATE: 'MEDIUM', MEDIUM: 'MEDIUM', LOW: 'LOW', HIGH: 'HIGH', CRITICAL: 'CRITICAL', NONE: 'LOW' })[normalized] ?? 'UNKNOWN'
}
export function assess(findings) {
  return { findings, passed: findings.every(f => f.applicability === 'NOT_AFFECTED' || (f.applicability !== 'UNKNOWN' && ['LOW', 'MEDIUM'].includes(f.severity))) }
}
export function npmFindings(body) {
  if (body.error || !body.metadata?.vulnerabilities || !body.vulnerabilities) throw new Error('Incomplete npm audit response')
  return Object.entries(body.vulnerabilities).map(([name, v]) => ({ package: name, severity: severity(v.severity), range: v.range, via: v.via, fixAvailable: v.fixAvailable }))
}
export function osvFinding(dependency, advisory) {
  if (!advisory.id || !Array.isArray(advisory.affected) || !advisory.affected.length || advisory.withdrawn) throw new Error('Incomplete or withdrawn OSV advisory requires reassessment')
  return { package: dependency.name, version: dependency.version, id: advisory.id, severity: severity(advisory.database_specific?.severity ?? advisory.ecosystem_specific?.severity), applicability: applicability(dependency,advisory), summary: advisory.summary,
    aliases: advisory.aliases, affected: advisory.affected, references: advisory.references, published: advisory.published, modified: advisory.modified }
}

// Numeric stable Maven versions only. Qualifiers/ambiguous ranges stay UNKNOWN and block.
export function applicability(dependency, advisory) {
  const relevant=advisory.affected.filter(a=>a.package?.ecosystem==='Maven' && a.package?.name===dependency.name)
  if (!relevant.length) return 'UNKNOWN'
  const parse=v=>v==='0'?[0,0,0]:/^\d+\.\d+\.\d+$/.test(v)?v.split('.').map(Number):null
  const current=parse(dependency.version); if(!current)return 'UNKNOWN'
  const compare=(a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]
  let unknown=false, evaluated=false
  for(const item of relevant) {
    if(item.versions?.includes(dependency.version))return 'AFFECTED'
    if(!item.ranges?.length) { unknown=true;continue }
    for(const range of item.ranges) {
      if(!['ECOSYSTEM','SEMVER'].includes(range.type)||!Array.isArray(range.events)||!range.events.length) {unknown=true;continue}
      let lower=null, valid=true
      for(const event of range.events) {
        const keys=Object.keys(event), kind=keys[0], version=parse(event[kind])
        if(keys.length!==1||!version||!['introduced','fixed','last_affected','limit'].includes(kind)) {valid=false;break}
        if(kind==='introduced') { if(lower!==null){valid=false;break};lower=version;continue }
        if(lower===null){valid=false;break}
        evaluated=true
        if(compare(current,lower)>=0 && (kind==='last_affected'?compare(current,version)<=0:compare(current,version)<0))return 'AFFECTED'
        lower=null
      }
      if(!valid){unknown=true;continue}
      if(lower!==null) { evaluated=true;if(compare(current,lower)>=0)return 'AFFECTED' }
    }
  }
  return unknown||!evaluated?'UNKNOWN':'NOT_AFFECTED'
}
export function checkedCommand(command, args, options = {}) {
  const r = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 1200000, ...options })
  return { exitCode: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error?.message }
}
export async function recordStep(report, name, operation) {
  const entry = { name, startedAt: new Date().toISOString() }; report.checks.push(entry)
  try { Object.assign(entry, await operation()); entry.passed = entry.passed === true && entry.exitCode === 0 }
  catch (error) { entry.exitCode = 1; entry.passed = false; entry.error = error.message }
  entry.finishedAt = new Date().toISOString()
  return entry
}
export function complete(report, requested) {
  return report.checks.length === requested.length && requested.every(name => report.checks.some(c => c.name === name && c.passed && c.exitCode === 0))
}
