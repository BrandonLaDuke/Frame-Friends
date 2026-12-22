<?php
// api/users.php
// GET ?token=<qrToken|url|handle> lookup a single bowler for QR invites.
// GET ?q=<query>&limit=12 search users by display name or screen name.

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ApiHelpers.php';

try {
    $method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    if ($method !== 'GET') {
        sendJson(['ok' => false, 'error' => 'Method not allowed.'], 405);
    }

    $db = Database::getInstance()->getConnection();
    $currentUserId = getCurrentUserId($db);

    $rawToken = $_GET['token'] ?? $_GET['addFriend'] ?? null;
    if ($rawToken !== null && trim((string)$rawToken) !== '') {
        $lookup = extractQrLookup((string)$rawToken);
        $row = null;

        if ($lookup['token'] !== null) {
            $stmt = $db->prepare('SELECT * FROM users WHERE qr_token = :t LIMIT 1');
            $stmt->execute([':t' => $lookup['token']]);
            $row = $stmt->fetch() ?: null;
        }
        if (!$row && $lookup['handle'] !== null) {
            $stmt = $db->prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(:h) LIMIT 1');
            $stmt->execute([':h' => $lookup['handle']]);
            $row = $stmt->fetch() ?: null;
        }

        if (!$row) {
            sendJson(['ok' => false, 'error' => 'No bowler matched that QR code or screen name.'], 404);
        }

        $user = formatUserPublic($row, false);
        $user['relationship'] = getRelationship($db, $currentUserId, $user['id']);
        sendJson(['ok' => true, 'user' => $user]);
    }

    $rawQuery = trim((string)($_GET['q'] ?? ''));
    $cleanQuery = ltrim($rawQuery, '@');
    $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 12;
    $limit = max(1, min(50, $limit));

    if ($cleanQuery === '') {
        // Return discoverable bowlers who are not yet accepted friends
        $acceptedIds = getAcceptedFriendIds($db, $currentUserId);
        $stmt = $db->prepare('SELECT * FROM users WHERE id <> :me ORDER BY names ASC');
        $stmt->execute([':me' => $currentUserId]);
        $rows = $stmt->fetchAll();

        $users = [];
        foreach ($rows as $row) {
            $uid = (int)$row['id'];
            if (in_array($uid, $acceptedIds, true)) {
                continue;
            }
            $u = formatUserPublic($row, false);
            $u['relationship'] = getRelationship($db, $currentUserId, $uid);
            $users[] = $u;
            if (count($users) >= $limit) {
                break;
            }
        }

        sendJson(['ok' => true, 'query' => '', 'users' => $users]);
    }

    $escaped = str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $cleanQuery);
    $pattern = '%' . $escaped . '%';
    $stmt = $db->prepare(
        "SELECT * FROM users
         WHERE id <> :me
           AND (LOWER(username) LIKE LOWER(:q1) ESCAPE '\\' OR LOWER(names) LIKE LOWER(:q2) ESCAPE '\\')
         ORDER BY
           CASE WHEN LOWER(username) = LOWER(:exact) THEN 0
                WHEN LOWER(username) LIKE LOWER(:prefix) ESCAPE '\\' THEN 1
                ELSE 2 END,
           names ASC
         LIMIT :lim"
    );
    $stmt->bindValue(':me', $currentUserId, PDO::PARAM_INT);
    $stmt->bindValue(':q1', $pattern, PDO::PARAM_STR);
    $stmt->bindValue(':q2', $pattern, PDO::PARAM_STR);
    $stmt->bindValue(':exact', $cleanQuery, PDO::PARAM_STR);
    $stmt->bindValue(':prefix', $escaped . '%', PDO::PARAM_STR);
    $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
    $stmt->execute();

    $rows = $stmt->fetchAll();
    $users = [];
    foreach ($rows as $row) {
        $u = formatUserPublic($row, false);
        $u['relationship'] = getRelationship($db, $currentUserId, $u['id']);
        $users[] = $u;
    }

    sendJson(['ok' => true, 'query' => $rawQuery, 'users' => $users]);
} catch (\Throwable $e) {
    sendJson(['ok' => false, 'error' => 'Server error while searching bowlers.'], 500);
}
