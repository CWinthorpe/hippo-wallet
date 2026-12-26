import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

const repoRoot = path.resolve(__dirname, '../..');

const copy = (src: string, dest: string) => {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
};

test('pack-debug --pack-only produces a Hippo-branded zip and never logs caller build config', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hippo-pack-debug-'));
  try {
    copy(
      path.join(repoRoot, 'scripts/pack-debug.sh'),
      path.join(tmp, 'scripts/pack-debug.sh')
    );
    copy(
      path.join(repoRoot, 'scripts/fns.sh'),
      path.join(tmp, 'scripts/fns.sh')
    );
    copy(
      path.join(repoRoot, 'scripts/fns.js'),
      path.join(tmp, 'scripts/fns.js')
    );
    copy(
      path.join(repoRoot, 'build/reproducibility.js'),
      path.join(tmp, 'build/reproducibility.js')
    );
    fs.writeFileSync(
      path.join(tmp, 'package.json'),
      JSON.stringify({ name: 'hippo-wallet', version: '0.94.22' })
    );
    fs.mkdirSync(path.join(tmp, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'dist/manifest.json'), '{}');
    fs.symlinkSync(
      path.join(repoRoot, 'node_modules'),
      path.join(tmp, 'node_modules')
    );
    fs.writeFileSync(path.join(tmp, '.gitignore'), 'node_modules\ntmp\n');

    const gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: 'test',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'test',
      GIT_COMMITTER_EMAIL: 'test@example.com',
    };
    execFileSync('git', ['init'], { cwd: tmp, env: gitEnv });
    execFileSync('git', ['add', '.'], { cwd: tmp, env: gitEnv });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: tmp, env: gitEnv });

    const env = {
      ...gitEnv,
      ETHERSCAN_KEY: 'a',
      RABBY_SENTRY_DSN: 'b',
      RABBY_MIXPANEL_TOKEN: 'c',
      RABBY_BUILD_ENV: 'synthetic-caller-build-config',
    };
    const output = execFileSync(
      'bash',
      [path.join(tmp, 'scripts/pack-debug.sh'), '--pack-only'],
      { cwd: tmp, env, encoding: 'utf8' }
    );

    const zips = fs.readdirSync(path.join(tmp, 'tmp'));
    expect(zips).toHaveLength(1);
    expect(zips[0]).toMatch(/^Hippo_v0\.94\.22_debug\.[0-9a-f]+\.zip$/);
    expect(zips.join('\n')).not.toContain('Rabby_v');
    expect(output).not.toContain('synthetic-caller-build-config');
    expect(output).toContain('RABBY_BUILD_ENV:set');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
