/**
 * A room API that answers "no such room" to everything, for Play-page tests
 * that drive a room over the in-memory loopback instead. Override the calls
 * a test cares about.
 */

import type { RemoteApi } from '../remote/api';

export function fakeApi(overrides: Partial<RemoteApi> = {}): RemoteApi {
  return {
    createRoom: vi.fn(() => Promise.reject(new Error('unused'))),
    getRoom: vi.fn(() => Promise.resolve(null)),
    joinRoom: vi.fn(() => Promise.resolve(null)),
    cancelRoom: vi.fn(() => Promise.resolve('cancelled' as const)),
    ...overrides,
  };
}
