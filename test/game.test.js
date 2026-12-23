const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { defaultExecutable } = require('../main/platform');
const { resolveExecutable, launch } = require('../main/game');
const { installed, status, importResources } = require('../main/installation');

test('default client executable matches the platform', () => {
    assert.equal(defaultExecutable('win32'), 'Minecraft.Client.exe');
    assert.equal(defaultExecutable('linux'), 'Minecraft.Client');
});

test('native installation validation and process lifecycle', { skip: process.platform !== 'linux' }, async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mojlauncher-test-'));
    const instance = {
        installPath: root,
        execPath: defaultExecutable(),
        compatLayer: 'direct',
        ip: '',
        port: '',
        isServer: false
    };

    try {
        const executable = path.join(root, instance.execPath);
        assert.equal(installed(instance), false);

        fs.writeFileSync(executable, '#!/bin/sh\nexit 0\n', { mode: 0o644 });
        assert.equal(installed(instance), false);
        assert.throws(() => resolveExecutable(instance), /execute permission/);

        fs.chmodSync(executable, 0o755);
        assert.equal(resolveExecutable(instance), executable);
        assert.equal(installed(instance), true);

        const states = [];
        await new Promise((resolve, reject) => {
            launch(instance, '', path.join(root, 'game.log'), running => {
                states.push(running);
                if (!running) resolve();
            }).catch(reject);
        });
        assert.deepEqual(states, [true, false]);

        const windows = { ...instance, execPath: 'Minecraft.Client.exe' };
        fs.copyFileSync(executable, path.join(root, windows.execPath));
        assert.throws(() => resolveExecutable(windows), /native executable/);
        assert.equal(resolveExecutable({ ...windows, compatLayer: 'wine' }), path.join(root, windows.execPath));
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('game launch records both output streams and reports nonzero exit on Windows and Linux', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mojlauncher-test-'));
    const executable = fs.realpathSync(process.execPath);
    const fixture = path.join(root, 'launch.cjs');
    const logPath = path.join(root, 'game.log');
    const previousOptions = process.env.NODE_OPTIONS;

    try {
        const instance = {
            installPath: path.dirname(executable),
            execPath: path.basename(executable),
            compatLayer: 'direct',
            ip: '', port: '', isServer: false
        };
        fs.writeFileSync(fixture, `console.log('client startup');
console.error('missing test dependency');
process.exitCode = 7;
`);
        process.env.NODE_OPTIONS = '--require "' + fixture.replaceAll('\\', '/') + '"';

        const states = [];
        const failure = await new Promise((resolve, reject) => {
            launch(instance, '', logPath, (running, _elapsed, error) => {
                states.push(running);
                if (!running) resolve(error);
            }).catch(reject);
        });

        assert.deepEqual(states, [true, false]);
        assert.match(failure, /unexpectedly \(7\)/);
        const log = fs.readFileSync(logPath, 'utf8');
        assert.match(log, /client startup/);
        assert.match(log, /missing test dependency/);
        assert.match(log, /Process exited: 7/);
        assert.ok(log.includes('Working directory: ' + instance.installPath));
    } finally {
        if (previousOptions === undefined) delete process.env.NODE_OPTIONS;
        else process.env.NODE_OPTIONS = previousOptions;
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('imports compatible game files without replacing saved data or the downloaded executable', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mojlauncher-test-'));
    const target = path.join(root, 'target');
    const source = path.join(root, 'source');
    const instance = { installPath: target, execPath: defaultExecutable(), compatLayer: 'direct' };
    const signal = new AbortController().signal;

    try {
        fs.mkdirSync(target);
        fs.mkdirSync(source);
        fs.writeFileSync(path.join(target, instance.execPath), 'downloaded client', { mode: 0o755 });
        fs.writeFileSync(path.join(source, instance.execPath), 'old client');
        fs.writeFileSync(path.join(target, 'world.sav'), 'existing save');
        fs.writeFileSync(path.join(source, 'world.sav'), 'other save');
        fs.mkdirSync(path.join(target, 'Common', 'res'), { recursive: true });
        fs.writeFileSync(path.join(target, 'Common', 'res', 'existing.txt'), 'existing');
        assert.equal(status(instance).state, 'missing-resources');
        await assert.rejects(importResources(instance, source, signal), /Selected folder is missing/);
        await assert.rejects(importResources(instance, target, signal), /separate game folder/);

        fs.mkdirSync(path.join(source, 'Common', 'res'), { recursive: true });
        fs.mkdirSync(path.join(source, 'Common', 'Media'));
        fs.writeFileSync(path.join(source, 'Common', 'res', 'existing.txt'), 'other');
        fs.writeFileSync(path.join(source, 'Common', 'Media', 'MediaWindows64.arc'), 'resource');
        fs.mkdirSync(path.join(source, 'Sound'));
        fs.writeFileSync(path.join(source, 'Sound', 'sound.dat'), 'audio');
        if (process.platform === 'win32') {
            assert.match(status(instance).detail, /iggy_w64.dll/);
            fs.writeFileSync(path.join(source, 'iggy_w64.dll'), 'test runtime');
        }

        assert.equal((await importResources(instance, source, signal)).state, 'ready');
        assert.equal(fs.readFileSync(path.join(target, instance.execPath), 'utf8'), 'downloaded client');
        assert.equal(fs.readFileSync(path.join(target, 'world.sav'), 'utf8'), 'existing save');
        assert.equal(fs.readFileSync(path.join(target, 'Common', 'res', 'existing.txt'), 'utf8'), 'existing');
        assert.equal(fs.readFileSync(path.join(target, 'Sound', 'sound.dat'), 'utf8'), 'audio');

        assert.equal((await importResources(instance, source, signal)).state, 'ready');
        const cancelled = new AbortController();
        cancelled.abort();
        await assert.rejects(importResources(instance, source, cancelled.signal), /abort/i);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});

test('resource import will not follow a destination directory link', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mojlauncher-test-'));
    const target = path.join(root, 'target');
    const source = path.join(root, 'source');
    const outside = path.join(root, 'outside');
    const instance = { installPath: target, execPath: defaultExecutable(), compatLayer: 'direct' };

    try {
        fs.mkdirSync(target);
        fs.mkdirSync(outside);
        fs.mkdirSync(path.join(source, 'Common', 'Media'), { recursive: true });
        fs.mkdirSync(path.join(source, 'Common', 'res'));
        fs.writeFileSync(path.join(source, 'Common', 'Media', 'MediaWindows64.arc'), 'resource');
        fs.writeFileSync(path.join(target, instance.execPath), 'client', { mode: 0o755 });
        if (process.platform === 'win32') fs.writeFileSync(path.join(source, 'iggy_w64.dll'), 'runtime');
        fs.symlinkSync(outside, path.join(target, 'Common'), process.platform === 'win32' ? 'junction' : 'dir');

        await assert.rejects(importResources(instance, source, new AbortController().signal));
        assert.deepEqual(fs.readdirSync(outside), []);
    } finally {
        fs.rmSync(root, { recursive: true, force: true });
    }
});
