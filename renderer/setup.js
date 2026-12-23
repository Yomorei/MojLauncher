let setupBusy = false;
let setupLaunchFailure = false;

function setupError(error) {
    return error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
}

function showSetupError(message) {
    const error = document.getElementById('setup-error');
    error.textContent = message;
    error.hidden = !message;
}

function renderSetup() {
    const state = clientStatus.state;
    const missingClient = state === 'missing-client';
    const missingResources = state === 'missing-resources';
    const downloadable = platformInfo.arch === 'x64' && ['win32', 'linux'].includes(platformInfo.platform);
    let detail = clientStatus.detail;

    if (missingClient) {
        detail = 'Install the latest Portable LCE game package, or choose your existing game folder. Full downloads include the client and required game files.';
        if (!downloadable) detail = 'Automatic downloads are available for Windows and Linux x64 only. Choose an existing game folder.';
        else if (platformInfo.platform === 'linux') detail += ' The native Linux build is experimental.';
    } else if (missingResources) {
        detail = 'This installation is incomplete. ' + detail + ' Download the complete package to finish setup, or choose an existing game folder.';
    } else if (state === 'ready') {
        detail = 'Required game files found. Press Play to start the client.';
    }

    document.getElementById('setup-description').textContent = detail;
    document.getElementById('setup-path').textContent = currentInstance.installPath;
    document.getElementById('setup-download').hidden = setupBusy || !(missingClient || missingResources) || !downloadable;
    document.getElementById('setup-import').hidden = setupBusy || !(missingResources || clientStatus.canImport);
    document.getElementById('setup-existing').hidden = setupBusy;
    document.getElementById('setup-folder').hidden = setupBusy || !(missingResources || state === 'ready');
    document.getElementById('setup-check').hidden = setupBusy || state === 'ready';
    document.getElementById('setup-progress').hidden = !setupBusy;
    document.getElementById('setup-log').hidden = setupBusy || !setupLaunchFailure;
    document.getElementById('setup-close').textContent = setupBusy ? 'CANCEL' : 'CLOSE';
}

function openSetup(message = '', launchFailure = false) {
    if (!currentInstance) return;
    const modal = document.getElementById('setup-modal');
    setupLaunchFailure = launchFailure;
    showSetupError(message);
    renderSetup();
    modal.style.display = 'flex';
    modal.querySelector('button:not([hidden])')?.focus();
}

function closeSetup() {
    if (setupBusy) {
        window.launcher.cancelInstallation().catch(error => showSetupError(setupError(error)));
        return;
    }

    document.getElementById('setup-modal').style.display = 'none';
    focusPrimaryPlayButton();
}

function updateSetupProgress(percent, message) {
    const bar = document.getElementById('setup-progress-bar');
    if (percent === null) bar.removeAttribute('value');
    else bar.value = percent;
    document.getElementById('setup-progress-text').textContent = message;
}

async function finishSetup() {
    await loadInstances();
    await refreshLocalInstallation();
    MusicManager.reset();
    loadMainMenuSkin();

    renderSetup();
}

async function setupOperation(operation, message) {
    if (setupBusy || isProcessing || isGameRunning) return;

    setupBusy = true;
    isProcessing = true;
    showSetupError('');
    updateSetupProgress(null, message);
    renderSetup();
    document.getElementById('setup-close').focus();

    let completed = false;

    try {
        const result = await operation(currentInstanceId);
        await finishSetup();
        completed = Boolean(result);
    } catch (error) {
        const message = setupError(error);
        showSetupError(/abort/i.test(message) ? 'Operation cancelled.' : message);
        await refreshLocalInstallation();
    } finally {
        setupBusy = false;
        isProcessing = false;
        updatePlayButtonText();
        renderSetup();
    }

    if (completed && clientStatus.state === 'ready') {
        closeSetup();
        showToast('Game setup complete. Press Play.');
    }
}

async function setupExisting() {
    if (setupBusy || isProcessing || isGameRunning) return;

    try {
        if (await window.launcher.selectInstallation(currentInstanceId)) {
            showSetupError('');
            await finishSetup();
            if (clientStatus.state === 'ready') closeSetup();
        }
    } catch (error) {
        showSetupError(setupError(error));
    }
}

async function setupFolder() {
    try {
        await window.launcher.openInstallation(currentInstanceId);
    } catch (error) {
        showSetupError(setupError(error));
    }
}

async function setupCheck() {
    if (setupBusy || isProcessing) return;
    showSetupError('');

    try {
        await finishSetup();
        if (clientStatus.state === 'ready') closeSetup();
    } catch (error) {
        showSetupError(setupError(error));
    }
}

document.getElementById('setup-download').addEventListener('click', () =>
    setupOperation(window.launcher.downloadInstallation, 'Checking for a release…'));
document.getElementById('setup-import').addEventListener('click', () =>
    setupOperation(window.launcher.importResources, 'Choose your compatible game folder…'));
document.getElementById('setup-log').addEventListener('click', openGameLog);
document.getElementById('setup-existing').addEventListener('click', setupExisting);
document.getElementById('setup-folder').addEventListener('click', setupFolder);
document.getElementById('setup-check').addEventListener('click', setupCheck);
document.getElementById('setup-close').addEventListener('click', closeSetup);
document.getElementById('options-setup').addEventListener('click', async () => {
    if (isProcessing) return;
    if (isGameRunning) {
        showToast('Close the game before changing setup.');
        return;
    }
    await toggleOptions(false);
    await refreshLocalInstallation();
    openSetup();
});

document.getElementById('setup-modal').addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        event.preventDefault();
        closeSetup();
    } else if (event.key === 'Tab') {
        const buttons = Array.from(event.currentTarget.querySelectorAll('button:not([hidden])'));
        const first = buttons[0];
        const last = buttons.at(-1);

        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }
});
