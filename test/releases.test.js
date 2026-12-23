const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { test } = require('node:test');
const { installClient, releaseAsset } = require('../main/releases');
const { status } = require('../main/installation');
const { defaultExecutable } = require('../main/platform');

const tag = 'v0.1.1';
const supported = process.arch === 'x64' && ['win32', 'linux'].includes(process.platform);

function release(platform, bytes, extension = 'zip', name = 'portable-lce-' + tag + '-' +
    (platform === 'win32' ? 'windows-x64.zip' : 'linux-x64-beta.' + extension), label = null) {
    return {
        tag_name: tag,
        assets: [{
            name, label, state: 'uploaded', size: bytes.length,
            digest: 'sha256:' + createHash('sha256').update(bytes).digest('hex'),
            browser_download_url: 'https://github.com/Yomorei/portable-lce/releases/download/' + tag + '/' + encodeURIComponent(name)
        }]
    };
}

function responses(metadata, bytes) {
    return async url => {
        if (url === 'https://api.github.com/repos/Yomorei/portable-lce/releases/latest') {
            return Response.json(metadata);
        }
        assert.equal(url, metadata.assets[0].browser_download_url);
        return new Response(bytes);
    };
}

test('selects versioned Windows and Linux release assets', () => {
    const bytes = Buffer.from('archive');
    const windows = release('win32', bytes);
    const linux = release('linux', bytes);
    const linuxTar = release('linux', bytes, 'tar.gz');

    assert.equal(releaseAsset(windows, 'win32', 'x64').name, 'portable-lce-v0.1.1-windows-x64.zip');
    assert.equal(releaseAsset(linux, 'linux', 'x64').name, 'portable-lce-v0.1.1-linux-x64-beta.zip');
    assert.equal(releaseAsset(linuxTar, 'linux', 'x64').name, 'portable-lce-v0.1.1-linux-x64-beta.tar.gz');
    assert.equal(releaseAsset({ tag_name: tag, assets: [...linux.assets, ...linuxTar.assets] },
        'linux', 'x64').name, 'portable-lce-v0.1.1-linux-x64-beta.tar.gz');
    assert.throws(() => releaseAsset(windows, 'linux', 'x64'), /no.*download/);
    assert.throws(() => releaseAsset(windows, 'darwin', 'arm64'), /Windows and Linux x64 only/);
    assert.throws(() => releaseAsset({ ...windows, draft: true }, 'win32', 'x64'), /No supported/);

    windows.assets[0].digest = '';
    assert.throws(() => releaseAsset(windows, 'win32', 'x64'), /integrity information/);
    windows.assets[0].digest = linux.assets[0].digest;
    windows.assets[0].browser_download_url = 'https://example.com/other.zip';
    assert.throws(() => releaseAsset(windows, 'win32', 'x64'), /integrity information/);
});

test('selects platform-labeled assets independently of filenames and release versions', () => {
    const bytes = Buffer.from('archive');
    const windows = release('win32', bytes, 'zip', 'client.zip', 'Windows x64');
    const linux = release('linux', bytes, 'tar.gz', 'native.tar.gz', 'Linux x64');
    const legacy = release('win32', bytes, 'zip', 'legacy-windows-x64.zip');
    const metadata = { ...windows, assets: [...windows.assets, ...linux.assets, ...legacy.assets] };

    assert.equal(releaseAsset(metadata, 'win32', 'x64').name, 'client.zip');
    assert.equal(releaseAsset(metadata, 'linux', 'x64').name, 'native.tar.gz');
    assert.equal(releaseAsset(legacy, 'win32', 'x64').name, 'legacy-windows-x64.zip');

    const updated = { ...windows, tag_name: 'v2.0.0', assets: windows.assets.map(asset => ({
        ...asset, browser_download_url: asset.browser_download_url.replace(tag, 'v2.0.0')
    })) };
    assert.equal(releaseAsset(updated, 'win32', 'x64').name, 'client.zip');

    const duplicate = release('win32', bytes, 'zip', 'another.zip', 'Windows x64');
    assert.throws(() => releaseAsset({ ...metadata, assets: [...metadata.assets, ...duplicate.assets] },
        'win32', 'x64'), /multiple matching downloads/);
    assert.throws(() => releaseAsset(linux, 'win32', 'x64'), /no.*download/);
    assert.throws(() => releaseAsset(release('win32', bytes, 'zip', 'client.zip'), 'win32', 'x64'), /no.*download/);
});

