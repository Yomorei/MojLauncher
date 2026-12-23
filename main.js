const { app, BrowserWindow, shell, ipcMain, dialog, globalShortcut, desktopCapturer, nativeImage } = require('electron');
const path = require('path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const Store = require('electron-store');
const { createGallery } = require('./main/screenshots');
const game = require('./main/game');
const installation = require('./main/installation');
const { installClient } = require('./main/releases');
const platform = require('./main/platform');
const servers = require('./main/servers');
const skins = require('./main/skins');
const { createSnapshots } = require('./main/snapshots');
const { randomUUID } = require('node:crypto');

const { createConfig } = require('./main/config');
const store = new Store({ clearInvalidConfig: false, accessPropertiesByDotNotation: false });
const config = createConfig(store, platform.defaultInstallation(app.getPath('documents')));
const gallery = createGallery(app.getPath('userData'));
const gameLog = path.join(app.getPath('userData'), 'game.log');
let mainWindow = null;
let isGameRunning = false;
let snapshotBusy = false;
let installController = null;
const snapshots = createSnapshots(app.getPath('userData'));

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1280,
        height: 720,
        minWidth: 1024,
        minHeight: 600,
        center: true,
        resizable: true,
        frame: false,
        icon: path.join(__dirname, '512x512.png'),
        transparent: true,
        autoHideMenuBar: true,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            nodeIntegration: false,
            contextIsolation: true,
            sandbox: true
        }
    });

    mainWindow.on('close', event => {
        if (snapshotBusy || installController) event.preventDefault();
    });

    mainWindow.on('maximize', () => mainWindow.webContents.send('window-is-maximized', true));
    mainWindow.on('unmaximize', () => mainWindow.webContents.send('window-is-maximized', false));

    mainWindow.webContents.on('will-navigate', event => event.preventDefault());
    mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    mainWindow.webContents.on('will-attach-webview', event => event.preventDefault());
    mainWindow.webContents.session.setPermissionCheckHandler(() => false);
    mainWindow.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    mainWindow.webContents.on('preload-error', (_event, file, error) => console.error('Preload failed:', file, error));

    mainWindow.loadFile(path.join(__dirname, 'index.html')).catch(console.error);
}

function isLauncherSender(event) {
    const contents = mainWindow && !mainWindow.isDestroyed() ? mainWindow.webContents : null;
    const frame = event.senderFrame;

    return Boolean(contents && event.sender === contents && frame && frame === contents.mainFrame &&
        frame.url === pathToFileURL(path.join(__dirname, 'index.html')).href);
}

function assertLauncherSender(event) {
    if (!isLauncherSender(event)) throw new Error('Unauthorized IPC sender.');
}

ipcMain.on('window-minimize', event => {
    if (isLauncherSender(event)) mainWindow.minimize();
});

ipcMain.on('window-maximize', event => {
    if (!isLauncherSender(event)) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
});

ipcMain.on('window-close', event => {
    if (isLauncherSender(event)) mainWindow.close();
});

ipcMain.on('window-fullscreen', event => {
    if (isLauncherSender(event)) mainWindow.setFullScreen(!mainWindow.isFullScreen());
});

ipcMain.on('window-set-fullscreen', (event, enabled) => {
    if (isLauncherSender(event) && typeof enabled === 'boolean') mainWindow.setFullScreen(enabled);
});

ipcMain.handle('store-get', (event, key) => {
    assertLauncherSender(event);
    return config.read(key);
});

ipcMain.handle('store-set', (event, key, value) => {
    assertLauncherSender(event);
    config.write(key, value);
});

ipcMain.handle('instances-load', event => {
    assertLauncherSender(event);
    return config.loadInstances();
});

ipcMain.handle('instances-save', (event, items, activeId, settings, validateInstallation) => {
    assertLauncherSender(event);

    if (snapshotBusy || installController || game.isBusy()) {
        throw new Error('Close the game and finish any installation or snapshot operation first.');
    }

    return config.saveInstances(items, activeId, settings, validateInstallation);
});

