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
    downloadInstallation: (id) => ipcRenderer.invoke('installation-download', id),
    cancelInstallation: () => ipcRenderer.invoke('installation-cancel'),
    importResources: (id) => ipcRenderer.invoke('installation-import', id),
    selectInstallation: (id) => ipcRenderer.invoke('installation-select', id),
    onInstallationProgress: callback => {
        ipcRenderer.on('installation-progress', (_event, percent, message) => callback(percent, message));
    },
    installationMusic: (id) => ipcRenderer.invoke('installation-music', id),
    compatibilityLayers: () => ipcRenderer.invoke('compatibility-layers'),
    splashText: () => ipcRenderer.invoke('splash-text'),
    gameIsRunning: () => ipcRenderer.invoke('game-is-running'),
    openGameLog: () => ipcRenderer.invoke('game-open-log'),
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
        ipcRenderer.on('game-state', (_event, running, failure) => callback(Boolean(running), failure));
    },
    onScreenshotRequested: callback => {
        ipcRenderer.on('trigger-screenshot', (_event) => callback());
    }
});
