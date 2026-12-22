// assets/js/qrFriend.js
// QR code friend invite generation, photo/camera decoding, and mobile scanner UI.
import encodeQR from './vendor/qr/index.js';
import decodeQR from './vendor/qr/decode.js';
import {
    lookupUserByToken,
    sendFriendRequest,
    acceptFriend,
    enableDialogLightDismissFallback
} from './api.js';

/**
 * Extract a QR token or screen name from a URL, custom URI, raw token, or handle.
 * Returns { token: string | null, screenName: string | null }.
 */
export function parseFriendQrText(rawText) {
    const trimmed = String(rawText ?? '').trim();
    if (!trimmed) {
        return { token: null, screenName: null };
    }

    // Custom URI: framefriends:add:<token>
    if (/^framefriends:add:/i.test(trimmed)) {
        const token = trimmed.slice('framefriends:add:'.length).trim();
        if (/^[A-Za-z0-9_-]{4,64}$/.test(token)) {
            return { token, screenName: null };
        }
    }

    // URL containing ?addFriend= or ?token=
    if (trimmed.includes('?') || /^https?:\/\//i.test(trimmed)) {
        try {
            const parsedUrl = new URL(trimmed, 'http://local.invalid');
            const val = (parsedUrl.searchParams.get('addFriend') || parsedUrl.searchParams.get('token') || '').trim();
            if (/^[A-Za-z0-9_-]{4,64}$/.test(val)) {
                return { token: val, screenName: null };
            }
        } catch {
            // Fall through to token/handle matching
        }
    }

    // Raw ff_ token
    if (/^ff_[A-Za-z0-9_-]{2,60}$/.test(trimmed)) {
        return { token: trimmed, screenName: null };
    }

    // Screen name handle
    const handle = trimmed.replace(/^@+/, '');
    if (/^[A-Za-z0-9._-]{2,24}$/.test(handle)) {
        return { token: null, screenName: `@${handle}` };
    }

    return { token: null, screenName: null };
}

/**
 * Generate a crisp, scannable SVG QR code string with a 4-module quiet zone.
 */
export function renderQrSvgMarkup(url) {
    return encodeQR(String(url), 'svg', { ecc: 'medium', border: 4 });
}

/**
 * Render a QR code onto a canvas with a pure #ffffff quiet zone background.
 */
export function renderQrToCanvas(url, canvas, scale = 8) {
    const matrix = encodeQR(String(url), 'raw', { ecc: 'medium', border: 4 });
    const size = matrix.length;
    canvas.width = size * scale;
    canvas.height = size * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#0f172a';

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            if (matrix[y][x]) {
                ctx.fillRect(x * scale, y * scale, scale, scale);
            }
        }
    }
    return canvas;
}

let cachedDetector = null;
let detectorChecked = false;

async function getBarcodeDetector() {
    if (detectorChecked) return cachedDetector;
    detectorChecked = true;
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
        try {
            const formats = await window.BarcodeDetector.getSupportedFormats?.();
            if (!formats || formats.includes('qr_code')) {
                cachedDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
            }
        } catch {
            cachedDetector = null;
        }
    }
    return cachedDetector;
}

/**
 * Decode a QR code from a <video>, <img>, ImageBitmap, or <canvas>.
 * Prefers native BarcodeDetector when available and falls back to qr/decode.js.
 */
