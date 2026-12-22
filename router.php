<?php
// router.php
// Local development router for History API, static assets, and API endpoints.
// Usage: PHP_CLI_SERVER_WORKERS=4 php -S 127.0.0.1:8088 router.php

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$normalizedPath = str_replace('\\', '/', $uriPath);

// Reject traversal attempts, dotfiles, /src/, and /data/
if (
    strpos($normalizedPath, '..') !== false ||
    preg_match('#/(?:\.|src/|data/)#', $normalizedPath) ||
    strpos($normalizedPath, '/src') === 0 ||
    strpos($normalizedPath, '/data') === 0
) {
    http_response_code(404);
    echo 'Not Found';
    exit;
}

$filePath = __DIR__ . $normalizedPath;

// Route /api/* explicitly (never fall back to index.php)
if (strpos($normalizedPath, '/api/') === 0) {
    if (is_file($filePath) && substr($filePath, -4) === '.php') {
        require $filePath;
        exit;
    }
    http_response_code(404);
    header('Content-Type: application/json; charset=UTF-8');
    echo json_encode(['ok' => false, 'error' => 'API endpoint not found.']);
    exit;
}

// Serve static files directly if they exist
if ($normalizedPath !== '/' && is_file($filePath)) {
    return false;
}

// Fallback all other requests to index.php for the SPA History API router
require_once __DIR__ . '/index.php';
