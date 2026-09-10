import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import net from 'net';

function roverTcpPlugin(): Plugin {
  let tcpClient: net.Socket | null = null;
  const sseClients = new Set<any>();
  let lastPacket: string | null = null;

  function broadcast(data: string) {
    lastPacket = data;
    for (const client of sseClients) {
      client.write(`data: ${data}\n\n`);
    }
  }

  function connectToRover(host = '192.168.4.1', port = 5000) {
    if (tcpClient) {
      tcpClient.destroy();
      tcpClient = null;
    }

    const socket = new net.Socket();
    tcpClient = socket;

    socket.connect(port, host, () => {
      console.log(`[RoverBridge] Connected to ESP32 at ${host}:${port}`);
      broadcast(JSON.stringify({ _status: 'connected', host, port }));
    });

    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          broadcast(trimmed);
        }
      }
    });

    socket.on('error', (err) => {
      console.warn(`[RoverBridge] TCP Socket error (${host}:${port}):`, err.message);
      broadcast(JSON.stringify({ _status: 'disconnected', error: err.message }));
    });

    socket.on('close', () => {
      console.log('[RoverBridge] TCP Socket closed');
      tcpClient = null;
      broadcast(JSON.stringify({ _status: 'disconnected' }));
    });
  }

  return {
    name: 'rover-tcp-bridge',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url) return next();

        // 1. Connect endpoint
        if (req.url.startsWith('/api/rover/connect') && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => (body += chunk));
          req.on('end', () => {
            try {
              const params = body ? JSON.parse(body) : {};
              const host = params.host || '192.168.4.1';
              const port = Number(params.port) || 5000;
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

        // 2. Disconnect endpoint
        if (req.url === '/api/rover/disconnect' && req.method === 'POST') {
          if (tcpClient) {
            tcpClient.destroy();
            tcpClient = null;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'disconnected' }));
          return;
        }

        // 3. Command endpoint: sends 'F', 'B', 'L', 'R', 'S'
        if (req.url === '/api/rover/command' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => (body += chunk));
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              const cmd = String(parsed.command || 'S').toUpperCase();
              if (tcpClient && !tcpClient.destroyed) {
                tcpClient.write(cmd + '\n');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ sent: cmd }));
              } else {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ warning: 'Rover not connected via TCP bridge', sent: cmd }));
              }
            } catch {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Invalid JSON body' }));
            }
          });
          return;
        }

        // 4. SSE stream endpoint for real-time telemetry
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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), roverTcpPlugin()],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
});
