const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { resolveExecutable } = require('./game');

function requiredFiles(executable) {
    const name = path.basename(executable).toLowerCase();
    if (!['minecraft.client.exe', 'minecraft.client'].includes(name)) return [];

    const files = [
        ['Common/res', 'directory'],
        ['Common/Media/MediaWindows64.arc', 'file']
    ];
    if (name.endsWith('.exe')) files.push(['iggy_w64.dll', 'file']);
    return files;
}

function missingFiles(root, executable) {
    return requiredFiles(executable).filter(([name, type]) => {
        const stat = fs.statSync(path.join(root, name), { throwIfNoEntry: false });
        return !stat || (type === 'directory' ? !stat.isDirectory() : !stat.isFile() || !stat.size);
    }).map(([name]) => name);
}

function directory(instance) {
    if (!instance || typeof instance.installPath !== 'string' || !path.isAbsolute(instance.installPath)) {
        throw new Error('Invalid installation directory.');
    }

    let root;
    try {
        root = fs.realpathSync(instance.installPath);
    } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes(error.code)) {
            throw new Error('Installation directory does not exist.');
        }
        throw error;
    }

    if (!fs.statSync(root).isDirectory() || root === path.parse(root).root) {
        throw new Error('Invalid installation directory.');
    }

    return root;
}

function installed(instance) {
    try {
        directory(instance);
        resolveExecutable(instance);
        return true;
    } catch (error) {
        if (error.code && !['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
        return false;
    }
}

function status(instance) {
    let executable;

    try {
        executable = resolveExecutable(instance);
    } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes(error.code)) {
            return { state: 'missing-client', detail: 'Install Portable LCE or select an existing game folder.' };
        }
        return { state: 'invalid', detail: error.message };
    }

    const root = path.dirname(executable);
    const missing = missingFiles(root, executable);
    if (missing.length) {
        return { state: 'missing-resources', detail: 'Missing game files: ' + missing.join(', ') + '.' };
    }

    return { state: 'ready', detail: root, canImport: requiredFiles(executable).length > 0 };
}

async function importResources(instance, source, signal) {
    const executable = resolveExecutable(instance);
    const target = path.dirname(executable);
    const root = directory({ installPath: source });
    const relative = path.relative(root, target);
    const reverse = path.relative(target, root);

    if (!relative || [relative, reverse].some(value => !path.isAbsolute(value) &&
        value !== '..' && !value.startsWith('..' + path.sep))) {
        throw new Error('Choose a separate game folder.');
    }

    if (!requiredFiles(executable).length) throw new Error('Resource import is available for Portable LCE clients.');
    const missing = missingFiles(root, executable);
    if (missing.length) throw new Error('Selected folder is missing: ' + missing.join(', ') + '.');

    const names = ['Common', 'music', 'Sound', 'Windows64Media'];
    if (path.extname(executable).toLowerCase() === '.exe') {
        for (const entry of await fs.promises.readdir(root, { withFileTypes: true })) {
            if (entry.isFile() && path.extname(entry.name).toLowerCase() === '.dll') names.push(entry.name);
        }
    }

    for (const name of names) {
        signal.throwIfAborted();
        const from = path.join(root, name);
        const to = path.join(target, name);
        if (!fs.lstatSync(from, { throwIfNoEntry: false })) continue;

        await fs.promises.cp(from, to, {
            recursive: true,
            force: false,
            errorOnExist: false,
            mode: fs.constants.COPYFILE_EXCL,
            filter: async (entry, destination) => {
                signal.throwIfAborted();
                const stat = await fs.promises.lstat(entry);
                const existing = fs.lstatSync(destination, { throwIfNoEntry: false });
                if ((!stat.isFile() && !stat.isDirectory()) ||
                    (existing && (stat.isDirectory() ? !existing.isDirectory() : !existing.isFile()))) {
                    throw new Error('Unsupported file or link: ' + entry);
                }
                return true;
            }
        });
    }

    return status(instance);
}

function gameDirectory(instance) {
    const root = directory(instance);
    try {
        resolveExecutable(instance);
    } catch (error) {
        if (['ENOENT', 'ENOTDIR'].includes(error.code)) {
            throw new Error('Executable not found in the installation directory.');
        }
        throw error;
    }
    return root;
}

function music(instance) {
    if (!installed(instance)) return [];

    let dir = gameDirectory(instance);

    for (const name of ['music', 'music']) {
        dir = path.join(dir, name);

        const stat = fs.lstatSync(dir, { throwIfNoEntry: false });

        if (!stat) return [];

        if (!stat.isDirectory() || path.relative(dir, fs.realpathSync(dir)) !== '') {
            throw new Error('Invalid music directory.');
        }
    }

    return fs.readdirSync(dir, { withFileTypes: true })
        .filter(entry => entry.isFile() && path.extname(entry.name).toLowerCase() === '.ogg')
        .map(entry => path.join(dir, entry.name))
        .filter(file => path.relative(file, fs.realpathSync(file)) === '')
        .map(file => pathToFileURL(file).href);
}

module.exports = { directory, installed, status, importResources, gameDirectory, music };
