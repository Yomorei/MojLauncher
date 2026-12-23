let platformInfo;

let isProcessing = false;
let isGameRunning = false;

const Store = {
    async get(key, defaultValue) {
        const val = await window.launcher.getPreference(key);
        return val !== undefined ? val : defaultValue;
    },
    async set(key, value) {
        return await window.launcher.setPreference(key, value);
    }
};

function focusPrimaryPlayButton() {
    const classicPlayBtn = document.getElementById('classic-btn-play');
    const mainPlayBtn = document.getElementById('btn-play-main');
    const target = (classicPlayBtn && classicPlayBtn.offsetParent !== null) ? classicPlayBtn : mainPlayBtn;
    if (!target) return;

    target.focus();
    target.classList.add('controller-active');
    setTimeout(() => target.classList.remove('controller-active'), 180);
}

function applyControllerLayoutPresetState(layoutMode = 'auto') {
    const presets = document.querySelectorAll('.controller-layout-preset');
    const activeLayout = layoutMode;
    presets.forEach((preset) => {
        const isActive = preset.dataset.layout === activeLayout;
        preset.classList.toggle('active', isActive);
        preset.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
}

function initControllerLayoutPresets() {
    const layoutSelect = document.getElementById('controller-layout-select');
    if (!layoutSelect) return;

    const presets = document.querySelectorAll('.controller-layout-preset');
    presets.forEach((preset) => {
        const pressOn = () => preset.classList.add('is-pressed');
        const pressOff = () => preset.classList.remove('is-pressed');

        preset.addEventListener('pointerdown', pressOn);
        preset.addEventListener('pointerup', pressOff);
        preset.addEventListener('pointerleave', pressOff);
        preset.addEventListener('blur', pressOff);

        preset.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' || event.key === ' ') pressOn();
        });
        preset.addEventListener('keyup', (event) => {
            if (event.key === 'Enter' || event.key === ' ') pressOff();
        });

        preset.addEventListener('click', () => {
            const selectedLayout = preset.dataset.layout || 'xbox';
            layoutSelect.value = selectedLayout;
            applyControllerLayoutPresetState(selectedLayout);
        });
    });

    layoutSelect.addEventListener('change', () => {
        applyControllerLayoutPresetState(layoutSelect.value || 'auto');
    });

    applyControllerLayoutPresetState(layoutSelect.value || 'auto');
}

window.onload = async () => {
    try {
        platformInfo = await window.launcher.platformInfo();
        await loadInstances();
        loadMainMenuSkin();

        const execInput = document.getElementById('exec-input');
        const usernameInput = document.getElementById('username-input');
        const ipInput = document.getElementById('ip-input');
        const portInput = document.getElementById('port-input');
        const serverCheck = document.getElementById('server-checkbox');
        const installInput = document.getElementById('install-path-input');
        const controllerLayoutSelect = document.getElementById('controller-layout-select');

        if (execInput) {
            execInput.placeholder = platformInfo.defaultExecutable;
            execInput.value = currentInstance.execPath;
        }
        if (usernameInput) usernameInput.value = await Store.get('legacy_username', "");
        if (ipInput) ipInput.value = currentInstance.ip;
        if (portInput) portInput.value = currentInstance.port;
        if (serverCheck) serverCheck.checked = currentInstance.isServer;
        if (installInput) installInput.value = currentInstance.installPath;
        if (controllerLayoutSelect) controllerLayoutSelect.value = await Store.get('legacy_controller_layout_mode', 'auto');
        initControllerLayoutPresets();

        if (platformInfo.platform === 'linux' || platformInfo.platform === 'darwin') {
            const compatContainer = document.getElementById('compat-option-container');
            if (compatContainer) {
                compatContainer.style.display = 'block';
                await scanCompatibilityLayers();
            }
        }

        window.launcher.onMaximized(isMaximized => {
            const btn = document.getElementById('maximize-btn');
            if (btn) btn.classList.toggle('maximized', isMaximized);
        });

        window.launcher.onGameState((running, failure) => setGameRunning(running, failure));
        window.launcher.onInstallationProgress((percent, message) => updateSetupProgress(percent, message));
        isGameRunning = await window.launcher.gameIsRunning();

        await loadTheme();
        await loadSteamDeckMode();
        await loadControllerLayoutMode();
        await refreshLocalInstallation();
        if (clientStatus.state !== 'ready') openSetup();
        loadSplashText();
        MusicManager.init();
        GamepadManager.init();
        UiSoundManager.init();

        if (platformInfo.steamDeck) {
            window.launcher.setFullscreen(true);
            if (clientStatus.state === 'ready') setTimeout(() => focusPrimaryPlayButton(), 150);
        }

        window.launcher.onScreenshotRequested(() => {
            takeScreenshot();
        });

        window.addEventListener('keydown', async (e) => {
            if (e.key === 'F2' && !e.repeat && !isGameRunning) {
                takeScreenshot();
            }
            if (e.key === 'F11') {
                e.preventDefault();
                window.launcher.toggleFullscreen();
            }
        });

    } catch (e) {
        console.error("Startup error:", e);
        const loader = document.getElementById('loader');
        if (loader) loader.style.display = 'none';
        if (currentInstance) openSetup("Unable to start the launcher: " + setupError(e));
        else alert("Unable to start MojLauncher: " + setupError(e));
    }
};

