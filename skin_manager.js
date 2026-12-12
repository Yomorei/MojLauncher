
let mainMenuScene, mainMenuCamera, mainMenuRenderer, mainMenuPlayerGroup;
let isMainSkinDragging = false;

let skinScene, skinCamera, skinRenderer, skinPlayerGroup;
let isSkinDragging = false;
let processedSkinDataUrl = null;
let skinTarget = null;
let uploadRevision = 0;
let menuRevision = 0;
const modelLoads = new WeakMap();

document.addEventListener('DOMContentLoaded', () => {
    const skinInput = document.getElementById('skin-input');
    const dropZone = document.getElementById('drop-zone');
    const saveSkinBtn = document.getElementById('save-skin-btn');
    const closeSkinBtn = document.getElementById('btn-close-skin');

    if (skinInput) skinInput.addEventListener('change', (e) => handleSkinFile(e.target.files[0]));

    if (dropZone) {
        dropZone.addEventListener('click', () => skinInput?.click());
        dropZone.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                skinInput?.click();
            }
        });
        dropZone.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('border-green-500');
        });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('border-green-500'));
        dropZone.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('border-green-500');
            handleSkinFile(e.dataTransfer.files[0]);
        });
    }

    if (saveSkinBtn) {
        saveSkinBtn.addEventListener('click', saveSkinToDisk);
    }

    if (closeSkinBtn) {
        closeSkinBtn.addEventListener('click', closeSkinManager);
    }

    initMainMenuSkinViewer();
});

function initMainMenuSkinViewer() {
    const container = document.getElementById('main-skin-viewer');
    if (!container) return;

    mainMenuScene = new THREE.Scene();
    mainMenuCamera = new THREE.PerspectiveCamera(45, container.offsetWidth / container.offsetHeight, 0.1, 1000);
    mainMenuCamera.position.set(0, 5, 60);

    mainMenuRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    mainMenuRenderer.setSize(container.offsetWidth, container.offsetHeight);
    mainMenuRenderer.setPixelRatio(window.devicePixelRatio);
    mainMenuRenderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(mainMenuRenderer.domElement);

    mainMenuScene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const dl = new THREE.DirectionalLight(0xffffff, 0.5);
    dl.position.set(10, 20, 15);
    mainMenuScene.add(dl);

    mainMenuPlayerGroup = new THREE.Group();
    mainMenuScene.add(mainMenuPlayerGroup);

    let prevX = 0;
    container.addEventListener('mousedown', (e) => {
        isMainSkinDragging = true;
        prevX = e.clientX;
    });
    window.addEventListener('mouseup', () => isMainSkinDragging = false);
    window.addEventListener('mousemove', (e) => {
        if (isMainSkinDragging && mainMenuPlayerGroup) {
            mainMenuPlayerGroup.rotation.y += (e.clientX - prevX) * 0.01;
            prevX = e.clientX;
        }
    });

    function animateMain() {
        requestAnimationFrame(animateMain);
        if (!isMainSkinDragging && mainMenuPlayerGroup) mainMenuPlayerGroup.rotation.y += 0.005;
        if (mainMenuRenderer && mainMenuScene && mainMenuCamera) mainMenuRenderer.render(mainMenuScene, mainMenuCamera);
    }
    animateMain();

    window.addEventListener('resize', () => {
        if (mainMenuCamera && mainMenuRenderer && container) {
            mainMenuCamera.aspect = container.offsetWidth / container.offsetHeight;
            mainMenuCamera.updateProjectionMatrix();
            mainMenuRenderer.setSize(container.offsetWidth, container.offsetHeight);
        }
    });
}

