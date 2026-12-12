const DEFAULT_EXEC = "Minecraft.Client.exe";

let instances = [];
let currentInstanceId = null;
let currentInstance = null;

async function loadInstances() {
    const state = await window.launcher.loadInstances();

    instances = state.instances;
    currentInstanceId = state.activeId;
    currentInstance = instances.find(item => item.id === currentInstanceId);
}

let savingInstances = false;

async function saveInstancesToStore(items, activeId, settings = {}, validateInstallation = false) {
    if (savingInstances) return false;

    savingInstances = true;

    try {
        const state = await window.launcher.saveInstances(items, activeId, settings, validateInstallation);

        instances = state.instances;
        currentInstanceId = state.activeId;
        currentInstance = instances.find(item => item.id === currentInstanceId);

        return true;
    } catch (error) {
        if (validateInstallation) {
            const message = document.getElementById('options-error');
            message.textContent = error.message.replace(/^Error invoking remote method 'instances-save': Error: /, '');
            message.hidden = false;
            message.scrollIntoView({ block: 'nearest' });
        } else {
            showToast(error.message);
        }
        return false;
    } finally {
        savingInstances = false;
    }
}

async function toggleInstances(show) {
    if (isProcessing) return;
    const modal = document.getElementById('instances-modal');
    if (show) {
        await renderInstancesList();
        document.activeElement?.blur();
        modal.style.display = 'flex';
        modal.style.opacity = '1';
    } else {
        modal.style.display = 'none';
    }
}

async function renderInstancesList() {
    const container = document.getElementById('instances-list-container');
    container.innerHTML = '';

    if (instances.length === 0) {
        container.innerHTML = '<div class="text-center text-gray-400 py-4">No instances found.</div>';
        return;
    }

    instances.forEach((inst) => {
        const isActive = inst.id === currentInstanceId;
        const item = document.createElement('div');
        item.className = `flex justify-between items-center p-4 border-b border-[#333] hover:bg-[#111] ${isActive ? 'bg-[#1a1a1a] border-l-4 border-l-[#55ff55]' : ''}`;

        item.innerHTML = `
            <div class="flex flex-col gap-1">
                <div class="flex items-center gap-2">
                    <span class="text-white text-xl font-bold" data-name></span>
                    <span class="text-[10px] bg-[#55ff55] text-black px-1 font-bold" data-active>ACTIVE</span>
                </div>
                <span class="text-gray-500 text-xs" data-path></span>
            </div>
            <div class="flex gap-2">
                <div class="btn-mc !w-[100px] !h-[40px] !text-lg !mb-0" data-backup>BACKUPS</div>
                <div class="btn-mc !w-[100px] !h-[40px] !text-lg !mb-0" data-switch>SWITCH</div>
                <div class="btn-mc !w-[100px] !h-[40px] !text-lg !mb-0" data-delete>DELETE</div>
            </div>
        `;

        item.querySelector('[data-name]').textContent = inst.name;
        item.querySelector('[data-path]').textContent = inst.installPath;
        item.querySelector('[data-backup]').addEventListener('click', () => openSnapshotsManager(inst.id));

        if (isActive) {
            item.querySelector('[data-switch]').remove();

            const button = item.querySelector('[data-delete]');
            button.style.opacity = '0.5';
            button.style.pointerEvents = 'none';
        } else {
            item.querySelector('[data-active]').remove();
            item.querySelector('[data-switch]').addEventListener('click', () => switchInstance(inst.id));
            item.querySelector('[data-delete]').addEventListener('click', () => deleteInstance(inst.id));
        }
        container.appendChild(item);
    });
}

function toggleAddInstance(show) {
    const modal = document.getElementById('add-instance-modal');
    if (show) {
        document.getElementById('new-instance-name').value = '';
        modal.style.display = 'flex';
        modal.style.opacity = '1';
    } else {
        modal.style.display = 'none';
    }
}

function createNewInstance() {
    toggleAddInstance(true);
}

async function saveNewInstance() {
    const name = document.getElementById('new-instance-name').value.trim();

    if (!name) {
        showToast("Please enter a name for the instance.");
        return;
    }

    let installPath;

    try {
        installPath = await window.launcher.defaultInstallationPath(name);
    } catch (error) {
        showToast(error.message);
        return;
    }

    const newInst = {
        id: 'instance-' + crypto.randomUUID(),
        name,
        execPath: DEFAULT_EXEC,
        ip: "",
        port: "",
        isServer: false,
        compatLayer: 'direct',
        installPath
    };

    if (!await saveInstancesToStore([...instances, newInst], currentInstanceId)) return;
    toggleAddInstance(false);
    renderInstancesList();
    showToast("Instance Created!");
}

async function switchInstance(id) {
    if (isProcessing || id === currentInstanceId) return;

    if (!await saveInstancesToStore(instances, id)) return;

    document.getElementById('exec-input').value = currentInstance.execPath;
    document.getElementById('ip-input').value = currentInstance.ip;
    document.getElementById('port-input').value = currentInstance.port;
    document.getElementById('server-checkbox').checked = currentInstance.isServer;
    document.getElementById('install-path-input').value = currentInstance.installPath;

    if (platformInfo.platform === 'linux' || platformInfo.platform === 'darwin') {
        await scanCompatibilityLayers();
    }

    renderInstancesList();
    showToast("Switched to " + currentInstance.name);
    await refreshLocalInstallation();
    MusicManager.reset();
    loadSplashText();

    if (window.loadMainMenuSkin) window.loadMainMenuSkin();
}

async function deleteInstance(id) {
    if (id === currentInstanceId) return;

    if (confirm("Are you sure you want to delete this instance profile? (Files on disk will NOT be deleted)")) {
        if (!await saveInstancesToStore(instances.filter(i => i.id !== id), currentInstanceId)) return;
        renderInstancesList();
        showToast("Instance Deleted");
    }
}

async function browseInstallDir() {
    try {
        const dir = await window.launcher.selectDirectory();
        if (dir) document.getElementById('install-path-input').value = dir;
    } catch (error) {
        showToast(error.message);
    }
}

async function openGameDir() {
    try {
        await window.launcher.openInstallation(currentInstanceId);
    } catch (error) {
        showToast('Unable to open installation: ' + error.message);
    }
}
