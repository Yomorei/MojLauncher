const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { resolveExecutable } = require('./game');

const instancePattern = /^instance-(?:\d+|[a-f0-9-]{36})$(?![\s\S])/;
const snapshotPattern = /^snap-(\d{13})-[a-f0-9-]{36}$(?![\s\S])/;

function contains(parent, child) {
    const relative = path.relative(parent, child);
    return relative === '' || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

async function directory(dir) {
    if (!(await fs.lstat(dir)).isDirectory() || path.relative(dir, await fs.realpath(dir)) !== '') {
        throw new Error('Invalid snapshot directory: ' + dir);
    }

    return dir;
}

async function copy(source, destination) {
    await fs.cp(source, destination, {
        recursive: true,
        force: false,
        errorOnExist: true,
        filter: async entry => {
            const stat = await fs.lstat(entry);

            if ((!stat.isDirectory() && !stat.isFile()) || path.relative(entry, await fs.realpath(entry)) !== '') {
                throw new Error('Unsupported file or link: ' + entry);
            }

            return true;
        }
    });
}

function createSnapshots(userData) {
    async function root() {
        const dir = path.join(await fs.realpath(userData), 'Snapshots');
        await fs.mkdir(dir, { recursive: true });
        return directory(dir);
    }

    async function instanceDirectory(id) {
        if (typeof id !== 'string' || !instancePattern.test(id)) {
            throw new Error('Invalid instance ID.');
        }

        const dir = path.join(await root(), id);
        await fs.mkdir(dir, { recursive: true });
        return directory(dir);
    }

    async function resolve(instanceId, id) {
        if (typeof id !== 'string' || !snapshotPattern.test(id)) {
            throw new Error('Invalid snapshot ID.');
        }

        return directory(path.join(await instanceDirectory(instanceId), id));
    }

    async function list(instanceId) {
        const entries = await fs.readdir(await instanceDirectory(instanceId), { withFileTypes: true });

        return entries.filter(entry => entry.isDirectory() && snapshotPattern.test(entry.name))
            .map(entry => ({
                id: entry.name,
                timestamp: Number(snapshotPattern.exec(entry.name)[1]),
                tag: 'Manual Snapshot'
            }))
            .sort((a, b) => b.timestamp - a.timestamp);
    }

    async function create(instance) {
        const source = await fs.realpath(instance.installPath);
        const data = await fs.realpath(userData);

        if (source === path.parse(source).root || contains(source, data) || contains(data, source)) {
            throw new Error('Installation overlaps launcher data.');
        }

        const execPath = path.relative(source, resolveExecutable(instance));
        const parent = await instanceDirectory(instance.id);
        const id = 'snap-' + Date.now() + '-' + randomUUID();
        const staging = await fs.mkdtemp(path.join(parent, 'pending-'));

        try {
            await copy(source, path.join(staging, 'game'));
            await fs.writeFile(path.join(staging, 'manifest.json'), JSON.stringify({ execPath }), { flag: 'wx' });
            await fs.rename(staging, path.join(parent, id));
        } catch (error) {
            await fs.rm(staging, { recursive: true, force: true });
            throw error;
        }
    }

    async function restore(instance, id, parentPath) {
        const snapshot = await resolve(instance.id, id);
        const manifest = path.join(snapshot, 'manifest.json');

        if (!(await fs.lstat(manifest)).isFile() || path.relative(manifest, await fs.realpath(manifest)) !== '') {
            throw new Error('Invalid snapshot manifest.');
        }

        const { execPath } = JSON.parse(await fs.readFile(manifest, 'utf8'));
        const source = await directory(path.join(snapshot, 'game'));

        resolveExecutable({ installPath: source, execPath });

        const parent = await directory(await fs.realpath(parentPath));
        const install = await fs.realpath(instance.installPath).catch(error => {
            if (error.code !== 'ENOENT') throw error;
            return path.resolve(instance.installPath);
        });

        if (contains(await fs.realpath(userData), parent) || contains(install, parent)) {
            throw new Error('Choose a folder outside launcher data and the original installation.');
        }

        const destination = await fs.mkdtemp(path.join(parent, 'MojLauncher-Restored-'));

        try {
            await copy(source, destination);
            resolveExecutable({ installPath: destination, execPath });

            return { installPath: destination, execPath };
        } catch (error) {
            await fs.rm(destination, { recursive: true, force: true });
            throw error;
        }
    }

    return { list, create, restore, resolve };
}

module.exports = { createSnapshots };