let clientStatus = { state: 'checking', detail: 'Checking installation…' };
let installationRevision = 0;

async function updatePlayButtonText() {
    const btn = document.getElementById('btn-play-main');
    const classicBtn = document.getElementById('classic-btn-play');
    if (!btn || isProcessing) return;

    const running = isGameRunning;
    const disabled = !running && clientStatus.state === 'checking';
    const label = running ? 'VIEW GAME LOG' : disabled ? 'CHECKING' :
        clientStatus.state === 'ready' ? 'PLAY' :
        clientStatus.state === 'missing-client' ? 'INSTALL' : 'SETUP';

    [btn, classicBtn].forEach(b => {
        if (!b) return;
        b.textContent = label;
        b.title = running ? 'Game process active. Open the game log.' : '';
        if (disabled) b.classList.add('disabled'); else b.classList.remove('disabled');
    });
}

function setGameRunning(running, failure) {
    isGameRunning = running;
    updatePlayButtonText();

    if (running) {
        MusicManager.stop();
        showToast(currentInstance.isServer ? 'Server process started (headless mode).' : 'Game process started. Open Game Log if no window appears.');
    } else if (MusicManager.enabled) MusicManager.start();
    if (!running && failure) openSetup(failure, true);
}

function minimizeWindow() {
    window.launcher.minimize();
}

function toggleMaximize() {
    window.launcher.toggleMaximize();
}

function closeWindow() {
    window.launcher.close();
}

async function refreshLocalInstallation() {
    const id = currentInstanceId;
    const revision = ++installationRevision;

    clientStatus = { state: 'checking', detail: 'Checking installation…' };
    updatePlayButtonText();

    let status;

    try {
        status = await window.launcher.installationStatus(id);
    } catch (error) {
        status = { state: 'invalid', detail: setupError(error) };
    }

    if (revision !== installationRevision || id !== currentInstanceId) return;

    clientStatus = status;
    const select = document.getElementById('version-select');
    const display = document.getElementById('current-version-display');
    const label = status.state === 'ready' ? 'Local build' :
        status.state === 'missing-client' ? 'Not installed' : 'Setup required';
    const option = document.createElement('option');

    option.textContent = label;
    select.replaceChildren(option);
    display.textContent = label;

    document.getElementById('updates-list').textContent = status.detail;

    document.getElementById('loader').style.display = 'none';
    syncClassicVersionSelect();
    updatePlayButtonText();
}

