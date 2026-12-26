import { renderHook, render, act } from '@testing-library/react';
import React from 'react';
import { readFileSync } from 'fs';
import path from 'path';
import { useLoadTxRequests } from '@/ui/views/TransactionHistory/hooks';

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
jest.mock('ui/assets', () => ({
  SvgPendingSpin: () => null,
}));
import { TransactionPendingTag } from '@/ui/views/TransactionHistory/components/TransactionPendingTag';

const legacyPending = {
  chainId: 1,
  nonce: 1,
  isPending: true,
  txs: [
    {
      rawTx: { chainId: 1, nonce: '0x1' },
      createdAt: 0,
      isCompleted: false,
      failed: false,
      reqId: 'legacy-relay-id',
    },
  ],
} as any;

const ordinaryPending = {
  chainId: 1,
  nonce: 2,
  isPending: true,
  txs: [
    {
      rawTx: { chainId: 1, nonce: '0x2' },
      createdAt: 0,
      isCompleted: false,
      failed: false,
      hash: '0xordinary',
    },
  ],
} as any;

describe('Signed Activity relay status polling removal', () => {
  test('issues zero relay requests for ordinary and legacy pending records', async () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = jest.fn();
    globalThis.fetch = fetchMock as any;
    try {
      const { result } = renderHook(() =>
        useLoadTxRequests([legacyPending, ordinaryPending])
      );

      await act(async () => {
        await result.current.reloadTxRequests();
      });

      expect(result.current.txRequests).toEqual({});
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('pending tag renders without any relay status request or popover', () => {
    const originalFetch = globalThis.fetch;
    const fetchMock = jest.fn();
    globalThis.fetch = fetchMock as any;
    try {
      const { container } = render(
        React.createElement(TransactionPendingTag, { item: legacyPending })
      );
      expect(container.textContent).toContain(
        'page.activities.signedTx.status.pending'
      );
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  test('the hook contains no legacy relay-status request or polling', () => {
    const source = readFileSync(
      path.resolve(
        __dirname,
        '../../src/ui/views/TransactionHistory/hooks/index.ts'
      ),
      'utf8'
    );
    expect(source).not.toContain('getTxRequests');
    expect(source).not.toContain('get_tx_requests');
    expect(source).not.toContain('pollingInterval');
    expect(source).not.toContain('useRequest');
  });
});
