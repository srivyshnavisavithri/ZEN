const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, Tray, Menu, Notification, nativeImage, screen, dialog } = require('electron');
const { PlannerStore } = require('./store');
const ai = require('./ai');

let store;
let mainWindow = null;
let widgetWindow = null;
let tray = null;
let isQuitting = false;
let reminderTimer = null;
const notifiedKeys = new Set();

const APP_ICON_PATH = path.join(__dirname, '..', '..', 'assets', 'icon.png');
const TRAY_ICON_PATH = path.join(__dirname, '..', '..', 'assets', 'tray-icon.png');

// Registered with the login item so an auto-started launch knows to stay in the tray
const LAUNCH_AT_LOGIN_ARG = '--launched-at-login';

/**
 * The app was renamed from "ZEN PLANNER" to "ZEN", which changes Electron's
 * userData folder. Copy the old data file across so settings and the saved
 * API key survive the rename.
 */
function migrateLegacyData(newUserDataPath) {
  try {
    const newDataFile = path.join(newUserDataPath, 'zen-planner-data.json');
    if (fs.existsSync(newDataFile)) return;

    const appData = app.getPath('appData');
    const candidates = [
      path.join(appData, 'zen-planner', 'zen-planner-data.json'),
      path.join(appData, 'ZEN', 'zen-planner-data.json'),
      path.join(appData, 'ZEN PLANNER', 'zen-planner-data.json')
    ];
    const destinationKey = path.resolve(newDataFile).toLowerCase();

    for (const legacyFile of candidates) {
      if (path.resolve(legacyFile).toLowerCase() === destinationKey) continue;
      if (!fs.existsSync(legacyFile)) continue;
      fs.mkdirSync(newUserDataPath, { recursive: true });
      fs.copyFileSync(legacyFile, newDataFile);
      return;
    }
  } catch (_) {
    // Migration is best-effort; a fresh start is always safe
  }
}

function getSafeWidgetBounds(savedBounds) {
  const defaultW = 320;
  const defaultH = 420;
  const primary = screen.getPrimaryDisplay().workArea;

  if (!savedBounds || typeof savedBounds !== 'object') {
    return {
      width: defaultW,
      height: defaultH,
      x: primary.x + primary.width - defaultW - 24,
      y: primary.y + 24
    };
  }

  const width = Math.max(280, Math.min(480, Number(savedBounds.width) || defaultW));
  const height = Math.max(340, Math.min(680, Number(savedBounds.height) || defaultH));
  const x = Number(savedBounds.x);
  const y = Number(savedBounds.y);

  const displays = screen.getAllDisplays();
  const isVisible = displays.some((d) => {
    const wa = d.workArea;
    return x + 60 > wa.x && x < wa.x + wa.width - 40 && y + 40 > wa.y && y < wa.y + wa.height - 40;
  });

  if (!Number.isFinite(x) || !Number.isFinite(y) || !isVisible) {
    return {
      width,
      height,
      x: primary.x + primary.width - width - 24,
      y: primary.y + 24
    };
  }

  return { x, y, width, height };
}

function broadcastState() {
  if (!store) return;
  const state = store.getState();
  for (const win of [mainWindow, widgetWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('state:updated', state);
    }
  }
  refreshTrayMenu();
}

function createMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    return mainWindow;
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1020,
    minHeight: 700,
    title: 'ZEN',
    icon: APP_ICON_PATH,
    autoHideMenuBar: true,
    backgroundColor: store?.getPublicSettings().darkMode ? '#1A0509' : '#F3F4F7',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

