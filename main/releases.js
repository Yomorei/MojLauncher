const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { defaultExecutable } = require('./platform');
const { status } = require('./installation');

const repository = 'Yomorei/portable-lce';
const releaseUrl = 'https://api.github.com/repos/' + repository + '/releases/latest';

function archiveFormat(name) {
    if (typeof name !== 'string') return null;
    if (/\.tar\.gz$/i.test(name)) return 'tar.gz';
    if (/\.zip$/i.test(name)) return 'zip';
    return null;
}

function releaseAsset(release, platform = process.platform, arch = process.arch) {
    if (arch !== 'x64' || !['win32', 'linux'].includes(platform)) {
        throw new Error('Portable LCE downloads are available for Windows and Linux x64 only.');
    }

    const tag = release?.tag_name;

    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(tag ?? '') || release.draft || release.prerelease) {
        throw new Error('No supported Portable LCE release is available.');
    }

    const label = platform === 'win32' ? 'windows x64' : 'linux x64';
    const uploaded = (release.assets ?? []).filter(asset => {
        const format = archiveFormat(asset.name);
        return asset.state === 'uploaded' && format &&
            (platform !== 'win32' || format === 'zip');
    });
    const labeled = uploaded.filter(asset => asset.label?.trim().toLowerCase() === label);
    const platformName = platform === 'win32' ? /(?:^|[._ -])(?:windows|win)(?:[._ -]|$)/i
        : /(?:^|[._ -])linux(?:[._ -]|$)/i;
    const candidates = labeled.length ? labeled : uploaded.filter(asset =>
        !['windows x64', 'linux x64'].includes(asset.label?.trim().toLowerCase()) &&
        platformName.test(asset.name) &&
        /(?:^|[._ -])(?:x64|amd64|x86_64)(?:[._ -]|$)/i.test(asset.name));
    const preferred = candidates.filter(asset => archiveFormat(asset.name) === 'tar.gz');
    const assets = preferred.length ? preferred : candidates;

    if (!assets.length) {
        throw new Error('The latest release (' + tag + ') has no supported ' +
            (platform === 'win32' ? 'Windows' : 'Linux') + ' x64 download yet.');
    }
    if (assets.length !== 1) {
        throw new Error('The latest release has multiple matching downloads. Label one asset for this platform.');
    }

    const asset = assets[0];
    const { name } = asset;
    const url = 'https://github.com/' + repository + '/releases/download/' + tag + '/' + encodeURIComponent(name);

    if (!/^[a-zA-Z0-9_][a-zA-Z0-9_. -]*$/.test(name) || asset.browser_download_url !== url ||
        !/^sha256:[a-f0-9]{64}$/i.test(asset.digest ?? '') ||
        !Number.isSafeInteger(asset.size) || asset.size <= 0) {
        throw new Error('The release download has no valid integrity information.');
    }

    return { tag, name, url, size: asset.size, digest: asset.digest.slice(7).toLowerCase() };
}

async function download(asset, archive, progress, signal, request) {
    const response = await request(asset.url, { signal });

    if (!response.ok || !response.body) {
        throw new Error('Download failed (HTTP ' + response.status + '). Please try again.');
    }

    const hash = createHash('sha256');
    let received = 0;
    let lastPercent = -1;

    await pipeline(Readable.fromWeb(response.body), new Transform({
        transform(chunk, _encoding, callback) {
            received += chunk.length;

            if (received > asset.size) {
                callback(new Error('The download is larger than expected.'));
                return;
            }

            hash.update(chunk);
            const percent = Math.floor(received * 100 / asset.size);

            if (percent !== lastPercent) {
                lastPercent = percent;
                progress(percent, 'Downloading Portable LCE ' + asset.tag + '…');
            }

            callback(null, chunk);
        }
    }), fs.createWriteStream(archive, { flags: 'wx' }), { signal });

    if (received !== asset.size || hash.digest('hex') !== asset.digest) {
        throw new Error('Download verification failed. No game files were changed.');
    }
}

function archiveTool(archive) {
    const linuxZip = process.platform === 'linux' && archiveFormat(archive) === 'zip';
    return {
        linuxZip,
        command: process.platform === 'win32'
            ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe')
            : linuxZip ? 'unzip' : 'tar'
    };
}

