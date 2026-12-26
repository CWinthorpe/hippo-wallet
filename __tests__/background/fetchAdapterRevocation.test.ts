/**
 * @jest-environment node
 */
import { readFileSync } from 'fs';
import path from 'path';

var mockState: any;
var mockListeners: Set<() => void>;

jest.mock('background/service/remoteDataPolicy', () => {
  mockState = {
    allowed: true,
    contactGate: null as null | { promise: Promise<void>; resolve: () => void },
    listeners: new Set<() => void>(),
  };
  mockListeners = mockState.listeners;
  return {
    __esModule: true,
    default: {
      assertRequestAllowed: jest.fn(() => {
        if (!mockState.allowed) throw new Error('REMOTE_DATA_DISABLED');
      }),
      recordRequestContact: jest.fn(() =>
        mockState.contactGate
          ? mockState.contactGate.promise
          : Promise.resolve()
      ),
      onPolicyChange: jest.fn((listener: () => void) => {
        mockState.listeners.add(listener);
        return () => mockState.listeners.delete(listener);
      }),
    },
    isKnownRabbyOrDeBankUrl: (url: string) => url.includes('api.rabby.io'),
  };
});

import fetchAdapter, {
  consentAwareFetch,
} from '@/services/openapi/fetchAdapter';

describe('remote-data revocation dispatch gate', () => {
  beforeEach(() => {
    mockState.allowed = true;
    mockState.contactGate = null;
    (globalThis as any).fetch = jest.fn().mockResolvedValue(
      new Response('{}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );
  });

  test('does not dispatch a feedback upload after consent is revoked during the contact-log write', async () => {
    let resolveContact!: () => void;
    mockState.contactGate = {
      promise: new Promise<void>((resolve) => {
        resolveContact = resolve;
      }),
      resolve: () => resolveContact(),
    };

    const pending = fetchAdapter({
      url: 'https://api.rabby.io/v1/feedback',
      method: 'post',
      data: '{}',
      headers: {},
    } as any);

    await Promise.resolve();
    mockState.allowed = false;
    mockState.listeners.forEach((listener) => listener());
    resolveContact();

    await expect(pending as any).rejects.toThrow('REMOTE_DATA_DISABLED');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('propagates redirect:error to the underlying Request so signed broadcasts cannot follow redirects', async () => {
    let captured: any;
    (globalThis as any).fetch = jest.fn().mockImplementation((request: any) => {
      captured = request;
      return Promise.resolve(
        new Response('{}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
    });

    await fetchAdapter({
      url: 'https://rpc.example',
      method: 'post',
      data: '{"jsonrpc":"2.0"}',
      headers: { 'content-type': 'application/json' },
      redirect: 'error',
    } as any);

    expect(captured.redirect).toBe('error');
  });

  test('ordinary consent-gated requests default to redirect rejection (no unconsented destination)', async () => {
    let captured: any;
    (globalThis as any).fetch = jest.fn().mockImplementation((request: any) => {
      captured = request;
      return Promise.resolve(
        new Response('{}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
    });

    const result = (await fetchAdapter({
      url: 'https://api.rabby.io/v1/user/total_balance',
      method: 'get',
      headers: {},
    } as any)) as any;

    expect(result.status).toBe(200);
    expect(captured.redirect).toBe('error');
  });

  test('dispatches when consent stays allowed', async () => {
    const result = (await fetchAdapter({
      url: 'https://api.rabby.io/v1/feedback',
      method: 'post',
      data: '{}',
      headers: {},
    } as any)) as any;

    expect(result.status).toBe(200);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  test('consent-aware multipart upload blocks a feedback upload after revocation during the contact write', async () => {
    let resolveContact!: () => void;
    mockState.contactGate = {
      promise: new Promise<void>((resolve) => {
        resolveContact = resolve;
      }),
      resolve: () => resolveContact(),
    };

    const pending = consentAwareFetch(
      'https://api.rabby.io/v1/feedback/app/upload',
      { method: 'POST', body: new FormData() }
    );

    await Promise.resolve();
    mockState.allowed = false;
    mockState.listeners.forEach((listener) => listener());
    resolveContact();

    await expect(pending).rejects.toThrow('REMOTE_DATA_DISABLED');
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  test('consent-aware multipart upload dispatches when Feedback consent stays allowed and rejects redirects', async () => {
    let captured: any;
    (globalThis as any).fetch = jest.fn().mockImplementation((request: any) => {
      captured = request;
      return Promise.resolve(
        new Response('{"image_url":"https://example/image.png"}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
    });

    const response = await consentAwareFetch(
      'https://api.rabby.io/v1/feedback/app/upload',
      { method: 'POST', body: new FormData() }
    );

    expect(response.status).toBe(200);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(captured.redirect).toBe('error');
  });

  test('policy change aborts an in-flight request', async () => {
    (globalThis as any).fetch = jest.fn().mockImplementation((request: any) => {
      return new Promise((_resolve, reject) => {
        request.signal.addEventListener('abort', () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        });
      });
    });

    const pending = fetchAdapter({
      url: 'https://api.rabby.io/v1/feedback',
      method: 'post',
      data: '{}',
      headers: {},
    } as any);

    await new Promise((resolve) => setTimeout(resolve, 0));
    mockState.listeners.forEach((listener) => listener());

    await expect(pending as any).rejects.toMatchObject({ code: 'ERR_CANCELED' });
  });

  test('password reset and keyring locks revoke remote-data consent before cleanup yields', () => {
    const wallet = readFileSync(
      path.resolve(__dirname, '../../src/background/controller/wallet.ts'),
      'utf8'
    );
    const background = readFileSync(
      path.resolve(__dirname, '../../src/background/index.ts'),
      'utf8'
    );

    expect(wallet).toMatch(
      /resetPassword = async[\s\S]*?remoteDataPolicyService\.lock\(\)/
    );
    expect(wallet).toMatch(
      /lockWallet = async[\s\S]*?remoteDataPolicyService\.lock\(\)[\s\S]*?keyringService\.setLocked\(/
    );
    expect(background).toMatch(
      /keyringService\.on\('resetPassword'[\s\S]*?remoteDataPolicyService\.lock\(\)/
    );
    expect(background).toMatch(
      /keyringService\.on\('locking'[\s\S]*?remoteDataPolicyService\.lock\(\)/
    );

    const uploader = wallet.slice(
      wallet.indexOf('uploadRemoteFeedbackImage'),
      wallet.indexOf('getCowSwapQuote')
    );
    expect(uploader).toContain('consentAwareFetch(');
    expect(uploader).not.toContain('fetch(');
  });
});
