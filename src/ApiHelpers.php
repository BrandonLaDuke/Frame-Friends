<?php
// src/ApiHelpers.php
// Shared JSON, validation, user formatting, QR parsing, and friendship helpers.

function sendJson($payload, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

function readJsonBody(): array {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        sendJson(['ok' => false, 'error' => 'Invalid JSON request body.'], 400);
    }
    return $decoded;
}

function getCurrentUserId(PDO $db): int {
    if (!empty($_SERVER['HTTP_X_USER_ID'])) {
        $candidate = (int)$_SERVER['HTTP_X_USER_ID'];
        if ($candidate > 0) {
            $stmt = $db->prepare('SELECT id FROM users WHERE id = :id');
            $stmt->execute([':id' => $candidate]);
            if ($stmt->fetchColumn()) {
                return $candidate;
            }
        }
    }

    if (session_status() === PHP_SESSION_ACTIVE && !empty($_SESSION['user_id'])) {
        $candidate = (int)$_SESSION['user_id'];
        if ($candidate > 0) {
            return $candidate;
        }
    }

    return 1;
}

function normalizeScreenName(string $raw): array {
    $trimmed = trim($raw);
    $handle = ltrim($trimmed, '@');
    if (!preg_match('/^[A-Za-z0-9._-]{2,24}$/', $handle)) {
        return [
            'ok' => false,
            'error' => 'Screen name must be 2–24 characters (letters, numbers, _, -, or .).'
        ];
    }
    return [
        'ok' => true,
        'handle' => $handle,
        'screenName' => '@' . $handle
    ];
}

/**
 * Parse a QR invite URL, custom URI, raw ff_ token, or @screenName handle.
 * Returns ['token' => ?string, 'handle' => ?string].
 */
function extractQrLookup(string $raw): array {
    $trimmed = trim($raw);
    if ($trimmed === '') {
        return ['token' => null, 'handle' => null];
    }

    // Custom URI: framefriends:add:<token>
    if (stripos($trimmed, 'framefriends:add:') === 0) {
        $token = trim(substr($trimmed, strlen('framefriends:add:')));
        if (preg_match('/^[A-Za-z0-9_-]{4,64}$/', $token)) {
            return ['token' => $token, 'handle' => null];
        }
    }

    // Full or relative URL with ?addFriend= or ?token=
    if (strpos($trimmed, '?') !== false || preg_match('#^https?://#i', $trimmed)) {
        $queryStr = parse_url($trimmed, PHP_URL_QUERY);
        if (is_string($queryStr) && $queryStr !== '') {
            parse_str($queryStr, $params);
            $val = $params['addFriend'] ?? $params['token'] ?? null;
            if (is_string($val)) {
                $val = trim($val);
                if (preg_match('/^[A-Za-z0-9_-]{4,64}$/', $val)) {
                    return ['token' => $val, 'handle' => null];
                }
            }
        }
    }

    // Raw QR token starting with ff_
    if (preg_match('/^ff_[A-Za-z0-9_-]{2,60}$/', $trimmed)) {
        return ['token' => $trimmed, 'handle' => null];
    }

    // Handle / screen name fallback
    $handle = ltrim($trimmed, '@');
    if (preg_match('/^[A-Za-z0-9._-]{2,24}$/', $handle)) {
        return ['token' => null, 'handle' => $handle];
    }

    return ['token' => null, 'handle' => null];
}

function calculateHandicap(float $average, int $basis = 220, float $factor = 0.9): int {
    return max(0, (int)floor(($basis - (int)floor($average)) * $factor));
}

function buildInviteUrl(string $qrToken): string {
    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    $scheme = $isHttps ? 'https' : 'http';
    $host = $_SERVER['HTTP_HOST'] ?? '127.0.0.1:8088';
    return $scheme . '://' . $host . '/profile?addFriend=' . rawurlencode($qrToken);
}

/**
 * Format a user DB row for public API responses (never includes password_hash).
 */
