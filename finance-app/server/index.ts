import { CachingMarketDataProvider } from './cachingProvider';
import { createApp } from './app';
import { createYahooClient } from './yahooClient';
import { YahooMarketDataProvider } from './yahooProvider';

// Loopback only: this proxy must never be reachable from other machines.
const HOST = '127.0.0.1';
const port = Number(process.env.API_PORT ?? 8787);

if (!Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('API_PORT must be an integer between 1024 and 65535');
}

const provider = new CachingMarketDataProvider(new YahooMarketDataProvider(createYahooClient()));
const server = createApp(provider);

server.requestTimeout = 15_000;
server.headersTimeout = 10_000;

server.listen(port, HOST, () => {
  console.log(JSON.stringify({ level: 'info', msg: 'api listening', host: HOST, port }));
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