function createWidgetWindow(showImmediately = false) {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    if (showImmediately) {
      widgetWindow.show();
      widgetWindow.focus();
    }
    return widgetWindow;
  }

  const bounds = getSafeWidgetBounds(store.getPublicSettings().widgetBounds);

  widgetWindow = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 280,
    minHeight: 340,
    maxWidth: 480,
    maxHeight: 680,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: true,
    show: showImmediately,
    title: 'ZEN Widget',
    icon: APP_ICON_PATH,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  widgetWindow.setAlwaysOnTop(true, 'floating');
  widgetWindow.loadFile(path.join(__dirname, '..', 'renderer', 'widget.html'));

  let saveBoundsTimeout = null;
  const scheduleBoundsSave = () => {
    if (!widgetWindow || widgetWindow.isDestroyed()) return;
    clearTimeout(saveBoundsTimeout);
    saveBoundsTimeout = setTimeout(() => {
      if (!widgetWindow || widgetWindow.isDestroyed()) return;
      store.updateSettings({ widgetBounds: widgetWindow.getBounds() });
    }, 250);
  };

  widgetWindow.on('moved', scheduleBoundsSave);
  widgetWindow.on('resized', scheduleBoundsSave);

  widgetWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      widgetWindow.hide();
      store.updateSettings({ widgetVisible: false });
      broadcastState();
    }
  });

  widgetWindow.on('closed', () => {
    widgetWindow = null;
  });

  return widgetWindow;
}

function showWidget() {
  const win = createWidgetWindow(true);
  win.show();
  win.setAlwaysOnTop(true, 'floating');
  store.updateSettings({ widgetVisible: true });
  broadcastState();
}

function hideWidget() {
  if (widgetWindow && !widgetWindow.isDestroyed()) {
    widgetWindow.hide();
  }
  store.updateSettings({ widgetVisible: false });
  broadcastState();
}

function toggleWidget() {
  if (widgetWindow && !widgetWindow.isDestroyed() && widgetWindow.isVisible()) {
    hideWidget();
    return false;
  }
  showWidget();
  return true;
}

