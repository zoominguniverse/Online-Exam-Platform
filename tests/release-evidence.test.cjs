const test = require('node:test')
const assert = require('node:assert/strict')

test('accept evidence only for the requested candidate and rollback pair', async () => {
  const { matchesRevision } = await import('../scripts/lib/evidence.mjs')
  const target = { commit: 'a'.repeat(40), previousCommit: 'b'.repeat(40) }
  assert.ok(matchesRevision({ ...target, passed: true }, target))
  for (const evidence of [{ passed: true }, { ...target, commit: target.previousCommit },
    { ...target, previousCommit: target.commit }]) assert.equal(matchesRevision(evidence, target), false)
})
