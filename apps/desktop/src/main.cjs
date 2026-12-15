/**
 * murakebe desktop shell.
 *
 * The app is one process pair: this window, and the existing Fastify server
 * running on a private loopback port. Nothing is exposed to the network, and
 * closing the window stops the server.
 */
const { app, BrowserWindow, Menu, shell } = require('electron');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');

const APP_URL_HOST = '127.0.0.1';
const HEALTH_ATTEMPTS = 40;
const HEALTH_INTERVAL = 400;
// /api/health reports the yt-dlp version, which costs a process start.
const HEALTH_TIMEOUT = 8000;

let serverProcess = null;
let mainWindow = null;
let serverPort = 0;
let shuttingDown = false;

function runtimeDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'runtime')
    : path.join(__dirname, '..', 'runtime');
}

function vendorDir() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'vendor')
    : path.join(__dirname, '..', 'vendor');
}

const isWindows = process.platform === 'win32';
const toolFile = (name) => (isWindows ? `${name}.exe` : name);

/**
 * Windows binaries live in `vendor/win32`, the Linux ones in `vendor`. The
 * packaged app keeps that layout too, so the same lookup works unpackaged.
 */
function findTool(name) {
  const file = toolFile(name);
  const candidates = isWindows
    ? [path.join(vendorDir(), 'win32', file), path.join(vendorDir(), file)]
    : [path.join(vendorDir(), file)];
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

/**
 * yt-dlp updates itself in place, so it has to live somewhere writable. The
 * copy inside the package (read-only AppImage) is only a seed.
 */
function seedTool(name) {
  const source = findTool(name);
  const target = path.join(app.getPath('userData'), 'bin', toolFile(name));
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (source) {
      const packed = fs.statSync(source);
      const existing = fs.existsSync(target) ? fs.statSync(target) : null;
      if (!existing || existing.size !== packed.size) {
        fs.copyFileSync(source, target);
        fs.chmodSync(target, 0o755);
      }
      return target;
    }
  } catch (error) {
    console.warn(`could not prepare ${name}:`, error);
  }
  return fs.existsSync(target) ? target : null;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.unref();
    probe.on('error', reject);
    probe.listen(0, APP_URL_HOST, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function waitForHealth(port) {
  return new Promise((resolve, reject) => {
    let attempts = 0;
    const tick = () => {
      attempts += 1;
      const request = http.get(
        { host: APP_URL_HOST, port, path: '/api/health', timeout: HEALTH_TIMEOUT },
        (response) => {
          response.resume();
          if (response.statusCode === 200) {
            resolve();
            return;
          }
          retry();
        },
      );
      request.on('timeout', () => request.destroy());
      request.on('error', retry);
    };
    const retry = () => {
      if (shuttingDown) return;
      if (attempts >= HEALTH_ATTEMPTS) {
        reject(new Error('the local server did not answer'));
        return;
      }
      setTimeout(tick, HEALTH_INTERVAL);
    };
    tick();
  });
}

async function startServer() {
  const entry = path.join(runtimeDir(), 'apps', 'server', 'src', 'server.mjs');
  if (!fs.existsSync(entry)) {
    throw new Error(`missing server bundle at ${entry}. Run "pnpm runtime" first.`);
  }

  serverPort = await freePort();

  const env = {
    ...process.env,
    HOST: APP_URL_HOST,
    PORT: String(serverPort),
    NODE_ENV: 'production',
    ELECTRON_RUN_AS_NODE: '1',
    MURAKABE_AUTO_UPDATE: process.env.MURAKABE_AUTO_UPDATE ?? 'on',
  };

  const ytDlp = seedTool('yt-dlp');
  if (ytDlp) env.YTDLP_PATH = ytDlp;

  const ffmpeg = findTool('ffmpeg');
  if (ffmpeg) env.FFMPEG_PATH = ffmpeg;

  serverProcess = spawn(process.execPath, [entry], {
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const relay = (stream) => {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => process.stdout.write(`[server] ${chunk}`));
  };
  relay(serverProcess.stdout);
  relay(serverProcess.stderr);

  serverProcess.on('exit', (code, signal) => {
    serverProcess = null;
    if (shuttingDown) return;
    console.error(`server exited (${code ?? signal})`);
    if (mainWindow) mainWindow.close();
  });

  await waitForHealth(serverPort);
  return serverPort;
}

function stopServer() {
  if (!serverProcess) return;
  const child = serverProcess;
  serverProcess = null;
  try {
    child.kill('SIGTERM');
    setTimeout(() => {
      if (!child.killed) child.kill('SIGKILL');
    }, 3000).unref?.();
  } catch {
    // Already gone.
  }
}

function buildMenu() {
  const template = [
    {
      label: 'murakebe',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Source code',
          click: () => {
            void shell.openExternal('https://github.com/subhan-mammadli/murakebe');
          },
        },
        {
          label: 'Privacy',
          click: () => {
            void shell.openExternal('https://subhan-mammadli.github.io/murakebe/privacy.html');
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0b0f14',
    title: 'murakebe',
    show: false,
    autoHideMenuBar: process.platform !== 'darwin',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Anything that is not the local app belongs in the user's own browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`http://${APP_URL_HOST}:`)) return { action: 'allow' };
    void shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`http://${APP_URL_HOST}:`)) return;
    event.preventDefault();
    void shell.openExternal(url);
  });

  await mainWindow.loadURL(`http://${APP_URL_HOST}:${port}/`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(async () => {
    try {
      buildMenu();
      const port = await startServer();
      await createWindow(port);
    } catch (error) {
      console.error(error);
      const { dialog } = require('electron');
      dialog.showErrorBox('murakebe could not start', String(error?.message ?? error));
      app.quit();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    shuttingDown = true;
    stopServer();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length > 0) return;
    void createWindow(serverPort);
  });
}
