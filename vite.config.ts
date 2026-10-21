import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import net from 'net';

function roverTcpPlugin(): Plugin {
  let tcpClient: net.Socket | null = null;
  const sseClients = new Set<any>();
  let lastPacket: string | null = null;
  let isConnected = false;
  let currentHost = '192.168.4.1';
  let currentPort = 5000;
  let lastError: string | null = null;

  function broadcast(data: string) {
    lastPacket = data;
    for (const client of sseClients) {
      try {
        client.write(`data: ${data}\n\n`);
      } catch {
        // ignore client write error
      }
    }
  }

  function connectToRover(host = '192.168.4.1', port = 5000) {
    currentHost = host;
    currentPort = port;
    lastError = null;

    // If socket is already connected or currently connecting, do not re-create
    if (tcpClient && !tcpClient.destroyed && (isConnected || (tcpClient as any).connecting)) {
      return;
    }

    if (tcpClient) {
      try {
        tcpClient.destroy();
      } catch {
        // ignore destroy error
      }
      tcpClient = null;
      isConnected = false;
    }

    const socket = new net.Socket();
    tcpClient = socket;

    // 3 second connection timeout to prevent hanging sockets
    socket.setTimeout(3000);

    socket.connect(port, host, () => {
      isConnected = true;
      lastError = null;
      socket.setTimeout(0); // clear timeout once connected
      console.log(`[RoverBridge] TCP Connected to ESP32 at ${host}:${port}`);
      broadcast(JSON.stringify({ _status: 'connected', host, port }));
    });

    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        const s = trimmed.indexOf('{');
        const e = trimmed.lastIndexOf('}');
        if (s >= 0 && e > s) {
          const jsonStr = trimmed.substring(s, e + 1);
          broadcast(jsonStr);
        }
      }
    });

    socket.on('timeout', () => {
      lastError = `Connection timeout to ${host}:${port}`;
      isConnected = false;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      broadcast(JSON.stringify({ _status: 'disconnected', error: lastError, host, port }));
    });

    socket.on('error', (err) => {
      lastError = err.message;
      isConnected = false;
      try {
        socket.destroy();
      } catch {
        // ignore
      }
      broadcast(JSON.stringify({ _status: 'disconnected', error: err.message, host, port }));
    });

    socket.on('close', () => {
      if (isConnected) {
        console.log('[RoverBridge] TCP Socket closed');
      }
      tcpClient = null;
      isConnected = false;
      broadcast(JSON.stringify({ _status: 'disconnected', host, port }));
    });
  }

  return {
    name: 'rover-tcp-bridge',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();

        // 1. Status endpoint
        if (req.url === '/api/rover/status' && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              connected: isConnected,
              host: currentHost,
              port: currentPort,
              lastError,
            })
          );
          return;
        }

        // 2. Connect endpoint
        if (req.url.startsWith('/api/rover/connect') && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => (body += chunk));
          req.on('end', () => {
            try {
              const params = body ? JSON.parse(body) : {};
              const host = params.host || currentHost || '192.168.4.1';
              const port = Number(params.port) || currentPort || 5000;
              connectToRover(host, port);
              res.writeHead(200, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ status: 'connecting', host, port }));
            } catch {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid JSON body' }));
            }
          });
          return;
        }

        // 3. Disconnect endpoint
        if (req.url === '/api/rover/disconnect' && req.method === 'POST') {
          if (tcpClient) {
            tcpClient.destroy();
            tcpClient = null;
          }
          isConnected = false;
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'disconnected' }));
          return;
        }

        // 4. Command endpoint: sends 'F', 'B', 'L', 'R', 'S'
        if (req.url === '/api/rover/command' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => (body += chunk));
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              const cmd = String(parsed.command || 'S').toUpperCase();

              if (tcpClient && !tcpClient.destroyed && (isConnected || tcpClient.writable)) {
                tcpClient.write(cmd + '\n');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, sent: cmd, host: currentHost }));
              } else {
                connectToRover(currentHost, currentPort);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(
                  JSON.stringify({
                    success: false,
                    warning: `Connecting TCP bridge to ${currentHost}:${currentPort}... Re-dispatching...`,
                    sent: cmd,
                  })
                );
              }
            } catch {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid JSON body' }));
            }
          });
          return;
        }

        // 5. SSE stream endpoint for real-time telemetry
        if (req.url === '/api/rover/stream') {
          res.writeHead(200, {
            'Content-Type': 'text/event-stream',
            'Cache-Control': 'no-cache',
            Connection: 'keep-alive',
          });
          res.write('\n');
          sseClients.add(res);

          if (lastPacket) {
            res.write(`data: ${lastPacket}\n\n`);
          }

          req.on('close', () => {
            sseClients.delete(res);
          });
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), roverTcpPlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
});
