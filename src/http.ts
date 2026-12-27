import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';

export const USER_AGENT =
  'FreeGamesMultiStore/0.1 (+https://apify.com/free-games-multi-store; public-data-bot)';
export const REQUEST_TIMEOUT_MS = 15_000;

const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

export interface FetchJsonOptions {
  timeoutMs?: number;
  /**
   * Optional IPv4 address to connect to while keeping TLS SNI and Host equal to
   * the original hostname. Useful in environments where DNS for a store is
   * unavailable (local testing) without changing the request target.
   */
  connectIp?: string;
}

/**
 * Performs a single bounded GET request and parses the body as JSON.
 * Rejects on non-2xx responses, timeouts, oversized bodies or invalid JSON.
 */
export function fetchJson(url: string, options: FetchJsonOptions = {}): Promise<unknown> {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return Promise.reject(new Error(`Unsupported protocol: ${parsed.protocol}`));
  }

  const timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS;
  const requestFn = parsed.protocol === 'https:' ? httpsRequest : httpRequest;
  const port = parsed.port ? Number(parsed.port) : undefined;
  const headers: Record<string, string> = {
    'User-Agent': USER_AGENT,
    Accept: 'application/json,text/plain,*/*',
    'Accept-Language': 'en-US,en;q=0.9',
  };

  let hostname = parsed.hostname;
  let servername: string | undefined;
  if (options.connectIp) {
    hostname = options.connectIp;
    servername = parsed.hostname;
    headers.Host = parsed.hostname;
  }

  return new Promise((resolve, reject) => {
    const request = requestFn(
      {
        protocol: parsed.protocol,
        hostname,
        port,
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers,
        servername,
        signal: AbortSignal.timeout(timeoutMs),
      },
      (response) => {
        const statusCode = response.statusCode ?? 0;
        const chunks: Buffer[] = [];
        let totalBytes = 0;

        response.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_RESPONSE_BYTES) {
            request.destroy(new Error(`Response exceeded ${MAX_RESPONSE_BYTES} bytes`));
            return;
          }
          chunks.push(chunk);
        });

        response.on('error', reject);

        response.on('end', () => {
          if (statusCode < 200 || statusCode >= 300) {
            reject(new Error(`HTTP ${statusCode} from ${parsed.hostname}`));
            return;
          }

          try {
            const body = decodeBody(Buffer.concat(chunks), response.headers['content-encoding']);
            const text = body.toString('utf8');
            resolve(JSON.parse(text) as unknown);
          } catch (error) {
            reject(new Error(`Invalid JSON response from ${parsed.hostname}: ${errorMessage(error)}`));
          }
        });
      },
    );

    request.on('error', (error) => {
      reject(new Error(`Request to ${parsed.hostname} failed: ${errorMessage(error)}`));
    });
    request.end();
  });
}

function decodeBody(body: Buffer, contentEncoding: string | string[] | undefined): Buffer {
  const encoding = Array.isArray(contentEncoding)
    ? contentEncoding.join(',').toLowerCase()
    : (contentEncoding ?? '').toLowerCase();

  if (encoding.includes('gzip')) return gunzipSync(body);
  if (encoding.includes('deflate')) return inflateSync(body);
  if (encoding.includes('br')) return brotliDecompressSync(body);
  return body;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