function refreshTrayMenu() {
  if (!tray) return;
  const widgetShown = Boolean(widgetWindow && !widgetWindow.isDestroyed() && widgetWindow.isVisible());
  const contextMenu = Menu.buildFromTemplate([
    {
      label: widgetShown ? 'Hide Widget' : 'Show Widget',
      click: () => toggleWidget()
    },
    {
      label: 'Open Full Planner',
      click: () => createMainWindow()
    },
    { type: 'separator' },
    {
      label: 'Quit ZEN',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(contextMenu);
}

function createTray() {
  const img = nativeImage.createFromPath(TRAY_ICON_PATH);
  tray = new Tray(img.isEmpty() ? APP_ICON_PATH : img);
  tray.setToolTip('ZEN');
  refreshTrayMenu();
  tray.on('click', () => {
    createMainWindow();
  });
}

function buildLoginItemSettings(enabled) {
  // openAsHidden hides the app on startup where the OS supports it (macOS)
  const settings = {
    openAtLogin: Boolean(enabled),
    openAsHidden: true
  };

  if (process.platform === 'win32') {
    // A portable build runs from an extracted temp copy, so the real portable
    // .exe has to be registered instead of process.execPath.
    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE;
    settings.path = portableExe && fs.existsSync(portableExe) ? portableExe : process.execPath;
    settings.args = [LAUNCH_AT_LOGIN_ARG];
  }

  return settings;
}

function applyLaunchAtLogin(enabled) {
  // Never register the unpackaged electron.exe dev binary from `npm start`
  if (!app.isPackaged) return;
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;

  try {
    app.setLoginItemSettings(buildLoginItemSettings(enabled));
  } catch (_) {
    // Ignore in environments where login item registration is unsupported
  }
}

function wasStartedAtLogin() {
  if (!app.isPackaged) return false;

  // Windows cannot report a hidden login launch, so the app checks its own marker arg
  if (process.argv.includes(LAUNCH_AT_LOGIN_ARG)) return true;

  if (process.platform === 'darwin') {
    try {
      const settings = app.getLoginItemSettings();
      return Boolean(settings.wasOpenedAtLogin || settings.wasOpenedAsHidden);
    } catch (_) {
      return false;
    }
  }

  return false;
}

function getLocalDateAndTimeStrings(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return {
    dateStr: `${y}-${m}-${d}`,
    timeStr: `${hh}:${mm}`
  };
}

function minutesOfDay(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

function checkReminders() {
  if (!store || !Notification.isSupported()) return;
  const now = new Date();
  const { dateStr } = getLocalDateAndTimeStrings(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  const tasks = store.getState().tasks;

  for (const key of notifiedKeys) {
    if (!key.includes(`@${dateStr}@`)) notifiedKeys.delete(key);
  }

  for (const task of tasks) {
    if (task.done || task.date !== dateStr || !task.time) continue;
    const taskMins = minutesOfDay(task.time);
    if (taskMins === null) continue;
    // A 15s poll can miss the exact minute after sleep; allow a short grace window.
    const lateBy = nowMins - taskMins;
    if (lateBy < 0 || lateBy > 2) continue;

    const key = `${task.id}@${task.date}@${task.time}`;
    if (notifiedKeys.has(key)) continue;
    notifiedKeys.add(key);

    const notif = new Notification({
      title: `ZEN • ${task.time}`,
      body: `${task.title} (${task.category})`,
      icon: APP_ICON_PATH
    });
    notif.on('click', () => {
      createMainWindow();
    });
    notif.show();
  }
}

function registerIpcHandlers() {
  ipcMain.handle('state:get', () => store.getState());

  ipcMain.handle('tasks:add', (_e, task) => {
    const created = store.addTask(task);
    broadcastState();
    return created;
  });

  ipcMain.handle('tasks:addBulk', (_e, items) => {
    const created = store.addTasksBulk(items);
    broadcastState();
    return created;
  });

  ipcMain.handle('tasks:update', (_e, id, patch) => {
    const updated = store.updateTask(id, patch);
    broadcastState();
    return updated;
  });

  ipcMain.handle('tasks:delete', (_e, id) => {
    const ok = store.deleteTask(id);
    broadcastState();
    return ok;
  });

  ipcMain.handle('tasks:restore', (_e, snapshot) => {
    const task = store.restoreTask(snapshot);
    broadcastState();
    return task;
  });

  ipcMain.handle('categories:add', (_e, input) => {
    const category = store.addCategory(input);
    broadcastState();
    return category;
  });

  ipcMain.handle('categories:delete', (_e, name) => {
    const removed = store.deleteCategory(name);
    broadcastState();
    return removed;
  });

  ipcMain.handle('tasks:carryOver', (_e, targetDate) => {
    const result = store.carryOverYesterday(targetDate);
    broadcastState();
    return result;
  });

  ipcMain.handle('tasks:applyOps', (_e, ops) => {
    const result = store.applyOperations(ops);
    broadcastState();
    return result;
  });

  ipcMain.handle('settings:update', (_e, patch) => {
    const updated = store.updateSettings(patch);
    if (patch && typeof patch.launchAtLogin === 'boolean') {
      applyLaunchAtLogin(patch.launchAtLogin);
    }
    broadcastState();
    return updated;
  });

  ipcMain.handle('settings:uploadKeyFile', async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const options = {
      title: 'Upload API Key File',
      properties: ['openFile'],
      filters: [
        { name: 'Text Files', extensions: ['txt', 'key', 'env', 'json'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    };
    const result = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);

    if (result.canceled || result.filePaths.length === 0) {
      return { canceled: true };
    }

    const filePath = result.filePaths[0];
    try {
      const imported = store.importApiKeyFile(filePath);
      broadcastState();
      return { canceled: false, ok: true, fileName: path.basename(filePath), ...imported };
    } catch (err) {
      return { canceled: false, ok: false, error: err.message || 'Could not read the selected file.' };
    }
  });

  ipcMain.handle('window:toggleWidget', () => toggleWidget());
  ipcMain.handle('window:hideWidget', () => {
    hideWidget();
    return false;
  });
  ipcMain.handle('window:openMain', () => {
    createMainWindow();
    return true;
  });

  ipcMain.handle('plans:export', async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const options = {
      title: 'Export ZEN plans',
      defaultPath: path.join(app.getPath('documents'), 'zen-plans-backup.json'),
      filters: [{ name: 'JSON', extensions: ['json'] }]
    };
    const result = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { canceled: true };

    const backup = store.exportBackup();
    fs.writeFileSync(result.filePath, JSON.stringify(backup, null, 2), 'utf8');
    return { canceled: false, filePath: result.filePath, count: backup.tasks.length };
  });

  ipcMain.handle('plans:import', async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
    const options = {
      title: 'Import ZEN plans',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    };
    const picked = parent
      ? await dialog.showOpenDialog(parent, options)
      : await dialog.showOpenDialog(options);
    if (picked.canceled || picked.filePaths.length === 0) return { canceled: true };

    const filePath = picked.filePaths[0];
    const confirmOptions = {
      type: 'warning',
      buttons: ['Replace plans on this device', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: 'Replace the plans saved on this computer?',
      detail: 'The tasks in the backup replace the tasks on this device. Your API key stays as it is. This does not upload anything to GitHub.'
    };
    const confirm = parent
      ? await dialog.showMessageBox(parent, confirmOptions)
      : await dialog.showMessageBox(confirmOptions);
    if (confirm.response !== 0) return { canceled: true };

    let raw = '';
    try {
      if (fs.statSync(filePath).size > 5 * 1024 * 1024) {
        throw new Error('That backup is larger than 5 MB.');
      }
      raw = fs.readFileSync(filePath, 'utf8');
    } catch (err) {
      return { canceled: false, ok: false, error: err.message || 'Could not read that file.' };
    }

    try {
      const imported = store.importBackup(raw);
      broadcastState();
      return { canceled: false, ok: true, ...imported };
    } catch (err) {
      return { canceled: false, ok: false, error: err.message || 'Could not import that backup.' };
    }
  });

  ipcMain.handle('ai:test', async (_e, override) => {
    const candidateKey = override && typeof override.apiKey === 'string' && override.apiKey.trim()
      ? override.apiKey.trim()
      : store.getApiKey();
    const candidateModel = override && typeof override.model === 'string' && override.model.trim()
      ? override.model.trim()
      : store.getModel();
    return ai.testConnection({ apiKey: candidateKey, model: candidateModel });
  });

  ipcMain.handle('ai:autoSplit', async (_e, payload) => {
    return ai.autoSplitWork({
      apiKey: store.getApiKey(),
      model: store.getModel(),
      categories: store.getCategoryNames(),
      payload: payload || {}
    });
  });

  ipcMain.handle('ai:planOps', async (_e, payload) => {
    const body = payload || {};
    return ai.planOperations({
      apiKey: store.getApiKey(),
      model: store.getModel(),
      categories: store.getCategoryNames(),
      command: body.command,
      tasks: body.tasks || [],
      contextInfo: body.contextInfo || {}
    });
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  // Force a stable userData location so tasks always load from the same file
  app.setPath('userData', path.join(app.getPath('appData'), 'zen'));

  app.on('second-instance', () => {
    createMainWindow();
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.zen.app');
    const userDataPath = app.getPath('userData');
    migrateLegacyData(userDataPath);
    store = new PlannerStore(userDataPath);

    registerIpcHandlers();
    createTray();

    const settings = store.getPublicSettings();
    applyLaunchAtLogin(settings.launchAtLogin);

    if (wasStartedAtLogin()) {
      // An auto-start waits in the tray with only the always-on-top widget showing
      createWidgetWindow(true);
      refreshTrayMenu();
    } else {
      createMainWindow();
      if (settings.widgetVisible) {
        createWidgetWindow(true);
      }
    }

    checkReminders();
    reminderTimer = setInterval(checkReminders, 15000);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    if (reminderTimer) clearInterval(reminderTimer);
  });

  app.on('window-all-closed', () => {
    // Stay in the tray. Plans are already on disk, and Quit is explicit.
  });

  app.on('activate', () => {
    createMainWindow();
  });
}

