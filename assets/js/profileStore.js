// assets/js/profileStore.js
// Pure bowler profile, stats, avatar, friends, and persistence helpers.

export const STORAGE_KEY = 'frame_friends_profile_v1';

function escapeXml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function toSvgDataUri(svg) {
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function buildPresetSvg({ bg1, bg2, accent, ring, motif }) {
    return toSvgDataUri(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">` +
        `<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">` +
        `<stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/>` +
        `</linearGradient></defs>` +
        `<circle cx="48" cy="48" r="48" fill="url(#g)"/>` +
        `<circle cx="48" cy="48" r="42" fill="none" stroke="${ring}" stroke-opacity="0.35" stroke-width="2.5"/>` +
        motif(accent) +
        `</svg>`
    );
}

export const AVATAR_PRESETS = [
    {
        id: 'neon-strike',
        label: 'Neon Strike',
        src: buildPresetSvg({
            bg1: '#312e81',
            bg2: '#0f172a',
            accent: '#38bdf8',
            ring: '#818cf8',
            motif: (accent) =>
                `<circle cx="44" cy="54" r="21" fill="#1e1b4b" stroke="${accent}" stroke-width="3"/>` +
                `<circle cx="38" cy="46" r="2.7" fill="#f8fafc"/>` +
                `<circle cx="46" cy="42" r="2.7" fill="#f8fafc"/>` +
                `<circle cx="47" cy="51" r="2.7" fill="#f8fafc"/>` +
                `<path d="M62 22 L53 38 L61 38 L52 54" fill="none" stroke="#2dd4bf" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`
        })
    },
    {
        id: 'cosmic-pins',
        label: 'Cosmic Pins',
        src: buildPresetSvg({
            bg1: '#1e1b4b',
            bg2: '#134e4a',
            accent: '#2dd4bf',
            ring: '#38bdf8',
            motif: (accent) =>
                `<g fill="#f8fafc">` +
                `<ellipse cx="36" cy="54" rx="7" ry="15"/><circle cx="36" cy="34" r="5.5"/>` +
                `<ellipse cx="60" cy="54" rx="7" ry="15"/><circle cx="60" cy="34" r="5.5"/>` +
                `<ellipse cx="48" cy="57" rx="8" ry="16"/><circle cx="48" cy="35" r="6"/>` +
                `</g>` +
                `<rect x="42" y="42" width="12" height="3.2" rx="1.6" fill="#fb7185"/>` +
                `<rect x="42" y="47" width="12" height="2.4" rx="1.2" fill="${accent}"/>`
        })
    },
    {
        id: 'teal-split',
        label: 'Teal Split',
        src: buildPresetSvg({
            bg1: '#0f172a',
            bg2: '#0f766e',
            accent: '#5eead4',
            ring: '#2dd4bf',
            motif: (accent) =>
                `<ellipse cx="31" cy="56" rx="7" ry="14" fill="#f8fafc" transform="rotate(-12 31 56)"/>` +
                `<circle cx="28" cy="38" r="5.2" fill="#f8fafc"/>` +
                `<ellipse cx="65" cy="56" rx="7" ry="14" fill="#f8fafc" transform="rotate(12 65 56)"/>` +
                `<circle cx="68" cy="38" r="5.2" fill="#f8fafc"/>` +
                `<circle cx="48" cy="64" r="8" fill="${accent}" stroke="#0f172a" stroke-width="2"/>` +
                `<path d="M44 33 L52 33 M48 29 L48 37" stroke="#f8fafc" stroke-width="2.5" stroke-linecap="round"/>`
        })
    },
    {
        id: 'sunset-alley',
        label: 'Sunset Alley',
        src: buildPresetSvg({
            bg1: '#4c1d95',
            bg2: '#9a3412',
            accent: '#fb923c',
            ring: '#fbbf24',
            motif: (accent) =>
                `<path d="M24 74 L41 36 L55 36 L72 74 Z" fill="#1e1b4b" fill-opacity="0.72"/>` +
                `<path d="M48 36 L48 74" stroke="${accent}" stroke-width="2" stroke-dasharray="4 4"/>` +
                `<polygon points="48,40 44,50 52,50" fill="#fbbf24"/>` +
                `<circle cx="48" cy="27" r="7" fill="#fbbf24"/>` +
                `<circle cx="48" cy="61" r="9" fill="#f43f5e"/>`
        })
    },
    {
        id: 'gold-trophy',
        label: 'Gold Trophy',
        src: buildPresetSvg({
            bg1: '#1e293b',
            bg2: '#422006',
            accent: '#fbbf24',
            ring: '#f59e0b',
            motif: (accent) =>
                `<path d="M32 30 H64 V44 C64 55 56 61 48 61 C40 61 32 55 32 44 Z" fill="${accent}"/>` +
                `<path d="M32 34 H24 C24 44 27 49 33 49" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/>` +
                `<path d="M64 34 H72 C72 44 69 49 63 49" fill="none" stroke="${accent}" stroke-width="3.5" stroke-linecap="round"/>` +
                `<rect x="44" y="60" width="8" height="9" fill="#f59e0b"/>` +
                `<rect x="35" y="68" width="26" height="6" rx="3" fill="#fde68a"/>`
        })
    },
    {
        id: 'cyber-bowler',
        label: 'Cyber Bowler',
        src: buildPresetSvg({
            bg1: '#0c4a6e',
            bg2: '#3b0764',
            accent: '#a78bfa',
            ring: '#38bdf8',
            motif: (accent) =>
                `<polygon points="48,20 71,34 71,62 48,76 25,62 25,34" fill="#1e1e24" stroke="${accent}" stroke-width="3"/>` +
                `<text x="48" y="57" text-anchor="middle" fill="#38bdf8" font-family="Outfit, sans-serif" font-size="30" font-weight="800">X</text>`
        })
    }
];

const INITIALS_PALETTES = [
    ['#312e81', '#0ea5e9', '#38bdf8'],
    ['#134e4a', '#2563eb', '#2dd4bf'],
    ['#581c87', '#db2777', '#c084fc'],
    ['#1e293b', '#4f46e5', '#818cf8'],
    ['#7c2d12', '#9333ea', '#fb923c'],
    ['#0f172a', '#0d9488', '#5eead4']
];

/**
 * Deterministic initials SVG data URI for newly added custom friends.
 * XML-escapes all user text safely.
 */
export function createInitialsAvatar(screenName) {
    const cleaned = String(screenName ?? '')
        .trim()
        .replace(/^@+/, '');

    const parts = cleaned.split(/[._\-\s]+/).filter(Boolean);
    let initials = '';
    if (parts.length >= 2) {
        initials = parts[0][0] + parts[1][0];
    } else if (cleaned.length >= 2) {
        initials = cleaned.slice(0, 2);
    } else if (cleaned.length === 1) {
        initials = cleaned[0];
    } else {
        initials = '?';
    }
    initials = initials.toUpperCase();

    let hash = 0;
    for (let i = 0; i < cleaned.length; i++) {
        hash = (hash * 31 + cleaned.charCodeAt(i)) | 0;
    }
    const [bg1, bg2, ring] = INITIALS_PALETTES[Math.abs(hash) % INITIALS_PALETTES.length];
    const safeInitials = escapeXml(initials);

    return toSvgDataUri(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">` +
        `<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">` +
        `<stop offset="0%" stop-color="${bg1}"/><stop offset="100%" stop-color="${bg2}"/>` +
        `</linearGradient></defs>` +
        `<circle cx="48" cy="48" r="48" fill="url(#g)"/>` +
        `<circle cx="48" cy="48" r="41" fill="none" stroke="${ring}" stroke-opacity="0.45" stroke-width="2.5"/>` +
        `<text x="48" y="57" text-anchor="middle" fill="#f8fafc" font-family="Outfit, Inter, sans-serif" font-size="32" font-weight="800">${safeInitials}</text>` +
        `</svg>`
    );
}

/**
 * Standard league bowling handicap calculation.
 * Defaults to 90% of 220, floored, minimum 0.
 */
export function calculateHandicap(average, basis = 220, factor = 0.9) {
    const avg = Number(average);
    if (!Number.isFinite(avg)) return 0;
    return Math.max(0, Math.floor((basis - Math.floor(avg)) * factor));
}

/**
 * Compute summary bowling statistics for a bowler profile.
 */
export function computeBowlerStats(profile) {
    const gamesHistory = Array.isArray(profile?.gamesHistory)
        ? profile.gamesHistory.filter(n => Number.isFinite(n))
        : [];
    const totalGames = gamesHistory.length;
    const handicapBasis = Number.isFinite(profile?.handicapBasis) ? profile.handicapBasis : 220;
    const handicapFactor = Number.isFinite(profile?.handicapFactor) ? profile.handicapFactor : 0.9;

    let average = 0;
    let highGame = 0;
    let highSeries = 0;

    if (totalGames > 0) {
        const sum = gamesHistory.reduce((acc, s) => acc + s, 0);
        average = Math.round((sum / totalGames) * 10) / 10;
        highGame = Math.max(...gamesHistory);

        if (totalGames < 3) {
            highSeries = sum;
        } else {
            for (let i = 0; i <= totalGames - 3; i++) {
                const series = gamesHistory[i] + gamesHistory[i + 1] + gamesHistory[i + 2];
                if (series > highSeries) {
                    highSeries = series;
                }
            }
        }
    }

    const handicap = calculateHandicap(average, handicapBasis, handicapFactor);
    const startIdx = Math.max(0, totalGames - 5);
    const recentGames = gamesHistory.slice(startIdx).map((score, idx) => ({
        gameNumber: startIdx + idx + 1,
        score
    })).reverse();

    const pct = Math.round(handicapFactor * 100);
    return {
        totalGames,
        average,
        handicap,
        highGame,
        highSeries,
        strikePct: Number.isFinite(profile?.strikePct) ? profile.strikePct : 0,
        sparePct: Number.isFinite(profile?.sparePct) ? profile.sparePct : 0,
        cleanFramePct: Number.isFinite(profile?.cleanFramePct) ? profile.cleanFramePct : 0,
        recentGames,
        handicapRuleLabel: `${pct}% of ${handicapBasis}`
    };
}

/**
 * Validate and normalize a screen name (auto-prefixed with "@").
 */
export function normalizeScreenName(raw) {
    const trimmed = String(raw ?? '').trim();
    const handle = trimmed.replace(/^@+/, '');
    if (!/^[A-Za-z0-9._-]{2,24}$/.test(handle)) {
        return {
            ok: false,
            error: 'Screen name must be 2–24 characters (letters, numbers, _, -, or .).'
        };
    }
    return {
        ok: true,
        handle,
        screenName: `@${handle}`
    };
}

const DEFAULT_SUGGESTED_BOWLERS = [
    {
        id: 'suggested-gutterguard',
        displayName: 'Sam Patel',
        screenName: '@GutterGuard',
        avatarUrl: AVATAR_PRESETS[2].src,
        average: 176,
        handicap: 39
    },
    {
        id: 'suggested-cleanframe',
        displayName: 'Jordan Kim',
        screenName: '@CleanFrame',
        avatarUrl: AVATAR_PRESETS[4].src,
        average: 201,
        handicap: 17
    },
    {
        id: 'suggested-tenpintamer',
        displayName: 'Riley Brooks',
        screenName: '@TenPinTamer',
        avatarUrl: AVATAR_PRESETS[5].src,
        average: 184,
        handicap: 32
    }
];

function cloneData(data) {
    return JSON.parse(JSON.stringify(data));
}

export function createDefaultProfileData() {
    return {
        user: {
            displayName: 'Alex Rivera',
            screenName: '@LaneShark',
            avatarId: AVATAR_PRESETS[0].id,
            avatarUrl: AVATAR_PRESETS[0].src,
            handicapBasis: 220,
            handicapFactor: 0.9,
            strikePct: 43,
            sparePct: 68,
            cleanFramePct: 79,
            gamesHistory: [
                172, 189, 204, 165, 198, 212,
                179, 186, 224, 191, 174, 246,
                182, 195, 168, 201, 188, 177,
                193, 205, 184, 196, 178, 202
            ]
        },
        friends: [
            {
                id: 'friend-pincrusher',
                displayName: 'Maya Chen',
                screenName: '@PinCrusher',
                avatarUrl: AVATAR_PRESETS[1].src,
                average: 198,
                handicap: 19,
                status: 'accepted'
            },
            {
                id: 'friend-turkeytime',
                displayName: 'Devon Ortiz',
                screenName: '@TurkeyTime',
                avatarUrl: AVATAR_PRESETS[3].src,
                average: 182,
                handicap: 34,
                status: 'accepted'
            },
            {
                id: 'friend-pockethit',
                displayName: 'Casey Morgan',
                screenName: '@PocketHit',
                avatarUrl: AVATAR_PRESETS[4].src,
                average: 206,
                handicap: 12,
                status: 'accepted'
            }
        ],
        incomingRequests: [
            {
                id: 'req-splithappens',
                displayName: 'Taylor Reed',
                screenName: '@SplitHappens',
                avatarUrl: AVATAR_PRESETS[5].src,
                average: 169,
                handicap: 45
            }
        ],
        suggestedBowlers: cloneData(DEFAULT_SUGGESTED_BOWLERS)
    };
}

function resolveStorage(explicitStorage) {
    if (explicitStorage) return explicitStorage;
    try {
        if (typeof localStorage !== 'undefined') return localStorage;
    } catch {
        return null;
    }
    return null;
}

export function loadProfileData(explicitStorage) {
    const storage = resolveStorage(explicitStorage);
    if (!storage) {
        return createDefaultProfileData();
    }
    try {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw) {
            return createDefaultProfileData();
        }
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || !parsed.user) {
            return createDefaultProfileData();
        }
        const defaults = createDefaultProfileData();
        return {
            user: { ...defaults.user, ...parsed.user },
            friends: Array.isArray(parsed.friends) ? parsed.friends : defaults.friends,
            incomingRequests: Array.isArray(parsed.incomingRequests)
                ? parsed.incomingRequests
                : defaults.incomingRequests,
            suggestedBowlers: Array.isArray(parsed.suggestedBowlers)
                ? parsed.suggestedBowlers
                : defaults.suggestedBowlers
        };
    } catch {
        return createDefaultProfileData();
    }
}

