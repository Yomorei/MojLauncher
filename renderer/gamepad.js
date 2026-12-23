const GamepadManager = {
    active: false,
    lastInputTime: 0,
    COOLDOWN: 180,
    loopStarted: false,
    lastAPressed: false,
    lastGuidePressed: false,
    controlLayoutMode: 'auto',

    setControlLayoutMode(mode = 'auto') {
        const validModes = ['auto', 'xbox', 'nintendo'];
        this.controlLayoutMode = validModes.includes(mode) ? mode : 'auto';
    },

    shouldSwapABButtons(gamepadId = '') {
        if (this.controlLayoutMode === 'nintendo') return true;
        if (this.controlLayoutMode === 'xbox') return false;

        const id = gamepadId.toLowerCase();
        return id.includes('nintendo switch pro controller') || id.includes(' switch pro controller') || id.includes('nintendo co., ltd');
    },

    init() {
        window.addEventListener("gamepadconnected", () => {
            if (!this.active) {
                this.startLoop();
            }
        });
        this.startLoop();
    },

    startLoop() {
        if (this.loopStarted) return;
        this.loopStarted = true;
        const loop = () => {
            try {
                this.poll();
            } catch (e) {
                console.error("Gamepad poll error:", e);
            }
            requestAnimationFrame(loop);
        };
        loop();
    },

    poll() {
        const gamepads = navigator.getGamepads();
        let gp = null;
        for (let i = 0; i < gamepads.length; i++) {
            if (gamepads[i] && gamepads[i].connected && gamepads[i].buttons.length > 0) {
                gp = gamepads[i];
                break;
            }
        }

        if (!gp) {
            this.lastGuidePressed = false;
            this.lastAPressed = false;
            if (this.active) {
                this.active = false;
                showToast("Controller Disconnected");
            }
            return;
        }

        if (!this.active) {
            this.active = true;
            showToast("Controller Connected");
            if (!document.activeElement || !document.activeElement.classList.contains('nav-item')) {
                this.focusFirstVisible();
            }
        }

        const now = Date.now();
        const buttons = gp.buttons;
        const axes = gp.axes;

        const isPressed = (idx) => buttons[idx] ? buttons[idx].pressed : false;
        const getAxis = (idx) => axes[idx] !== undefined ? axes[idx] : 0;

        const shouldSwapAB = this.shouldSwapABButtons(gp.id);
        const confirmButton = shouldSwapAB ? 1 : 0;
        const cancelButton = shouldSwapAB ? 0 : 1;

        const guidePressed = isPressed(16) || isPressed(17);
        const aPressed = isPressed(confirmButton);

        if (isGameRunning || !document.hasFocus()) {
            this.lastAPressed = aPressed;
            this.lastGuidePressed = guidePressed;
            return;
        }

        if (guidePressed && !this.lastGuidePressed) {
            showToast("Closing Launcher...");
            window.launcher.close();
            return;
        }
        this.lastGuidePressed = guidePressed;

        if (now - this.lastInputTime > this.COOLDOWN) {
            const threshold = 0.5;
            const axisX = getAxis(0);
            const axisY = getAxis(1);

            const up = isPressed(12) || axisY < -threshold;
            const down = isPressed(13) || axisY > threshold;
            const left = isPressed(14) || axisX < -threshold;
            const right = isPressed(15) || axisX > threshold;

            if (up) {
                this.navigate('up');
                this.lastInputTime = now;
            } else if (down) {
                this.navigate('down');
                this.lastInputTime = now;
            } else if (left) {
                this.navigate('left');
                this.lastInputTime = now;
            } else if (right) {
                this.navigate('right');
                this.lastInputTime = now;
            } else if (isPressed(4)) {
                this.cycleActiveSelection(-1);
                this.lastInputTime = now;
            } else if (isPressed(5)) {
                this.cycleActiveSelection(1);
                this.lastInputTime = now;
            } else if (isPressed(cancelButton)) {
                this.cancelCurrent();
                this.lastInputTime = now;
            } else if (isPressed(2)) {
                refreshLocalInstallation();
                this.lastInputTime = now;
            }
        }

        if (aPressed && !this.lastAPressed) {
            this.clickActive();
        }
        this.lastAPressed = aPressed;

        const rStickY = getAxis(3);
        if (Math.abs(rStickY) > 0.1) {
            this.scrollActive(rStickY * 15);
        }
    },

    focusFirstVisible() {
        const visibleItems = this.getVisibleNavItems();
        if (visibleItems.length > 0) visibleItems[0].focus();
    },

    getVisibleNavItems() {
        const activeModal = this.getActiveModal();

        const allItems = Array.from(document.querySelectorAll('.nav-item'));
        return allItems.filter(item => {
            if (activeModal) {
                return activeModal.contains(item) && item.offsetParent !== null;
            }
            let parent = item.parentElement;
            while (parent) {
                if (parent.classList?.contains('modal-overlay') && parent.style.display !== 'flex') return false;
                parent = parent.parentElement;
            }
            return item.offsetParent !== null;
        });
    },

    navigate(direction) {
        const current = document.activeElement;
        const items = this.getVisibleNavItems();

        if (!items.includes(current)) {
            items[0]?.focus();
            return;
        }

        const currentRect = current.getBoundingClientRect();
        const cx = currentRect.left + currentRect.width / 2;
        const cy = currentRect.top + currentRect.height / 2;

        let bestMatch = null;
        let minScore = Infinity;

        items.forEach(item => {
            if (item === current) return;
            const rect = item.getBoundingClientRect();
            const ix = rect.left + rect.width / 2;
            const iy = rect.top + rect.height / 2;

            const dx = ix - cx;
            const dy = iy - cy;
            const angle = Math.atan2(dy, dx) * 180 / Math.PI;

            let inDirection = false;
            if (direction === 'right' && angle >= -45 && angle <= 45) inDirection = true;
            if (direction === 'left' && (angle >= 135 || angle <= -135)) inDirection = true;
            if (direction === 'down' && angle > 45 && angle < 135) inDirection = true;
            if (direction === 'up' && angle < -45 && angle > -135) inDirection = true;

            if (inDirection) {
                const distance = Math.sqrt(dx * dx + dy * dy);
                const penalty = (direction === 'left' || direction === 'right') ? Math.abs(dy) * 2.5 : Math.abs(dx) * 2.5;
                const score = distance + penalty;

                if (score < minScore) {
                    minScore = score;
                    bestMatch = item;
                }
            }
        });

        if (bestMatch) {
            bestMatch.focus();
            bestMatch.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    },

    clickActive() {
        const active = document.activeElement;
        if (active && this.getVisibleNavItems().includes(active)) {
            active.classList.add('active-bump');
            setTimeout(() => active.classList.remove('active-bump'), 100);

            if (active.id === 'version-select-box') {
                this.cycleActiveSelection(1);
                return;
            }
            if (active.id === 'classic-version-select-box') {
                const classicSelect = document.getElementById('classic-version-select');
                if (classicSelect) {
                    classicSelect.selectedIndex = (classicSelect.selectedIndex + 1) % classicSelect.options.length;
                    syncVersionFromClassic();
                }
                return;
            }
            if (active.id === 'compat-select-box') {
                this.cycleActiveSelection(1);
                return;
            }

            if (active.tagName === 'INPUT' && active.type === 'checkbox') {
                active.checked = !active.checked;
                active.dispatchEvent(new Event('change'));
            } else {
                active.click();
            }
        }
    },

    cancelCurrent() {
        const activeModal = this.getActiveModal();
        if (activeModal) {
            if (activeModal.id === 'setup-modal') closeSetup();
            else if (activeModal.id === 'options-modal') toggleOptions(false);
            else if (activeModal.id === 'profile-modal') toggleProfile(false);
            else if (activeModal.id === 'servers-modal') toggleServers(false);
            else if (activeModal.id === 'instances-modal') toggleInstances(false);
            else if (activeModal.id === 'add-instance-modal') toggleAddInstance(false);
            else if (activeModal.id === 'skin-modal') closeSkinManager();
            else if (activeModal.id === 'snapshots-modal') toggleSnapshots(false);
            else if (activeModal.id === 'gallery-modal') toggleGallery(false);
        }
    },

    getActiveModal() {
        return Array.from(document.querySelectorAll('.modal-overlay'))
            .reverse()
            .find(modal => modal.style.display === 'flex') ?? null;
    },

    cycleActiveSelection(dir) {
        const active = document.activeElement;
        if (active && active.id === 'version-select-box') {
            const select = document.getElementById('version-select');
            if (select) {
                let newIdx = select.selectedIndex + dir;
                if (newIdx < 0) newIdx = select.options.length - 1;
                if (newIdx >= select.options.length) newIdx = 0;
                select.selectedIndex = newIdx;
                updateSelectedRelease();
            }
        } else if (active && active.id === 'compat-select-box') {
            const select = document.getElementById('compat-select');
            if (select) {
                let newIdx = select.selectedIndex + dir;
                if (newIdx < 0) newIdx = select.options.length - 1;
                if (newIdx >= select.options.length) newIdx = 0;
                select.selectedIndex = newIdx;
                updateCompatDisplay();
            }
        } else if (!this.getActiveModal()) {
            const select = document.getElementById('version-select');
            if (select) {
                let newIdx = select.selectedIndex + dir;
                if (newIdx < 0) newIdx = select.options.length - 1;
                if (newIdx >= select.options.length) newIdx = 0;
                select.selectedIndex = newIdx;
                updateSelectedRelease();
            }
        }
    },

    scrollActive(val) {
        const serverList = document.getElementById('servers-list-container');
        const instanceList = document.getElementById('instances-list-container');
        const snapshotList = document.getElementById('snapshots-list-container');
        if (this.getActiveModal()?.id === 'servers-modal' && serverList) {
            serverList.scrollTop += val;
        } else if (this.getActiveModal()?.id === 'instances-modal' && instanceList) {
            instanceList.scrollTop += val;
        } else if (this.getActiveModal()?.id === 'snapshots-modal' && snapshotList) {
            snapshotList.scrollTop += val;
        } else if (!this.getActiveModal()) {
            const sidebar = document.getElementById('updates-list')?.parentElement;
            if (sidebar) sidebar.scrollTop += val;
        }
    }
};
