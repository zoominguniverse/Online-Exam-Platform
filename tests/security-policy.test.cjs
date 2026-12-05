const test = require('node:test')
const assert = require('node:assert/strict')

test('security decisions block high, critical, unknown and malformed responses', async () => {
  const { assess, npmFindings, osvFinding } = await import('../scripts/lib/security-policy.mjs')
  const npm = severity => ({metadata:{vulnerabilities:{}},vulnerabilities:{sample:{severity,via:[]}}})
  for (const severity of ['high','critical',undefined,'unexpected']) assert.equal(assess(npmFindings(npm(severity))).passed,false)
  for (const severity of ['low','moderate']) assert.equal(assess(npmFindings(npm(severity))).passed,true)
  assert.throws(()=>npmFindings({error:{message:'offline'}}))
  assert.throws(()=>npmFindings({metadata:{}}))
  assert.throws(()=>osvFinding({name:'sample',version:'1'},{id:'GHSA-test'}))
  assert.equal(assess([osvFinding({name:'sample',version:'1'},{id:'GHSA-test',affected:[{}],database_specific:{severity:'HIGH'}})]).passed,false)
  assert.equal(assess([osvFinding({name:'sample',version:'1'},{id:'GHSA-test',affected:[{}]})]).passed,false)
})

test('OSV detail ranges are checked against the actual Maven package and version', async () => {
  const { applicability, assess, osvFinding }=await import('../scripts/lib/security-policy.mjs')
  const dependency={name:'example:library',version:'6.2.19'}
  const advisory={id:'GHSA-test',database_specific:{severity:'CRITICAL'},affected:[{package:{ecosystem:'Maven',name:dependency.name},ranges:[{type:'ECOSYSTEM',events:[{introduced:'7.0.0'},{fixed:'7.0.9'}]}]}]}
  assert.equal(applicability(dependency,advisory),'NOT_AFFECTED')
  assert.equal(assess([osvFinding(dependency,advisory)]).passed,true)
  assert.equal(applicability({...dependency,version:'7.0.8'},advisory),'AFFECTED')
  assert.equal(applicability({...dependency,version:'7.0.9'},advisory),'NOT_AFFECTED')
  assert.equal(applicability({...dependency,version:'7.0.9-RC1'},advisory),'UNKNOWN')
  assert.equal(applicability({...dependency,name:'unmatched:library'},advisory),'UNKNOWN')
  advisory.affected[0].ranges[0].events=[{introduced:'6.2.0'},{last_affected:'6.2.19'}]
  assert.equal(applicability(dependency,advisory),'AFFECTED')
  assert.equal(assess([osvFinding(dependency,advisory)]).passed,false)
})

test('actual assertion failures, unavailable scanners and thrown queries cannot pass the step runner', async () => {
  const { checkedCommand, recordStep, complete } = await import('../scripts/lib/security-policy.mjs')
  const report={checks:[]}
  await recordStep(report,'assertion',()=>({...checkedCommand(process.execPath,['-e',"require('node:assert/strict').equal(1,2)"]),passed:true}))
  await recordStep(report,'scanner',()=>({...checkedCommand('nonexistent-security-scanner-8176',[]),passed:true}))
  await recordStep(report,'query',()=>{throw new Error('service unavailable')})
  await recordStep(report,'other',()=>({passed:true,exitCode:0}))
  for (const name of ['assertion','scanner','query']) assert.equal(report.checks.find(c=>c.name===name).passed,false)
  assert.equal(complete(report,['assertion','scanner','query','other']),false)
  assert.equal(complete({checks:[{name:'scan',exitCode:0,passed:true}]},['scan','missing']),false)
})