export async function decodeQrFromImageSource(source, { highEffort = false } = {}) {
    const srcW = source.videoWidth || source.naturalWidth || source.width || 0;
    const srcH = source.videoHeight || source.naturalHeight || source.height || 0;
    if (!srcW || !srcH) {
        return null;
    }

    const detector = await getBarcodeDetector();
    if (detector) {
        try {
            const results = await detector.detect(source);
            if (Array.isArray(results) && results.length > 0 && results[0].rawValue) {
                return results[0].rawValue;
            }
        } catch {
            // Fall back to software decoder below
        }
    }

    const maxDim = highEffort ? 1200 : 720;
    const scale = Math.max(1, srcW, srcH) > maxDim
        ? maxDim / Math.max(srcW, srcH)
        : 1;
    const width = Math.max(1, Math.round(srcW * scale));
    const height = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    ctx.drawImage(source, 0, 0, width, height);
    const imageData = ctx.getImageData(0, 0, width, height);

    try {
        const opts = highEffort ? { effort: Infinity, timeLimit: Infinity } : {};
        const decoded = decodeQR(imageData, opts);
        return typeof decoded === 'string' && decoded.length > 0 ? decoded : null;
    } catch {
        // decodeQR throws on frames with no readable QR code
        return null;
    }
}

/**
 * Build the "My QR Code" modal dialog.
 */