async function loadMainMenuSkin() {
    const id = currentInstanceId;
    const revision = ++menuRevision;

    clearSkinModel(mainMenuPlayerGroup);

    const status = document.getElementById('main-skin-status');
    status.hidden = false;

    if (!id || !mainMenuPlayerGroup) return;

    try {
        const url = await window.launcher.readSkin(id);

        if (!url || revision !== menuRevision || id !== currentInstanceId) return;

        const img = new Image();
        img.src = url;

        await img.decode();

        if (revision === menuRevision && id === currentInstanceId) {
            updateSkinModel(url, img.naturalHeight === 32, mainMenuPlayerGroup);
            status.hidden = true;
        }
    } catch (error) {
        console.error('Could not load skin:', error);
    }
}

function clearSkinModel(group) {
    if (!group) return;

    modelLoads.delete(group);

    for (const child of [...group.children]) {
        child.geometry.dispose();

        for (const material of child.material) {
            material.map.dispose();
            material.dispose();
        }

        group.remove(child);
    }
}

function updateSkinModel(dataUrl, isLegacy, targetGroup) {
    if (!targetGroup) return;

    clearSkinModel(targetGroup);

    const token = Symbol();
    modelLoads.set(targetGroup, token);

    new THREE.TextureLoader().load(dataUrl, (texture) => {
        if (modelLoads.get(targetGroup) !== token) {
            texture.dispose();
            return;
        }
        texture.magFilter = THREE.NearestFilter;
        texture.minFilter = THREE.NearestFilter;
        texture.colorSpace = THREE.SRGBColorSpace;

        const createFaceMaterial = (tex, x, y, w, h) => {
            const texWidth = tex.image.width;
            const texHeight = tex.image.height;
            const matTex = tex.clone();
            matTex.magFilter = THREE.NearestFilter;
            matTex.minFilter = THREE.NearestFilter;
            matTex.colorSpace = THREE.SRGBColorSpace;
            matTex.repeat.set(w / texWidth, h / texHeight);
            matTex.offset.set(x / texWidth, 1 - (y + h) / texHeight);
            matTex.needsUpdate = true;
            return new THREE.MeshLambertMaterial({ map: matTex, transparent: true, alphaTest: 0.5, side: THREE.FrontSide });
        };

        const createBodyPart = (w, h, d, tex, uv, offset = 0) => {
            const geometry = new THREE.BoxGeometry(w, h, d);
            const materials = [
                createFaceMaterial(tex, uv.left[0], uv.left[1], uv.left[2], uv.left[3]),
                createFaceMaterial(tex, uv.right[0], uv.right[1], uv.right[2], uv.right[3]),
                createFaceMaterial(tex, uv.top[0], uv.top[1], uv.top[2], uv.top[3]),
                createFaceMaterial(tex, uv.bottom[0], uv.bottom[1], uv.bottom[2], uv.bottom[3]),
                createFaceMaterial(tex, uv.front[0], uv.front[1], uv.front[2], uv.front[3]),
                createFaceMaterial(tex, uv.back[0], uv.back[1], uv.back[2], uv.back[3])
            ];
            const mesh = new THREE.Mesh(geometry, materials);
            if (offset !== 0) mesh.scale.set(1 + offset, 1 + offset, 1 + offset);
            return mesh;
        };

        const limbUv = (x, y) => ({
            top: [x + 4, y, 4, 4], bottom: [x + 8, y, 4, 4],
            right: [x, y + 4, 4, 12], front: [x + 4, y + 4, 4, 12],
            left: [x + 8, y + 4, 4, 12], back: [x + 12, y + 4, 4, 12]
        });

        const headUvs = { top: [8, 0, 8, 8], bottom: [16, 0, 8, 8], right: [0, 8, 8, 8], left: [16, 8, 8, 8], front: [8, 8, 8, 8], back: [24, 8, 8, 8] };
        const head = createBodyPart(8, 8, 8, texture, headUvs);
        head.position.y = 10;
        targetGroup.add(head);

        const hatUvs = { top: [40, 0, 8, 8], bottom: [48, 0, 8, 8], right: [32, 8, 8, 8], left: [48, 8, 8, 8], front: [40, 8, 8, 8], back: [56, 8, 8, 8] };
        const hat = createBodyPart(8, 8, 8, texture, hatUvs, 0.12);
        hat.position.y = 10;
        targetGroup.add(hat);

        const torsoUvs = { top: [20, 16, 8, 4], bottom: [28, 16, 8, 4], right: [16, 20, 4, 12], left: [28, 20, 4, 12], front: [20, 20, 8, 12], back: [32, 20, 8, 12] };
        targetGroup.add(createBodyPart(8, 12, 4, texture, torsoUvs));

        if (!isLegacy) {
            const jacketUvs = { top: [20, 32, 8, 4], bottom: [28, 32, 8, 4], right: [16, 36, 4, 12], left: [28, 36, 4, 12], front: [20, 36, 8, 12], back: [32, 36, 8, 12] };
            targetGroup.add(createBodyPart(8, 12, 4, texture, jacketUvs, 0.05));
        }

        const limbs = [
            { pos: [-6, 0, 0], uv: limbUv(40, 16), layerUv: limbUv(40, 32) },
            { pos: [6, 0, 0], uv: isLegacy ? limbUv(40, 16) : limbUv(32, 48), layerUv: limbUv(48, 48) },
            { pos: [-2, -12, 0], uv: limbUv(0, 16), layerUv: limbUv(0, 32) },
            { pos: [2, -12, 0], uv: isLegacy ? limbUv(0, 16) : limbUv(16, 48), layerUv: limbUv(0, 48) }
        ];

        limbs.forEach(l => {
            const base = createBodyPart(4, 12, 4, texture, l.uv);
            base.position.set(...l.pos);
            targetGroup.add(base);
            if (!isLegacy) {
                const layer = createBodyPart(4, 12, 4, texture, l.layerUv, 0.05);
                layer.position.set(...l.pos);
                targetGroup.add(layer);
            }
        });
        texture.dispose();
    });
}

