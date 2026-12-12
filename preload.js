const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('launcher', {
    getPreference: (key) => ipcRenderer.invoke('store-get', key),
    setPreference: (key, value) => ipcRenderer.invoke('store-set', key, value),
    selectDirectory: () => ipcRenderer.invoke('select-directory'),
    loadInstances: () => ipcRenderer.invoke('instances-load'),
    saveInstances: (items, activeId, settings, validateInstallation = false) => ipcRenderer.invoke('instances-save', items, activeId, settings, validateInstallation),
    platformInfo: () => ipcRenderer.invoke('platform-info'),
    defaultInstallationPath: (name) => ipcRenderer.invoke('installation-default-path', name),
    openInstallation: (id) => ipcRenderer.invoke('installation-open', id),
    installationStatus: (id) => ipcRenderer.invoke('installation-status', id),
    installationMusic: (id) => ipcRenderer.invoke('installation-music', id),
    compatibilityLayers: () => ipcRenderer.invoke('compatibility-layers'),
    splashText: () => ipcRenderer.invoke('splash-text'),
    gameIsRunning: () => ipcRenderer.invoke('game-is-running'),
    launchGame: () => ipcRenderer.invoke('game-launch'),
    readSkin: (id) => ipcRenderer.invoke('skin-read', id),
    importSkin: (bytes) => ipcRenderer.invoke('skin-import', bytes),
    saveSkin: (id, bytes) => ipcRenderer.invoke('skin-save', id, bytes),
    listScreenshots: () => ipcRenderer.invoke('list-screenshots'),
    deleteScreenshot: (name) => ipcRenderer.invoke('delete-screenshot', name),
    viewScreenshot: (name) => ipcRenderer.invoke('view-screenshot', name),
    openScreenshotsDirectory: () => ipcRenderer.invoke('open-screenshots-dir'),
    takeScreenshot: () => ipcRenderer.invoke('take-screenshot'),
    listServers: (id) => ipcRenderer.invoke('servers-list', id),
    addServer: (id, entry) => ipcRenderer.invoke('server-add', id, entry),
    removeServer: (id, index, expected) => ipcRenderer.invoke('server-remove', id, index, expected),
    listSnapshots: (id) => ipcRenderer.invoke('snapshots-list', id),
    createSnapshot: (id) => ipcRenderer.invoke('snapshot-create', id),
    restoreSnapshot: (id, snapshotId) => ipcRenderer.invoke('snapshot-restore', id, snapshotId),
    deleteSnapshot: (id, snapshotId) => ipcRenderer.invoke('snapshot-delete', id, snapshotId),
    minimize: () => ipcRenderer.send('window-minimize'),
    toggleMaximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
    toggleFullscreen: () => ipcRenderer.send('window-fullscreen'),
    setFullscreen: (enabled) => ipcRenderer.send('window-set-fullscreen', enabled),
    onMaximized: callback => {
        ipcRenderer.on('window-is-maximized', (_event, isMaximized) => callback(Boolean(isMaximized)));
    },
    onGameState: callback => {
        ipcRenderer.on('game-state', (_event, running) => callback(Boolean(running)));
    },
    onScreenshotRequested: callback => {
        ipcRenderer.on('trigger-screenshot', (_event) => callback());
    }
});
