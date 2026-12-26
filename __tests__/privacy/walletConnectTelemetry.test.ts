import { readFileSync } from 'fs';
import path from 'path';

describe('WalletConnect diagnostic telemetry', () => {
  test('the keyring initializes SignClient with telemetry disabled on init and reconnect', () => {
    const keyringSource = readFileSync(
      path.resolve(
        __dirname,
        '../../node_modules/@rabby-wallet/eth-walletconnect-keyring/dist/v2sdk.js'
      ),
      'utf8'
    );
    const patch = readFileSync(
      path.resolve(
        __dirname,
        '../../patches/@rabby-wallet+eth-walletconnect-keyring+2.1.7.patch'
      ),
      'utf8'
    );

    for (const source of [keyringSource, patch]) {
      expect(source).toMatch(
        /sign_client_1\.default\.init\(\{[\s\S]*?projectId: this\.options\.projectId[\s\S]*?metadata: this\.options\.clientMeta[\s\S]*?telemetryEnabled: false/
      );
    }
    // Reconnect re-initializes through the same initSDK path.
    expect(keyringSource).toContain('yield this.initSDK();');
  });
});
