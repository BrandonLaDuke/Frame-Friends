// assets/js/bowling.js
// Pure 10-pin bowling state and scoring engine (zero DOM dependencies).

/**
 * Create a fresh 10-frame bowling game state.
 * Each roll slot is either null (unplayed) or:
 *   { pins: number, knockedPins: number[] | null }
 * - knockedPins is a sorted array of pin numbers (1..10) when recorded on the pin deck.
 * - knockedPins is null when entered numerically in a frame (specific pins not tracked).
 */
export function createInitialGameState() {
    return {
        frames: Array.from({ length: 10 }, (_, idx) => ({
            rolls: idx === 9 ? [null, null, null] : [null, null]
        })),
        activeFrame: 0,
        activeRoll: 0
    };
}

/**
 * Maximum number of pins that can legally be knocked down on (frameIdx, rollIdx).
 * Returns 0 if the roll is not currently playable.
 */
export function getMaxPinsForRoll(state, frameIdx, rollIdx) {
    const frame = state.frames[frameIdx];
    if (!frame || rollIdx < 0 || rollIdx >= frame.rolls.length) {
        return 0;
    }

    const r0 = frame.rolls[0];
    const r1 = frame.rolls[1];

    if (frameIdx < 9) {
        if (rollIdx === 0) return 10;
        if (r0 === null || r0.pins === 10) return 0;
        return 10 - r0.pins;
    }

    // 10th frame
    if (rollIdx === 0) return 10;
    if (rollIdx === 1) {
        if (r0 === null) return 0;
        return r0.pins === 10 ? 10 : 10 - r0.pins;
    }
    // rollIdx === 2
    if (r0 === null || r1 === null) return 0;
    if (r0.pins === 10) {
        return r1.pins === 10 ? 10 : 10 - r1.pins;
    }
    if (r0.pins + r1.pins === 10) {
        return 10;
    }
    return 0;
}

export function isRollPlayable(state, frameIdx, rollIdx) {
    return getMaxPinsForRoll(state, frameIdx, rollIdx) > 0;
}

/**
 * True when (frameIdx, rollIdx) is the second ball of a partially knocked rack
 * where entering "/" records a spare.
 */
export function isSpareEligibleRoll(state, frameIdx, rollIdx) {
    if (!isRollPlayable(state, frameIdx, rollIdx)) {
        return false;
    }
    const frame = state.frames[frameIdx];
    const r0 = frame.rolls[0];
    const r1 = frame.rolls[1];

    if (frameIdx < 9) {
        return rollIdx === 1;
    }
    if (rollIdx === 1) {
        return r0 !== null && r0.pins < 10;
    }
    if (rollIdx === 2) {
        return r0 !== null && r0.pins === 10 && r1 !== null && r1.pins < 10;
    }
    return false;
}

/**
 * Returns a Set of pin numbers (1..10) already knocked down on the preceding
 * roll of the same rack. Empty when starting a fresh rack or when the preceding
 * roll was entered numerically without tracking specific pins.
 */
export function getLockedPinsForRoll(state, frameIdx, rollIdx) {
    if (!isSpareEligibleRoll(state, frameIdx, rollIdx)) {
        return new Set();
    }
    const prev = state.frames[frameIdx].rolls[rollIdx - 1];
    if (prev && Array.isArray(prev.knockedPins)) {
        return new Set(prev.knockedPins);
    }
    return new Set();
}

/**
 * Parse a raw user input string typed into a frame roll cell.
 * Returns { ok: true, pins: number | null } or { ok: false, error: string }.
 */
export function parseRollInput(rawValue, state, frameIdx, rollIdx) {
    const trimmed = String(rawValue ?? '').trim();
    if (trimmed === '') {
        return { ok: true, pins: null };
    }

    const maxPins = getMaxPinsForRoll(state, frameIdx, rollIdx);
    if (maxPins === 0) {
        return { ok: false, error: 'This roll is not active yet.' };
    }

    const spareEligible = isSpareEligibleRoll(state, frameIdx, rollIdx);

    if (trimmed === '-' || /^g$/i.test(trimmed)) {
        return { ok: true, pins: 0 };
    }

    if (/^x$/i.test(trimmed)) {
        if (maxPins === 10) {
            return { ok: true, pins: 10 };
        }
        return {
            ok: false,
            error: `Strike (X) isn't available here. Enter 0–${maxPins} or / for spare.`
        };
    }

    if (trimmed === '/') {
        if (spareEligible) {
            return { ok: true, pins: maxPins };
        }
        return {
            ok: false,
            error: 'Spare (/) is only valid on a second ball.'
        };
    }

    if (/^\d+$/.test(trimmed)) {
        const num = Number.parseInt(trimmed, 10);
        if (num >= 0 && num <= maxPins) {
            return { ok: true, pins: num };
        }
        return {
            ok: false,
            error: `Enter a number from 0 to ${maxPins}.`
        };
    }

    const extraHint = spareEligible ? ', /,' : maxPins === 10 ? ', X,' : '';
    return {
        ok: false,
        error: `Enter 0–${maxPins}${extraHint} or -.`
    };
}

