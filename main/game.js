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

    if (process.platform !== 'win32' && (!instance.compatLayer || instance.compatLayer === 'direct')) {
        if (path.extname(executable).toLowerCase() === '.exe') {
            throw new Error('Select a native executable or a Windows compatibility layer.');
        }

        try {
            fs.accessSync(executable, fs.constants.X_OK);
        } catch (error) {
            if (error.code === 'EACCES') throw new Error('The game executable does not have execute permission.');
            throw error;
        }
    }

    return executable;
}

function launch(instance, username, logPath, onState) {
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
        fs.mkdirSync(path.dirname(logPath), { recursive: true });
        const log = fs.openSync(logPath, 'w');
        let child;

        try {
            fs.writeSync(log, new Date().toISOString() + '\nExecutable: ' + executable +
                '\nWorking directory: ' + cwd + '\nMode: ' + (instance.isServer ? 'server' : 'client') + '\n\n');
            child = spawn(command, args, {
                cwd,
                env,
                shell: false,
                windowsHide: false,
                stdio: ['ignore', log, log]
            });
        } finally {
            fs.closeSync(log);
        }

        activeProcess = child;
        let startedAt = null;

        function logEvent(message) {
            try {
                fs.appendFileSync(logPath, '\n' + message + '\n');
            } catch (error) {
                console.error('Unable to write game log:', error);
            }
        }

        child.once('spawn', () => {
            startedAt = Date.now();
            onState(true, 0);
            resolve();
        });

        child.once('error', error => {
            logEvent('Process error: ' + error.message);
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
                logEvent('Process exited: ' + (signal || code));
                const failure = code !== 0
                    ? 'Game exited unexpectedly (' + (signal || code) + '). View the game log for details.'
                    : null;
                onState(false, Math.max(0, Math.floor((Date.now() - startedAt) / 1000)), failure);

                if (code !== 0) console.error('Game exited:', code, signal);
            }
        });
    });
}

module.exports = { launch, resolveExecutable, isBusy: () => activeProcess !== null };
