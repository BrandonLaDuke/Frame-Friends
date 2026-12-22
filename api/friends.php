<?php
// api/friends.php
// GET list accepted friends, incoming requests, and outgoing pending requests.
// POST/PATCH/DELETE send, accept, decline, cancel, or remove friendships.

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ApiHelpers.php';

function resolveTargetUser(PDO $db, array $body): ?array {
    if (!empty($body['userId'])) {
        return fetchUserRowById($db, (int)$body['userId']);
    }

    $qrRaw = isset($body['qrToken']) ? (string)$body['qrToken'] : '';
    if (trim($qrRaw) !== '') {
        $lookup = extractQrLookup($qrRaw);
        if ($lookup['token'] !== null) {
            $stmt = $db->prepare('SELECT * FROM users WHERE qr_token = :t LIMIT 1');
            $stmt->execute([':t' => $lookup['token']]);
            $row = $stmt->fetch();
            if ($row) return $row;
        }
        if ($lookup['handle'] !== null) {
            $stmt = $db->prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(:h) LIMIT 1');
            $stmt->execute([':h' => $lookup['handle']]);
            $row = $stmt->fetch();
            if ($row) return $row;
        }
        return null;
    }

    $rawName = isset($body['screenName']) ? (string)$body['screenName'] : '';
    if (trim($rawName) !== '') {
        $lookup = extractQrLookup($rawName);
        if ($lookup['token'] !== null) {
            $stmt = $db->prepare('SELECT * FROM users WHERE qr_token = :t LIMIT 1');
            $stmt->execute([':t' => $lookup['token']]);
            $row = $stmt->fetch();
            if ($row) return $row;
        }
        if ($lookup['handle'] !== null) {
            $stmt = $db->prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(:h) LIMIT 1');
            $stmt->execute([':h' => $lookup['handle']]);
            $row = $stmt->fetch();
            if ($row) return $row;
        }
    }

    return null;
}

function listFriendsForUser(PDO $db, int $currentUserId): array {
    $stmt = $db->prepare(
        'SELECT f.user_id_1, f.user_id_2, f.status, f.created_at, u.*
         FROM friends f
         JOIN users u ON u.id = CASE WHEN f.user_id_1 = :me1 THEN f.user_id_2 ELSE f.user_id_1 END
         WHERE f.user_id_1 = :me2 OR f.user_id_2 = :me3
         ORDER BY u.names ASC'
    );
    $stmt->execute([
        ':me1' => $currentUserId,
        ':me2' => $currentUserId,
        ':me3' => $currentUserId
    ]);

    $accepted = [];
    $incoming = [];
    $outgoing = [];

    foreach ($stmt->fetchAll() as $row) {
        $user = formatUserPublic($row, false);
        $isSender = ((int)$row['user_id_1'] === $currentUserId);
        if ($row['status'] === 'accepted') {
            $user['status'] = 'accepted';
            $user['direction'] = 'mutual';
            $accepted[] = $user;
        } elseif ($isSender) {
            $user['status'] = 'pending';
            $user['direction'] = 'outgoing';
            $outgoing[] = $user;
        } else {
            $user['status'] = 'pending';
            $user['direction'] = 'incoming';
            $incoming[] = $user;
        }
    }

    return [
        'ok' => true,
        'accepted' => $accepted,
        'incoming' => $incoming,
        'outgoing' => $outgoing
    ];
}