function openSkinManager() {
    resetSkinUpload();
    const modal = document.getElementById('skin-modal');
    modal.style.display = 'flex';
    modal.style.opacity = '1';

    const previewContainer = document.getElementById('preview-container');
    if (previewContainer) previewContainer.classList.add('hidden');

    const sysMsg = document.getElementById('sys-message');
    if (sysMsg) sysMsg.classList.add('hidden');

}

function resetSkinUpload() {
    uploadRevision++;
    skinTarget = null;
    processedSkinDataUrl = null;

    document.getElementById('skin-input').value = '';
    document.getElementById('upload-prompt').style.display = 'block';
    document.getElementById('preview-container').classList.add('hidden');
    document.getElementById('save-skin-btn').classList.add('disabled');

    clearSkinModel(skinPlayerGroup);
}

function closeSkinManager() {
    resetSkinUpload();

    const modal = document.getElementById('skin-modal');

    modal.style.opacity = '0';
    modal.style.display = 'none';
}

async function handleSkinFile(file) {
    if (!file) return;

    resetSkinUpload();

    const revision = uploadRevision;
    const id = currentInstanceId;
    const installPath = currentInstance?.installPath;

    try {
        if (!id || file.size > 1024 * 1024) {
            throw new Error('Select an instance and a PNG under 1 MiB.');
        }

        const bytes = new Uint8Array(await file.arrayBuffer());
        const url = await window.launcher.importSkin(bytes);
        const img = new Image();

        img.src = url;

        await img.decode();

        if (revision !== uploadRevision || id !== currentInstanceId || installPath !== currentInstance?.installPath) return;

        skinTarget = { id, installPath };

        processSkinImage(img, url);
    } catch (error) {
        if (revision === uploadRevision) window.showToast(error.message);
    }
}

