<?php
// api/stream.php
// Server-Sent Events (SSE) Hub for real-time game updates.

require_once __DIR__ . '/../src/Database.php';

// Turn off output buffering
while (ob_get_level() > 0) {
    ob_end_clean();
}

// Set headers for SSE
header('Content-Type: text/event-stream');
header('Cache-Control: no-cache');
header('Connection: keep-alive');
header('Access-Control-Allow-Origin: *');

$since = isset($_GET['since']) ? (int)$_GET['since'] : 0;

try {
    $db = Database::getInstance()->getConnection();
} catch (Exception $e) {
    echo "event: error\n";
    echo "data: " . json_encode(['message' => 'Database connection failed.']) . "\n\n";
    flush();
    exit;
}

function send_event($data, $event_type = 'message') {
    echo "event: $event_type\n";
    echo "data: " . json_encode($data) . "\n\n";
    if (ob_get_level() > 0) {
        ob_flush();
    }
    flush();
}

function poll_games(PDO $db, int &$since): void {
    try {
        $stmt = $db->prepare('SELECT id, user_id, frame_data, total_score, status, last_updated
                              FROM games
                              WHERE last_updated > :since
                              ORDER BY last_updated ASC');
        $stmt->bindValue(':since', $since, PDO::PARAM_INT);
        $stmt->execute();
        $games_updated = $stmt->fetchAll();

        if (count($games_updated) > 0) {
            foreach ($games_updated as $game) {
                if ((int)$game['last_updated'] > $since) {
                    $since = (int)$game['last_updated'];
                }
            }
            send_event([
                'type' => 'games_update',
                'payload' => $games_updated,
                'last_updated' => $since
            ], 'games_update');
        }
    } catch (Exception $e) {
        // Ignore transient query issues
    }
}

// On PHP built-in cli-server, respond in a single non-blocking poll so worker slots never deadlock
if (PHP_SAPI === 'cli-server') {
    echo "retry: 5000\n\n";
    poll_games($db, $since);
    flush();
    exit;
}

set_time_limit(0);
$start_time = time();
$max_execution_time = 300; // 5 minutes max connection lifetime

while (true) {
    if (connection_aborted() || (time() - $start_time) > $max_execution_time) {
        break;
    }

    poll_games($db, $since);
    sleep(1);
}
