import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('本机差额启动按真实可执行路径匹配，不跳过网址、脚本或不同参数', () => {
  const binary = join(tmpdir(), `bb-live-launcher-${process.pid}.exe`)
  const build = spawnSync('rustc', ['--test', 'src-tauri/src/live_control_launcher.rs', '-o', binary], {encoding:'utf8'})
  assert.equal(build.status, 0, build.stderr)
  const run = spawnSync(binary, [], {encoding:'utf8'})
  assert.equal(run.status, 0, run.stdout + run.stderr)
})