export function saveProfileData(data, explicitStorage) {
    const storage = resolveStorage(explicitStorage);
    if (!storage) return false;
    try {
        storage.setItem(STORAGE_KEY, JSON.stringify(data));
        return true;
    } catch {
        return false;
    }
}

export function updateUserProfile(data, { displayName, screenName, avatarId, avatarUrl }) {
    const cleanName = String(displayName ?? '').trim();
    if (cleanName.length < 1 || cleanName.length > 50) {
        return {
            ok: false,
            error: 'Display name must be between 1 and 50 characters.'
        };
    }

    const normalized = normalizeScreenName(screenName);
    if (!normalized.ok) {
        return {
            ok: false,
            error: normalized.error
        };
    }

    const next = cloneData(data);
    next.user.displayName = cleanName;
    next.user.screenName = normalized.screenName;

    if (typeof avatarId === 'string') {
        next.user.avatarId = avatarId;
    }
    if (typeof avatarUrl === 'string' && avatarUrl.length > 0) {
        next.user.avatarUrl = avatarUrl;
    }

    return { ok: true, data: next };
}

export function addFriendByScreenName(data, rawScreenName) {
    const normalized = normalizeScreenName(rawScreenName);
    if (!normalized.ok) {
        return { ok: false, error: normalized.error };
    }

    const targetLower = normalized.screenName.toLowerCase();
    if (targetLower === data.user.screenName.toLowerCase()) {
        return { ok: false, error: "That's your own screen name." };
    }

    if (data.friends.some(f => f.screenName.toLowerCase() === targetLower)) {
        return {
            ok: false,
            error: `${normalized.screenName} is already in your friends list.`
        };
    }

    const next = cloneData(data);

    const requestIdx = next.incomingRequests.findIndex(
        r => r.screenName.toLowerCase() === targetLower
    );
    if (requestIdx !== -1) {
        const [req] = next.incomingRequests.splice(requestIdx, 1);
        const friend = { ...req, status: 'accepted' };
        next.friends.unshift(friend);
        return {
            ok: true,
            status: 'accepted',
            friend,
            data: next,
            message: `Accepted ${friend.screenName}'s friend request.`
        };
    }

    const suggestedIdx = next.suggestedBowlers.findIndex(
        s => s.screenName.toLowerCase() === targetLower
    );
    if (suggestedIdx !== -1) {
        const [suggested] = next.suggestedBowlers.splice(suggestedIdx, 1);
        const friend = { ...suggested, status: 'pending' };
        next.friends.unshift(friend);
        return {
            ok: true,
            status: 'pending',
            friend,
            data: next,
            message: `Friend request sent to ${friend.screenName}.`
        };
    }

    const friend = {
        id: `friend-${normalized.handle.toLowerCase()}-${Date.now()}`,
        displayName: normalized.handle,
        screenName: normalized.screenName,
        avatarUrl: createInitialsAvatar(normalized.screenName),
        average: null,
        handicap: null,
        status: 'pending'
    };
    next.friends.unshift(friend);
    return {
        ok: true,
        status: 'pending',
        friend,
        data: next,
        message: `Friend request sent to ${friend.screenName}.`
    };
}