function updateSelectedRelease() {
    const select = document.getElementById('version-select');
    if (!select) return;
    document.getElementById('current-version-display').textContent = select.options[select.selectedIndex].text;
    syncClassicVersionSelect();
    updatePlayButtonText();
}

async function openGameLog() {
    try {
        await window.launcher.openGameLog();
    } catch (error) {
        showToast(setupError(error));
    }
}

async function launchGame() {
    if (isProcessing) return;
    if (isGameRunning) return openGameLog();

    if (clientStatus.state !== 'ready') {
        if (clientStatus.state !== 'checking') openSetup();
        return;
    }

    setProcessingState(true);

    try {
        updateProgress(100, "Launching...");
        await window.launcher.launchGame();
    } catch (error) {
        console.error(error);
        await refreshLocalInstallation();
        openSetup("Unable to start the game: " + setupError(error), clientStatus.state === 'ready');
    } finally {
        setProcessingState(false);
        updatePlayButtonText();
    }
}

function setProcessingState(active) {
    isProcessing = active;
    const playBtn = document.getElementById('btn-play-main');
    const classicPlayBtn = document.getElementById('classic-btn-play');
    const optionsBtn = document.getElementById('btn-options');
    const progressContainer = document.getElementById('progress-container');
    if (active) {
        if (playBtn) playBtn.classList.add('disabled');
        if (classicPlayBtn) classicPlayBtn.classList.add('disabled');
        if (optionsBtn) optionsBtn.classList.add('disabled');
        if (progressContainer) progressContainer.style.display = 'flex';
        updateProgress(0, "Preparing...");
    } else {
        if (playBtn) playBtn.classList.remove('disabled');
        if (classicPlayBtn) classicPlayBtn.classList.remove('disabled');
        if (optionsBtn) optionsBtn.classList.remove('disabled');
        if (progressContainer) progressContainer.style.display = 'none';
    }
}

function updateProgress(percent, text) {
    const bar = document.getElementById('progress-bar-fill');
    if (bar) bar.style.width = percent + "%";
    const txt = document.getElementById('progress-text');
    if (text && txt) txt.textContent = text;
}

async function toggleOptions(show) {
    if (isProcessing || savingInstances) return;
    const modal = document.getElementById('options-modal');
    if (show) {
        document.getElementById('options-error').hidden = true;
        document.getElementById('install-path-input').value = currentInstance.installPath;
        document.getElementById('exec-input').value = currentInstance.execPath;
        document.getElementById('ip-input').value = currentInstance.ip;
        document.getElementById('port-input').value = currentInstance.port;
        document.getElementById('server-checkbox').checked = currentInstance.isServer;
        if (platformInfo.platform !== 'win32') await scanCompatibilityLayers();
        const cb = document.getElementById('classic-theme-checkbox');
        if (cb) cb.checked = document.body.classList.contains('classic-theme');
        const steamDeckCb = document.getElementById('steamdeck-mode-checkbox');
        if (steamDeckCb) steamDeckCb.checked = document.body.classList.contains('steamdeck-mode');
        const layoutSelect = document.getElementById('controller-layout-select');
        if (layoutSelect) {
            const savedLayoutMode = await Store.get('legacy_controller_layout_mode', 'auto');
            layoutSelect.value = savedLayoutMode;
            GamepadManager.setControlLayoutMode(savedLayoutMode);
            applyControllerLayoutPresetState(savedLayoutMode);
        }
        document.activeElement?.blur();
        modal.style.display = 'flex';
        modal.style.opacity = '1';
        modal.querySelector('.modal-box').scrollTop = 0;
    } else {
        modal.style.display = 'none';
    }
}

async function toggleProfile(show) {
    if (isProcessing) return;
    const modal = document.getElementById('profile-modal');
    if (show) {
        document.getElementById('username-input').value = await Store.get('legacy_username', '');
        await updatePlaytimeDisplay();
        document.activeElement?.blur();
        modal.style.display = 'flex';
        modal.style.opacity = '1';
    } else {
        modal.style.display = 'none';
    }
}

