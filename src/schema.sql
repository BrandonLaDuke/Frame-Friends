-- Frame Friends Database Schema
-- Optimized for high-performance SSE, WebAuthn readiness, QR invites, and team rosters.

CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    names VARCHAR(100) NOT NULL,
    username VARCHAR(50) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    profile_pic TEXT DEFAULT NULL,
    qr_token VARCHAR(64) UNIQUE NOT NULL,
    total_games INT UNSIGNED DEFAULT 0,
    average DECIMAL(5,2) DEFAULT 0.00,
    hdcp INT UNSIGNED DEFAULT 0,
    high_game INT UNSIGNED DEFAULT 0,
    high_series INT UNSIGNED DEFAULT 0,
    strike_pct TINYINT UNSIGNED DEFAULT 0,
    spare_pct TINYINT UNSIGNED DEFAULT 0,
    clean_frame_pct TINYINT UNSIGNED DEFAULT 0,
    handicap_basis INT UNSIGNED DEFAULT 220,
    handicap_factor DECIMAL(4,2) DEFAULT 0.90,
    games_history JSON DEFAULT NULL,
    webauthn_id VARCHAR(255) DEFAULT NULL,
    webauthn_credential TEXT DEFAULT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS games (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    frame_data JSON NOT NULL,
    total_score INT UNSIGNED DEFAULT 0,
    status ENUM('active', 'finished') DEFAULT 'active',
    last_updated BIGINT UNSIGNED NOT NULL, -- Unix timestamp in milliseconds for SSE logic
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_last_updated (last_updated),
    INDEX idx_user_updated (user_id, last_updated)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS friends (
    user_id_1 INT UNSIGNED NOT NULL,
    user_id_2 INT UNSIGNED NOT NULL,
    status ENUM('pending', 'accepted') DEFAULT 'pending',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id_1, user_id_2),
    INDEX idx_friends_user2 (user_id_2),
    FOREIGN KEY (user_id_1) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id_2) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS teams (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    tagline VARCHAR(160) DEFAULT '',
    invite_code VARCHAR(32) UNIQUE NOT NULL,
    creator_id INT UNSIGNED NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS team_members (
    team_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    role ENUM('captain', 'member') DEFAULT 'member',
    status ENUM('invited', 'joined') DEFAULT 'joined',
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (team_id, user_id),
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
