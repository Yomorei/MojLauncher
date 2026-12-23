const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '../renderer/music.js'), 'utf8');

function createMusic({ enabled = true, save = async () => {}, scan = async () => ['file:///music.ogg'] } = {}) {
    const messages = [];
    const button = {
        disabled: true,
        classList: { toggle: (name, value) => { button[name] = value; } },
        setAttribute: (name, value) => { button[name] = value; }
    };
    class Audio {
        paused = true;
        muted = false;
        async play() { this.paused = false; }
        pause() { this.paused = true; }
    }
    const music = vm.runInNewContext(source + '\nMusicManager;', {
        Audio,
        Store: { get: async (key, fallback) => key === 'legacy_music_enabled' ? enabled : fallback, set: save },
        document: { getElementById: id => id === 'music-toggle' ? button : null },
        window: { launcher: { installationMusic: scan } },
        currentInstanceId: 'instance',
        isGameRunning: false,
        showToast: message => messages.push(message),
        console
    });
    return { music, button, messages };
}

test('music mutes immediately even if saving its preference fails', async () => {
    let rejectSave;
    const { music, button, messages } = createMusic({
        save: () => new Promise((resolve, reject) => { rejectSave = reject; })
    });
    await music.init();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(music.audio.paused, false);

    const toggle = music.toggle();
    assert.equal(music.audio.muted, true);
    assert.equal(music.audio.paused, true);
    assert.equal(button.muted, true);
    assert.equal(button['aria-pressed'], 'true');

    rejectSave(new Error('write failed'));
    await toggle;
    assert.match(messages[0], /write failed/);
    assert.equal(music.audio.muted, true);
});

test('muting prevents playback from a pending music scan', async () => {
    let finishScan;
    const { music } = createMusic({ scan: () => new Promise(resolve => { finishScan = resolve; }) });
    await music.init();
    await music.toggle();
    finishScan(['file:///music.ogg']);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(music.audio.paused, true);
    assert.equal(music.audio.muted, true);
});

test('restores a saved mute preference and unmutes on request', async () => {
    const settings = [];
    const { music, button } = createMusic({ enabled: false, save: async (...args) => settings.push(args) });
    await music.init();
    assert.equal(button.disabled, false);
    assert.equal(music.audio.muted, true);
    assert.equal(music.audio.paused, true);

    await music.toggle();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(music.audio.muted, false);
    assert.equal(music.audio.paused, false);
    assert.equal(button['aria-pressed'], 'false');
    assert.deepEqual(settings, [['legacy_music_enabled', true]]);
});