async function updatePlaytimeDisplay() {
    const el = document.getElementById('playtime-display');
    const playtime = await Store.get('legacy_playtime', 0);
    if (el) el.textContent = formatPlaytime(playtime);
}

function formatPlaytime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return `${h}h ${m}m ${s}s`;
}

async function saveOptions() {
    if (savingInstances) return;
    document.getElementById('options-error').hidden = true;
    const newExec = document.getElementById('exec-input').value.trim();
    const compatSelect = document.getElementById('compat-select');
    const ip = document.getElementById('ip-input').value.trim();
    const port = document.getElementById('port-input').value.trim();
    const isServer = document.getElementById('server-checkbox').checked;
    const customProtonPath = document.getElementById('custom-proton-path').value.trim();
    const newInstallPath = document.getElementById('install-path-input').value.trim();
    const updated = {
        ...currentInstance,
        installPath: newInstallPath,
        execPath: newExec,
        ip, port, isServer,
        compatLayer: platformInfo.platform === 'win32' ? 'direct' : compatSelect.value,
        customCompatPath: platformInfo.platform === 'win32' ? '' : customProtonPath
    };
    const isClassic = document.getElementById('classic-theme-checkbox')?.checked || false;
    const isSteamDeckMode = document.getElementById('steamdeck-mode-checkbox')?.checked || false;
    const controllerLayoutMode = document.getElementById('controller-layout-select')?.value || 'auto';
    if (!await saveInstancesToStore(instances.map(item => item.id === updated.id ? updated : item), currentInstanceId, {
        legacy_classic_theme: isClassic,
        legacy_steamdeck_mode: isSteamDeckMode,
        legacy_controller_layout_mode: controllerLayoutMode
    }, true)) return;
    GamepadManager.setControlLayoutMode(controllerLayoutMode);
    applyControllerLayoutPresetState(controllerLayoutMode);
    applyTheme(isClassic);
    applySteamDeckMode(isSteamDeckMode);
    toggleOptions(false);
    await refreshLocalInstallation();
    MusicManager.reset();
    loadMainMenuSkin();
    showToast("Settings Saved");
}

async function saveProfile() {
    let username = document.getElementById('username-input').value.trim();
    if (username.length > 16) {
        username = username.substring(0, 16);
    }
    try {
        await Store.set('legacy_username', username);
    } catch (error) {
        showToast(error.message);
        return;
    }
    updateClassicUsername();
    toggleProfile(false);
    showToast("Profile Updated");
}

let toastTimeout;

function showToast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg;
    t.style.display = 'block';
    t.style.animation = 'none';
    t.offsetHeight;
    t.style.animation = 'slideUp 0.3s ease-out';
    clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
        t.style.display = 'none';
    }, 3000);
}

async function toggleMusic() {
    await MusicManager.toggle();
}

async function scanCompatibilityLayers() {
    const select = document.getElementById('compat-select');
    if (!select) return;

    const instance = currentInstance;
    const layers = await window.launcher.compatibilityLayers();
    if (instance !== currentInstance) return;

    const saved = instance.compatLayer || 'direct';

    if (!layers.some(layer => layer.cmd === saved)) {
        layers.push({ name: 'Saved runtime (not discovered)', cmd: saved });
    }

    select.replaceChildren(...layers.map(layer => new Option(layer.name, layer.cmd)));
    select.value = saved;
    updateCompatDisplay();

    const customPathInput = document.getElementById('custom-proton-path');
    if (customPathInput) customPathInput.value = instance.customCompatPath || '';
}

function updateCompatDisplay() {
    const select = document.getElementById('compat-select');
    const display = document.getElementById('current-compat-display');
    const customGroup = document.getElementById('custom-proton-group');
    if (select && display && select.selectedIndex !== -1) {
        display.textContent = select.options[select.selectedIndex].text;
        if (customGroup) customGroup.style.display = select.value === 'custom' ? 'block' : 'none';
    }
}

