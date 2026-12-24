import { once, type EventEmitter } from 'node:events';
import { createServer, type IncomingMessage } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo, Socket } from 'node:net';
import type { Duplex } from 'node:stream';

interface FayeConnection extends EventEmitter {
  send(data: string): void;
  close(): void;
}

interface FayeWebSocket {
  new (request: IncomingMessage, socket: Duplex, head: Buffer): FayeConnection;
  Client: new (url: string) => FayeConnection;
}

describe('Firebase transitives compatibility', () => {
  it('exchanges a text frame over the actual Firebase WebSocket dependency', async () => {
    // Resolve through Firebase's own dependency chain so pnpm isolation is respected.
    // No Firebase credentials or external service are needed.
    const firebaseRequire = createRequire(require.resolve('firebase-admin'));
    const compatRequire = createRequire(firebaseRequire.resolve('@firebase/database-compat'));
    const databaseRequire = createRequire(compatRequire.resolve('@firebase/database'));
    const Faye = databaseRequire('faye-websocket') as FayeWebSocket;

    const sockets = new Set<Socket>();
    const server = createServer();
    server.on('connection', (socket) => {
      sockets.add(socket);
      socket.once('close', () => sockets.delete(socket));
    });
    server.on('upgrade', (request, socket, head) => {
      const connection = new Faye(request, socket, head);
      connection.on('message', (event: { data: string }) => connection.send(event.data));
    });

    let client: FayeConnection | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const listening = once(server, 'listening');
      server.listen(0, '127.0.0.1');
      await listening;

      const { port } = server.address() as AddressInfo;
      client = new Faye.Client(`ws://127.0.0.1:${port}`);
      const connection = client;
      const exchange = async () => {
        await once(connection, 'open');
        const received = once(connection, 'message');
        connection.send('blob-test');
        const [event] = await received;
        expect(event.data).toBe('blob-test');
      };
      const deadline = new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('WebSocket exchange timed out')), 5000);
      });
      await Promise.race([exchange(), deadline]);
    } finally {
      if (timeout) clearTimeout(timeout);
      client?.close();
      for (const socket of sockets) socket.destroy();
      if (server.listening) {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => error ? reject(error) : resolve());
        });
      }
    }
  });
});
