const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

let activeProcess = null;

function resolveExecutable(instance) {
    if (!instance || typeof instance.installPath !== 'string' || !path.isAbsolute(instance.installPath) ||
        typeof instance.execPath !== 'string' || !instance.execPath || path.isAbsolute(instance.execPath)) {
        throw new Error('Invalid game installation.');
    }

    const root = fs.realpathSync(instance.installPath);
    const executable = fs.realpathSync(path.resolve(root, instance.execPath));
    const relative = path.relative(root, executable);

    if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative) ||
        !fs.statSync(executable).isFile()) {
        throw new Error('Executable must be inside the installation directory.');
    }

    if (process.platform === 'win32' && path.extname(executable).toLowerCase() !== '.exe') {
        throw new Error('Select a Windows executable.');
    }

    return executable;
}

function launch(instance, username, onState) {
    if (activeProcess) throw new Error('Game is already running or starting.');

    const executable = resolveExecutable(instance);
    const cwd = path.dirname(executable);
    const args = [];

    for (const value of [username, instance.ip, instance.port]) {
        if (typeof value !== 'string' || value.includes('\0')) {
            throw new Error('Invalid launch arguments.');
        }
    }

    if (typeof instance.isServer !== 'boolean') throw new Error('Invalid server mode.');
    if (username) args.push('-name', username);
    if (instance.isServer) args.push('-server');
    if (instance.ip) args.push('-ip', instance.ip);
    if (instance.port) args.push('-port', instance.port);

    let command = executable;
    const env = { ...process.env };

    if (process.platform !== 'win32') {
        const compat = instance.compatLayer || 'direct';

        if (compat === 'wine' || compat === 'wine64') {
            command = compat;
            args.unshift(executable);
        } else if (compat !== 'direct') {
            command = compat === 'custom' ? instance.customCompatPath : compat;

            if (typeof command !== 'string' || !path.isAbsolute(command) || !fs.statSync(command).isFile()) {
                throw new Error('Invalid compatibility runtime.');
            }

            const prefix = path.join(cwd, 'pfx');

            fs.mkdirSync(prefix, { recursive: true });

            env.STEAM_COMPAT_CLIENT_INSTALL_PATH = '';
            env.STEAM_COMPAT_DATA_PATH = prefix;

            args.unshift('run', executable);
        }
    }

    return new Promise((resolve, reject) => {
        const child = spawn(command, args, {
            cwd,
            env,
            shell: false,
            stdio: 'ignore'
        });

        activeProcess = child;
        let startedAt = null;

        child.once('spawn', () => {
            startedAt = Date.now();
            onState(true, 0);
            resolve();
        });

        child.once('error', error => {
            if (startedAt === null) {
                activeProcess = null;
                reject(error);
            } else {
                console.error('Game process error:', error);
            }
        });

        child.once('close', (code, signal) => {
            if (activeProcess !== child) return;

            activeProcess = null;

            if (startedAt !== null) {
                onState(false, Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));

                if (code !== 0) console.error('Game exited:', code, signal);
            }
        });
    });
}

module.exports = { launch, resolveExecutable, isBusy: () => activeProcess !== null };
