import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

// #4318/#4392 (upstream) deleted these pages as "unused"; the released Hippo
// plane (v0.94.17-hippo.23 onward) still routes to them and the MetaMask import
// page navigates to /import/key. After the react-router v7 migration the route
// table lives in src/ui/router/routes.tsx. This test pins the retained routes
// so a route literal or page module cannot silently go missing again.

const read = (file: string) =>
  readFileSync(resolve(__dirname, '../../src/ui/router', file), 'utf8');
const readView = (file: string) =>
  readFileSync(resolve(__dirname, '../../src/ui/views', file), 'utf8');

const routes = read('routes.tsx');

const REQUIRED_ROUTES: Array<[string, string]> = [
  ['/import/key', '@/ui/views/ImportPrivateKey'],
  ['/import/json', '@/ui/views/ImportJson'],
  ['/import/metamask', '@/ui/views/ImportMyMetaMaskAccount'],
  ['/import/mnemonics', '@/ui/views/ImportMnemonics/InputMnemonics'],
  ['/settings/advanced', '@/ui/views/AdvanceSettings'],
];

describe('Hippo-retained import/settings routes survive upstream route cleanup', () => {
  test.each(REQUIRED_ROUTES)(
    'the route table registers %s',
    (path, modulePath) => {
      expect(routes).toContain(`path: '${path}'`);
      const routeAt = routes.indexOf(`path: '${path}'`);
      const block = routes.slice(routeAt, routeAt + 260);
      expect(block).toContain(modulePath);
    }
  );

  test('the routed component modules exist', () => {
    for (const file of [
      'ImportPrivateKey.tsx',
      'ImportJson.tsx',
      'AdvanceSettings/index.tsx',
      'ImportMyMetaMaskAccount/index.tsx',
      'ImportMnemonics/InputMnemonics.tsx',
    ]) {
      expect(existsSync(resolve(__dirname, '../../src/ui/views', file))).toBe(
        true
      );
    }
  });

  test('the MetaMask import page navigates to a registered route', () => {
    const page = readView('ImportMyMetaMaskAccount/index.tsx');
    const targets = [
      ...page.matchAll(/(?:history\.push|navigate)\('([^']+)'\)/g),
    ].map((m) => m[1]);
    expect(targets.length).toBeGreaterThan(0);
    for (const target of targets) {
      expect(routes).toContain(`path: '${target}'`);
    }
  });
});