ipcMain.handle('select-directory', async event => {
    assertLauncherSender(event);

    const result = await dialog.showOpenDialog(mainWindow, {
        properties: ['openDirectory', 'createDirectory']
    });

    return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle('take-screenshot', async event => {
    assertLauncherSender(event);

    let image;

    if (isGameRunning) {
        const sources = await desktopCapturer.getSources({
            types: ['window'],
            thumbnailSize: { width: 3840, height: 2160 }
        });

        const matches = sources.filter(source =>
            source.id.startsWith('window:') &&
            source.name.toLowerCase().includes('minecraft')
        );

        if (matches.length !== 1) throw new Error('Unable to identify the Minecraft window.');

        image = matches[0].thumbnail;
    } else {
        image = await mainWindow.capturePage();
    }

    if (image.isEmpty()) throw new Error('Screenshot capture returned an empty image.');

    return gallery.save(image.toPNG());
});

ipcMain.handle('list-screenshots', event => {
    assertLauncherSender(event);
    return gallery.list();
});

ipcMain.handle('delete-screenshot', (event, name) => {
    assertLauncherSender(event);
    return gallery.remove(name);
});

ipcMain.handle('view-screenshot', async (event, name) => {
    assertLauncherSender(event);

    const file = gallery.resolve(name);

    if (!file) throw new Error('Screenshot not found.');

    const error = await shell.openPath(file);

    if (error) throw new Error(error);
});

ipcMain.handle('open-screenshots-dir', async event => {
    assertLauncherSender(event);

    const error = await shell.openPath(gallery.directory());

    if (error) throw new Error(error);
});

function getInstance(id) {
    const { instances } = config.loadInstances();
    const instance = typeof id === 'string' && instances.find(item => item.id === id);

    if (!instance) throw new Error('Unknown instance.');

    return instance;
}

ipcMain.handle('platform-info', event => {
    assertLauncherSender(event);
    return { platform: process.platform, arch: process.arch, steamDeck: platform.isSteamDeck(), defaultExecutable: platform.defaultExecutable() };
});

ipcMain.handle('installation-default-path', (event, name) => {
    assertLauncherSender(event);
    const base = platform.defaultInstallation(app.getPath('documents'), name);
    return name === null ? base : base + '-' + randomUUID();
});

ipcMain.handle('compatibility-layers', event => {
    assertLauncherSender(event);
    return platform.compatibilityLayers(app.getPath('home'));
});

ipcMain.handle('splash-text', event => {
    assertLauncherSender(event);
    return platform.splash(path.join(__dirname, 'strings.txt'));
});

ipcMain.handle('installation-status', (event, id) => {
    assertLauncherSender(event);
    return installation.status(getInstance(id));
});

ipcMain.handle('installation-download', async (event, id) => {
    assertLauncherSender(event);
    if (installController || snapshotBusy || game.isBusy()) {
        throw new Error('Finish the current operation first.');
    }

    const instance = getInstance(id);
    const native = {
        ...instance,
        execPath: platform.defaultExecutable(),
        compatLayer: 'direct',
        customCompatPath: ''
    };
    installController = new AbortController();

    try {
        const tag = await installClient(native.installPath, (percent, message) => {
            if (!event.sender.isDestroyed()) event.sender.send('installation-progress', percent, message);
        }, installController.signal);

        const state = config.loadInstances();
        config.saveInstances(state.instances.map(item => item.id === id ? native : item), state.activeId);
        return tag;
    } finally {
        installController = null;
    }
});

ipcMain.handle('installation-cancel', event => {
    assertLauncherSender(event);
    installController?.abort();
});

ipcMain.handle('installation-select', async (event, id) => {
    assertLauncherSender(event);
    if (installController || snapshotBusy || game.isBusy()) {
        throw new Error('Finish the current operation first.');
    }

    const instance = getInstance(id);
    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Select your existing game folder',
        properties: ['openDirectory']
    });

    if (result.canceled) return false;

    if (installController || snapshotBusy || game.isBusy()) throw new Error('Finish the current operation first.');

    const updated = {
        ...instance,
        installPath: result.filePaths[0],
        execPath: platform.defaultExecutable(),
        compatLayer: 'direct',
        customCompatPath: ''
    };
    installation.directory(updated);
    const check = installation.status(updated);
    if (check.state === 'invalid') throw new Error(check.detail);

    const state = config.loadInstances();
    config.saveInstances(state.instances.map(item => item.id === id ? updated : item), state.activeId);
    return true;
});

ipcMain.handle('installation-import', async (event, id) => {
    assertLauncherSender(event);
    if (installController || snapshotBusy || game.isBusy()) throw new Error('Finish the current operation first.');

    const instance = getInstance(id);
    installController = new AbortController();

    try {
        const result = await dialog.showOpenDialog(mainWindow, {
            title: 'Select a compatible game resource folder',
            properties: ['openDirectory']
        });

        if (result.canceled) return false;

        installController.signal.throwIfAborted();
        if (!event.sender.isDestroyed()) event.sender.send('installation-progress', null, 'Importing game files…');
        await installation.importResources(instance, result.filePaths[0], installController.signal);
        return true;
    } finally {
        installController = null;
    }
});

ipcMain.handle('installation-open', async (event, id) => {
    assertLauncherSender(event);

    const error = await shell.openPath(installation.directory(getInstance(id)));

    if (error) throw new Error(error);
});

ipcMain.handle('installation-music', (event, id) => {
    assertLauncherSender(event);
    return installation.music(getInstance(id));
});

ipcMain.handle('servers-list', (event, id) => {
    assertLauncherSender(event);
    return servers.list(getInstance(id));
});

ipcMain.handle('server-add', (event, id, entry) => {
    assertLauncherSender(event);

    if (snapshotBusy || installController || game.isBusy()) {
        throw new Error('Close the game and finish any installation or snapshot operation first.');
    }

    servers.add(getInstance(id), entry);
});