async function listArchive(archive, signal) {
    const { command, linuxZip } = archiveTool(archive);
    const options = { windowsHide: true, signal, maxBuffer: 16 * 1024 * 1024 };
    const run = promisify(execFile);
    let listing, details;

    try {
        ({ stdout: listing } = await run(command, linuxZip ? ['-Z1', archive] : ['-tf', archive], options));
        ({ stdout: details } = await run(command, linuxZip ? ['-Z', '-l', archive] : ['-tvf', archive], options));
    } catch (error) {
        if (error.code === 'ENOENT' && linuxZip) {
            throw new Error('Install unzip using your Linux distribution’s package manager, then try again.');
        }
        if (signal.aborted) throw error;
        throw new Error('Could not read the verified release archive.');
    }

    const entries = listing.split(/\r?\n/).filter(Boolean);
    const types = details.split(/\r?\n/).filter(Boolean);
    if (linuxZip) {
        types.splice(0, 2);
        types.pop();
    }

    if (types.length !== entries.length || types.some(line => !/^[-d]/.test(line))) {
        throw new Error('The release contains unsupported archive entries or links.');
    }

    const seen = new Set();
    for (const entry of entries) {
        const name = entry.replace(/^\.\//, '').replace(/\/$/, '');
        if (entry === '.' || entry === './') continue;
        if (!name || name.split('/').some(part => !part || part === '.' || part === '..' ||
            /[\\:<>|?*"\x00-\x1f\x7f]/.test(part) || /[. ]$/.test(part) ||
            /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))) {
            throw new Error('The release contains an unsupported archive path: ' + entry);
        }
        const key = name.toLowerCase();
        if (seen.has(key)) throw new Error('The release contains duplicate archive paths.');
        seen.add(key);
    }

    return entries.filter(name => name !== '.' && name !== './' && !name.endsWith('/'));
}

async function extractEntry(archive, entry, staged, signal) {
    if (!/^(?:\.\/)?[a-zA-Z0-9_][a-zA-Z0-9_. /-]*$/.test(entry) ||
        entry.replace(/^\.\//, '').split('/').some(part => !part || part === '.' || part === '..')) {
        throw new Error('The release contains an unsupported archive path.');
    }

    const { command, linuxZip } = archiveTool(archive);
    const args = linuxZip ? ['-p', archive, entry] : ['-xOf', archive, entry];
    const child = spawn(command, args, {
        windowsHide: true, shell: false, signal, stdio: ['ignore', 'pipe', 'pipe']
    });
    let error = '';
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { error = (error + chunk).slice(-2048); });

    const exited = new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('close', code => {
            if (code === 0) resolve();
            else reject(new Error(error.trim() || 'The release archive could not be extracted.'));
        });
    });

    const written = pipeline(child.stdout, fs.createWriteStream(staged, { flags: 'wx' }), { signal })
        .catch(err => {
            child.kill();
            throw err;
        });

    const results = await Promise.allSettled([exited, written]);
    const failure = results.find(result => result.status === 'rejected');

    if (failure) throw failure.reason;
    if ((await fsp.stat(staged)).size === 0) throw new Error('The release archive contains an empty file.');
}

async function extractPackage(archive, executable, stage, signal) {
    const clients = entries => entries.filter(name =>
        process.platform === 'win32' ? path.posix.basename(name).toLowerCase() === executable.toLowerCase()
            : path.posix.basename(name) === executable);

    let entries = await listArchive(archive, signal);
    let matches = clients(entries);

    if (!matches.length && entries.length === 1 && archiveFormat(entries[0])) {
        const inner = path.join(stage, '.wrapped.' + archiveFormat(entries[0]));
        await extractEntry(archive, entries[0], inner, signal);
        archive = inner;
        entries = await listArchive(archive, signal);
        matches = clients(entries);
    }

    if (matches.length !== 1) {
        throw new Error(matches.length ? 'The release archive contains multiple game executables.'
            : 'The release archive does not contain ' + executable + '.');
    }

    const payload = path.join(stage, 'payload');
    await fsp.mkdir(payload);
    const { command, linuxZip } = archiveTool(archive);
    await promisify(execFile)(command, linuxZip ? ['-q', '-n', archive, '-d', payload]
        : ['-xf', archive, '-C', payload], { windowsHide: true, signal });

    const client = path.join(payload, ...matches[0].split('/'));
    const stat = await fsp.lstat(client);
    if (!stat.isFile() || !stat.size) throw new Error('The release contains an invalid game executable.');
    if (process.platform === 'linux') await fsp.chmod(client, 0o755);
    const directory = path.dirname(client);
    const check = status({ installPath: directory, execPath: path.basename(client), compatLayer: 'direct' });

    if (check.state !== 'ready') {
        throw new Error('The published release is not a complete game package. ' + check.detail);
    }

    if (!(await fsp.readdir(path.join(directory, 'Common', 'res'))).length) {
        throw new Error('The published release is missing game resources.');
    }

    return directory;
}

