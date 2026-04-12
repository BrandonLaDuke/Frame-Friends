<?php
// api/stream.php
// Server-Sent Events (SSE) Hub for real-time game updates.

require_once __DIR__ . '/../src/Database.php';

// Turn off output buffering
if (ob_get_level() > 0) {
    ob_end_clean();
}

// Set headers for SSE
header('Content-Type: text/event-stream');
header('Cache-Control: no-cache');
header('Connection: keep-alive');

// Only allow CORS for specific origins in production, allow all for local dev
header('Access-Control-Allow-Origin: *');

// We need a specific timestamp/microtime to start querying from
// Default to 0 if not provided
$since = isset($_GET['since']) ? (int)$_GET['since'] : 0;

try {
    $db = Database::getInstance()->getConnection();
} catch (Exception $e) {
    // Send an error event to the client if DB connection fails
    echo "event: error\n";
    echo "data: " . json_encode(['message' => 'Database connection failed.']) . "\n\n";
    flush();
    exit;
}

// Helper to send data
function send_event($data, $event_type = 'message') {
    echo "event: $event_type\n";
    echo "data: " . json_encode($data) . "\n\n";
    ob_flush();
    flush();
}

// Ensure the script doesn't timeout
set_time_limit(0);

// Set max execution time to prevent phantom connections
$start_time = time();
$max_execution_time = 300; // 5 minutes max connection lifetime

while (true) {
    if (connection_aborted() || (time() - $start_time) > $max_execution_time) {
        break;
    }

    try {
        // Query games changed since last timestamp
        // Depending on requirements we might also filter by an active user or team,
        // but for now we stream basic game updates as requested.
        $stmt = $db->prepare('SELECT id, user_id, frame_data, total_score, status, last_updated 
                              FROM games 
                              WHERE last_updated > :since 
                              ORDER BY last_updated ASC');
        $stmt->bindParam(':since', $since, PDO::PARAM_INT);
        $stmt->execute();
        $games_updated = $stmt->fetchAll();

        if (count($games_updated) > 0) {
            foreach ($games_updated as $game) {
                // Update 'since' pointer to the most recently updated record
                if ((int)$game['last_updated'] > $since) {
                    $since = (int)$game['last_updated'];
                }
            }
            send_event([
                'type' => 'games_update',
                'payload' => $games_updated,
                'last_updated' => $since
            ]);
        }
        
    } catch (Exception $e) {
        // We might want to send an error or log it quietly
    }

    // Sleep for 1 second to avoid CPU hogging
    sleep(1);
}
