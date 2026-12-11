/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import express from 'express';
import type { Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import type { RawData } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolvePort(): number {
  const portFlagIndex = process.argv.indexOf('--port');
  if (portFlagIndex !== -1 && process.argv[portFlagIndex + 1]) {
    const cliPort = Number(process.argv[portFlagIndex + 1]);
    if (Number.isInteger(cliPort) && cliPort > 0) return cliPort;
  }
  return Number(process.env.PORT || 3000);
}

const PORT = resolvePort();
const AI_UPSTREAM_URL = (
  process.env.AI_UPSTREAM_URL || 'https://apim-kisandost-dev.azure-api.net'
).replace(/\/$/, '');
const BACKEND_UPSTREAM_URL = (
  process.env.BACKEND_UPSTREAM_URL || 'https://ksheerabdidairy.com'
).replace(/\/$/, '');
const AI_WS_UPSTREAM_URL = (
  process.env.AI_WS_UPSTREAM_URL || AI_UPSTREAM_URL.replace(/^http/i, 'ws')
).replace(/\/$/, '');
const AI_WS_FALLBACK_URL = (
  process.env.AI_WS_FALLBACK_URL || BACKEND_UPSTREAM_URL.replace(/^http/i, 'ws')
).replace(/\/$/, '');

function toValidCloseCode(code?: number): number | undefined {
  if (typeof code !== 'number') return undefined;
  if (code === 1000 || (code >= 3000 && code <= 4999)) return code;
  return undefined;
}

function readRawRequestBody(req: Request): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer | string) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function proxyToUpstream(
  req: Request,
  res: Response,
  upstreamBaseUrl: string,
  timeoutMs: number,
  serviceLabel: string
): Promise<void> {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept, Authorization');
    res.status(204).end();
    return;
  }

  const upstreamUrl = `${upstreamBaseUrl}${req.originalUrl}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const hasBody = !['GET', 'HEAD'].includes(req.method.toUpperCase());
    const headers: Record<string, string> = {
      accept: req.headers.accept || '*/*',
    };

    const forwardHeaders = [
      'authorization',
      'content-type',
    ] as const;
    for (const headerName of forwardHeaders) {
      const value = req.headers[headerName];
      if (typeof value === 'string' && value) {
        headers[headerName] = value;
      }
    }

    const rawBody = hasBody ? await readRawRequestBody(req) : undefined;

    const upstreamRes = await fetch(upstreamUrl, {
      method: req.method,
      headers,
      body: hasBody && rawBody && rawBody.length > 0 ? new Uint8Array(rawBody) : undefined,
      signal: controller.signal,
    });

    const contentType = upstreamRes.headers.get('content-type');
    if (contentType) {
      res.setHeader('Content-Type', contentType);
    }
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');

    res.status(upstreamRes.status);

    if (upstreamRes.status === 204 || upstreamRes.status === 304) {
      res.end();
      return;
    }

    const arrayBuf = await upstreamRes.arrayBuffer();
    if (!res.getHeader('content-type')) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.send(Buffer.from(arrayBuf));
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    res.status(isTimeout ? 504 : 502).json({
      success: false,
      message: isTimeout
        ? `${serviceLabel} request timed out.`
        : err instanceof Error && err.message
          ? `Unable to reach ${serviceLabel}: ${err.message}`
          : `Unable to reach ${serviceLabel}.`,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('etag', false);

  // Mount same-origin proxies BEFORE express.json() so both JSON and multipart/form-data uploads stream intact
  app.use('/ai', (req: Request, res: Response) => {
    void proxyToUpstream(req, res, AI_UPSTREAM_URL, 90_000, 'AI advisory service');
  });

  app.use('/api', (req: Request, res: Response) => {
    void proxyToUpstream(req, res, BACKEND_UPSTREAM_URL, 45_000, 'backend API service');
  });

  app.use(express.json({ limit: '2mb' }));

  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });

  // WebSocket proxy for /ai/* (e.g. /ai/api/v1/voice/ws -> wss://apim-kisandost-dev.azure-api.net/ai/api/v1/voice/ws)
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const reqUrl = req.url || '';
    if (!reqUrl.startsWith('/ai/')) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      const primaryTarget = `${AI_WS_UPSTREAM_URL}${reqUrl}`;
      const fallbackTarget = `${AI_WS_FALLBACK_URL}${reqUrl}`;
      const pendingMessages: Array<{ data: RawData; isBinary: boolean }> = [];
      let upstreamOpen = false;
      let activeUpstream: WebSocket | null = null;
      let fallbackTriggered = false;

      const connectUpstream = (targetUrl: string, allowFallback: boolean) => {
        const upstreamWs = new WebSocket(targetUrl);
        activeUpstream = upstreamWs;

        upstreamWs.on('open', () => {
          if (activeUpstream !== upstreamWs) {
            upstreamWs.close();
            return;
          }
          upstreamOpen = true;
          while (pendingMessages.length > 0 && upstreamWs.readyState === WebSocket.OPEN) {
            const item = pendingMessages.shift()!;
            upstreamWs.send(item.data, { binary: item.isBinary });
          }
        });

        upstreamWs.on('message', (data: RawData, isBinary: boolean) => {
          if (activeUpstream !== upstreamWs) return;
          if (clientWs.readyState === WebSocket.OPEN) {
            clientWs.send(data, { binary: isBinary });
          }
        });

        upstreamWs.on('unexpected-response', (_wsReq, wsRes) => {
          if (activeUpstream !== upstreamWs) return;
          if (allowFallback && !fallbackTriggered && fallbackTarget !== targetUrl && wsRes.statusCode === 404) {
            fallbackTriggered = true;
            console.warn(
              `[VoiceWS Proxy] Primary ${targetUrl} returned HTTP ${wsRes.statusCode}; falling back to ${fallbackTarget}`
            );
            upstreamWs.removeAllListeners();
            upstreamWs.terminate();
            connectUpstream(fallbackTarget, false);
            return;
          }
          console.error(
            `[VoiceWS Proxy] Unexpected HTTP ${wsRes.statusCode} for ${targetUrl}`
          );
          if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
            clientWs.close(1011, `Voice backend returned HTTP ${wsRes.statusCode}`);
          }
        });

        upstreamWs.on('error', (err) => {
          if (activeUpstream !== upstreamWs) return;
          if (allowFallback && !fallbackTriggered && !upstreamOpen && fallbackTarget !== targetUrl) {
            fallbackTriggered = true;
            console.warn(
              `[VoiceWS Proxy] Primary ${targetUrl} error (${err.message}); falling back to ${fallbackTarget}`
            );
            upstreamWs.removeAllListeners();
            upstreamWs.terminate();
            connectUpstream(fallbackTarget, false);
            return;
          }
          console.error(`[VoiceWS Proxy] Upstream error for ${targetUrl}:`, err.message);
          if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
            clientWs.close(1011, 'Voice backend connection error');
          }
        });

        upstreamWs.on('close', (code, reason) => {
          if (activeUpstream !== upstreamWs) return;
          if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
            const validCode = toValidCloseCode(code);
            if (validCode) {
              clientWs.close(validCode, reason.toString().slice(0, 120));
            } else {
              clientWs.close();
            }
          }
        });
      };

      clientWs.on('message', (data: RawData, isBinary: boolean) => {
        if (upstreamOpen && activeUpstream && activeUpstream.readyState === WebSocket.OPEN) {
          activeUpstream.send(data, { binary: isBinary });
        } else if (!activeUpstream || activeUpstream.readyState === WebSocket.CONNECTING) {
          pendingMessages.push({ data, isBinary });
        }
      });

      clientWs.on('error', (err) => {
        console.error('[VoiceWS Proxy] Client socket error:', err.message);
        if (activeUpstream && (activeUpstream.readyState === WebSocket.OPEN || activeUpstream.readyState === WebSocket.CONNECTING)) {
          activeUpstream.close(1011);
        }
      });

      clientWs.on('close', (code, reason) => {
        if (activeUpstream && (activeUpstream.readyState === WebSocket.OPEN || activeUpstream.readyState === WebSocket.CONNECTING)) {
          const validCode = toValidCloseCode(code);
          if (validCode) {
            activeUpstream.close(validCode, reason.toString().slice(0, 120));
          } else {
            activeUpstream.close();
          }
        }
      });

      connectUpstream(primaryTarget, true);
    });
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
