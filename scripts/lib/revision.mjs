import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { root } from './compose.mjs'

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
export const previousCommit = readFileSync(join(root, 'deploy/previous-release.txt'), 'utf8').trim()

export function revisions() {
  if (!/^[0-9a-f]{40}$/.test(previousCommit)) throw new Error('Expected a full previous release SHA')
  const commit = git('rev-parse', 'HEAD')
  git('merge-base', '--is-ancestor', previousCommit, commit)
  if (previousCommit === commit) throw new Error('Candidate and previous release must differ')
  const dirty = git('status', '--porcelain', '--untracked-files=all', '--', '.', ':(exclude)reports/**')
  if (dirty) throw new Error('Commit the source and verification inputs before collecting evidence:\n' + dirty)
  return { commit, previousCommit }
}

// Git blobs supply both Docker contexts, including the matching Nginx files.
// This excludes ignored build outputs and local line-ending conversions.
export function exportSource(commit, target) {
  mkdirSync(target, { recursive: true })
  const temp = mkdtempSync(join(target, 'archive-'))
  try {
    const archive = join(temp, 'source.tar')
    git('-c', 'core.autocrlf=false', '-c', 'core.eol=lf', 'archive', '--format=tar', '--output=' + archive, commit, 'backend', 'web', 'deploy', '.dockerignore')
    execFileSync('tar', ['-xf', archive, '-C', target])
  } finally {
    rmSync(temp, { recursive: true, force: true })
  }
}
