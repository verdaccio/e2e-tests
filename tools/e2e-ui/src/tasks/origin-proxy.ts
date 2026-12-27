// No `node:` prefix: specs import this package too, and the webpack bundled
// with Cypress rejects that scheme.
import http, { type Server } from 'http';
import type { AddressInfo } from 'net';

/** Host the registry sees by default; `.invalid` never resolves. */
export const DEFAULT_INTERNAL_HOST = 'registry.internal.invalid:4873';

export interface OriginProxyInput {
  /** Identifies the proxy; starting the same name again reuses its port. */
  name: string;
  /** Registry to forward to. Defaults to the URL given to `setupVerdaccioTasks`. */
  target?: string;
  /** `Host` header sent to the registry, or `false` to keep the browser's. */
  host?: string | false;
  /** Value of `X-Forwarded-Proto` sent to the registry. Not sent by default. */
  forwardedProto?: 'http' | 'https';
  /** Path prefix that only the proxy knows: it is removed before forwarding. */
  stripPrefix?: string;
}

export interface OriginProxyResult {
  /** URL to open in the browser, with `stripPrefix` and without a trailing slash. */
  url: string;
  /** Origin the registry derives from the request, the one that must not reach the browser. */
  serverOrigin: string;
}

interface RunningProxy {
  server: Server;
  input: OriginProxyInput & { target: string };
}

const proxies = new Map<string, RunningProxy>();

function handleRequest(name: string): http.RequestListener {
  return (request, response) => {
    const { target, host, forwardedProto, stripPrefix = '' } = proxies.get(name)!.input;
    let path = request.url ?? '/';
    if (stripPrefix) {
      if (path !== stripPrefix && !path.startsWith(`${stripPrefix}/`)) {
        response.writeHead(404).end(`outside ${stripPrefix}`);
        return;
      }
      path = path.slice(stripPrefix.length) || '/';
    }

    const { hostname, port } = new URL(target);
    const headers = { ...request.headers };
    if (host !== false) headers.host = host ?? DEFAULT_INTERNAL_HOST;
    if (forwardedProto) headers['x-forwarded-proto'] = forwardedProto;

    const upstream = http.request(
      { hostname, port, method: request.method, path, headers },
      (reply) => {
        response.writeHead(reply.statusCode ?? 502, reply.headers);
        reply.pipe(response);
      }
    );
    upstream.on('error', (error) => {
      if (response.headersSent) response.destroy(error);
      else response.writeHead(502).end(error.message);
    });
    response.on('close', () => upstream.destroy());
    request.pipe(upstream);
  };
}

/**
 * Start a reverse proxy on a free local port that hides the browser's address
 * from the registry, like a sidecar or an ingress does.
 *
 * Cypress may run `before` hooks again when a visit changes the origin, so
 * calling this twice with the same name keeps the port and updates the options.
 */
export async function startOriginProxy(
  input: OriginProxyInput & { target: string }
): Promise<OriginProxyResult> {
  let proxy = proxies.get(input.name);
  if (proxy) {
    proxy.input = input;
  } else {
    proxy = { server: http.createServer(handleRequest(input.name)), input };
    const { server } = proxy;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    // never keep the Cypress process alive if a run is interrupted
    server.unref();
    proxies.set(input.name, proxy);
  }

  const address = `127.0.0.1:${(proxy.server.address() as AddressInfo).port}`;
  const serverHost = input.host === false ? address : (input.host ?? DEFAULT_INTERNAL_HOST);
  return {
    url: `http://${address}${input.stripPrefix ?? ''}`,
    serverOrigin: `${input.forwardedProto ?? 'http'}://${serverHost}`,
  };
}

/** Stop every proxy. Safe to call when none is running. */
export async function stopOriginProxies(): Promise<void> {
  const running = [...proxies.values()];
  proxies.clear();
  await Promise.all(
    running.map(({ server }) => {
      server.closeAllConnections();
      return new Promise<void>((resolve) => server.close(() => resolve()));
    })
  );
}