ipcMain.handle('server-remove', (event, id, index, expected) => {
    assertLauncherSender(event);

    if (snapshotBusy || installController || game.isBusy()) {
        throw new Error('Close the game and finish any installation or snapshot operation first.');
    }

    servers.remove(getInstance(id), index, expected);
});

function decodeSkin(bytes) {
    const height = skins.pngHeight(bytes);
    const image = nativeImage.createFromBuffer(Buffer.from(bytes));
    const size = image.getSize();

    if (image.isEmpty() || size.width !== 64 || size.height !== height) {
        throw new Error('Unable to decode skin PNG.');
    }

    return image;
}

ipcMain.handle('skin-import', (event, bytes) => {
    assertLauncherSender(event);
    return decodeSkin(bytes).toDataURL();
});

ipcMain.handle('skin-read', (event, id) => {
    assertLauncherSender(event);

    const instance = getInstance(id);

    if (!installation.installed(instance)) return null;

    const bytes = skins.read(instance);

    return bytes ? decodeSkin(bytes).toDataURL() : null;
});

ipcMain.handle('skin-save', (event, id, bytes) => {
    assertLauncherSender(event);

    if (snapshotBusy || installController || game.isBusy()) throw new Error('Close the game and finish any installation or snapshot operation first.');
    if (id !== store.get('legacy_current_instance_id')) throw new Error('Active instance changed.');
    if (skins.pngHeight(bytes) !== 32) throw new Error('Saved skin must be 64x32 pixels.');

    skins.save(getInstance(id), decodeSkin(bytes).toPNG());
});

async function snapshotOperation(event, id, operation) {
    assertLauncherSender(event);

    if (snapshotBusy || installController || game.isBusy()) {
        throw new Error('Close Minecraft and finish any snapshot operation first.');
    }

    const instance = getInstance(id);
    snapshotBusy = true;

    try {
        return await operation(instance);
    } finally {
        snapshotBusy = false;
    }
}

ipcMain.handle('snapshots-list', (event, id) => {
    assertLauncherSender(event);
    return snapshots.list(getInstance(id).id);
});

ipcMain.handle('snapshot-create', (event, id) =>
    snapshotOperation(event, id, instance => snapshots.create(instance))
);

ipcMain.handle('snapshot-restore', (event, id, snapshotId) => snapshotOperation(event, id, async instance => {
    const result = await dialog.showOpenDialog(mainWindow, {
        title: 'Choose parent folder for restored instance',
        properties: ['openDirectory', 'createDirectory']
    });

    if (result.canceled) return false;

    const restored = await snapshots.restore(instance, snapshotId, result.filePaths[0]);
    const items = store.get('legacy_instances', []);

    const newInstance = {
        ...instance,
        ...restored,
        id: 'instance-' + randomUUID(),
        name: instance.name + ' (Restored)'
    };

    delete newInstance.snapshots;

    try {
        config.saveInstances([...items, newInstance], store.get('legacy_current_instance_id'));
    } catch (error) {
        throw new Error('Files restored to ' + restored.installPath + ', but profile could not be saved: ' + error.message);
    }

    return true;
}));

ipcMain.handle('snapshot-delete', (event, id, snapshotId) => snapshotOperation(event, id, async instance => {
    await snapshots.resolve(instance.id, snapshotId);

    const result = await dialog.showMessageBox(mainWindow, {
        type: 'warning',
        message: 'Move this snapshot to the trash?',
        buttons: ['Cancel', 'Move to trash'],
        defaultId: 0,
        cancelId: 0
    });

    if (result.response !== 1) return false;

    await shell.trashItem(await snapshots.resolve(instance.id, snapshotId));

    return true;
}));

app.on('before-quit', event => {
    if (snapshotBusy || installController) event.preventDefault();
});

function onGameState(running, elapsed, failure) {
    isGameRunning = running;

    if (running) {
        if (!globalShortcut.register('F2', () => {
            if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('trigger-screenshot');
            }
        })) console.warn('Could not register screenshot shortcut.');
    } else {
        globalShortcut.unregister('F2');

        try {
            const previous = store.get('legacy_playtime', 0);
            store.set('legacy_playtime', (Number.isFinite(previous) ? previous : 0) + elapsed);
        } catch (error) {
            console.error('Failed to save playtime:', error);
        }
    }

    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('game-state', running, failure);
    }
}

ipcMain.handle('game-launch', event => {
    assertLauncherSender(event);
    if (snapshotBusy || installController) throw new Error('Finish the current operation first.');

    const { instances, activeId } = config.loadInstances();
    const instance = instances.find(item => item.id === activeId);
    const status = installation.status(instance);
    if (status.state !== 'ready') throw new Error(status.detail);
    return game.launch(instance, config.read('legacy_username') ?? '', gameLog, onGameState);
});

ipcMain.handle('game-open-log', async event => {
    assertLauncherSender(event);
    if (!fs.existsSync(gameLog)) throw new Error('No game launch log has been created yet.');
    const error = await shell.openPath(gameLog);
    if (error) throw new Error(error);
});

ipcMain.handle('game-is-running', event => {
    assertLauncherSender(event);
    return isGameRunning;
});

app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
