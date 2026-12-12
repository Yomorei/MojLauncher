const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { gameDirectory } = require('./installation');

const MAX_BYTES = 1024 * 1024;
const signature = Buffer.from('89504e470d0a1a0a', 'hex');

function pngHeight(bytes) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 33 || bytes.byteLength > MAX_BYTES) {
        throw new Error('Invalid PNG size. Maximum file size is 1 MiB.');
    }

    const png = Buffer.from(bytes);

    if (!png.subarray(0, 8).equals(signature) || png.readUInt32BE(8) !== 13 || png.toString('ascii', 12, 16) !== 'IHDR') {
        throw new Error('Invalid PNG header.');
    }

    const height = png.readUInt32BE(20);

    if (png.readUInt32BE(16) !== 64 || ![32, 64].includes(height)) {
        throw new Error('Skin must be 64x32 or 64x64 pixels.');
    }

    return height;
}

function skinFile(instance) {
    let dir = gameDirectory(instance);

    for (const part of ['Common', 'res', 'mob']) {
        dir = path.join(dir, part);

        const stat = fs.lstatSync(dir, { throwIfNoEntry: false });

        if (!stat) return null;

        if (!stat.isDirectory() || path.relative(dir, fs.realpathSync(dir)) !== '') {
            throw new Error('Invalid skin directory.');
        }
    }

    const file = path.join(dir, 'char.png');
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });

    if (stat && (!stat.isFile() || stat.nlink !== 1 || path.relative(file, fs.realpathSync(file)) !== '')) {
        throw new Error('Invalid skin file.');
    }

    return { file, stat };
}

function read(instance) {
    const target = skinFile(instance);

    if (!target?.stat) return null;
    if (target.stat.size > MAX_BYTES) throw new Error('Skin file exceeds 1 MiB.');

    const bytes = fs.readFileSync(target.file);

    pngHeight(bytes);

    return bytes;
}

function save(instance, bytes) {
    if (pngHeight(bytes) !== 32) throw new Error('Saved skin must be 64x32 pixels.');

    const target = skinFile(instance);

    if (!target) throw new Error('Skin resource directory is missing.');

    const temp = path.join(path.dirname(target.file), '.skin-' + randomUUID() + '.tmp');
    const fd = fs.openSync(temp, 'wx');

    try {
        try {
            fs.writeFileSync(fd, bytes);
            fs.fsyncSync(fd);
        } finally {
            fs.closeSync(fd);
        }

        fs.renameSync(temp, target.file);
    } finally {
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
}

module.exports = { pngHeight, read, save };