async function fileHash(file) {
    const hash = createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    return hash.digest('hex');
}

async function installPackage(source, target, executable, signal) {
    const created = [];

    async function copyDirectory(from, to) {
        for (const entry of await fsp.readdir(from, { withFileTypes: true })) {
            signal.throwIfAborted();
            const src = path.join(from, entry.name);
            const dest = path.join(to, entry.name);
            const existing = fs.lstatSync(dest, { throwIfNoEntry: false });

            if (entry.isDirectory()) {
                if (existing && !existing.isDirectory()) throw new Error('A game file already exists: ' + dest);
                if (!existing) {
                    await fsp.mkdir(dest);
                    created.push([dest, true]);
                }
                await copyDirectory(src, dest);
            } else if (entry.isFile()) {
                if (existing) {
                    if (dest === path.join(target, executable) && existing.isFile() &&
                        existing.size === (await fsp.stat(src)).size &&
                        await fileHash(src) === await fileHash(dest)) continue;

                    throw new Error('A game file already exists: ' + dest + '. Choose a new installation folder.');
                }
                await fsp.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
                created.push([dest, false]);
            } else {
                throw new Error('The release contains an unsupported file or link.');
            }
        }
    }

    try {
        await copyDirectory(source, target);
        signal.throwIfAborted();
    } catch (error) {
        for (const [file, directory] of created.reverse()) {
            if (directory) await fsp.rmdir(file);
            else await fsp.unlink(file);
        }
        throw error;
    }
}

async function installClient(installPath, progress, signal, request = fetch) {
    if (process.arch !== 'x64' || !['win32', 'linux'].includes(process.platform)) {
        throw new Error('Portable LCE downloads are available for Windows and Linux x64 only.');
    }

    if (!path.isAbsolute(installPath) || path.resolve(installPath) === path.parse(installPath).root) {
        throw new Error('Select a local game folder.');
    }

    const executable = defaultExecutable();
    const target = path.join(installPath, executable);

    const existing = fs.lstatSync(target, { throwIfNoEntry: false });
    if (existing && (!existing.isFile() ||
        status({ installPath, execPath: executable, compatLayer: 'direct' }).state !== 'missing-resources')) {
        throw new Error('A game executable already exists. Use the existing installation instead.');
    }

    progress(0, 'Checking for the latest release…');
    const response = await request(releaseUrl, {
        signal,
        headers: { Accept: 'application/vnd.github+json' }
    });

    if (!response.ok) {
        throw new Error('Unable to check releases (HTTP ' + response.status + '). Please try again.');
    }

    const asset = releaseAsset(await response.json());
    await fsp.mkdir(installPath, { recursive: true });
    const root = await fsp.realpath(installPath);

    if (root === path.parse(root).root) throw new Error('Select a local game folder.');
    const stage = await fsp.mkdtemp(path.join(root, '.mojlauncher-'));

    try {
        const archive = path.join(stage, 'download.' + archiveFormat(asset.name));
        await download(asset, archive, progress, signal, request);
        progress(100, 'Extracting verified game package…');
        const payload = await extractPackage(archive, executable, stage, signal);
        progress(100, 'Installing game files…');
        await installPackage(payload, root, executable, signal);
        return asset.tag;
    } finally {
        await fsp.rm(stage, { recursive: true, force: true });
    }
}

module.exports = { installClient, releaseAsset };
