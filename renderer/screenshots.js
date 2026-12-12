async function openScreenshotsGallery() {
    await toggleGallery(true);
}

async function toggleGallery(show) {
    const modal = document.getElementById('gallery-modal');
    if (show) {
        await renderGallery();
        modal.style.display = 'flex';
        modal.style.opacity = '1';
    } else {
        modal.style.display = 'none';
    }
}

async function renderGallery() {
    const container = document.getElementById('gallery-container');
    container.innerHTML = '<div class="gallery-empty">LOADING...</div>';

    try {
        const screenshots = await window.launcher.listScreenshots();
        container.innerHTML = '';

        if (screenshots.length === 0) {
            container.innerHTML = `
                <div class="gallery-empty">
                    <p>NO SCREENSHOTS FOUND</p>
                    <p style="font-size: 14px; margin-top: 10px;">PRESS F2 TO TAKE ONE!</p>
                </div>
            `;
            return;
        }

        screenshots.forEach(ss => {
            const item = document.createElement('div');
            item.className = 'gallery-item nav-item';
            item.tabIndex = 0;
            item.innerHTML = `
                <img class="gallery-thumb">
                <div class="gallery-item-actions">
                    <div class="gallery-action-btn" data-view>VIEW</div>
                    <div class="gallery-action-btn delete" data-delete>DELETE</div>
                </div>
            `;

            const thumbnail = item.querySelector('img');
            thumbnail.alt = ss.name;
            thumbnail.addEventListener('error', () => {
                thumbnail.src = 'minecraft.jpg';
            }, { once: true });
            thumbnail.src = ss.url;

            item.querySelector('[data-view]').addEventListener('click', () => viewScreenshot(ss.name));
            item.querySelector('[data-delete]').addEventListener('click', () => deleteScreenshot(ss.name));
            item.onkeydown = (e) => {
                if (e.key === 'Enter' || e.key === ' ') viewScreenshot(ss.name);
                if (e.key === 'Delete') deleteScreenshot(ss.name);
            };
            container.appendChild(item);
        });
    } catch (err) {
        console.error("Gallery render error:", err);
        container.innerHTML = '<div class="gallery-empty" style="color: #ff5555;">ERROR LOADING GALLERY</div>';
    }
}

async function deleteScreenshot(fileName) {
    if (!confirm('Are you sure you want to delete this screenshot?')) return;

    try {
        if (await window.launcher.deleteScreenshot(fileName)) {
            showToast('Screenshot deleted.');
            await renderGallery();
        } else {
            showToast('Screenshot not found.');
        }
    } catch (error) {
        console.error(error);
        showToast('Failed to delete screenshot.');
    }
}

async function viewScreenshot(name) {
    try {
        await window.launcher.viewScreenshot(name);
    } catch (error) {
        console.error(error);
        showToast('Failed to open screenshot.');
    }
}

async function openScreenshotsDir() {
    try {
        await window.launcher.openScreenshotsDirectory();
    } catch (error) {
        console.error(error);
        showToast('Failed to open screenshot directory.');
    }
}

async function takeScreenshot() {
    try {
        const name = await window.launcher.takeScreenshot();

        showToast('Screenshot saved: ' + name);
        UiSoundManager.play();

        if (document.getElementById('gallery-modal').style.display === 'flex') {
            await renderGallery();
        }
    } catch (error) {
        console.error(error);
        showToast('Failed to take screenshot.');
    }
}