export function createMyQrDialog({ onOpenScanner } = {}) {
    const dialog = document.createElement('dialog');
    dialog.className = 'profile-dialog qr-code-dialog';
    dialog.id = 'my-qr-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-labelledby', 'my-qr-title');
    enableDialogLightDismissFallback(dialog);

    const header = document.createElement('div');
    header.className = 'dialog-header-row';
    const title = document.createElement('h1');
    title.id = 'my-qr-title';
    title.textContent = 'My QR Code';
    const closeTop = document.createElement('button');
    closeTop.type = 'button';
    closeTop.className = 'btn-subtle';
    closeTop.textContent = 'Close';
    closeTop.setAttribute('autofocus', '');
    header.append(title, closeTop);

    const subtitle = document.createElement('p');
    subtitle.className = 'dialog-subtitle';
    subtitle.textContent = 'Have a friend scan this code with their camera to send you a friend request.';

    const qrSurface = document.createElement('div');
    qrSurface.className = 'qr-surface';
    qrSurface.setAttribute('role', 'img');
    qrSurface.setAttribute('aria-label', 'Friend invite QR code');

    const handleEl = document.createElement('p');
    handleEl.className = 'qr-handle';

    const urlEl = document.createElement('p');
    urlEl.className = 'qr-url';

    const feedback = document.createElement('p');
    feedback.className = 'form-feedback';
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');

    const actions = document.createElement('div');
    actions.className = 'qr-action-row';

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'btn';
    copyBtn.textContent = 'Copy Link';

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'btn-subtle';
    downloadBtn.textContent = 'Download PNG';

    const openScanBtn = document.createElement('button');
    openScanBtn.type = 'button';
    openScanBtn.className = 'btn-subtle';
    openScanBtn.textContent = "Scan a Friend's QR";

    actions.append(copyBtn, downloadBtn, openScanBtn);
    dialog.append(header, subtitle, qrSurface, handleEl, urlEl, feedback, actions);

    let currentUrl = '';
    let currentScreenName = '';

    closeTop.addEventListener('click', () => dialog.close());

    copyBtn.addEventListener('click', async () => {
        if (!currentUrl) return;
        try {
            if (navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(currentUrl);
                feedback.textContent = 'Invite link copied to clipboard.';
                feedback.classList.remove('is-error');
                return;
            }
        } catch {
            // Fall through to manual message
        }
        feedback.textContent = 'Copy the link above to share your invite.';
        feedback.classList.remove('is-error');
    });

    downloadBtn.addEventListener('click', () => {
        if (!currentUrl) return;
        const canvas = document.createElement('canvas');
        renderQrToCanvas(currentUrl, canvas, 10);
        const link = document.createElement('a');
        const safeHandle = currentScreenName.replace(/[^A-Za-z0-9_-]/g, '') || 'frame-friends';
        link.download = `${safeHandle}-qr.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        feedback.textContent = 'QR code PNG downloaded.';
        feedback.classList.remove('is-error');
    });

    openScanBtn.addEventListener('click', () => {
        dialog.close();
        if (typeof onOpenScanner === 'function') {
            onOpenScanner();
        }
    });

    function open({ url, screenName }) {
        currentUrl = url;
        currentScreenName = screenName || '';
        const svgMarkup = renderQrSvgMarkup(url);
        if (svgMarkup.trim().startsWith('<svg')) {
            qrSurface.innerHTML = svgMarkup;
            const svgEl = qrSurface.querySelector('svg');
            if (svgEl) {
                svgEl.setAttribute('aria-hidden', 'true');
            }
        }
        qrSurface.setAttribute('aria-label', `Friend invite QR code for ${currentScreenName}`);
        handleEl.textContent = currentScreenName;
        urlEl.textContent = url;
        feedback.textContent = '';
        feedback.classList.remove('is-error');

        if (typeof dialog.showModal === 'function') {
            dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
    }

    return { dialog, open };
}

/**
 * Build the Mobile QR Scanner modal dialog with live camera feed, photo upload,
 * manual paste fallback, and scanned-bowler confirmation preview.
 */
export function createQrScannerDialog({ onFriendAdded, onOpenMyQr } = {}) {
    const dialog = document.createElement('dialog');
    dialog.className = 'profile-dialog scanner-dialog';
    dialog.id = 'qr-scanner-dialog';
    dialog.setAttribute('closedby', 'any');
    dialog.setAttribute('aria-labelledby', 'scanner-title');
    enableDialogLightDismissFallback(dialog);

    const header = document.createElement('div');
    header.className = 'dialog-header-row';
    const title = document.createElement('h1');
    title.id = 'scanner-title';
    title.textContent = 'Scan QR Code';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'btn-subtle';
    closeBtn.id = 'btn-close-scanner';
    closeBtn.textContent = 'Close';
    closeBtn.setAttribute('autofocus', '');
    header.append(title, closeBtn);

    // Live camera viewfinder
    const viewportWrap = document.createElement('div');
    viewportWrap.className = 'scanner-viewport';

    const videoEl = document.createElement('video');
    videoEl.className = 'scanner-video';
    videoEl.setAttribute('playsinline', '');
    videoEl.muted = true;
    videoEl.autoplay = true;

    const reticle = document.createElement('div');
    reticle.className = 'scanner-reticle';
    reticle.setAttribute('aria-hidden', 'true');
    reticle.innerHTML =
        '<span class="reticle-corner corner-tl"></span>' +
        '<span class="reticle-corner corner-tr"></span>' +
        '<span class="reticle-corner corner-bl"></span>' +
        '<span class="reticle-corner corner-br"></span>' +
        '<span class="scanner-line"></span>';

    const statusPill = document.createElement('p');
    statusPill.className = 'scanner-status-pill';
    statusPill.id = 'scanner-status';
    statusPill.setAttribute('role', 'status');
    statusPill.setAttribute('aria-live', 'polite');
    statusPill.textContent = 'Point camera at a friend’s QR code';

    viewportWrap.append(videoEl, reticle, statusPill);

    // Camera controls row
    const controlsRow = document.createElement('div');
    controlsRow.className = 'scanner-controls';

    const flipBtn = document.createElement('button');
    flipBtn.type = 'button';
    flipBtn.className = 'btn-subtle';
    flipBtn.textContent = 'Flip Camera';

    const torchBtn = document.createElement('button');
    torchBtn.type = 'button';
    torchBtn.className = 'btn-subtle';
    torchBtn.textContent = 'Flashlight';
    torchBtn.hidden = true;

    const photoLabel = document.createElement('label');
    photoLabel.className = 'btn-subtle upload-avatar-label';
    photoLabel.setAttribute('for', 'qr-photo-input');
    photoLabel.textContent = 'Scan Photo';

    const photoInput = document.createElement('input');
    photoInput.id = 'qr-photo-input';
    photoInput.className = 'visually-hidden';
    photoInput.type = 'file';
    photoInput.accept = 'image/*';
    photoInput.setAttribute('capture', 'environment');

    const myQrBtn = document.createElement('button');
    myQrBtn.type = 'button';
    myQrBtn.className = 'btn-subtle';
    myQrBtn.textContent = 'My QR';

    controlsRow.append(flipBtn, torchBtn, photoLabel, photoInput, myQrBtn);

    // Camera unavailable / permission fallback note
    const fallbackNote = document.createElement('p');
    fallbackNote.className = 'scanner-fallback-note';
    fallbackNote.hidden = true;

    // Scanned bowler preview card
    const previewCard = document.createElement('article');
    previewCard.className = 'card scanner-preview-card';
    previewCard.hidden = true;

    const previewTop = document.createElement('div');
    previewTop.className = 'scanner-preview-top';
    const previewAvatar = document.createElement('img');
    previewAvatar.className = 'avatar avatar-md';
    previewAvatar.alt = '';
    previewAvatar.width = 48;
    previewAvatar.height = 48;
    const previewInfo = document.createElement('div');
    previewInfo.className = 'friend-info';
    const previewName = document.createElement('strong');
    previewName.className = 'friend-display-name';
    const previewHandle = document.createElement('p');
    previewHandle.className = 'screen-name friend-handle';
    const previewStats = document.createElement('p');
    previewStats.className = 'friend-stats';
    previewInfo.append(previewName, previewHandle, previewStats);
    previewTop.append(previewAvatar, previewInfo);

    const previewActions = document.createElement('div');
    previewActions.className = 'scanner-preview-actions';
    const previewActionBtn = document.createElement('button');
    previewActionBtn.type = 'button';
    previewActionBtn.className = 'btn';
    const scanAnotherBtn = document.createElement('button');
    scanAnotherBtn.type = 'button';
    scanAnotherBtn.className = 'btn-subtle';
    scanAnotherBtn.textContent = 'Scan Another';
    previewActions.append(previewActionBtn, scanAnotherBtn);
    previewCard.append(previewTop, previewActions);

    // Manual paste fallback form
    const manualForm = document.createElement('form');
    manualForm.className = 'scanner-manual-form';
    manualForm.noValidate = true;

    const manualLabel = document.createElement('label');
    manualLabel.className = 'field-label';
    manualLabel.setAttribute('for', 'qr-manual-input');
    manualLabel.textContent = 'Or paste an invite link, code, or @screenName';

    const manualRow = document.createElement('div');
    manualRow.className = 'add-friend-row';
    const manualInput = document.createElement('input');
    manualInput.id = 'qr-manual-input';
    manualInput.type = 'text';
    manualInput.placeholder = 'ff_... or @ScreenName';
    manualInput.setAttribute('autocomplete', 'off');
    manualInput.setAttribute('autocorrect', 'off');
    manualInput.setAttribute('autocapitalize', 'none');
    manualInput.setAttribute('spellcheck', 'false');
    const manualSubmit = document.createElement('button');
    manualSubmit.type = 'submit';
    manualSubmit.className = 'btn';
    manualSubmit.textContent = 'Look Up';
    manualRow.append(manualInput, manualSubmit);

    const feedback = document.createElement('p');
    feedback.className = 'form-feedback';
    feedback.setAttribute('role', 'status');
    feedback.setAttribute('aria-live', 'polite');

    manualForm.append(manualLabel, manualRow, feedback);

    dialog.append(
        header,
        viewportWrap,
        controlsRow,
        fallbackNote,
        previewCard,
        manualForm
    );

    // Camera loop state
    let stream = null;
    let rafId = null;
    let facingMode = 'environment';
    let torchOn = false;
    let scanningPaused = false;
    let isDecodingFrame = false;
    let lastScanAt = 0;
    let matchedUser = null;

    function setFeedback(message, isError = false) {
        feedback.textContent = isError && message ? `⚠ ${message}` : message;
        feedback.classList.toggle('is-error', isError);
    }

    function stopCamera() {
        if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        if (stream) {
            for (const track of stream.getTracks()) {
                track.stop();
            }
            stream = null;
        }
        videoEl.srcObject = null;
        torchOn = false;
        torchBtn.hidden = true;
        torchBtn.textContent = 'Flashlight';
        isDecodingFrame = false;
    }

    function hidePreview() {
        matchedUser = null;
        previewCard.hidden = true;
        viewportWrap.hidden = false;
        scanningPaused = false;
    }

    function renderMatchedUser(user) {
        matchedUser = user;
        previewAvatar.src = user.avatarUrl;
        previewName.textContent = user.displayName;
        previewHandle.textContent = user.screenName;
        previewStats.textContent = `Avg ${Number(user.average).toFixed(1)} · HDCP ${user.handicap}`;

        previewActionBtn.disabled = false;
        previewActionBtn.hidden = false;
        switch (user.relationship) {
            case 'self':
                previewActionBtn.textContent = "That's You";
                previewActionBtn.disabled = true;
                break;
            case 'accepted':
                previewActionBtn.textContent = 'Already Friends';
                previewActionBtn.disabled = true;
                break;
            case 'pending_outgoing':
                previewActionBtn.textContent = 'Request Pending';
                previewActionBtn.disabled = true;
                break;
            case 'pending_incoming':
                previewActionBtn.textContent = 'Accept Request';
                break;
            default:
                previewActionBtn.textContent = 'Send Friend Request';
                break;
        }

        scanningPaused = true;
        stopCamera();
        viewportWrap.hidden = true;
        previewCard.hidden = false;
        statusPill.textContent = `Found ${user.screenName}`;
    }

    async function handleDecodedText(rawText) {
        const parsed = parseFriendQrText(rawText);
        const query = parsed.token || parsed.screenName;
        if (!query) {
            setFeedback('That QR code does not look like a Frame Friends invite.', true);
            statusPill.textContent = 'Unrecognized QR code';
            return;
        }

        setFeedback('Looking up bowler…', false);
        try {
            const res = await lookupUserByToken(query);
            setFeedback('', false);
            renderMatchedUser(res.user);
        } catch (err) {
            setFeedback(err.message || 'Could not find that bowler.', true);
            statusPill.textContent = 'No bowler found';
        }
    }

    function scheduleScanLoop() {
        const tick = async (now) => {
            if (!dialog.open || scanningPaused || !stream) return;
            if (!isDecodingFrame && videoEl.readyState >= 2 && now - lastScanAt >= 180) {
                lastScanAt = now;
                isDecodingFrame = true;
                try {
                    const text = await decodeQrFromImageSource(videoEl, { highEffort: false });
                    if (text && dialog.open && !scanningPaused) {
                        await handleDecodedText(text);
                        return;
                    }
                } finally {
                    isDecodingFrame = false;
                }
            }
            if (dialog.open && !scanningPaused && stream) {
                rafId = requestAnimationFrame(tick);
            }
        };
        rafId = requestAnimationFrame(tick);
    }

    async function startCamera() {
        stopCamera();
        fallbackNote.hidden = true;

        if (!navigator.mediaDevices?.getUserMedia) {
            statusPill.textContent = 'Camera unavailable in this browser';
            fallbackNote.textContent = 'Use Scan Photo or paste a friend’s QR link/code below.';
            fallbackNote.hidden = false;
            return;
        }

        statusPill.textContent = 'Starting camera…';
        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: { ideal: facingMode } },
                audio: false
            });
            videoEl.srcObject = stream;
            await videoEl.play();

            const track = stream.getVideoTracks()[0];
            const caps = track?.getCapabilities?.();
            torchBtn.hidden = !caps?.torch;
            statusPill.textContent = 'Point camera at a friend’s QR code';
            scheduleScanLoop();
        } catch (err) {
            const denied = err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
            statusPill.textContent = denied ? 'Camera permission denied' : 'Camera unavailable';
            fallbackNote.textContent = denied
                ? 'Allow camera access to scan live, or use Scan Photo / paste a link below.'
                : 'No live camera detected. Use Scan Photo or paste a friend’s QR link/code below.';
            fallbackNote.hidden = false;
        }
    }

    closeBtn.addEventListener('click', () => dialog.close());

    dialog.addEventListener('close', () => {
        stopCamera();
        hidePreview();
        setFeedback('', false);
        manualInput.value = '';
        photoInput.value = '';
    });

    flipBtn.addEventListener('click', () => {
        facingMode = facingMode === 'environment' ? 'user' : 'environment';
        if (!previewCard.hidden) hidePreview();
        startCamera();
    });

    torchBtn.addEventListener('click', async () => {
        const track = stream?.getVideoTracks?.()[0];
        if (!track) return;
        try {
            torchOn = !torchOn;
            await track.applyConstraints({ advanced: [{ torch: torchOn }] });
            torchBtn.textContent = torchOn ? 'Light On' : 'Flashlight';
        } catch {
            torchBtn.hidden = true;
        }
    });

    myQrBtn.addEventListener('click', () => {
        dialog.close();
        if (typeof onOpenMyQr === 'function') {
            onOpenMyQr();
        }
    });

    photoInput.addEventListener('change', async () => {
        const file = photoInput.files?.[0];
        if (!file) return;
        setFeedback('Decoding QR code from photo…', false);
        statusPill.textContent = 'Reading photo…';
        try {
            let source;
            if (typeof createImageBitmap === 'function') {
                source = await createImageBitmap(file);
            } else {
                source = await new Promise((resolve, reject) => {
                    const img = new Image();
                    const objUrl = URL.createObjectURL(file);
                    img.onload = () => {
                        URL.revokeObjectURL(objUrl);
                        resolve(img);
                    };
                    img.onerror = () => {
                        URL.revokeObjectURL(objUrl);
                        reject(new Error('Could not read that image.'));
                    };
                    img.src = objUrl;
                });
            }

            const decoded = await decodeQrFromImageSource(source, { highEffort: true });
            if (typeof source.close === 'function') source.close();
            if (!decoded) {
                setFeedback('No QR code found in that image. Try a clearer photo or paste the link.', true);
                statusPill.textContent = 'No QR code detected';
                return;
            }
            await handleDecodedText(decoded);
        } catch (err) {
            setFeedback(err.message || 'Unable to scan that image.', true);
        } finally {
            photoInput.value = '';
        }
    });

    manualForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const raw = manualInput.value.trim();
        if (!raw) {
            setFeedback('Enter a QR link, ff_ token, or @screenName.', true);
            manualInput.focus();
            return;
        }
        await handleDecodedText(raw);
    });

    previewActionBtn.addEventListener('click', async () => {
        if (!matchedUser) return;
        previewActionBtn.disabled = true;
        try {
            let res;
            if (matchedUser.relationship === 'pending_incoming') {
                res = await acceptFriend(matchedUser.id);
                matchedUser.relationship = 'accepted';
                previewActionBtn.textContent = 'Already Friends';
            } else {
                res = await sendFriendRequest({ qrToken: matchedUser.qrToken });
                matchedUser.relationship = res.status === 'accepted' ? 'accepted' : 'pending_outgoing';
                previewActionBtn.textContent = res.status === 'accepted' ? 'Already Friends' : 'Request Pending';
            }
            setFeedback(res.message, false);
            if (typeof onFriendAdded === 'function') {
                onFriendAdded(res);
            }
        } catch (err) {
            previewActionBtn.disabled = false;
            setFeedback(err.message || 'Could not update friendship.', true);
        }
    });

    scanAnotherBtn.addEventListener('click', () => {
        hidePreview();
        setFeedback('', false);
        startCamera();
    });

    function open() {
        hidePreview();
        setFeedback('', false);
        manualInput.value = '';
        if (typeof dialog.showModal === 'function') {
            dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        startCamera();
    }

    function cleanup() {
        stopCamera();
        if (dialog.open) {
            dialog.close();
        }
    }

    return { dialog, open, cleanup };
}
