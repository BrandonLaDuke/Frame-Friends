// assets/js/scorekeeper.js
import {
    createInitialGameState,
    getMaxPinsForRoll,
    isRollPlayable,
    isSpareEligibleRoll,
    getLockedPinsForRoll,
    parseRollInput,
    setRoll,
    getNextPlayablePosition,
    getDefaultRollForFrame,
    formatRollDisplay,
    calculateScores
} from './bowling.js';

const PIN_ROWS = [
    [7, 8, 9, 10],
    [4, 5, 6],
    [2, 3],
    [1]
];

function pointToSegmentDistanceSq(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lenSq = abx * abx + aby * aby;
    if (lenSq === 0) {
        const dx = px - ax;
        const dy = py - ay;
        return dx * dx + dy * dy;
    }
    let t = ((px - ax) * abx + (py - ay) * aby) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const cx = ax + t * abx;
    const cy = ay + t * aby;
    const dx = px - cx;
    const dy = py - cy;
    return dx * dx + dy * dy;
}

export function renderScorekeeper() {
    let state = createInitialGameState();
    let selectedPins = new Set();
    let editingCell = null; // { frameIdx, rollIdx, inputEl, rollBtn, initialRaw, dirty }
    let isClosingEditor = false;
    let statusOverride = null; // { message: string, isError: boolean } | null

    // Drag gesture state
    let isDragging = false;
    let activePointerId = null;
    let dragMode = 'select'; // 'select' | 'deselect'
    let lastPoint = null;
    let deckRect = null;
    let pinGeometries = [];
    let trailPoints = [];
    let capNoticeShown = false;
    let suppressNextClick = false;
    let suppressResetTimer = null;

    const container = document.createElement('div');
    container.classList.add('scorekeeper');

    // Header row
    const header = document.createElement('div');
    header.className = 'scorekeeper-header';

    const h2 = document.createElement('h2');
    h2.className = 'page-title';
    h2.textContent = 'Scorekeeper';
    header.appendChild(h2);

    const headerActions = document.createElement('div');
    headerActions.className = 'scorekeeper-header-actions';

    const totalBadge = document.createElement('div');
    totalBadge.className = 'total-score-badge';
    totalBadge.setAttribute('aria-live', 'polite');
    totalBadge.innerHTML = '<span>Total</span> <strong id="total-score">—</strong>';
    const totalScoreEl = totalBadge.querySelector('#total-score');
    headerActions.appendChild(totalBadge);

    const btnNewGame = document.createElement('button');
    btnNewGame.type = 'button';
    btnNewGame.className = 'btn-subtle';
    btnNewGame.id = 'btn-new-game';
    btnNewGame.textContent = 'New Game';
    headerActions.appendChild(btnNewGame);

    header.appendChild(headerActions);
    container.appendChild(header);

    // Scoreboard (horizontal scrolling, updated in place)
    const scoreboard = document.createElement('div');
    scoreboard.className = 'scoreboard-container';
    scoreboard.setAttribute('role', 'region');
    scoreboard.setAttribute('aria-label', 'Bowling scoreboard');

    const frameRefs = [];
    for (let f = 0; f < 10; f++) {
        const frameEl = document.createElement('div');
        frameEl.className = f === 9 ? 'frame frame-10' : 'frame';
        frameEl.dataset.frame = String(f);

        const frameHeader = document.createElement('div');
        frameHeader.className = 'frame-header';
        frameHeader.textContent = String(f + 1);
        frameEl.appendChild(frameHeader);

        const rollsEl = document.createElement('div');
        rollsEl.className = 'rolls';

        const rollCount = f === 9 ? 3 : 2;
        const rollRefs = [];
        for (let r = 0; r < rollCount; r++) {
            const rollSlot = document.createElement('div');
            rollSlot.className = 'roll';
            rollSlot.id = `f${f + 1}-r${r + 1}`;
            rollSlot.dataset.frame = String(f);
            rollSlot.dataset.roll = String(r);

            const rollBtn = document.createElement('button');
            rollBtn.type = 'button';
            rollBtn.className = 'roll-btn';
            rollBtn.setAttribute('aria-label', `Frame ${f + 1}, Roll ${r + 1}`);
            rollSlot.appendChild(rollBtn);

            rollsEl.appendChild(rollSlot);
            rollRefs.push({ slot: rollSlot, btn: rollBtn });
        }
        frameEl.appendChild(rollsEl);

        const frameScoreEl = document.createElement('div');
        frameScoreEl.className = 'frame-score';
        frameScoreEl.id = `f${f + 1}-score`;
        frameEl.appendChild(frameScoreEl);

        scoreboard.appendChild(frameEl);
        frameRefs.push({ frameEl, rolls: rollRefs, scoreEl: frameScoreEl });
    }
    container.appendChild(scoreboard);

    // Quick numeric entry bar (shown while editing a roll inline)
    const quickBar = document.createElement('div');
    quickBar.className = 'quick-entry-bar';
    quickBar.hidden = true;

    const quickLabel = document.createElement('label');
    quickLabel.className = 'quick-entry-label';
    quickLabel.setAttribute('for', 'active-roll-input');
    quickBar.appendChild(quickLabel);

    const quickButtonsWrap = document.createElement('div');
    quickButtonsWrap.className = 'quick-entry-buttons';

    const createQuickBtn = (label, attrs) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'quick-btn';
        btn.textContent = label;
        for (const [k, v] of Object.entries(attrs)) {
            btn.dataset[k] = v;
        }
        // Prevent blur race on inline input when clicking quick buttons
        const keepFocus = (e) => e.preventDefault();
        btn.addEventListener('pointerdown', keepFocus);
        btn.addEventListener('mousedown', keepFocus);
        return btn;
    };

    const quickGutterBtn = createQuickBtn('Gutter (-)', { quick: '-' });
    const quickStrikeBtn = createQuickBtn('Strike (X)', { quick: 'X' });
    const quickSpareBtn = createQuickBtn('Spare (/)', { quick: '/' });
    const quickNextBtn = createQuickBtn('Next', { action: 'next' });
    quickNextBtn.classList.add('quick-btn-accent');
    const quickDoneBtn = createQuickBtn('Done', { action: 'done' });

    quickButtonsWrap.append(
        quickGutterBtn,
        quickStrikeBtn,
        quickSpareBtn,
        quickNextBtn,
        quickDoneBtn
    );
    quickBar.appendChild(quickButtonsWrap);
    container.appendChild(quickBar);

    // Live status & subtle instruction hint
    const statusEl = document.createElement('p');
    statusEl.className = 'scorekeeper-status';
    statusEl.id = 'scorekeeper-status';
    statusEl.setAttribute('role', 'status');
    statusEl.setAttribute('aria-live', 'polite');
    container.appendChild(statusEl);

    const hintEl = document.createElement('p');
    hintEl.className = 'scorekeeper-hint';
    hintEl.textContent =
        'Tap or drag across pins to knock them down · Tap a pin again to unselect · Tap any frame to type a number';
    container.appendChild(hintEl);

    // 10-Pin interactive deck with drag trail SVG
    const pinDeck = document.createElement('div');
    pinDeck.className = 'pin-deck';
    pinDeck.setAttribute('role', 'group');
    pinDeck.setAttribute('aria-label', 'Bowling pin deck');

    const trailSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    trailSvg.setAttribute('class', 'drag-trail');
    trailSvg.setAttribute('aria-hidden', 'true');
    const trailLine = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    trailLine.setAttribute('class', 'drag-trail-line');
    trailLine.setAttribute('points', '');
    trailSvg.appendChild(trailLine);
    pinDeck.appendChild(trailSvg);

    const pinButtons = new Map();
    for (const row of PIN_ROWS) {
        for (const pinNum of row) {
            const pinBtn = document.createElement('button');
            pinBtn.type = 'button';
            pinBtn.className = `pin pin-${pinNum}`;
            pinBtn.dataset.pin = String(pinNum);
            pinBtn.setAttribute('aria-pressed', 'false');
            pinBtn.setAttribute('aria-label', `Pin ${pinNum}`);
            pinBtn.textContent = String(pinNum);
            pinDeck.appendChild(pinBtn);
            pinButtons.set(pinNum, pinBtn);
        }
    }
    container.appendChild(pinDeck);

    // Action buttons
    const actionButtons = document.createElement('div');
    actionButtons.className = 'action-buttons';

    const btnClear = document.createElement('button');
    btnClear.type = 'button';
    btnClear.className = 'btn secondary-action';
    btnClear.id = 'btn-clear';
    btnClear.textContent = 'Clear';

    const btnGutter = document.createElement('button');
    btnGutter.type = 'button';
    btnGutter.className = 'btn secondary-action';
    btnGutter.id = 'btn-gutter';
    btnGutter.textContent = 'Gutter (-)';

    const btnNext = document.createElement('button');
    btnNext.type = 'button';
    btnNext.className = 'btn primary-action';
    btnNext.id = 'btn-next';
    btnNext.textContent = 'Next Roll';

    actionButtons.append(btnClear, btnGutter, btnNext);
    container.appendChild(actionButtons);

    // --- State synchronization helpers ---

    function loadSelectedPinsForActiveRoll() {
        const roll = state.frames[state.activeFrame]?.rolls[state.activeRoll] ?? null;
        if (roll && Array.isArray(roll.knockedPins)) {
            selectedPins = new Set(roll.knockedPins);
        } else {
            selectedPins = new Set();
        }
    }

    function updateStatusLine(scores) {
        if (statusOverride) {
            statusEl.textContent = statusOverride.isError
                ? `⚠ ${statusOverride.message}`
                : statusOverride.message;
            statusEl.classList.toggle('is-error', statusOverride.isError);
            return;
        }

        statusEl.classList.remove('is-error');
        const f = state.activeFrame;
        const r = state.activeRoll;
        const maxPins = getMaxPinsForRoll(state, f, r);
        const spareEligible = isSpareEligibleRoll(state, f, r);
        const lockedPins = getLockedPinsForRoll(state, f, r);
        const activeRollData = state.frames[f].rolls[r];

        if (scores.isComplete && !editingCell && selectedPins.size === 0 && activeRollData !== null) {
            statusEl.textContent = `Game complete! Final score: ${scores.totalScore}. Tap any frame to edit.`;
            return;
        }

        if (editingCell) {
            const extra = spareEligible ? ' or /' : maxPins === 10 ? ' or X' : '';
            statusEl.textContent = `Type 0–${maxPins}${extra}, or - for gutter. Pins won’t be shown.`;
            return;
        }

        if (maxPins === 0) {
            statusEl.textContent = `Frame ${f + 1} is complete.`;
            return;
        }

        const prefix = `Frame ${f + 1} · Roll ${r + 1}`;
        const prevRoll = spareEligible ? state.frames[f].rolls[r - 1] : null;
        const prevNumericOnly = prevRoll !== null && prevRoll.knockedPins === null;

        if (prevNumericOnly) {
            const countPart = selectedPins.size > 0 ? ` · ${selectedPins.size} selected` : '';
            statusEl.textContent =
                `${prefix} · Roll ${r} entered as ${prevRoll.pins} (pins not shown) · up to ${maxPins} left${countPart}`;
            return;
        }

        if (lockedPins.size > 0 || maxPins < 10) {
            const pinWord = maxPins === 1 ? 'pin' : 'pins';
            statusEl.textContent =
                `${prefix} · ${maxPins} ${pinWord} left · ${selectedPins.size} selected`;
            return;
        }

        if (activeRollData && activeRollData.knockedPins === null && selectedPins.size === 0) {
            statusEl.textContent =
                `${prefix} · Entered as ${formatRollDisplay(state, f, r)} (pins not shown)`;
            return;
        }

        if (selectedPins.size === 0) {
            statusEl.textContent = `${prefix} · Fresh rack · tap or drag pins`;
        } else {
            const pinWord = selectedPins.size === 1 ? 'pin' : 'pins';
            statusEl.textContent = `${prefix} · ${selectedPins.size} ${pinWord} selected`;
        }
    }

    function updatePrimaryButtonText() {
        const f = state.activeFrame;
        const r = state.activeRoll;
        const maxPins = getMaxPinsForRoll(state, f, r);
        const spareEligible = isSpareEligibleRoll(state, f, r);

        if (maxPins === 0) {
            btnNext.textContent = 'Next Roll';
            btnNext.disabled = true;
            btnGutter.disabled = true;
            btnClear.disabled = true;
            return;
        }

        btnNext.disabled = false;
        btnGutter.disabled = false;
        btnClear.disabled = selectedPins.size === 0;

        const count = selectedPins.size;
        if (count === 0) {
            btnNext.textContent = 'Record Gutter (-)';
        } else if (spareEligible && count === maxPins) {
            btnNext.textContent = 'Record Spare (/)';
        } else if (maxPins === 10 && count === 10) {
            btnNext.textContent = 'Record Strike (X)';
        } else {
            btnNext.textContent = `Record ${count} ${count === 1 ? 'Pin' : 'Pins'}`;
        }
    }

    function syncPinDeck() {
        const lockedPins = getLockedPinsForRoll(state, state.activeFrame, state.activeRoll);
        const maxPins = getMaxPinsForRoll(state, state.activeFrame, state.activeRoll);
        const playable = maxPins > 0;

        for (const [pinNum, pinBtn] of pinButtons.entries()) {
            const isLocked = lockedPins.has(pinNum);
            const isDown = !isLocked && selectedPins.has(pinNum);

            pinBtn.classList.toggle('locked', isLocked);
            pinBtn.classList.toggle('down', isDown);
            pinBtn.disabled = !playable || isLocked;
            pinBtn.setAttribute('aria-pressed', isDown ? 'true' : 'false');

            if (isLocked) {
                pinBtn.setAttribute('aria-label', `Pin ${pinNum}, already down`);
            } else if (isDown) {
                pinBtn.setAttribute('aria-label', `Pin ${pinNum}, knocked down`);
            } else {
                pinBtn.setAttribute('aria-label', `Pin ${pinNum}, standing`);
            }
        }

        pinDeck.classList.toggle('is-disabled', !playable);
        updatePrimaryButtonText();
    }

    function syncQuickBar() {
        if (!editingCell) {
            quickBar.hidden = true;
            return;
        }
        const { frameIdx, rollIdx } = editingCell;
        const maxPins = getMaxPinsForRoll(state, frameIdx, rollIdx);
        const spareEligible = isSpareEligibleRoll(state, frameIdx, rollIdx);

        quickLabel.textContent = `Frame ${frameIdx + 1} · Roll ${rollIdx + 1} (0–${maxPins})`;
        quickStrikeBtn.hidden = maxPins !== 10;
        quickSpareBtn.hidden = !spareEligible;
        quickBar.hidden = false;
    }

    function renderState({ scrollActive = false } = {}) {
        const scores = calculateScores(state);
        totalScoreEl.textContent = scores.totalScore === null ? '—' : String(scores.totalScore);

        for (let f = 0; f < 10; f++) {
            const ref = frameRefs[f];
            const isActiveFrame = f === state.activeFrame;
            ref.frameEl.classList.toggle('active', isActiveFrame);

            for (let r = 0; r < ref.rolls.length; r++) {
                const { slot, btn } = ref.rolls[r];
                const display = formatRollDisplay(state, f, r);
                const playable = isRollPlayable(state, f, r);
                const isActiveRoll = isActiveFrame && r === state.activeRoll;
                const isEditingThis =
                    editingCell !== null &&
                    editingCell.frameIdx === f &&
                    editingCell.rollIdx === r;

                btn.textContent = display;
                btn.classList.toggle('is-strike', display === 'X');
                btn.classList.toggle('is-spare', display === '/');
                btn.classList.toggle('is-gutter', display === '-');
                btn.classList.toggle('is-unplayable', !playable && display === '');
                btn.disabled = !playable && display === '';

                slot.classList.toggle('active-roll', isActiveRoll && !isEditingThis);
                slot.classList.toggle('is-editing', isEditingThis);

                const desc = display === ''
                    ? 'empty'
                    : display === 'X'
                        ? 'strike'
                        : display === '/'
                            ? 'spare'
                            : display === '-'
                                ? 'gutter'
                                : `${display} pins`;
                btn.setAttribute('aria-label', `Frame ${f + 1}, Roll ${r + 1}: ${desc}`);
            }

            ref.scoreEl.textContent = scores.frameScores[f] === null ? '' : String(scores.frameScores[f]);
        }

        syncPinDeck();
        syncQuickBar();
        updateStatusLine(scores);

        if (scrollActive) {
            frameRefs[state.activeFrame].frameEl.scrollIntoView({
                behavior: 'smooth',
                inline: 'nearest',
                block: 'nearest'
            });
        }
    }

    // --- Inline numeric editing ---

    function removeEditorElements() {
        if (!editingCell) return;
        const { inputEl, rollBtn } = editingCell;
        inputEl.remove();
        rollBtn.hidden = false;
        editingCell = null;
        quickBar.hidden = true;
    }

    function cancelInlineEdit({ restoreFocus = false } = {}) {
        if (!editingCell || isClosingEditor) return;
        isClosingEditor = true;
        const btnToFocus = editingCell.rollBtn;
        removeEditorElements();
        statusOverride = null;
        renderState();
        isClosingEditor = false;
        if (restoreFocus && !btnToFocus.disabled) {
            btnToFocus.focus();
        }
    }

    function commitInlineEdit({ advance = true, openNext = false, overrideRaw = undefined } = {}) {
        if (!editingCell || isClosingEditor) return false;

        const { frameIdx, rollIdx, inputEl } = editingCell;
        const raw = overrideRaw !== undefined ? overrideRaw : inputEl.value;
        const parsed = parseRollInput(raw, state, frameIdx, rollIdx);

        if (!parsed.ok) {
            statusOverride = { message: parsed.error, isError: true };
            if (openNext) {
                inputEl.setAttribute('aria-invalid', 'true');
                updateStatusLine(calculateScores(state));
                inputEl.focus();
                inputEl.select();
                return false;
            }
            // Called on blur/pointerdown away: discard invalid draft cleanly
            isClosingEditor = true;
            removeEditorElements();
            renderState();
            isClosingEditor = false;
            return false;
        }

        isClosingEditor = true;
        statusOverride = null;
        setRoll(state, frameIdx, rollIdx, parsed.pins, null);
        removeEditorElements();

        let nextPos = null;
        if (advance && parsed.pins !== null) {
            nextPos = getNextPlayablePosition(state, frameIdx, rollIdx);
            if (nextPos) {
                state.activeFrame = nextPos.frameIdx;
                state.activeRoll = nextPos.rollIdx;
            } else {
                state.activeFrame = frameIdx;
                state.activeRoll = rollIdx;
            }
        } else {
            state.activeFrame = frameIdx;
            state.activeRoll = rollIdx;
        }

        loadSelectedPinsForActiveRoll();
        renderState({ scrollActive: true });
        isClosingEditor = false;

        if (openNext && nextPos !== null) {
            openInlineEditor(nextPos.frameIdx, nextPos.rollIdx);
        }
        return true;
    }

    function closeInlineEditor({ commit = true, advanceIfDirty = true, openNext = false } = {}) {
        if (!editingCell || isClosingEditor) return;
        if (commit && editingCell.dirty) {
            commitInlineEdit({ advance: advanceIfDirty, openNext });
        } else {
            cancelInlineEdit({ restoreFocus: false });
        }
    }

    function openInlineEditor(frameIdx, rollIdx) {
        let targetRoll = rollIdx;
        if (!isRollPlayable(state, frameIdx, targetRoll)) {
            targetRoll = getDefaultRollForFrame(state, frameIdx);
            if (!isRollPlayable(state, frameIdx, targetRoll)) {
                return;
            }
        }

        if (
            editingCell &&
            editingCell.frameIdx === frameIdx &&
            editingCell.rollIdx === targetRoll
        ) {
            editingCell.inputEl.focus();
            editingCell.inputEl.select();
            return;
        }

        if (editingCell) {
            closeInlineEditor({ commit: true, advanceIfDirty: false, openNext: false });
        }

        statusOverride = null;
        state.activeFrame = frameIdx;
        state.activeRoll = targetRoll;
        loadSelectedPinsForActiveRoll();

        const { slot, btn: rollBtn } = frameRefs[frameIdx].rolls[targetRoll];
        const existingRoll = state.frames[frameIdx].rolls[targetRoll];
        const initialRaw = existingRoll ? String(existingRoll.pins) : '';

        const inputEl = document.createElement('input');
        inputEl.id = 'active-roll-input';
        inputEl.className = 'roll-input';
        inputEl.type = 'text';
        inputEl.setAttribute('inputmode', 'numeric');
        inputEl.setAttribute('enterkeyhint', 'next');
        inputEl.setAttribute('maxlength', '2');
        inputEl.setAttribute('size', '2');
        inputEl.setAttribute('autocomplete', 'off');
        inputEl.setAttribute('autocorrect', 'off');
        inputEl.setAttribute('autocapitalize', 'none');
        inputEl.setAttribute('spellcheck', 'false');
        inputEl.setAttribute('aria-describedby', 'scorekeeper-status');
        inputEl.setAttribute('aria-label', `Frame ${frameIdx + 1}, Roll ${targetRoll + 1} score`);
        inputEl.value = initialRaw;

        editingCell = {
            frameIdx,
            rollIdx: targetRoll,
            inputEl,
            rollBtn,
            initialRaw,
            dirty: false
        };

        rollBtn.hidden = true;
        slot.appendChild(inputEl);

        renderState({ scrollActive: true });

        // Focus synchronously inside the click handler so mobile keyboards open reliably
        inputEl.focus();
        inputEl.select();

        inputEl.addEventListener('input', () => {
            if (!editingCell || editingCell.inputEl !== inputEl) return;
            editingCell.dirty = true;
            inputEl.removeAttribute('aria-invalid');
            if (statusOverride && statusOverride.isError) {
                statusOverride = null;
                updateStatusLine(calculateScores(state));
            }
        });

        inputEl.addEventListener('keydown', (e) => {
            if (!editingCell || editingCell.inputEl !== inputEl) return;
            if (e.key === 'Enter' && !e.isComposing) {
                e.preventDefault();
                commitInlineEdit({ advance: true, openNext: true });
            } else if (e.key === 'Escape') {
                e.preventDefault();
                cancelInlineEdit({ restoreFocus: true });
            } else if (e.key === 'Tab' && !e.shiftKey && editingCell.dirty) {
                const committed = commitInlineEdit({ advance: true, openNext: true });
                if (committed) {
                    e.preventDefault();
                }
            }
        });

        inputEl.addEventListener('blur', () => {
            if (!editingCell || editingCell.inputEl !== inputEl || isClosingEditor) return;
            if (editingCell.dirty) {
                commitInlineEdit({ advance: true, openNext: false });
            } else {
                cancelInlineEdit({ restoreFocus: false });
            }
        });
    }

    // Scoreboard tap handlers
    scoreboard.addEventListener('click', (e) => {
        const rollBtn = e.target.closest('.roll-btn');
        if (rollBtn) {
            const slot = rollBtn.closest('.roll');
            const f = Number.parseInt(slot.dataset.frame, 10);
            const r = Number.parseInt(slot.dataset.roll, 10);
            openInlineEditor(f, r);
            return;
        }

        if (e.target.closest('.roll-input')) {
            return;
        }

        const frameEl = e.target.closest('.frame');
        if (frameEl) {
            const f = Number.parseInt(frameEl.dataset.frame, 10);
            const r = getDefaultRollForFrame(state, f);
            openInlineEditor(f, r);
        }
    });

    // Quick-entry bar click handlers
    quickBar.addEventListener('click', (e) => {
        const btn = e.target.closest('button');
        if (!btn || !editingCell) return;

        if (btn.dataset.quick !== undefined) {
            commitInlineEdit({
                advance: true,
                openNext: true,
                overrideRaw: btn.dataset.quick
            });
            return;
        }

        if (btn.dataset.action === 'next') {
            if (editingCell.dirty || editingCell.inputEl.value.trim() !== '') {
                commitInlineEdit({ advance: true, openNext: true });
            } else {
                const nextPos = getNextPlayablePosition(
                    state,
                    editingCell.frameIdx,
                    editingCell.rollIdx
                );
                cancelInlineEdit({ restoreFocus: false });
                if (nextPos) {
                    openInlineEditor(nextPos.frameIdx, nextPos.rollIdx);
                }
            }
            return;
        }

        if (btn.dataset.action === 'done') {
            if (editingCell.dirty) {
                commitInlineEdit({ advance: true, openNext: false });
            } else {
                cancelInlineEdit({ restoreFocus: false });
            }
        }
    });

    // --- Pin Deck click-and-drag / tap-and-drag + unselect engine ---

    function cachePinGeometries() {
        deckRect = pinDeck.getBoundingClientRect();
        pinGeometries = [];
        const lockedPins = getLockedPinsForRoll(state, state.activeFrame, state.activeRoll);

        for (const [pinNum, pinBtn] of pinButtons.entries()) {
            const rect = pinBtn.getBoundingClientRect();
            const isScaledDown = pinBtn.classList.contains('down');
            const unscaledWidth = isScaledDown ? rect.width / 0.86 : rect.width;
            const radius = Math.max(22, unscaledWidth / 2);
            pinGeometries.push({
                pinNum,
                cx: rect.left + rect.width / 2,
                cy: rect.top + rect.height / 2,
                radius,
                radiusSq: radius * radius,
                locked: lockedPins.has(pinNum)
            });
        }
    }

    function updateTrailSvg() {
        if (trailPoints.length < 2) {
            trailLine.setAttribute('points', '');
            return;
        }
        trailLine.setAttribute(
            'points',
            trailPoints.map(pt => `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ')
        );
    }

    function applyPinChange(pinNum, mode, maxPins) {
        if (mode === 'select') {
            if (selectedPins.has(pinNum)) return false;
            if (selectedPins.size >= maxPins) {
                if (!capNoticeShown) {
                    capNoticeShown = true;
                    const pinWord = maxPins === 1 ? 'pin' : 'pins';
                    statusOverride = {
                        message: `Only ${maxPins} ${pinWord} remaining in this frame.`,
                        isError: false
                    };
                    updateStatusLine(calculateScores(state));
                }
                return false;
            }
            selectedPins.add(pinNum);
            return true;
        }

        if (selectedPins.has(pinNum)) {
            selectedPins.delete(pinNum);
            return true;
        }
        return false;
    }

    function findStartPin(e) {
        const directPin = e.target.closest('.pin');
        if (directPin) {
            const num = Number.parseInt(directPin.dataset.pin, 10);
            const geo = pinGeometries.find(g => g.pinNum === num);
            if (geo && !geo.locked) return geo;
            return null;
        }

        let closest = null;
        let closestDistSq = Infinity;
        for (const geo of pinGeometries) {
            if (geo.locked) continue;
            const dx = e.clientX - geo.cx;
            const dy = e.clientY - geo.cy;
            const distSq = dx * dx + dy * dy;
            if (distSq <= geo.radiusSq && distSq < closestDistSq) {
                closest = geo;
                closestDistSq = distSq;
            }
        }
        return closest;
    }

    function onWindowPointerEnd(e) {
        if (e.pointerId !== activePointerId) return;
        endPinDrag(e);
    }

    function endPinDrag(e) {
        if (!isDragging) return;
        isDragging = false;

        if (e && e.pointerId === activePointerId) {
            try {
                if (pinDeck.hasPointerCapture(e.pointerId)) {
                    pinDeck.releasePointerCapture(e.pointerId);
                }
            } catch {
                // Ignore if capture was already released
            }
        }

        activePointerId = null;
        lastPoint = null;
        trailPoints = [];
        updateTrailSvg();
        pinDeck.classList.remove('is-dragging');

        window.removeEventListener('pointerup', onWindowPointerEnd);
        window.removeEventListener('pointercancel', onWindowPointerEnd);

        clearTimeout(suppressResetTimer);
        suppressResetTimer = setTimeout(() => {
            suppressNextClick = false;
        }, 0);
    }

    pinDeck.addEventListener('pointerdown', (e) => {
        if (!e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) {
            return;
        }

        if (editingCell) {
            closeInlineEditor({ commit: true, advanceIfDirty: true, openNext: false });
        }

        const maxPins = getMaxPinsForRoll(state, state.activeFrame, state.activeRoll);
        if (maxPins === 0) {
            return;
        }

        cachePinGeometries();
        const startGeo = findStartPin(e);

        if (statusOverride) {
            statusOverride = null;
        }
        capNoticeShown = false;

        let changed = false;
        if (startGeo) {
            dragMode = selectedPins.has(startGeo.pinNum) ? 'deselect' : 'select';
            changed = applyPinChange(startGeo.pinNum, dragMode, maxPins);
        } else {
            dragMode = 'select';
        }

        isDragging = true;
        activePointerId = e.pointerId;
        clearTimeout(suppressResetTimer);
        suppressNextClick = true;
        lastPoint = { x: e.clientX, y: e.clientY };
        trailPoints = [
            { x: e.clientX - deckRect.left, y: e.clientY - deckRect.top }
        ];
        pinDeck.classList.add('is-dragging');

        try {
            pinDeck.setPointerCapture(e.pointerId);
        } catch {
            // Fallback window listeners handle environments without capture
        }
        window.addEventListener('pointerup', onWindowPointerEnd);
        window.addEventListener('pointercancel', onWindowPointerEnd);

        if (changed) {
            syncPinDeck();
            updateStatusLine(calculateScores(state));
        } else if (!capNoticeShown) {
            updateStatusLine(calculateScores(state));
        }
    });

    pinDeck.addEventListener('pointermove', (e) => {
        if (!isDragging || e.pointerId !== activePointerId) {
            return;
        }

        const maxPins = getMaxPinsForRoll(state, state.activeFrame, state.activeRoll);
        const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
        const events = coalesced.length > 0 ? coalesced : [e];
        let anyChanged = false;

        for (const ev of events) {
            const ax = lastPoint.x;
            const ay = lastPoint.y;
            const bx = ev.clientX;
            const by = ev.clientY;

            for (const geo of pinGeometries) {
                if (geo.locked) continue;
                const distSq = pointToSegmentDistanceSq(geo.cx, geo.cy, ax, ay, bx, by);
                if (distSq <= geo.radiusSq) {
                    if (applyPinChange(geo.pinNum, dragMode, maxPins)) {
                        anyChanged = true;
                    }
                }
            }

            trailPoints.push({ x: bx - deckRect.left, y: by - deckRect.top });
            lastPoint = { x: bx, y: by };
        }

        if (trailPoints.length > 40) {
            trailPoints = trailPoints.slice(trailPoints.length - 40);
        }
        updateTrailSvg();

        if (anyChanged) {
            syncPinDeck();
            if (!capNoticeShown) {
                updateStatusLine(calculateScores(state));
            }
        }
    });

    pinDeck.addEventListener('pointerup', endPinDrag);
    pinDeck.addEventListener('pointercancel', endPinDrag);

    // Keyboard & programmatic .click() support without double-toggling after pointerdown
    pinDeck.addEventListener('click', (e) => {
        const pinBtn = e.target.closest('.pin');
        if (!pinBtn) return;

        if (suppressNextClick) {
            suppressNextClick = false;
            return;
        }

        if (editingCell) {
            closeInlineEditor({ commit: true, advanceIfDirty: true, openNext: false });
        }

        const pinNum = Number.parseInt(pinBtn.dataset.pin, 10);
        const maxPins = getMaxPinsForRoll(state, state.activeFrame, state.activeRoll);
        const lockedPins = getLockedPinsForRoll(state, state.activeFrame, state.activeRoll);
        if (maxPins === 0 || lockedPins.has(pinNum)) return;

        statusOverride = null;
        capNoticeShown = false;
        const mode = selectedPins.has(pinNum) ? 'deselect' : 'select';
        if (applyPinChange(pinNum, mode, maxPins)) {
            syncPinDeck();
            updateStatusLine(calculateScores(state));
        }
    });

    // --- Action buttons ---

    btnClear.addEventListener('click', () => {
        if (editingCell) {
            closeInlineEditor({ commit: true, advanceIfDirty: false, openNext: false });
        }
        selectedPins.clear();
        statusOverride = null;
        syncPinDeck();
        updateStatusLine(calculateScores(state));
    });

    btnGutter.addEventListener('click', () => {
        if (editingCell) {
            closeInlineEditor({ commit: false, openNext: false });
        }
        const f = state.activeFrame;
        const r = state.activeRoll;
        if (!isRollPlayable(state, f, r)) return;

        statusOverride = null;
        setRoll(state, f, r, 0, []);
        const nextPos = getNextPlayablePosition(state, f, r);
        if (nextPos) {
            state.activeFrame = nextPos.frameIdx;
            state.activeRoll = nextPos.rollIdx;
        }
        loadSelectedPinsForActiveRoll();
        renderState({ scrollActive: true });
    });

    btnNext.addEventListener('click', () => {
        if (editingCell) {
            closeInlineEditor({ commit: false, openNext: false });
        }
        const f = state.activeFrame;
        const r = state.activeRoll;
        if (!isRollPlayable(state, f, r)) return;

        statusOverride = null;
        const knocked = [...selectedPins];
        setRoll(state, f, r, knocked.length, knocked);
        const nextPos = getNextPlayablePosition(state, f, r);
        if (nextPos) {
            state.activeFrame = nextPos.frameIdx;
            state.activeRoll = nextPos.rollIdx;
        }
        loadSelectedPinsForActiveRoll();
        renderState({ scrollActive: true });
    });

    btnNewGame.addEventListener('click', () => {
        if (editingCell) {
            cancelInlineEdit({ restoreFocus: false });
        }
        state = createInitialGameState();
        selectedPins = new Set();
        statusOverride = null;
        renderState({ scrollActive: true });
    });

    // Initial render
    renderState();

    return container;
}
