const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { resolveExecutable } = require('./game');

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

module.exports = { directory, installed, gameDirectory, music };
