const MusicManager = {
    audio: new Audio(),
    playlist: [],
    currentIndex: -1,
    enabled: false,

    async init() {
        this.audio.volume = 0.5;
        try {
            this.enabled = await Store.get('legacy_music_enabled', true);
            this.audio.volume = await Store.get('legacy_music_volume', 0.5);
        } catch (error) {
            showToast('Unable to load music preferences: ' + error.message);
        }
        this.audio.muted = !this.enabled;
        this.updateIcon();
        const button = document.getElementById('music-toggle');
        if (button) button.disabled = false;
        this.audio.onended = () => this.playNext();
        if (this.enabled) {
            this.start();
        }

        const slider = document.getElementById('volume-slider');
        const percentText = document.getElementById('volume-percent');
        const updatePercent = () => {
            if (percentText) {
                percentText.textContent = Math.round(this.audio.volume * 100) + "%";
            }
        };

        if (slider) {
            slider.value = this.audio.volume;
            updatePercent();
            slider.oninput = async () => {
                this.audio.volume = slider.value;
                updatePercent();
                await Store.set('legacy_music_volume', parseFloat(slider.value));
            };
        }
    },

    async scan() {
        const id = currentInstanceId;
        const revision = this.revision;

        try {
            const tracks = await window.launcher.installationMusic(id);

            if (revision !== this.revision || id !== currentInstanceId) return false;

            this.playlist = tracks;
            this.updateIcon();
            return tracks.length > 0;
        } catch (error) {
            console.error('Music scan error:', error);
            return false;
        }
    },

    revision: 0,

    reset() {
        this.revision++;
        this.stop();
        this.playlist = [];
        this.updateIcon();
        this.currentIndex = -1;
        this.audio.removeAttribute('src');
        this.audio.load();

        if (this.enabled && !isGameRunning) return this.start();
    },

    async start() {
        if (!this.enabled || isGameRunning) return;
        if (this.playlist.length === 0) {
            const success = await this.scan();
            if (!success) return;
        }
        if (this.playlist.length > 0 && this.audio.paused) {
            this.playNext();
        }
    },

    playNext() {
        if (isGameRunning || !this.enabled || this.playlist.length === 0) return;

        let nextIndex;
        if (this.playlist.length > 1) {
            do {
                nextIndex = Math.floor(Math.random() * this.playlist.length);
            } while (nextIndex === this.currentIndex);
        } else {
            nextIndex = 0;
        }

        this.currentIndex = nextIndex;
        this.audio.src = this.playlist[this.currentIndex];
        this.audio.play().catch(e => {
            console.error("Audio playback error:", e);
        });
    },

    stop() {
        this.audio.pause();
        this.audio.currentTime = 0;
    },

    async toggle() {
        this.enabled = !this.enabled;
        this.audio.muted = !this.enabled;
        this.updateIcon();
        if (this.enabled) {
            this.start();
        } else {
            this.stop();
        }
        try {
            await Store.set('legacy_music_enabled', this.enabled);
        } catch (error) {
            showToast('Unable to save music preference: ' + error.message);
        }
    },

    updateIcon() {
        const btn = document.getElementById('music-toggle');
        if (!btn) return;
        btn.title = this.enabled ? 'Mute launcher music' : 'Unmute launcher music';
        btn.setAttribute('aria-pressed', String(!this.enabled));
        btn.classList.toggle('muted', !this.enabled);
    }
};
