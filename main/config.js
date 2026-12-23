const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { gameDirectory } = require('./installation');
const { defaultExecutable } = require('./platform');

const text = (value, max) => typeof value === 'string' && value.length <= max && !/[\x00-\x1f\x7f]/.test(value);
const bool = value => typeof value === 'boolean';

const preferences = {
    legacy_username: value => text(value, 16) && /^[a-zA-Z0-9_]*$/.test(value),
    legacy_music_enabled: bool,
    legacy_music_volume: value => Number.isFinite(value) && value >= 0 && value <= 1,
    legacy_classic_theme: bool,
    legacy_steamdeck_mode: value => value === null || bool(value),
    legacy_controller_layout_mode: value => ['auto', 'xbox', 'nintendo'].includes(value)
};

const validPlaytime = value => Number.isSafeInteger(value) && value >= 0;

function absolutePath(value) {
    if (!text(value, 4096) || !path.isAbsolute(value)) return false;

    if (process.platform === 'win32' && (!/^[a-z]:[\\/]/i.test(value) || /[:<>"|?*]/.test(value.slice(2)))) {
        return false;
    }

    return path.resolve(value) !== path.parse(path.resolve(value)).root;
}

function validateInstance(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error('Invalid instance.');
    }

    const {
        id, name, installPath, execPath, ip, port, isServer,
        compatLayer = 'direct', customCompatPath = ''
    } = item;

    if (typeof id !== 'string' || !/^instance-(?:\d{1,20}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$(?![\s\S])/.test(id)) {
        throw new Error('Invalid instance ID.');
    }

    if (!text(name, 160) || !name.trim()) {
        throw new Error('Invalid instance name.');
    }

    if (!absolutePath(installPath)) {
        throw new Error('Select an absolute local installation directory.');
    }

    if (!text(execPath, 1024) || !execPath || path.isAbsolute(execPath) ||
        /[:<>"|?*]/.test(execPath) ||
        execPath.split(/[\\/]/).some(part => !part || part === '.' || part === '..')) {
        throw new Error('Invalid relative executable path.');
    }

    if (process.platform === 'win32' && path.extname(execPath).toLowerCase() !== '.exe') {
        throw new Error('Select a Windows executable.');
    }

    if (!text(ip, 253) || /\s/.test(ip) || ip.startsWith('-')) {
        throw new Error('Invalid server address.');
    }

    if (!text(port, 5) || (port !== '' && (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535))) {
        throw new Error('Invalid server port.');
    }

    if (!bool(isServer)) throw new Error('Invalid server mode.');

    if (!['direct', 'wine', 'wine64', 'custom'].includes(compatLayer) && !absolutePath(compatLayer)) {
        throw new Error('Invalid compatibility runtime.');
    }

    if (customCompatPath !== '' && !absolutePath(customCompatPath)) {
        throw new Error('Invalid custom runtime path.');
    }

    if (compatLayer === 'custom' && !customCompatPath) {
        throw new Error('Select a custom runtime.');
    }

    return {
        id, name, installPath, execPath, ip, port,
        isServer, compatLayer, customCompatPath
    };
}

function validateInstances(items) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 1000) {
        throw new Error('Invalid instance list.');
    }

    const result = items.map(validateInstance);

    if (new Set(result.map(item => item.id)).size !== result.length) {
        throw new Error('Duplicate instance ID.');
    }

    return result;
}

function validatePreference(key, value) {
    if (typeof key !== 'string' || !Object.hasOwn(preferences, key) || !preferences[key](value)) {
        throw new Error('Invalid or unwritable preference: ' + String(key));
    }
}

function createConfig(store, defaultPath) {
    function read(key) {
        if (typeof key !== 'string' || (!Object.hasOwn(preferences, key) && key !== 'legacy_playtime')) {
            throw new Error('Unknown preference.');
        }

        const value = store.get(key);

        if (value === undefined) return undefined;

        if (!(key === 'legacy_playtime' ? validPlaytime(value) : preferences[key](value))) {
            throw new Error('Invalid stored preference: ' + key);
        }

        return value;
    }

    function write(key, value) {
        validatePreference(key, value);
        store.set(key, value);
    }

    function saveInstances(items, activeId, settings = {}, validateInstallation = false) {
        const instances = validateInstances(items);

        if (!instances.some(item => item.id === activeId)) {
            throw new Error('Invalid active instance.');
        }

        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
            throw new Error('Invalid preferences.');
        }

        const values = Object.entries(settings);

        for (const [key, value] of values) validatePreference(key, value);
        if (typeof validateInstallation !== 'boolean') throw new Error('Invalid installation validation flag.');
        if (validateInstallation) gameDirectory(instances.find(item => item.id === activeId));

        const old = store.get('legacy_instances') ?? [];

        if (!Array.isArray(old)) throw new Error('Invalid stored instance list.');

        const records = instances.map(item => ({
            ...old.find(record => record?.id === item.id),
            ...item
        }));

        store.set({
            ...Object.fromEntries(values),
            legacy_instances: records,
            legacy_current_instance_id: activeId
        });

        return { instances, activeId };
    }

    function loadInstances() {
        const stored = store.get('legacy_instances');

        if (stored === undefined || stored === null) {
            const item = {
                id: 'instance-' + randomUUID(),
                name: 'Default Instance',
                installPath: store.get('legacy_install_path', defaultPath),
                execPath: store.get('legacy_exec_path', defaultExecutable()),
                ip: store.get('legacy_ip', ''),
                port: store.get('legacy_port', ''),
                isServer: store.get('legacy_is_server', false),
                compatLayer: store.get('legacy_compat_layer', 'direct')
            };

            return saveInstances([item], item.id);
        }

        const instances = validateInstances(stored);
        let activeId = store.get('legacy_current_instance_id');

        if (!instances.some(item => item.id === activeId)) {
            activeId = instances[0].id;
            store.set('legacy_current_instance_id', activeId);
        }

        return { instances, activeId };
    }

    return { read, write, saveInstances, loadInstances };
}

module.exports = { createConfig };
