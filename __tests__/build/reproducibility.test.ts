import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const reproducibility = require('../../build/reproducibility');
const {
  assertRequiredBuildEnv,
  getBuildEnvFingerprint,
  isJunkFile,
} = reproducibility;

test('env fingerprint is stable and never exposes secret values in status', () => {
  const env = {
    ETHERSCAN_KEY: 'etherscan-secret',
    RABBY_SENTRY_DSN: 'sentry-secret',
    RABBY_MIXPANEL_TOKEN: 'mixpanel-secret',
  };
  const first = getBuildEnvFingerprint(env);
  const second = getBuildEnvFingerprint({ ...env });
  const changed = getBuildEnvFingerprint({
    ...env,
    RABBY_MIXPANEL_TOKEN: 'changed-secret',
  });

  expect(first.fingerprint).toHaveLength(64);
  expect(second.fingerprint).toBe(first.fingerprint);
  expect(changed.fingerprint).not.toBe(first.fingerprint);
  expect(first.status).toContain('ETHERSCAN_KEY:set');
  expect(first.status).toContain('RABBY_SENTRY_DSN:set');
  expect(first.status).toContain('RABBY_MIXPANEL_TOKEN:set');
  expect(first.status).not.toContain('etherscan-secret');
  expect(first.status).not.toContain('sentry-secret');
  expect(first.status).not.toContain('mixpanel-secret');
});

test('non-secret build configuration values are never logged verbatim', () => {
  const env = {
    NODE_ENV: 'production',
    BABEL_ENV: 'test-build-env',
    RABBY_BUILD_ENV: 'synthetic-caller-build-config',
    MANIFEST_TYPE: 'chrome-mv3',
    VERSION: '0.94.22',
    ETHERSCAN_KEY: 'etherscan-secret',
    RABBY_SENTRY_DSN: 'sentry-secret',
    RABBY_MIXPANEL_TOKEN: 'mixpanel-secret',
  };
  const { status, fingerprint } = getBuildEnvFingerprint(env);

  expect(fingerprint).toHaveLength(64);
  for (const raw of [
    'production',
    'test-build-env',
    'synthetic-caller-build-config',
    'chrome-mv3',
    '0.94.22',
  ]) {
    expect(status).not.toContain(raw);
  }
  expect(status).toContain('RABBY_BUILD_ENV:set');
  expect(status).toContain('MANIFEST_TYPE:set');
  expect(
    getBuildEnvFingerprint({ ...env, RABBY_BUILD_ENV: 'other' }).fingerprint
  ).not.toBe(fingerprint);
});

test('pack-only packaging path logs only presence/fingerprint for caller-supplied RABBY_BUILD_ENV', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hippo-pack-only-'));
  const dist = path.join(tmp, 'dist');
  const zip = path.join(tmp, 'out.zip');
  fs.mkdirSync(dist);
  fs.writeFileSync(path.join(dist, 'manifest.json'), '{}');
  const env = {
    ...process.env,
    ETHERSCAN_KEY: 'a',
    RABBY_SENTRY_DSN: 'b',
    RABBY_MIXPANEL_TOKEN: 'c',
    RABBY_BUILD_ENV: 'synthetic-caller-build-config',
  };
  try {
    // pack-debug.sh --pack-only runs build/reproducibility.js then fns.js.
    const precheck = execFileSync(
      process.execPath,
      [path.resolve(__dirname, '../../build/reproducibility.js')],
      { env, encoding: 'utf8' }
    );
    const packed = execFileSync(
      process.execPath,
      [
        path.resolve(__dirname, '../../scripts/fns.js'),
        dist,
        zip,
        '2020-01-01T00:00:00+00:00',
      ],
      { env, encoding: 'utf8' }
    );
    const output = `${precheck}\n${packed}`;
    expect(output).not.toContain('synthetic-caller-build-config');
    expect(output).toContain('RABBY_BUILD_ENV:set');
    expect(output).toMatch(/env fingerprint: [0-9a-f]{64}/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const packDebug = fs.readFileSync(
    path.resolve(__dirname, '../../scripts/pack-debug.sh'),
    'utf8'
  );
  expect(packDebug).toContain('build/reproducibility.js');
  expect(packDebug).toContain('fns.js');
});

test('required build env check names every missing variable', () => {
  expect(() => assertRequiredBuildEnv({})).toThrow(
    'ETHERSCAN_KEY, RABBY_SENTRY_DSN, RABBY_MIXPANEL_TOKEN'
  );
  expect(() =>
    assertRequiredBuildEnv({
      ETHERSCAN_KEY: 'a',
      RABBY_SENTRY_DSN: 'b',
      RABBY_MIXPANEL_TOKEN: 'c',
    })
  ).not.toThrow();
});

test('zip junk filter excludes macOS metadata only', () => {
  expect(isJunkFile('.DS_Store')).toBe(true);
  expect(isJunkFile('assets/._icon.png')).toBe(true);
  expect(isJunkFile('assets/icon.png')).toBe(false);
});
