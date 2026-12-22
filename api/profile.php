<?php
// api/profile.php
// GET current user's profile, stats, QR invite metadata, and friend counts.
// POST/PUT/PATCH update display name, screen name, and profile picture.

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ApiHelpers.php';

function buildProfileResponse(PDO $db, int $userId): array {
    $row = fetchUserRowById($db, $userId);
    if (!$row) {
        sendJson(['ok' => false, 'error' => 'User not found.'], 404);
    }

    $formatted = formatUserPublic($row, true);
    $stats = $formatted['stats'];
    unset($formatted['stats']);

    $stmtAccepted = $db->prepare(
        "SELECT COUNT(*) FROM friends WHERE (user_id_1 = :u1 OR user_id_2 = :u2) AND status = 'accepted'"
    );
    $stmtAccepted->execute([':u1' => $userId, ':u2' => $userId]);
    $acceptedCount = (int)$stmtAccepted->fetchColumn();

    $stmtOut = $db->prepare(
        "SELECT COUNT(*) FROM friends WHERE user_id_1 = :u AND status = 'pending'"
    );
    $stmtOut->execute([':u' => $userId]);
    $pendingOutgoingCount = (int)$stmtOut->fetchColumn();

    $stmtIn = $db->prepare(
        "SELECT COUNT(*) FROM friends WHERE user_id_2 = :u AND status = 'pending'"
    );
    $stmtIn->execute([':u' => $userId]);
    $pendingIncomingCount = (int)$stmtIn->fetchColumn();

    $token = $formatted['qrToken'];
    return [
        'ok' => true,
        'user' => $formatted,
        'stats' => $stats,
        'qr' => [
            'token' => $token,
            'url' => buildInviteUrl($token)
        ],
        'friendsSummary' => [
            'acceptedCount' => $acceptedCount,
            'pendingOutgoingCount' => $pendingOutgoingCount,
            'pendingIncomingCount' => $pendingIncomingCount
        ]
    ];
}

try {
    $db = Database::getInstance()->getConnection();
    $userId = getCurrentUserId($db);
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

    if ($method === 'GET') {
        sendJson(buildProfileResponse($db, $userId));
    }

    if (in_array($method, ['POST', 'PUT', 'PATCH'], true)) {
        $body = readJsonBody();
        $current = fetchUserRowById($db, $userId);
        if (!$current) {
            sendJson(['ok' => false, 'error' => 'User not found.'], 404);
        }

        $displayName = array_key_exists('displayName', $body)
            ? trim((string)$body['displayName'])
            : (string)$current['names'];
        $nameLen = function_exists('mb_strlen') ? mb_strlen($displayName) : strlen($displayName);
        if ($nameLen < 1 || $nameLen > 50) {
            sendJson(['ok' => false, 'error' => 'Display name must be between 1 and 50 characters.'], 400);
        }

        $rawScreenName = array_key_exists('screenName', $body)
            ? (string)$body['screenName']
            : (string)$current['username'];
        $normalized = normalizeScreenName($rawScreenName);
        if (!$normalized['ok']) {
            sendJson(['ok' => false, 'error' => $normalized['error']], 400);
        }
        $handle = $normalized['handle'];

        // Enforce case-insensitive unique username across other users
        $stmtDup = $db->prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(:u) AND id <> :id LIMIT 1');
        $stmtDup->execute([':u' => $handle, ':id' => $userId]);
        if ($stmtDup->fetchColumn()) {
            sendJson(['ok' => false, 'error' => 'That screen name is already taken.'], 409);
        }

        $avatarUrl = array_key_exists('avatarUrl', $body)
            ? trim((string)$body['avatarUrl'])
            : (string)($current['profile_pic'] ?? '');
        if (!isValidAvatarUrl($avatarUrl)) {
            sendJson(['ok' => false, 'error' => 'Invalid profile picture URL or image too large.'], 400);
        }

        $stmtUpdate = $db->prepare(
            'UPDATE users SET names = :names, username = :username, profile_pic = :pic WHERE id = :id'
        );
        $stmtUpdate->execute([
            ':names' => $displayName,
            ':username' => $handle,
            ':pic' => $avatarUrl,
            ':id' => $userId
        ]);

        $payload = buildProfileResponse($db, $userId);
        $payload['message'] = 'Profile updated.';
        sendJson($payload);
    }

    sendJson(['ok' => false, 'error' => 'Method not allowed.'], 405);
} catch (\Throwable $e) {
    sendJson(['ok' => false, 'error' => 'Server error while handling profile request.'], 500);
}