function formatUserPublic(array $row, bool $includeStatsDetails = false): array {
    $history = [];
    if (!empty($row['games_history'])) {
        $decoded = is_string($row['games_history'])
            ? json_decode($row['games_history'], true)
            : $row['games_history'];
        if (is_array($decoded)) {
            $history = array_values(array_map('intval', $decoded));
        }
    }

    $basis = isset($row['handicap_basis']) ? (int)$row['handicap_basis'] : 220;
    $factor = isset($row['handicap_factor']) ? (float)$row['handicap_factor'] : 0.9;
    $average = isset($row['average']) ? round((float)$row['average'], 1) : 0.0;
    $handicap = isset($row['hdcp']) ? (int)$row['hdcp'] : calculateHandicap($average, $basis, $factor);
    $totalGames = isset($row['total_games']) ? (int)$row['total_games'] : count($history);
    $highGame = isset($row['high_game']) ? (int)$row['high_game'] : 0;
    $highSeries = isset($row['high_series']) ? (int)$row['high_series'] : 0;
    $strikePct = isset($row['strike_pct']) ? (int)$row['strike_pct'] : 0;
    $sparePct = isset($row['spare_pct']) ? (int)$row['spare_pct'] : 0;
    $cleanFramePct = isset($row['clean_frame_pct']) ? (int)$row['clean_frame_pct'] : 0;

    $username = (string)$row['username'];
    $user = [
        'id' => (int)$row['id'],
        'displayName' => (string)$row['names'],
        'username' => $username,
        'screenName' => '@' . $username,
        'avatarUrl' => (string)($row['profile_pic'] ?? ''),
        'qrToken' => (string)($row['qr_token'] ?? ''),
        'totalGames' => $totalGames,
        'average' => $average,
        'handicap' => $handicap,
        'highGame' => $highGame,
        'highSeries' => $highSeries,
        'strikePct' => $strikePct,
        'sparePct' => $sparePct,
        'cleanFramePct' => $cleanFramePct
    ];

    if ($includeStatsDetails) {
        $recent = [];
        $count = count($history);
        $start = max(0, $count - 5);
        for ($i = $count - 1; $i >= $start; $i--) {
            $recent[] = [
                'gameNumber' => $i + 1,
                'score' => $history[$i]
            ];
        }
        $pct = (int)round($factor * 100);
        $user['stats'] = [
            'totalGames' => $totalGames,
            'average' => $average,
            'handicap' => $handicap,
            'highGame' => $highGame,
            'highSeries' => $highSeries,
            'strikePct' => $strikePct,
            'sparePct' => $sparePct,
            'cleanFramePct' => $cleanFramePct,
            'handicapBasis' => $basis,
            'handicapFactor' => $factor,
            'handicapRuleLabel' => $pct . '% of ' . $basis,
            'recentGames' => $recent
        ];
    }

    return $user;
}

function getRelationship(PDO $db, int $currentUserId, int $otherUserId): string {
    if ($currentUserId === $otherUserId) {
        return 'self';
    }
    $stmt = $db->prepare(
        'SELECT user_id_1, user_id_2, status FROM friends
         WHERE (user_id_1 = :a1 AND user_id_2 = :b1)
            OR (user_id_1 = :b2 AND user_id_2 = :a2)
         LIMIT 1'
    );
    $stmt->execute([
        ':a1' => $currentUserId,
        ':b1' => $otherUserId,
        ':b2' => $otherUserId,
        ':a2' => $currentUserId
    ]);
    $row = $stmt->fetch();
    if (!$row) {
        return 'none';
    }
    if ($row['status'] === 'accepted') {
        return 'accepted';
    }
    return ((int)$row['user_id_1'] === $currentUserId) ? 'pending_outgoing' : 'pending_incoming';
}

function areAcceptedFriends(PDO $db, int $userA, int $userB): bool {
    return getRelationship($db, $userA, $userB) === 'accepted';
}

function fetchUserRowById(PDO $db, int $userId): ?array {
    $stmt = $db->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => $userId]);
    $row = $stmt->fetch();
    return $row ?: null;
}

function getAcceptedFriendIds(PDO $db, int $userId): array {
    $stmt = $db->prepare(
        "SELECT CASE WHEN user_id_1 = :u1 THEN user_id_2 ELSE user_id_1 END AS friend_id
         FROM friends
         WHERE (user_id_1 = :u2 OR user_id_2 = :u3) AND status = 'accepted'"
    );
    $stmt->execute([':u1' => $userId, ':u2' => $userId, ':u3' => $userId]);
    return array_map('intval', $stmt->fetchAll(PDO::FETCH_COLUMN));
}

function isValidAvatarUrl(string $url): bool {
    if ($url === '') return true;
    if (strlen($url) > 256000) return false;
    return strpos($url, 'data:image/') === 0
        || strpos($url, '/assets/') === 0
        || strpos($url, 'https://') === 0;
}

function generateInviteCode(PDO $db): string {
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for ($attempt = 0; $attempt < 15; $attempt++) {
        $suffix = '';
        for ($i = 0; $i < 4; $i++) {
            $suffix .= $alphabet[random_int(0, strlen($alphabet) - 1)];
        }
        $code = 'FF-' . $suffix;
        $stmt = $db->prepare('SELECT 1 FROM teams WHERE invite_code = :code');
        $stmt->execute([':code' => $code]);
        if (!$stmt->fetchColumn()) {
            return $code;
        }
    }
    return 'FF-' . strtoupper(substr(bin2hex(random_bytes(3)), 0, 6));
}
