let snapshotInstanceId = null;

async function toggleSnapshots(show, id = null) {
    if (isProcessing) return;
    const modal = document.getElementById('snapshots-modal');
    if (show) {
        snapshotInstanceId = id || currentInstanceId;
        const inst = instances.find(i => i.id === snapshotInstanceId);
        document.getElementById('snapshot-instance-name').textContent = inst ? inst.name : "";
        await renderSnapshotsList();
        document.activeElement?.blur();
        modal.style.display = 'flex';
        modal.style.opacity = '1';
    } else {
        modal.style.display = 'none';
    }
}

async function renderSnapshotsList() {
    const container = document.getElementById('snapshots-list-container');
    container.innerHTML = '';
    let snapshots;

    try {
        snapshots = await window.launcher.listSnapshots(snapshotInstanceId);
    } catch (error) {
        container.textContent = error.message;
        return;
    }

    if (!snapshots.length) {
        container.innerHTML = '<div class="text-center text-gray-400 py-4">No snapshots found.</div>';
        return;
    }

    snapshots.forEach((snap) => {
        const item = document.createElement('div');
        item.className = 'flex justify-between items-center p-3 border-b border-[#333] hover:bg-[#111]';
        const date = new Date(snap.timestamp).toLocaleString();
        item.innerHTML = `
            <div class="flex flex-col">
                <span class="text-white text-lg font-bold" data-tag></span>
                <span class="text-gray-400 text-sm" data-date></span>
            </div>
            <div class="flex gap-2">
                <div class="btn-mc !w-[100px] !h-[40px] !text-lg !mb-0" data-rollback>RESTORE</div>
                <div class="btn-mc !w-[100px] !h-[40px] !text-lg !mb-0" data-delete>DELETE</div>
            </div>
        `;

        item.querySelector('[data-tag]').textContent = snap.tag || 'Unknown Version';
        item.querySelector('[data-date]').textContent = date;
        item.querySelector('[data-rollback]').addEventListener('click', () => restoreSnapshot(snap.id));
        item.querySelector('[data-delete]').addEventListener('click', () => deleteSnapshot(snap.id));
        container.appendChild(item);
    });
}

function openSnapshotsManager(id) {
    toggleSnapshots(true, id);
}

async function snapshotAction(channel, id, message) {
    if (isProcessing) return;

    setProcessingState(true);
    updateProgress(0, message);

    try {
        const actions = {
            'snapshot-create': () => window.launcher.createSnapshot(snapshotInstanceId),
            'snapshot-restore': () => window.launcher.restoreSnapshot(snapshotInstanceId, id),
            'snapshot-delete': () => window.launcher.deleteSnapshot(snapshotInstanceId, id)
        };

        if (!Object.hasOwn(actions, channel)) throw new Error('Unknown snapshot action.');

        const result = await actions[channel]();

        if (result === false) return;

        if (channel === 'snapshot-restore') {
            await loadInstances();
            await renderInstancesList();
            showToast('Restored as a new instance.');
        } else {
            showToast(channel === 'snapshot-create' ? 'Snapshot created.' : 'Snapshot moved to trash.');
        }

        await renderSnapshotsList();
    } catch (error) {
        console.error(error);
        showToast(error.message);
    } finally {
        setProcessingState(false);
        updatePlayButtonText();
    }
}

function createSnapshotManual() {
    return snapshotAction('snapshot-create', null, 'Creating snapshot...');
}

function restoreSnapshot(id) {
    return snapshotAction('snapshot-restore', id, 'Restoring snapshot...');
}

function deleteSnapshot(id) {
    return snapshotAction('snapshot-delete', id, 'Deleting snapshot...');
}
