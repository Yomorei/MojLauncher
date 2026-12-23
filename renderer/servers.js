async function toggleServers(show) {
    if (isProcessing) return;
    const modal = document.getElementById('servers-modal');
    if (show) {
        await loadServers();
        document.activeElement?.blur();
        modal.style.display = 'flex';
        modal.style.opacity = '1';
    } else {
        modal.style.display = 'none';
    }
}

async function loadServers() {
    const id = currentInstanceId;
    const container = document.getElementById('servers-list-container');
    if (!container) return;
    container.innerHTML = '';
    try {
        const installed = (await window.launcher.installationStatus(id)).state === 'ready';

        if (id !== currentInstanceId) return;

        if (!installed) {
            container.innerHTML = '<div class="text-center text-gray-400 py-4">A playable installation is required to manage servers.</div>';
            return;
        }

        const servers = await window.launcher.listServers(id);

        if (id !== currentInstanceId) return;
        if (servers.length === 0) {
            container.innerHTML = '<div class="text-center text-gray-400 py-4">No servers added yet.</div>';
            return;
        }
        servers.forEach((s, index) => {
            const item = document.createElement('div');
            item.className = 'flex justify-between items-center p-3 border-b border-[#333] hover:bg-[#111]';
            item.innerHTML = `<div class="flex flex-col"><span class="text-white text-xl" data-name></span><span class="text-gray-400 text-sm" data-address></span></div><div class="btn-mc !w-[100px] !h-[40px] !text-lg !mb-0" data-delete>DELETE</div>`;

            item.querySelector('[data-name]').textContent = s.name;
            item.querySelector('[data-address]').textContent = s.ip + ':' + s.port;
            item.querySelector('[data-delete]').addEventListener('click', () => removeServer(id, index, s));
            container.appendChild(item);
        });
    } catch (e) {
        console.error("Failed to load servers:", e);
        container.innerHTML = '<div class="text-center text-red-400 py-4">Error loading servers.</div>';
    }
}

async function addServer() {
    const nameInput = document.getElementById('server-name-input');
    const ipInput = document.getElementById('server-ip-input');
    const portInput = document.getElementById('server-port-input');
    const name = nameInput.value.trim();
    const ip = ipInput.value.trim();
    const port = portInput.value.trim() || "25565";
    if (!name || !ip) {
        showToast("Name and IP are required!");
        return;
    }
    try {
        const id = currentInstanceId;
        const installed = (await window.launcher.installationStatus(id)).state === 'ready';

        if (id !== currentInstanceId) return;

        if (!installed) {
            showToast('A playable installation is required.');
            return;
        }

        await window.launcher.addServer(id, { ip, port, name });
        nameInput.value = '';
        ipInput.value = '';
        portInput.value = '';
        showToast("Server Added!");
        loadServers();
    } catch (e) {
        showToast("Failed to save server: " + e.message);
    }
}

async function removeServer(id, index, entry) {
    try {
        await window.launcher.removeServer(id, index, entry);
        await loadServers();
        showToast('Server Removed');
    } catch (error) {
        showToast(error.message);
        await loadServers();
    }
}