function createArchive(archive, source, members) {
    if (process.platform === 'linux' && archive.endsWith('.zip')) {
        execFileSync('zip', ['-q', archive, ...members], { cwd: source });
    } else {
        const tar = process.platform === 'win32'
            ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
            : 'tar';
        execFileSync(tar, ['-caf', archive, '-C', source, ...members]);
    }
}

async function verifyInstallation(extension, nested = false, wrapped = false) {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mojlauncher-release-'));

    try {
        const source = path.join(root, 'source');
        const target = path.join(root, 'installation');
        const executable = defaultExecutable();
        const instance = { installPath: target, execPath: executable, compatLayer: 'direct' };
        const file = Buffer.from('test executable payload');
        const name = 'portable-lce-' + tag + '-' + (process.platform === 'win32'
            ? 'windows-x64.zip' : 'linux-x64-beta.' + extension);
        let archive = path.join(root, name);

        await fs.mkdir(source);
        await fs.mkdir(target);
        const member = nested ? 'portable-lce/client/' + executable : executable;
        await fs.mkdir(path.dirname(path.join(source, member)), { recursive: true });
        await fs.writeFile(path.join(source, member), file);
        const packageRoot = path.dirname(path.join(source, member));
        await fs.mkdir(path.join(packageRoot, 'Common', 'res'), { recursive: true });
        await fs.mkdir(path.join(packageRoot, 'Common', 'Media'));
        await fs.writeFile(path.join(packageRoot, 'Common', 'res', 'authorized-resource.bin'), 'test asset');
        await fs.writeFile(path.join(packageRoot, 'Common', 'Media', 'MediaWindows64.arc'), 'test resource');
        const members = [member, path.relative(source, path.join(packageRoot, 'Common', 'res', 'authorized-resource.bin')),
            path.relative(source, path.join(packageRoot, 'Common', 'Media', 'MediaWindows64.arc'))];
        if (process.platform === 'win32') {
            await fs.writeFile(path.join(packageRoot, 'iggy_w64.dll'), 'test runtime');
            members.push(path.relative(source, path.join(packageRoot, 'iggy_w64.dll')));
        }
        await fs.writeFile(path.join(packageRoot, 'README.md'), 'release notes');
        members.push(path.relative(source, path.join(packageRoot, 'README.md')));
        for (let i = 0; i < members.length; i++) members[i] = members[i].split(path.sep).join('/');
        await fs.writeFile(path.join(target, 'world.sav'), 'existing user data');

        createArchive(archive, source, members);

        if (wrapped) {
            const outer = path.join(root, 'wrapped.zip');
            createArchive(outer, root, [name]);
            archive = outer;
        }
        const bytes = await fs.readFile(archive);
        const metadata = release(process.platform, bytes, wrapped ? 'zip' : extension,
            wrapped ? 'client.zip' : undefined, process.platform === 'win32' ? 'Windows x64' : 'Linux x64');
        const progress = [];
        const signal = new AbortController().signal;

        assert.equal(status(instance).state, 'missing-client');
        const invalid = Buffer.from(bytes);
        invalid[0] ^= 255;
        await assert.rejects(installClient(target, () => {}, signal, responses(metadata, invalid)), /verification failed/);
        assert.deepEqual(await fs.readdir(target), ['world.sav']);

        await assert.rejects(installClient(target, () => {}, signal, responses(metadata, bytes.subarray(0, -1))), /verification failed/);
        assert.deepEqual(await fs.readdir(target), ['world.sav']);

        const cancelled = new AbortController();
        cancelled.abort();
        await assert.rejects(installClient(target, () => {}, cancelled.signal, responses(metadata, bytes)), /abort/i);
        assert.deepEqual(await fs.readdir(target), ['world.sav']);

        const broken = Buffer.from('not an archive');
        await assert.rejects(installClient(target, () => {}, signal, responses(release(process.platform, broken, extension), broken)));
        assert.deepEqual(await fs.readdir(target), ['world.sav']);

        assert.equal(await installClient(target, (percent, message) => progress.push([percent, message]),
            signal, responses(metadata, bytes)), tag);
        assert.deepEqual(await fs.readFile(path.join(target, executable)), file);
        assert.equal(await fs.readFile(path.join(target, 'world.sav'), 'utf8'), 'existing user data');
        assert.equal(await fs.readFile(path.join(target, 'Common', 'res', 'authorized-resource.bin'), 'utf8'), 'test asset');
        assert.equal(await fs.readFile(path.join(target, 'README.md'), 'utf8'), 'release notes');
        assert.equal(progress.at(-1)[0], 100);
        assert.equal(status(instance).state, 'ready');

        const previous = path.join(root, 'previous');
        await fs.mkdir(previous);
        await fs.writeFile(path.join(previous, executable), file, { mode: 0o755 });
        const old = { ...instance, installPath: previous };
        assert.equal(status(old).state, 'missing-resources');
        await fs.writeFile(path.join(previous, 'README.md'), 'existing document');
        await assert.rejects(installClient(previous, () => {}, signal, responses(metadata, bytes)), /already exists/);
        assert.deepEqual((await fs.readdir(previous)).sort(), [executable, 'README.md'].sort());
        await fs.unlink(path.join(previous, 'README.md'));
        await installClient(previous, () => {}, signal, responses(metadata, bytes));
        assert.equal(status(old).state, 'ready');

        await assert.rejects(installClient(target, () => {}, signal, responses(metadata, bytes)), /already exists/);
        assert.deepEqual(await fs.readFile(path.join(target, executable)), file);
    } finally {
        await fs.rm(root, { recursive: true, force: true });
    }
}

