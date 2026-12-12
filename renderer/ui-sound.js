const UiSoundManager = {
    audio: new Audio('Click_stereo.ogg.mp3'),
    lastPlayedAt: 0,

    init() {
        this.audio.preload = 'auto';
        this.audio.volume = 0.6;

        document.addEventListener('click', event => {
            if (event.target.closest('.nav-item, .classic-mini-btn')) this.play();
        });
    },

    play() {
        const now = Date.now();

        if (now - this.lastPlayedAt < 70) return;

        this.lastPlayedAt = now;
        this.audio.currentTime = 0;
        this.audio.play().catch(error => console.error('UI sound playback failed:', error));
    }
};
