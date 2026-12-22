// assets/js/api.js
// Fetch wrappers for Frame Friends PHP REST APIs + dialog light-dismiss fallback.

async function requestJson(url, options = {}) {
    const headers = {
        Accept: 'application/json',
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
    };

    const res = await fetch(url, {
        ...options,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });

    let data = null;
    try {
        data = await res.json();
    } catch {
        data = null;
    }

    if (!res.ok || (data && data.ok === false)) {
        const message = (data && data.error) ? data.error : `Request failed (${res.status}).`;
        const err = new Error(message);
        err.status = res.status;
        err.payload = data;
        throw err;
    }

    return data;
}

// Profile API
export function fetchProfile() {
    return requestJson('/api/profile.php');
}

export function saveProfile(payload) {
    return requestJson('/api/profile.php', {
        method: 'POST',
        body: payload
    });
}

// Users / Search / QR lookup API
export function searchUsers(query = '', signal = undefined, limit = 12) {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    params.set('limit', String(limit));
    return requestJson(`/api/users.php?${params.toString()}`, { signal });
}

export function lookupUserByToken(token) {
    const params = new URLSearchParams({ token });
    return requestJson(`/api/users.php?${params.toString()}`);
}

// Friends API
export function fetchFriends() {
    return requestJson('/api/friends.php');
}

export function sendFriendRequest(payload) {
    return requestJson('/api/friends.php', {
        method: 'POST',
        body: { action: 'request', ...payload }
    });
}

export function acceptFriend(userId) {
    return requestJson('/api/friends.php', {
        method: 'POST',
        body: { action: 'accept', userId }
    });
}

export function declineFriend(userId) {
    return requestJson('/api/friends.php', {
        method: 'POST',
        body: { action: 'decline', userId }
    });
}

export function removeFriendApi(userId, action = 'remove') {
    return requestJson('/api/friends.php', {
        method: 'POST',
        body: { action, userId }
    });
}

// Teams API
export function fetchTeams() {
    return requestJson('/api/teams.php');
}

export function createTeam(payload) {
    return requestJson('/api/teams.php', {
        method: 'POST',
        body: { action: 'create', ...payload }
    });
}

export function addFriendToTeam(teamId, userId) {
    return requestJson('/api/teams.php', {
        method: 'POST',
        body: { action: 'add_member', teamId, userId }
    });
}

export function joinTeam(payload) {
    return requestJson('/api/teams.php', {
        method: 'POST',
        body: { action: 'join', ...payload }
    });
}

export function removeTeamMember(teamId, userId) {
    return requestJson('/api/teams.php', {
        method: 'POST',
        body: { action: 'remove_member', teamId, userId }
    });
}

export function leaveTeam(teamId) {
    return requestJson('/api/teams.php', {
        method: 'POST',
        body: { action: 'leave', teamId }
    });
}

export function deleteTeam(teamId) {
    return requestJson('/api/teams.php', {
        method: 'POST',
        body: { action: 'delete', teamId }
    });
}

/**
 * Fallback light-dismiss behavior for <dialog closedby="any"> when
 * closedBy is not natively supported (per Modern Web Guidance).
 */
export function enableDialogLightDismissFallback(dialog) {
    if (!dialog || ('closedBy' in HTMLDialogElement.prototype)) {
        return;
    }
    const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e);
    });
    dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e)) {
            dialog.close();
        }
        pressedOutside = false;
    });
}
