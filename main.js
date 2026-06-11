const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const AutoLaunch = require('auto-launch');

// Load environment variables from .env file
require('dotenv').config();

// Path to store application configurations
const configPath = path.join(app.getPath('userData'), 'config.json');

function loadConfig() {
  let savedConfig = {
    canvasFeedUrls: [],
    autoLaunch: false
  };

  try {
    if (fs.existsSync(configPath)) {
      savedConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    }
  } catch (err) {
    console.error('Failed to load config:', err);
  }

  // Inject Supabase credentials from local environment .env file
  return {
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
    canvasFeedUrls: savedConfig.canvasFeedUrls || [],
    autoLaunch: savedConfig.autoLaunch || false
  };
}

function saveConfig(config) {
  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to save config:', err);
  }
}

// Register custom protocol 'typewriter://' for Windows deep linking
if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient('typewriter', process.execPath, [path.resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient('typewriter');
}

let mainWindow;

// Force single instance to intercept deep link arguments
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', (event, commandLine) => {
    console.log('[main.js DEBUG] Second-instance triggered! Args:', commandLine);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();

      // Find the typewriter:// deep link in command line arguments
      const deepLink = commandLine.find(arg => arg.startsWith('typewriter://'));
      console.log('[main.js DEBUG] Extracted deepLink:', deepLink);
      if (deepLink) {
        mainWindow.webContents.send('supabase-auth-callback', deepLink);
      }
    }
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 480,
    height: 700,
    transparent: true,
    frame: false,
    resizable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    },
    icon: path.join(__dirname, 'assets/heart.png'),
    show: false
  });

  mainWindow.loadFile('index.html');

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });
}

app.whenReady().then(() => {
  if (gotTheLock) {
    createWindow();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Configure Auto-Launch for Windows
const appAutoLauncher = new AutoLaunch({
  name: 'DigitalTypewriter',
  path: app.getPath('exe'),
});

ipcMain.handle('get-config', () => {
  return loadConfig();
});

ipcMain.handle('save-canvas-urls', (event, urls) => {
  const config = loadConfig();
  config.canvasFeedUrls = urls || [];
  saveConfig(config);
  return config;
});

ipcMain.handle('toggle-auto-launch', async (event, enable) => {
  const config = loadConfig();
  config.autoLaunch = enable;
  saveConfig(config);

  try {
    const isEnabled = await appAutoLauncher.isEnabled();
    if (enable && !isEnabled) {
      await appAutoLauncher.enable();
    } else if (!enable && isEnabled) {
      await appAutoLauncher.disable();
    }
    return { success: true, enabled: enable };
  } catch (err) {
    console.error('Auto-launch error:', err);
    return { success: false, error: err.message };
  }
});

// --- Window Management ---
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.on('open-external-url', (event, url) => {
  shell.openExternal(url);
});

ipcMain.on('log-to-main', (event, type, message) => {
  if (type === 'error') {
    console.error(`[RENDERER ERROR] ${message}`);
  } else {
    console.log(`[RENDERER] ${message}`);
  }
});