test('verified ZIP installation preserves resources and never overwrites', { skip: !supported }, () => verifyInstallation('zip'));
test('verified tar.gz installation preserves resources and never overwrites',
    { skip: !supported || process.platform !== 'linux' }, () => verifyInstallation('tar.gz'));

test('ZIP installation locates a client in nested release folders', { skip: !supported },
    () => verifyInstallation('zip', true));
test('tar.gz installation locates a client in nested release folders',
    { skip: !supported || process.platform !== 'linux' }, () => verifyInstallation('tar.gz', true));

test('rejects ambiguous client paths without modifying the installation', { skip: !supported }, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mojlauncher-release-'));

    try {
        const executable = defaultExecutable();
        const source = path.join(root, 'source');
        const target = path.join(root, 'installation');
        const archive = path.join(root, 'client.zip');
        const members = ['first/' + executable, 'second/' + executable];
        await fs.mkdir(target);
        for (const member of members) {
            await fs.mkdir(path.dirname(path.join(source, member)), { recursive: true });
            await fs.writeFile(path.join(source, member), 'test payload');
        }
        createArchive(archive, source, members);
        const bytes = await fs.readFile(archive);
        await assert.rejects(installClient(target, () => {}, new AbortController().signal,
            responses(release(process.platform, bytes), bytes)), /multiple game executables/);
        assert.deepEqual(await fs.readdir(target), []);
    } finally {
        await fs.rm(root, { recursive: true, force: true });
    }
});

test('installs a ZIP wrapped in a GitHub Actions artifact ZIP', { skip: !supported },
    () => verifyInstallation('zip', false, true));
test('installs a Linux tar.gz wrapped in a GitHub Actions artifact ZIP',
    { skip: !supported || process.platform !== 'linux' }, () => verifyInstallation('tar.gz', false, true));

test('rejects an executable-only release without leaving a partial installation', { skip: !supported }, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mojlauncher-release-'));
    try {
        const executable = defaultExecutable();
        const archive = path.join(root, 'client.zip');
        const target = path.join(root, 'game');
        await fs.mkdir(target);
        await fs.writeFile(path.join(root, executable), 'test executable');
        createArchive(archive, root, [executable]);
        const bytes = await fs.readFile(archive);
        await assert.rejects(installClient(target, () => {}, new AbortController().signal,
            responses(release(process.platform, bytes), bytes)), /not a complete game package/);
        assert.deepEqual(await fs.readdir(target), []);
    } finally {
        await fs.rm(root, { recursive: true, force: true });
    }
});

test('rejects an archive containing symbolic links before extraction', { skip: !supported || process.platform !== 'linux' }, async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mojlauncher-release-'));
    try {
        const source = path.join(root, 'source');
        const target = path.join(root, 'target');
        const outside = path.join(root, 'outside');
        const executable = defaultExecutable();
        await fs.mkdir(source);
        await fs.mkdir(target);
        await fs.mkdir(outside);
        await fs.writeFile(path.join(source, executable), 'test executable');
        await fs.symlink(outside, path.join(source, 'link'));
        const archive = path.join(root, 'client.zip');
        execFileSync('zip', ['-qy', archive, executable, 'link'], { cwd: source });
        const bytes = await fs.readFile(archive);
        const metadata = release(process.platform, bytes);
        await assert.rejects(installClient(target, () => {}, new AbortController().signal,
            responses(metadata, bytes)), /unsupported archive entries or links/);
        assert.deepEqual(await fs.readdir(target), []);
        assert.deepEqual(await fs.readdir(outside), []);
    } finally {
        await fs.rm(root, { recursive: true, force: true });
    }
});
