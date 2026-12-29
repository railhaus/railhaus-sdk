// @railhaus/sdk/viem: a viem transport for a Railhaus chain. viem is an optional peer dependency.
import { http, type HttpTransport, type HttpTransportConfig } from 'viem';
import { endpoint, type ChainRef, type EndpointOptions } from './index.js';

export interface RailhausTransportOptions extends EndpointOptions {
  /** Passed to viem's `http()` (batch, retryCount, timeout, ...). Headers you set in fetchOptions are kept. */
  http?: HttpTransportConfig;
}

/**
 * viem's `http()` transport pointed at a Railhaus chain. The key travels in a header, never in the URL.
 *
 *   const client = createPublicClient({ transport: railhausTransport('base', { key: process.env.RAILHAUS_KEY }) })
 */
export function railhausTransport(ref: ChainRef, opts: RailhausTransportOptions = {}): HttpTransport {
  const { http: cfg = {}, ...rest } = opts;
  const e = endpoint(ref, rest);
  const own = new Headers((cfg.fetchOptions?.headers ?? {}) as HeadersInit);
  for (const [k, v] of Object.entries(e.headers)) own.set(k, v);
  const headers: Record<string, string> = {};
  own.forEach((v, k) => { headers[k] = v; });
  return http(e.url, { ...cfg, fetchOptions: { ...(cfg.fetchOptions ?? {}), headers } });
}
