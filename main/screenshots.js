const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const pattern = /^screenshot-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.png$/;

function validName(name) {
    return typeof name === 'string' && name.endsWith('.png') && pattern.test(name);
}

function createGallery(userData) {
    function directory() {
        const root = fs.realpathSync(userData);
        const dir = path.join(root, 'Screenshots');

        fs.mkdirSync(dir, { recursive: true });

        if (!fs.lstatSync(dir).isDirectory() || path.relative(dir, fs.realpathSync(dir)) !== '') {
            throw new Error('Invalid screenshot directory.');
        }

        return dir;
    }

    function resolve(name) {
        if (!validName(name)) throw new Error('Invalid screenshot name.');

        const file = path.join(directory(), name);
        const stat = fs.lstatSync(file, { throwIfNoEntry: false });

        if (!stat) return null;

        if (!stat.isFile() || path.relative(file, fs.realpathSync(file)) !== '') {
            throw new Error('Invalid screenshot file.');
        }

        return file;
    }

    function list() {
        const dir = directory();

        return fs.readdirSync(dir, { withFileTypes: true })
            .filter(entry => entry.isFile() && validName(entry.name))
            .map(entry => entry.name)
            .sort().reverse()
            .map(name => ({
                name,
                url: pathToFileURL(path.join(dir, name)).href
            }));
    }

    function save(png) {
        const name = 'screenshot-' + new Date().toISOString().replace(/[:.]/g, '-') + '.png';

        fs.writeFileSync(path.join(directory(), name), png, { flag: 'wx' });

        return name;
    }

    function remove(name) {
        const file = resolve(name);

        if (!file) return false;

        fs.unlinkSync(file);

        return true;
    }

    return { directory, resolve, list, save, remove };
}

module.exports = { createGallery };
