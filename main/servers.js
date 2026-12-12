const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { gameDirectory } = require('./installation');

function validate(entry) {
    if (!entry || ![entry.ip, entry.port, entry.name].every(value =>
        typeof value === 'string' && value.trim() === value && value.length > 0 && !/[\x00-\x1f\x7f]/.test(value)
    ) || /\s/.test(entry.ip) || !/^\d+$/.test(entry.port) || Number(entry.port) < 1 || Number(entry.port) > 65535) {
        throw new Error('Invalid server name, address or port.');
    }

    return { ip: entry.ip, port: entry.port, name: entry.name };
}

function serverFile(instance) {
    const file = path.join(gameDirectory(instance), 'servers.txt');
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });

    if (stat && (!stat.isFile() || stat.nlink !== 1 || path.relative(file, fs.realpathSync(file)) !== '')) {
        throw new Error('Invalid servers file.');
    }

    return { file, exists: Boolean(stat) };
}

function list(instance) {
    const { file, exists } = serverFile(instance);

    if (!exists) return [];

    const content = fs.readFileSync(file, 'utf8');

    if (!content) return [];

    const lines = content.split(/\r?\n/);

    if (lines.at(-1) === '') lines.pop();

    if (lines.length % 3 !== 0) {
        throw new Error('Malformed servers.txt; no changes made.');
    }

    const entries = [];

    for (let i = 0; i < lines.length; i += 3) {
        entries.push(validate({
            ip: lines[i],
            port: lines[i + 1],
            name: lines[i + 2]
        }));
    }

    return entries;
}

function save(instance, entries) {
    const { file } = serverFile(instance);
    const temp = path.join(path.dirname(file), '.servers-' + randomUUID() + '.tmp');
    const content = entries.map(entry => [entry.ip, entry.port, entry.name].join('\n') + '\n').join('');
    const fd = fs.openSync(temp, 'wx');

    try {
        try {
            fs.writeFileSync(fd, content, 'utf8');
            fs.fsyncSync(fd);
        } finally {
            fs.closeSync(fd);
        }

        fs.renameSync(temp, file);
    } finally {
        if (fs.existsSync(temp)) fs.unlinkSync(temp);
    }
}

function add(instance, entry) {
    save(instance, [...list(instance), validate(entry)]);
}

function remove(instance, index, expected) {
    const entries = list(instance);
    const entry = entries[index];

    if (!Number.isInteger(index) || index < 0 || !entry ||
        !expected || !['ip', 'port', 'name'].every(key => entry[key] === expected[key])) {
        throw new Error('Server list changed. Refresh and try again.');
    }

    entries.splice(index, 1);
    save(instance, entries);
}

module.exports = { list, add, remove };