function processSkinImage(img, srcUrl) {
    const canvas = document.getElementById('skin-canvas');
    const ctx = canvas.getContext('2d');
    const formatLabel = document.getElementById('format-label');
    const statusMessage = document.getElementById('status-message');
    const previewContainer = document.getElementById('preview-container');
    const saveBtn = document.getElementById('save-skin-btn');
    const prompt = document.getElementById('upload-prompt');

    if (img.naturalWidth !== 64 || ![32, 64].includes(img.naturalHeight)) {
        if (prompt) prompt.style.display = 'block';
        if (previewContainer) previewContainer.classList.add('hidden');
        return window.showToast("Skin must be 64x32 or 64x64 pixels.");
    }

    if (prompt) prompt.style.display = 'none';

    const isLegacy = img.naturalHeight === 32;

    ctx.clearRect(0, 0, 64, 32);
    ctx.drawImage(img, 0, 0, 64, 32, 0, 0, 64, 32);
    processedSkinDataUrl = canvas.toDataURL('image/png');

    previewContainer.classList.remove('hidden');

    if (formatLabel) formatLabel.textContent = isLegacy ? "64x32 (Legacy)" : "64x64 (Modern)";
    if (statusMessage) statusMessage.innerHTML = isLegacy ? "<span class='text-green-400 font-black' style='color: #4ade80;'>LEGACY READY</span>" : "<span class='text-yellow-400 font-black' style='color: #facc15;'>CONVERTED TO 64x32</span>";
    if (saveBtn) {
        saveBtn.textContent = "SAVE SKIN";
        saveBtn.classList.remove('disabled');
    }

    if (!skinScene) initPreviewEngine();
    updateSkinModel(srcUrl, isLegacy, skinPlayerGroup);
}

function initPreviewEngine() {
    const container = document.getElementById('skin-viewer-container');
    if (!container) return;

    skinScene = new THREE.Scene();
    skinCamera = new THREE.PerspectiveCamera(35, container.offsetWidth / container.offsetHeight, 0.1, 1000);
    skinCamera.position.set(0, 5, 70);

    skinRenderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
    skinRenderer.setSize(container.offsetWidth, container.offsetHeight);
    skinRenderer.setPixelRatio(window.devicePixelRatio);
    skinRenderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(skinRenderer.domElement);

    skinScene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dl = new THREE.DirectionalLight(0xffffff, 0.35);
    dl.position.set(10, 20, 15);
    skinScene.add(dl);

    skinPlayerGroup = new THREE.Group();
    skinScene.add(skinPlayerGroup);

    container.addEventListener('mousedown', () => isSkinDragging = true);
    window.addEventListener('mouseup', () => isSkinDragging = false);
    window.addEventListener('mousemove', (e) => {
        if (isSkinDragging && skinPlayerGroup) {
            skinPlayerGroup.rotation.y += (e.movementX) * 0.01;
        }
    });

    function animate() {
        requestAnimationFrame(animate);
        if (!isSkinDragging && skinPlayerGroup) skinPlayerGroup.rotation.y += 0.008;
        if (skinRenderer && skinScene && skinCamera) skinRenderer.render(skinScene, skinCamera);
    }
    animate();
}

async function saveSkinToDisk() {
    if (!processedSkinDataUrl || !skinTarget || isProcessing) return;

    const { id, installPath } = skinTarget;

    if (id !== currentInstanceId || installPath !== currentInstance?.installPath) {
        resetSkinUpload();
        window.showToast('Instance changed. Select the skin again.');
        return;
    }

    const revision = uploadRevision;
    const saveBtn = document.getElementById('save-skin-btn');

    if (saveBtn.classList.contains('disabled')) return;

    saveBtn.classList.add('disabled');

    try {
        const bytes = Uint8Array.from(
            atob(processedSkinDataUrl.split(',')[1]),
            character => character.charCodeAt(0)
        );

        await window.launcher.saveSkin(id, bytes);

        window.showToast('Skin saved.');

        if (revision === uploadRevision) closeSkinManager();

        loadMainMenuSkin();
    } catch (error) {
        if (revision === uploadRevision) saveBtn.classList.remove('disabled');

        window.showToast('Error saving skin: ' + error.message);
    }
}