function hasOverlap(pinsA, pinsB) {
    const setA = new Set(pinsA);
    return pinsB.some(p => setA.has(p));
}

/**
 * Set a roll value on state and reconcile any dependent rolls in the same frame.
 */
export function setRoll(state, frameIdx, rollIdx, pins, knockedPins = null) {
    const frame = state.frames[frameIdx];
    if (!frame || rollIdx < 0 || rollIdx >= frame.rolls.length) {
        return;
    }

    if (pins === null) {
        for (let r = rollIdx; r < frame.rolls.length; r++) {
            frame.rolls[r] = null;
        }
        return;
    }

    const normalizedKnocked = Array.isArray(knockedPins)
        ? [...new Set(knockedPins)].sort((a, b) => a - b)
        : null;

    frame.rolls[rollIdx] = {
        pins,
        knockedPins: normalizedKnocked
    };

    if (frameIdx < 9) {
        if (rollIdx === 0) {
            const r1 = frame.rolls[1];
            if (pins === 10) {
                frame.rolls[1] = null;
            } else if (r1 !== null && pins + r1.pins > 10) {
                frame.rolls[1] = null;
            } else if (
                r1 !== null &&
                Array.isArray(r1.knockedPins) &&
                Array.isArray(normalizedKnocked) &&
                hasOverlap(normalizedKnocked, r1.knockedPins)
            ) {
                r1.knockedPins = null;
            }
        }
        return;
    }

    // 10th frame reconciliation
    if (rollIdx === 0) {
        const r1 = frame.rolls[1];
        const r2 = frame.rolls[2];
        if (r1 === null) {
            frame.rolls[2] = null;
        } else if (pins < 10) {
            if (pins + r1.pins > 10) {
                frame.rolls[1] = null;
                frame.rolls[2] = null;
            } else if (pins + r1.pins < 10) {
                frame.rolls[2] = null;
                if (
                    Array.isArray(r1.knockedPins) &&
                    Array.isArray(normalizedKnocked) &&
                    hasOverlap(normalizedKnocked, r1.knockedPins)
                ) {
                    r1.knockedPins = null;
                }
            } else if (
                Array.isArray(r1.knockedPins) &&
                Array.isArray(normalizedKnocked) &&
                hasOverlap(normalizedKnocked, r1.knockedPins)
            ) {
                r1.knockedPins = null;
            }
        } else if (r2 !== null && r1.pins < 10 && r1.pins + r2.pins > 10) {
            frame.rolls[2] = null;
        }
    } else if (rollIdx === 1) {
        const r0 = frame.rolls[0];
        const r2 = frame.rolls[2];
        if (r0 === null) {
            frame.rolls[2] = null;
        } else if (r0.pins === 10) {
            if (pins < 10 && r2 !== null) {
                if (pins + r2.pins > 10) {
                    frame.rolls[2] = null;
                } else if (
                    Array.isArray(r2.knockedPins) &&
                    Array.isArray(normalizedKnocked) &&
                    hasOverlap(normalizedKnocked, r2.knockedPins)
                ) {
                    r2.knockedPins = null;
                }
            }
        } else if (r0.pins + pins < 10) {
            frame.rolls[2] = null;
        }
    }
}

/**
 * Find the next playable roll position after (frameIdx, rollIdx), or null when
 * the 10th frame is complete.
 */
export function getNextPlayablePosition(state, frameIdx, rollIdx) {
    const frame = state.frames[frameIdx];
    if (!frame) return null;

    for (let nextR = rollIdx + 1; nextR < frame.rolls.length; nextR++) {
        if (isRollPlayable(state, frameIdx, nextR)) {
            return { frameIdx, rollIdx: nextR };
        }
    }

    if (frameIdx < 9) {
        return { frameIdx: frameIdx + 1, rollIdx: 0 };
    }

    return null;
}

/**
 * Pick the best roll index when tapping a frame container outside a specific roll cell:
 * first empty playable roll, otherwise roll 0.
 */
export function getDefaultRollForFrame(state, frameIdx) {
    const frame = state.frames[frameIdx];
    if (!frame) return 0;

    for (let r = 0; r < frame.rolls.length; r++) {
        if (isRollPlayable(state, frameIdx, r) && frame.rolls[r] === null) {
            return r;
        }
    }
    return 0;
}

