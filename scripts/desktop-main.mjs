import { app, BrowserWindow, dialog, shell } from 'electron';
import path from 'node:path';
import { startDesktopServer } from './desktop-server.mjs';

const origin = 'http://127.0.0.1:43172';
const hasLock = app.requestSingleInstanceLock();

if (!hasLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const window = BrowserWindow.getAllWindows()[0];
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.whenReady().then(async () => {
    await startDesktopServer(path.join(app.getAppPath(), 'dist', 'desktop-app'));
    const window = new BrowserWindow({
      width: 1200,
      height: 800,
      minWidth: 800,
      minHeight: 600,
      title: 'Montalban Admin',
      autoHideMenuBar: true,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true }
    });
    window.webContents.on('will-navigate', (event, url) => {
      if (new URL(url).origin !== origin) {
        event.preventDefault();
        if (url.startsWith('https://')) {
          shell.openExternal(url).catch((error) => console.error('Unable to open link:', error));
        }
      }
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
      if (url === 'about:blank') return { action: 'allow' };
      if (url.startsWith('https://')) {
        shell.openExternal(url).catch((error) => console.error('Unable to open link:', error));
      }
      return { action: 'deny' };
    });
    await window.loadURL(`${origin}/apps/desktop/admin-access.html`);
  }).catch((error) => {
    console.error('Unable to start desktop app:', error);
    dialog.showErrorBox('Unable to start Montalban Admin', error.message);
    app.quit();
  });

  app.on('window-all-closed', () => app.quit());
}
