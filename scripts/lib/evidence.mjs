export function matchesRevision(evidence, target) {
  return /^[a-f0-9]{40}$/.test(target.commit) && /^[a-f0-9]{40}$/.test(target.previousCommit) &&
    evidence.commit === target.commit && evidence.previousCommit === target.previousCommit
}
