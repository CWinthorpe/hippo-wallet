import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

// #4318 (upstream) deleted these pages as "unused"; the released Hippo plane
// (v0.94.17-hippo.23) still routes to them and the MetaMask import page
// navigates to /import/key. Like addressBackupRoutes.test.ts, nothing else
// notices when a route literal goes missing: TypeScript erases the unused
// import and the page just renders nothing at that hash.

const read = (file: string) =>
  readFileSync(resolve(__dirname, '../../src/ui/views', file), 'utf8');

const routes = read('MainRoute.tsx');

const REQUIRED_ROUTES: Array<[string, string]> = [
  ['/import/key', 'ImportPrivateKey'],
  ['/import/json', 'ImportJson'],
  ['/import/metamask', 'ImportMyMetaMaskAccount'],
  ['/settings/advanced', 'AdvancedSettings'],
];

describe('Hippo-retained import/settings routes survive #4318', () => {
  test.each(REQUIRED_ROUTES)(
    'MainRoute registers %s rendering <%s />',
    (path, component) => {
      expect(routes).toContain(`path="${path}"`);
      const routeAt = routes.indexOf(`path="${path}"`);
      const block = routes.slice(routeAt, routeAt + 220);
      expect(block).toContain(`<${component}`);
    }
  );

  test('MainRoute imports the components its routes render', () => {
    expect(routes).toContain("import ImportPrivateKey from './ImportPrivateKey';");
    expect(routes).toContain("import ImportJson from './ImportJson';");
    expect(routes).toContain("import AdvancedSettings from './AdvanceSettings';");
    expect(routes).toContain(
      "import { ImportMyMetaMaskAccount } from './ImportMyMetaMaskAccount';"
    );
  });

  test('the routed component modules exist', () => {
    for (const file of [
      'ImportPrivateKey.tsx',
      'ImportJson.tsx',
      'AdvanceSettings/index.tsx',
      'ImportMyMetaMaskAccount/index.tsx',
    ]) {
      expect(existsSync(resolve(__dirname, '../../src/ui/views', file))).toBe(
        true
      );
    }
  });

  test('the MetaMask import page navigates to a registered route', () => {
    const page = read('ImportMyMetaMaskAccount/index.tsx');
    const targets = [...page.matchAll(/history\.push\('([^']+)'\)/g)].map(
      (m) => m[1]
    );
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      expect(routes).toContain(`path="${target}"`);
    }
  });
});
