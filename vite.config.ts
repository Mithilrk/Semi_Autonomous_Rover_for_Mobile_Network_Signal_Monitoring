import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import net from 'net';

function roverTcpPlugin(): Plugin {
  let tcpClient: net.Socket | null = null;
  const sseClients = new Set<any>();
  let lastTelemetryPacket: string | null = null;
  let isConnected = false;
  let shouldAutoReconnect = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let currentHost = '192.168.4.1';
  let currentPort = 5000;
  let lastError: string | null = null;

  function broadcast(data: string, isTelemetry = false) {
    if (isTelemetry) {
      lastTelemetryPacket = data;
    }
    for (const client of sseClients) {
      try {
        client.write(`data: ${data}\n\n`);
      } catch {
        // ignore client write error
      }
    }
  }

  function clearReconnectTimer() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function scheduleReconnect() {
    clearReconnectTimer();
    if (!shouldAutoReconnect) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (shouldAutoReconnect && !isConnected) {
        connectToRover(currentHost, currentPort, false);
      }
    }, 3000);
  }

  function destroySocket() {
    if (tcpClient) {
      const oldSocket = tcpClient;
      tcpClient = null;
      oldSocket.removeAllListeners();
      try {
        oldSocket.destroy();
      } catch {
        // ignore destroy error
      }
    }
    isConnected = false;
  }

  function connectToRover(host = '192.168.4.1', port = 5000, force = false) {
    clearReconnectTimer();
    currentHost = host;
    currentPort = port;
    lastError = null;

    // If explicitly requested (force=true), tear down any potentially stale half-open socket
    if (force) {
      destroySocket();
    } else if (tcpClient && !tcpClient.destroyed && (isConnected || (tcpClient as any).connecting)) {
      return;
    } else {
      destroySocket();
    }

    const socket = new net.Socket();
    tcpClient = socket;

    // 4 second initial connection timeout
    socket.setTimeout(4000);
    socket.setNoDelay(true);

    socket.connect(port, host, () => {
      if (tcpClient !== socket) return;
      isConnected = true;
      lastError = null;
      // Enable TCP keepalive and a 15s read-inactivity timeout so silent Wi-Fi drops are detected
      socket.setKeepAlive(true, 3000);
      socket.setTimeout(15000);
      console.log(`[RoverBridge] TCP Connected to ESP32 at ${host}:${port}`);
      broadcast(JSON.stringify({ _status: 'connected', host, port }));
    });

    let buffer = '';
    socket.on('data', (chunk) => {
      if (tcpClient !== socket) return;
      buffer += chunk.toString();
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        const s = trimmed.indexOf('{');
        const e = trimmed.lastIndexOf('}');
        if (s >= 0 && e > s) {
          const jsonStr = trimmed.substring(s, e + 1);
          try {
            JSON.parse(jsonStr); // Validate before broadcasting to SSE clients
            broadcast(jsonStr, true);
          } catch {
            // Skip corrupted UART/TCP lines
          }
        }
      }
    });

    socket.on('timeout', () => {
      if (tcpClient !== socket) return;
      lastError = isConnected
        ? `No telemetry from ${host}:${port} for 15s (reconnecting...)`
        : `Connection timeout to ${host}:${port}`;
      destroySocket();
      broadcast(JSON.stringify({ _status: 'disconnected', error: lastError, host, port }));
      scheduleReconnect();
    });

    socket.on('error', (err) => {
      if (tcpClient !== socket) return;
      lastError = err.message;
      destroySocket();
      broadcast(JSON.stringify({ _status: 'disconnected', error: err.message, host, port }));
      scheduleReconnect();
    });

    socket.on('close', () => {
      if (tcpClient !== socket) return;
      if (isConnected) {
        console.log('[RoverBridge] TCP Socket closed');
      }
      destroySocket();
      broadcast(JSON.stringify({ _status: 'disconnected', error: lastError, host, port }));
      scheduleReconnect();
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
              shouldAutoReconnect = true;
              connectToRover(host, port, true);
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
          shouldAutoReconnect = false;
          clearReconnectTimer();
          lastError = null;
          destroySocket();
          broadcast(JSON.stringify({ _status: 'disconnected', host: currentHost, port: currentPort }));
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'disconnected' }));
          return;
        }

        // 4. Command endpoint: sends 'F', 'B', 'L', 'R', 'S', 'H', '4', '2', 'A'
        if (req.url === '/api/rover/command' && req.method === 'POST') {
          let body = '';
          req.on('data', (chunk) => (body += chunk));
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              const cmd = String(parsed.command || 'S').toUpperCase();

              if (tcpClient && !tcpClient.destroyed && isConnected && tcpClient.writable) {
                tcpClient.write(cmd + '\n');
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ success: true, sent: cmd, host: currentHost }));
              } else {
                shouldAutoReconnect = true;
                connectToRover(currentHost, currentPort, false);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(
                  JSON.stringify({
                    success: false,
                    warning: `Connecting TCP bridge to ${currentHost}:${currentPort}...`,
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

          // Send current connection status first, followed by last valid telemetry if available
          res.write(
            `data: ${JSON.stringify({
              _status: isConnected ? 'connected' : 'disconnected',
              host: currentHost,
              port: currentPort,
              error: lastError,
            })}\n\n`
          );
          if (lastTelemetryPacket) {
            res.write(`data: ${lastTelemetryPacket}\n\n`);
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
