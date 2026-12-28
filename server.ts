import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import next from 'next';

function getArgValue(flag: string, shortFlag?: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === flag || (shortFlag && arg === shortFlag)) {
      return args[i + 1];
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.slice(flag.length + 1);
    }
  }
  return undefined;
}

const portArg = getArgValue('--port', '-p');
const hostArg = getArgValue('--host', '-H') ?? getArgValue('--hostname');

const parsedPort = Number(portArg ?? process.env.PORT ?? 3000);
const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;
const hostname = hostArg || '0.0.0.0';

const hasProdBuild = fs.existsSync(path.join(process.cwd(), '.next', 'BUILD_ID'));
const isExplicitDev = process.argv.includes('--dev') || process.env.NODE_ENV === 'development';
const dev = isExplicitDev || (process.env.NODE_ENV !== 'production' && !hasProdBuild);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    const upgradeHandler = app.getUpgradeHandler();
    const server = http.createServer((req, res) => {
      handle(req, res).catch((err: unknown) => {
        console.error('Error handling request:', err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.end('Internal Server Error');
        }
      });
    });

    server.on('upgrade', (req, socket, head) => {
      upgradeHandler(req, socket, head).catch(() => {
        socket.destroy();
      });
    });

    const onListen = () => {
      console.log(`Ready on http://${hostname}:${port} (dev=${dev})`);
    };

    if (hostArg) {
      server.listen(port, hostArg, onListen);
    } else {
      server.listen(port, onListen);
    }

    const shutdown = () => {
      server.close(() => {
        process.exit(0);
      });
      setTimeout(() => process.exit(0), 2000).unref();
    };

    process.on('SIGTERM', shutdown);
    process.on('SIGINT', shutdown);
  })
  .catch((err: unknown) => {
    console.error('Failed to prepare Next.js server:', err);
    process.exit(1);
  });
