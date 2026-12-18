import React, { act, createElement } from 'react';
import { createRoot, Root } from 'react-dom/client';

// #4354 sunset acceptance (R1-B2, gpt61 round 1): direct production access to
// #/biometric-unlock-setup must NOT allow NEW biometric enrollment. Existing
// enabled users keep re-enrollment; debug builds keep test enrollment.
// Regressor proves both directions: disabled preference blocks the WebAuthn
// payload/enable calls; enabled preference (and DEBUG) proceed.

const mockCreatePayload = jest.fn();
const mockIsSupported = jest.fn();
const mockSetBiometricUnlock = jest.fn();
const mockSetUnlockPreferredMethod = jest.fn();
const mockVerifyPassword = jest.fn();
const mockUnlock = jest.fn();
const mockIsUnlocked = jest.fn();
const mockGetPreference = jest.fn();
const mockFinishSetup = jest.fn();
const mockMessageSuccess = jest.fn();
const mockMessageError = jest.fn();

const captured: {
  input: { onChange: (e: { target: { value: string } }) => void } | null;
  confirm: { onClick: () => void; disabled: boolean } | null;
} = { input: null, confirm: null };

jest.mock('@/ui/utils/biometric', () => ({
  createBiometricUnlockPayload: (...args: unknown[]) =>
    mockCreatePayload(...args),
  isBiometricUnlockSupported: () => mockIsSupported(),
  isBiometricUserCanceledError: () => false,
}));

jest.mock('webextension-polyfill', () => ({
  __esModule: true,
  default: {
    windows: {
      getCurrent: jest.fn(async () => ({ id: 1 })),
      remove: jest.fn(async () => undefined),
    },
  },
}));

jest.mock('@/ui/utils', () => ({
  useWallet: () => ({
    verifyPassword: (...args: unknown[]) => mockVerifyPassword(...args),
    isUnlocked: () => mockIsUnlocked(),
    unlock: (...args: unknown[]) => mockUnlock(...args),
    getPreference: (key: string) => mockGetPreference(key),
    finishBiometricUnlockSetup: (...args: unknown[]) => mockFinishSetup(...args),
  }),
}));

jest.mock('@/ui/store', () => ({
  useRabbyDispatch: () => ({
    preference: {
      setBiometricUnlock: (...args: unknown[]) => mockSetBiometricUnlock(...args),
      setUnlockPreferredMethod: (...args: unknown[]) =>
        mockSetUnlockPreferredMethod(...args),
    },
  }),
}));

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('react-router', () => ({
  useLocation: () => ({ search: '' }),
  useSearchParams: () => [new URLSearchParams(), () => undefined],
}));

jest.mock('@/ui/assets/unlock/background.svg', () => ({
  ReactComponent: () => null,
}));
jest.mock('@/ui/assets/unlock/biometrics.svg', () => ({
  ReactComponent: () => null,
}));

jest.mock('antd', () => {
  const React2 = require('react');
  return {
    Input: React2.forwardRef((props: any, ref: any) => {
      captured.input = props;
      return React2.createElement('input', { ref, type: props.type });
    }),
    Button: (props: any) => {
      if (props.onClick === undefined) return null;
      // Confirm button carries handleConfirm via onClick; capture the last
      // non-cancel button (Cancel has its own inline arrow).
      if (String(props.children) === 'global.Confirm') {
        captured.confirm = props;
      }
      return React2.createElement('button', {
        onClick: props.onClick,
        disabled: props.disabled,
      });
    },
    message: {
      success: (...args: unknown[]) => mockMessageSuccess(...args),
      error: (...args: unknown[]) => mockMessageError(...args),
    },
  };
});

// eslint-disable-next-line import/first
import {
  BiometricUnlockSetup,
  canEnrollBiometricUnlock,
} from '@/ui/views/BiometricUnlockSetup';

describe('biometric sunset enrollment gate (#4354 acceptance)', () => {
  let root: Root | null = null;
  let container: HTMLDivElement;
  const originalDebug = process.env.DEBUG;

  beforeEach(() => {
    jest.clearAllMocks();
    captured.input = null;
    captured.confirm = null;
    mockIsSupported.mockResolvedValue(true);
    mockVerifyPassword.mockResolvedValue(undefined);
    mockIsUnlocked.mockResolvedValue(true);
    mockCreatePayload.mockResolvedValue({
      credentialId: 'cid',
      encryptedPassword: 'ep',
      iv: 'iv',
    });
    delete process.env.DEBUG;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container.remove();
    process.env.DEBUG = originalDebug;
  });

  const mountAndFill = async () => {
    await act(async () => {
      root?.render(createElement(BiometricUnlockSetup));
    });
    await act(async () => {
      captured.input?.onChange({ target: { value: 'Passw0rd!' } });
    });
  };

  test('decision helper: only debug or already-enabled enroll', () => {
    expect(
      canEnrollBiometricUnlock({ isDebug: false, currentlyEnabled: false })
    ).toBe(false);
    expect(
      canEnrollBiometricUnlock({ isDebug: false, currentlyEnabled: true })
    ).toBe(true);
    expect(
      canEnrollBiometricUnlock({ isDebug: true, currentlyEnabled: false })
    ).toBe(true);
  });

  test('production route access with disabled preference cannot enroll', async () => {
    mockGetPreference.mockResolvedValue(false);
    await mountAndFill();
    await act(async () => {
      await captured.confirm?.onClick();
    });
    // password was verified, but the sunset gate stopped enrollment:
    expect(mockVerifyPassword).toHaveBeenCalledWith('Passw0rd!');
    expect(mockCreatePayload).not.toHaveBeenCalled();
    expect(mockSetBiometricUnlock).not.toHaveBeenCalled();
    expect(mockSetUnlockPreferredMethod).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain(
      'page.unlock.biometricSunsetTip'
    );
  });

  test('existing enabled user can still enroll via the setup page', async () => {
    mockGetPreference.mockResolvedValue(true);
    await mountAndFill();
    await act(async () => {
      await captured.confirm?.onClick();
    });
    expect(mockCreatePayload).toHaveBeenCalledWith('Passw0rd!');
    expect(mockSetBiometricUnlock).toHaveBeenCalledWith({
      enabled: true,
      credentialId: 'cid',
      encryptedPassword: 'ep',
      iv: 'iv',
    });
    expect(mockSetUnlockPreferredMethod).toHaveBeenCalledWith('biometric');
    expect(mockFinishSetup).toHaveBeenCalled();
  });

  test('debug builds keep test enrollment', async () => {
    process.env.DEBUG = '1';
    mockGetPreference.mockResolvedValue(false);
    await mountAndFill();
    await act(async () => {
      await captured.confirm?.onClick();
    });
    expect(mockCreatePayload).toHaveBeenCalledWith('Passw0rd!');
    expect(mockSetBiometricUnlock).toHaveBeenCalled();
  });

  test('wrong password still blocks before any credential work', async () => {
    mockGetPreference.mockResolvedValue(true);
    mockVerifyPassword.mockRejectedValue(new Error('bad password'));
    await mountAndFill();
    await act(async () => {
      await captured.confirm?.onClick();
    });
    expect(mockCreatePayload).not.toHaveBeenCalled();
    expect(mockSetBiometricUnlock).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('bad password');
  });
});
