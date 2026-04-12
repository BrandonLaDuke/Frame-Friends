<?php
// router.php
// Local development router for History API support.
// Usage: php -S localhost:8000 router.php

$filePath = __DIR__ . $_SERVER['REQUEST_URI'];

// Allow serving static files directly if they exist
if (file_exists($filePath) && !is_dir($filePath)) {
    return false;
}

// Ensure the API is accessible without fallback to index.php
if (strpos($_SERVER['REQUEST_URI'], '/api/') === 0) {
    if (file_exists($filePath)) {
        require $filePath;
        exit;
    }
}

// Fallback all other requests to index.php for the SPA History API router
require_once __DIR__ . '/index.php';
