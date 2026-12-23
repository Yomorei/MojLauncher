const fs = require('node:fs');
const path = require('node:path');

function isSteamDeck() {
    if (process.platform !== 'linux') return false;
    if (process.env.STEAMDECK === '1' || process.env.SteamDeck === '1') return true;

    try {
        const release = fs.readFileSync('/etc/os-release', 'utf8').toLowerCase();
        return release.includes('steamos') || release.includes('steam deck');
    } catch (error) {
        if (error.code !== 'ENOENT') console.error('OS detection failed:', error.message);
        return false;
    }
}

function defaultExecutable(platform = process.platform) {
    return platform === 'win32' ? 'Minecraft.Client.exe' : 'Minecraft.Client';
}

function defaultInstallation(documents, name = null) {
    if (name === null) return path.join(documents, 'LegacyClient');
    if (typeof name !== 'string' || !name.trim() || name.length > 100) {
        throw new Error('Invalid instance name (maximum 100 characters).');
    }

    const suffix = name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
    return path.join(documents, 'LegacyClient_' + suffix);
}

function compatibilityLayers(home, platform = process.platform) {
    if (platform === 'win32') return [{ name: 'Default (Direct)', cmd: 'direct' }];

    const layers = [{ name: 'Default (Direct)', cmd: 'direct' }, { name: 'Wine64', cmd: 'wine64' }, { name: 'Wine', cmd: 'wine' }];
    const seen = new Set(layers.map(layer => layer.cmd));
    const discovered = [];
    const roots = platform === 'linux' ? [
        path.join(home, '.steam', 'steam'),
        path.join(home, '.local', 'share', 'Steam'),
        path.join(home, '.var', 'app', 'com.valvesoftware.Steam', 'data', 'Steam')
    ] : platform === 'darwin' ? [path.join(home, 'Library', 'Application Support', 'Steam')] : [];

    for (const root of roots) {
        for (const base of [path.join(root, 'steamapps', 'common'), path.join(root, 'compatibilitytools.d')]) {
            try {
                for (const name of fs.readdirSync(base)) {
                    if (!/proton|wine|crossover/i.test(name)) continue;

                    const cmd = path.join(base, name, 'proton');
                    if (!fs.statSync(cmd, { throwIfNoEntry: false })?.isFile()) continue;

                    const canonical = fs.realpathSync(cmd);
                    if (seen.has(canonical)) continue;

                    seen.add(canonical);
                    discovered.push({ name, cmd: canonical });
                }
            } catch (error) {
                if (!['ENOENT', 'ENOTDIR'].includes(error.code)) console.error('Compatibility scan failed:', error.message);
            }
        }
    }

    discovered.sort((a, b) => {
        const ge = name => /ge-proton|proton-ge|umu-proton/i.test(name) ? 1 : 0;
        return ge(b.name) - ge(a.name) || b.name.localeCompare(a.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    return [...layers, ...discovered, { name: 'Custom', cmd: 'custom' }];
}

function splash(file) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    return lines.length ? lines[Math.floor(Math.random() * lines.length)] : 'Welcome!';
}

module.exports = { isSteamDeck, defaultExecutable, defaultInstallation, compatibilityLayers, splash };