try {
    $db = Database::getInstance()->getConnection();
    $currentUserId = getCurrentUserId($db);
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');

    if ($method === 'GET') {
        sendJson(listFriendsForUser($db, $currentUserId));
    }

    $body = readJsonBody();
    // Allow query params on DELETE
    if ($method === 'DELETE' && empty($body) && !empty($_GET)) {
        $body = $_GET;
    }

    $action = strtolower(trim((string)($body['action'] ?? '')));
    if ($action === '') {
        if ($method === 'PATCH') {
            $action = 'accept';
        } elseif ($method === 'DELETE') {
            $action = 'remove';
        } else {
            $action = 'request';
        }
    }

    if ($action === 'request') {
        $targetRow = resolveTargetUser($db, $body);
        if (!$targetRow) {
            sendJson(['ok' => false, 'error' => 'No bowler found with that screen name or QR code.'], 404);
        }
        $targetId = (int)$targetRow['id'];
        $targetUser = formatUserPublic($targetRow, false);

        if ($targetId === $currentUserId) {
            sendJson(['ok' => false, 'error' => "That's your own screen name."], 400);
        }

        $rel = getRelationship($db, $currentUserId, $targetId);
        if ($rel === 'accepted') {
            sendJson(['ok' => false, 'error' => $targetUser['screenName'] . ' is already in your friends list.'], 409);
        }
        if ($rel === 'pending_outgoing') {
            sendJson(['ok' => false, 'error' => 'Friend request to ' . $targetUser['screenName'] . ' is already pending.'], 409);
        }
        if ($rel === 'pending_incoming') {
            $stmt = $db->prepare(
                "UPDATE friends SET status = 'accepted' WHERE user_id_1 = :other AND user_id_2 = :me AND status = 'pending'"
            );
            $stmt->execute([':other' => $targetId, ':me' => $currentUserId]);
            $targetUser['status'] = 'accepted';
            $targetUser['direction'] = 'mutual';
            sendJson([
                'ok' => true,
                'status' => 'accepted',
                'friend' => $targetUser,
                'message' => 'Accepted ' . $targetUser['screenName'] . "'s friend request."
            ], 200);
        }

        $stmt = $db->prepare(
            "INSERT INTO friends (user_id_1, user_id_2, status) VALUES (:me, :other, 'pending')"
        );
        $stmt->execute([':me' => $currentUserId, ':other' => $targetId]);
        $targetUser['status'] = 'pending';
        $targetUser['direction'] = 'outgoing';
        sendJson([
            'ok' => true,
            'status' => 'pending',
            'friend' => $targetUser,
            'message' => 'Friend request sent to ' . $targetUser['screenName'] . '.'
        ], 201);
    }

    if ($action === 'accept') {
        $targetId = (int)($body['userId'] ?? 0);
        if ($targetId <= 0) {
            sendJson(['ok' => false, 'error' => 'userId is required.'], 400);
        }
        $targetRow = fetchUserRowById($db, $targetId);
        if (!$targetRow) {
            sendJson(['ok' => false, 'error' => 'Bowler not found.'], 404);
        }

        $stmt = $db->prepare(
            "UPDATE friends SET status = 'accepted' WHERE user_id_1 = :other AND user_id_2 = :me AND status = 'pending'"
        );
        $stmt->execute([':other' => $targetId, ':me' => $currentUserId]);
        if ($stmt->rowCount() === 0) {
            sendJson(['ok' => false, 'error' => 'No pending incoming request from that bowler.'], 404);
        }

        $targetUser = formatUserPublic($targetRow, false);
        $targetUser['status'] = 'accepted';
        $targetUser['direction'] = 'mutual';
        sendJson([
            'ok' => true,
            'status' => 'accepted',
            'friend' => $targetUser,
            'message' => $targetUser['screenName'] . ' is now your friend.'
        ]);
    }

    if ($action === 'decline') {
        $targetId = (int)($body['userId'] ?? 0);
        if ($targetId <= 0) {
            sendJson(['ok' => false, 'error' => 'userId is required.'], 400);
        }
        $targetRow = fetchUserRowById($db, $targetId);
        $stmt = $db->prepare(
            "DELETE FROM friends WHERE user_id_1 = :other AND user_id_2 = :me AND status = 'pending'"
        );
        $stmt->execute([':other' => $targetId, ':me' => $currentUserId]);
        if ($stmt->rowCount() === 0) {
            sendJson(['ok' => false, 'error' => 'No pending incoming request to decline.'], 404);
        }
        $label = $targetRow ? '@' . $targetRow['username'] : 'that bowler';
        sendJson([
            'ok' => true,
            'message' => 'Declined friend request from ' . $label . '.'
        ]);
    }

    if ($action === 'remove' || $action === 'cancel') {
        $targetId = (int)($body['userId'] ?? 0);
        if ($targetId <= 0) {
            sendJson(['ok' => false, 'error' => 'userId is required.'], 400);
        }
        $targetRow = fetchUserRowById($db, $targetId);
        $stmt = $db->prepare(
            'DELETE FROM friends
             WHERE (user_id_1 = :me1 AND user_id_2 = :other1)
                OR (user_id_1 = :other2 AND user_id_2 = :me2)'
        );
        $stmt->execute([
            ':me1' => $currentUserId,
            ':other1' => $targetId,
            ':other2' => $targetId,
            ':me2' => $currentUserId
        ]);
        if ($stmt->rowCount() === 0) {
            sendJson(['ok' => false, 'error' => 'No matching friendship or request found.'], 404);
        }
        $label = $targetRow ? '@' . $targetRow['username'] : 'that bowler';
        $message = $action === 'cancel'
            ? 'Canceled friend request to ' . $label . '.'
            : 'Removed ' . $label . ' from friends.';
        sendJson(['ok' => true, 'message' => $message]);
    }

    sendJson(['ok' => false, 'error' => 'Unsupported action.'], 400);
} catch (\Throwable $e) {
    sendJson(['ok' => false, 'error' => 'Server error while handling friend request.'], 500);
}