export function acceptFriendRequest(data, requestId) {
    const next = cloneData(data);
    const idx = next.incomingRequests.findIndex(r => r.id === requestId);
    if (idx === -1) {
        return { ok: false, data: next };
    }
    const [req] = next.incomingRequests.splice(idx, 1);
    const friend = { ...req, status: 'accepted' };
    next.friends.unshift(friend);
    return {
        ok: true,
        friend,
        data: next,
        message: `${friend.screenName} is now your friend.`
    };
}

export function declineFriendRequest(data, requestId) {
    const next = cloneData(data);
    const idx = next.incomingRequests.findIndex(r => r.id === requestId);
    if (idx === -1) {
        return { ok: false, data: next };
    }
    const [req] = next.incomingRequests.splice(idx, 1);
    return {
        ok: true,
        data: next,
        message: `Declined request from ${req.screenName}.`
    };
}

export function removeFriend(data, friendId) {
    const next = cloneData(data);
    const idx = next.friends.findIndex(f => f.id === friendId);
    if (idx === -1) {
        return { ok: false, data: next };
    }
    const [removed] = next.friends.splice(idx, 1);

    const builtin = DEFAULT_SUGGESTED_BOWLERS.find(
        s => s.screenName.toLowerCase() === removed.screenName.toLowerCase()
    );
    if (
        builtin &&
        !next.suggestedBowlers.some(
            s => s.screenName.toLowerCase() === builtin.screenName.toLowerCase()
        )
    ) {
        next.suggestedBowlers.push(cloneData(builtin));
    }

    return {
        ok: true,
        removed,
        data: next,
        message: removed.status === 'pending'
            ? `Canceled request to ${removed.screenName}.`
            : `Removed ${removed.screenName} from friends.`
    };
}
