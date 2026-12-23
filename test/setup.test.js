const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../renderer/setup.js'), 'utf8');

test('the download action completes first-run setup without a separate import', async () => {
    const elements = new Map();
    const messages = [];
    const element = id => {
        if (!elements.has(id)) {
            const node = {
                hidden: false, textContent: '', style: {},
                addEventListener: (event, callback) => { node[event] = callback; },
                focus() {}, querySelector: () => null,
                removeAttribute: key => { delete node[key]; }
            };
            elements.set(id, node);
        }
        return elements.get(id);
    };
    let status = { state: 'missing-client', detail: '' };
    const context = vm.createContext({
        document: { getElementById: element },
        window: { launcher: {
            downloadInstallation: async () => {
                status = { state: 'ready', detail: '', canImport: true };
                return 'v0.1.1';
            },
            importResources: async () => {
                status = { state: 'ready', detail: '', canImport: true };
                return true;
            }
        } },
        currentInstanceId: 'instance',
        currentInstance: { installPath: '/game' },
        platformInfo: { platform: 'win32', arch: 'x64' },
        clientStatus: status,
        isProcessing: false, isGameRunning: false,
        loadInstances: async () => {},
        refreshLocalInstallation: async () => { context.clientStatus = status; },
        MusicManager: { reset() {} },
        loadMainMenuSkin() {}, focusPrimaryPlayButton() {}, updatePlayButtonText() {},
        showToast: message => messages.push(message), openGameLog() {}
    });

    vm.runInContext(source + '\nopenSetup();', context);
    assert.equal(element('setup-import').hidden, true);
    await element('setup-download').click();
    assert.equal(element('setup-modal').style.display, 'none');
    assert.deepEqual(messages, ['Game setup complete. Press Play.']);
    assert.equal(element('setup-import').hidden, false);
});