function toggleSidebar() {
    const sidebar = document.querySelector('.sidebar');
    const toggleIcon = document.getElementById('sidebar-toggle-icon');
    const list = document.getElementById('updates-list');

    if (sidebar.classList.contains('collapsed')) {
        list.style.display = 'flex';
        requestAnimationFrame(() => {
            sidebar.classList.remove('collapsed');
            toggleIcon.textContent = '◀';
            toggleIcon.title = 'Collapse installation';
        });
    } else {
        list.style.display = '';
        sidebar.classList.add('collapsed');
        toggleIcon.textContent = '▶';
        toggleIcon.title = 'Expand installation';
    }
}

async function loadSplashText() {
    const splashEl = document.getElementById('splash-text');
    if (!splashEl) return;
    try {
        splashEl.textContent = await window.launcher.splashText();
    } catch (e) {
        console.error("Failed to load splash text:", e);
        splashEl.textContent = "Welcome!";
    }
    const classicSplash = document.getElementById('classic-splash-text');
    if (classicSplash && splashEl) classicSplash.textContent = splashEl.textContent;
}

async function loadTheme() {
    const isClassic = await Store.get('legacy_classic_theme', false);
    const cb = document.getElementById('classic-theme-checkbox');
    if (cb) cb.checked = isClassic;
    applyTheme(isClassic);
}

async function loadSteamDeckMode() {
    const autoSteamDeck = platformInfo.steamDeck;
    const saved = await Store.get('legacy_steamdeck_mode', null);
    const enabled = saved === null ? autoSteamDeck : saved;
    const cb = document.getElementById('steamdeck-mode-checkbox');
    if (cb) cb.checked = enabled;
    applySteamDeckMode(enabled);
}

async function loadControllerLayoutMode() {
    const mode = await Store.get('legacy_controller_layout_mode', 'auto');
    GamepadManager.setControlLayoutMode(mode);
    const select = document.getElementById('controller-layout-select');
    if (select) {
        select.value = mode;
        applyControllerLayoutPresetState(mode);
    }
}

function applySteamDeckMode(enabled) {
    document.body.classList.toggle('steamdeck-mode', !!enabled);
}

function applyTheme(isClassic) {
    document.body.classList.toggle('classic-theme', isClassic);
    if (isClassic) {
        syncClassicVersionSelect();
        updateClassicUsername();
    }
}

async function updateClassicUsername() {
    const username = await Store.get('legacy_username', "Player");
    const display = document.getElementById('classic-username-display');
    const avatar = document.getElementById('classic-avatar');
    if (display) display.textContent = username || "Player";
    if (avatar) avatar.textContent = (username || "P")[0].toUpperCase();
}

function syncClassicVersionSelect() {
    const mainSelect = document.getElementById('version-select');
    const classicSelect = document.getElementById('classic-version-select');
    const classicDisplay = document.getElementById('classic-version-display');
    if (!mainSelect || !classicSelect) return;
    classicSelect.replaceChildren(...Array.from(mainSelect.children, option => option.cloneNode(true)));
    classicSelect.selectedIndex = mainSelect.selectedIndex;
    if (classicDisplay && classicSelect.selectedIndex >= 0) {
        classicDisplay.textContent = classicSelect.options[classicSelect.selectedIndex]?.text || "Loading...";
    }
}

function syncVersionFromClassic() {
    const classicSelect = document.getElementById('classic-version-select');
    const classicDisplay = document.getElementById('classic-version-display');
    const mainSelect = document.getElementById('version-select');
    if (!classicSelect || !mainSelect) return;
    mainSelect.selectedIndex = classicSelect.selectedIndex;
    if (classicDisplay && classicSelect.selectedIndex >= 0) {
        classicDisplay.textContent = classicSelect.options[classicSelect.selectedIndex]?.text || "";
    }
    updateSelectedRelease();
}