/**
 * Format a roll using standard 10-pin notation: "", "X", "/", "-", or "1".."9".
 */
export function formatRollDisplay(state, frameIdx, rollIdx) {
    const frame = state.frames[frameIdx];
    if (!frame) return '';
    const roll = frame.rolls[rollIdx];
    if (!roll) return '';

    const r0 = frame.rolls[0];
    const r1 = frame.rolls[1];

    if (frameIdx < 9) {
        if (rollIdx === 0) {
            if (roll.pins === 10) return 'X';
            if (roll.pins === 0) return '-';
            return String(roll.pins);
        }
        // rollIdx === 1
        if (r0 !== null && r0.pins + roll.pins === 10) return '/';
        if (roll.pins === 0) return '-';
        return String(roll.pins);
    }

    // 10th frame
    if (rollIdx === 0) {
        if (roll.pins === 10) return 'X';
        if (roll.pins === 0) return '-';
        return String(roll.pins);
    }

    if (rollIdx === 1) {
        if (r0 !== null && r0.pins === 10) {
            if (roll.pins === 10) return 'X';
            if (roll.pins === 0) return '-';
            return String(roll.pins);
        }
        if (r0 !== null && r0.pins + roll.pins === 10) return '/';
        if (roll.pins === 0) return '-';
        return String(roll.pins);
    }

    // rollIdx === 2
    if (r0 !== null && r0.pins === 10 && r1 !== null && r1.pins < 10) {
        if (r1.pins + roll.pins === 10) return '/';
        if (roll.pins === 0) return '-';
        return String(roll.pins);
    }
    if (roll.pins === 10) return 'X';
    if (roll.pins === 0) return '-';
    return String(roll.pins);
}

/**
 * Compute cumulative frame scores, current total score, and completion status.
 * Stops bonus lookahead immediately at any unplayed (null) gap so partial games
 * never calculate scores across unplayed frames.
 */
export function calculateScores(state) {
    const frameScores = Array(10).fill(null);

    const getSubsequentRolls = (frameIdx, startRollIdx, needed) => {
        const collected = [];
        for (let f = frameIdx; f < 10 && collected.length < needed; f++) {
            const rolls = state.frames[f].rolls;
            const rStart = f === frameIdx ? startRollIdx : 0;
            for (let r = rStart; r < rolls.length && collected.length < needed; r++) {
                if (!isRollPlayable(state, f, r)) {
                    continue;
                }
                const entry = rolls[r];
                if (entry === null) {
                    return null;
                }
                collected.push(entry.pins);
            }
        }
        return collected.length === needed ? collected : null;
    };

    let runningTotal = 0;
    let totalScore = null;
    let blockedByIncompleteFrame = false;

    for (let f = 0; f < 10; f++) {
        if (blockedByIncompleteFrame) {
            break;
        }
        const rolls = state.frames[f].rolls;
        const r0 = rolls[0];
        const r1 = rolls[1];

        if (r0 === null) {
            blockedByIncompleteFrame = true;
            continue;
        }

        if (f < 9) {
            if (r0.pins === 10) {
                const bonus = getSubsequentRolls(f + 1, 0, 2);
                if (bonus === null) {
                    blockedByIncompleteFrame = true;
                    continue;
                }
                runningTotal += 10 + bonus[0] + bonus[1];
                frameScores[f] = runningTotal;
                totalScore = runningTotal;
            } else {
                if (r1 === null) {
                    blockedByIncompleteFrame = true;
                    continue;
                }
                if (r0.pins + r1.pins === 10) {
                    const bonus = getSubsequentRolls(f + 1, 0, 1);
                    if (bonus === null) {
                        blockedByIncompleteFrame = true;
                        continue;
                    }
                    runningTotal += 10 + bonus[0];
                    frameScores[f] = runningTotal;
                    totalScore = runningTotal;
                } else {
                    runningTotal += r0.pins + r1.pins;
                    frameScores[f] = runningTotal;
                    totalScore = runningTotal;
                }
            }
        } else {
            // 10th frame
            if (r1 === null) {
                blockedByIncompleteFrame = true;
                continue;
            }
            const needsThird = r0.pins === 10 || r0.pins + r1.pins === 10;
            if (needsThird) {
                const r2 = rolls[2];
                if (r2 === null) {
                    blockedByIncompleteFrame = true;
                    continue;
                }
                runningTotal += r0.pins + r1.pins + r2.pins;
            } else {
                runningTotal += r0.pins + r1.pins;
            }
            frameScores[9] = runningTotal;
            totalScore = runningTotal;
        }
    }

    const isComplete = frameScores[9] !== null;

    return { frameScores, totalScore, isComplete };
}
