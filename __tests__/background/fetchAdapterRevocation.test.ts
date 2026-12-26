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

import fetchAdapter from '@/services/openapi/fetchAdapter';

describe('remote-data revocation dispatch gate', () => {
  beforeEach(() => {
    mockState.allowed = true;
    mockState.contactGate = null;
    mockState.listeners.clear();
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

  test('password reset revokes remote-data consent at both reset boundaries', () => {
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
    expect(background).toMatch(
      /keyringService\.on\('resetPassword'[\s\S]*?remoteDataPolicyService\.lock\(\)/
    );
  });
});
