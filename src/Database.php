<?php
// src/Database.php

class Database {
    private static ?Database $instance = null;
    private PDO $pdo;
    private string $driver = 'sqlite';

    private function __construct() {
        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ];

        $explicitDriver = strtolower(trim((string)(getenv('DB_DRIVER') ?: '')));
        $sqliteOverride = getenv('DB_SQLITE_PATH');
        $mysqlHost = getenv('DB_HOST');

        if ($explicitDriver === 'mysql') {
            $this->pdo = $this->connectMysql($options);
            $this->driver = 'mysql';
            return;
        }

        if ($explicitDriver === '' && !$sqliteOverride && $mysqlHost) {
            try {
                $this->pdo = $this->connectMysql($options);
                $this->driver = 'mysql';
                return;
            } catch (\PDOException $e) {
                // Fall back to SQLite when MySQL isn't reachable locally
            }
        }

        $sqlitePath = $sqliteOverride ?: (__DIR__ . '/../data/frame_friends.sqlite');
        $dir = dirname($sqlitePath);
        if (!is_dir($dir)) {
            mkdir($dir, 0775, true);
        }

        $this->pdo = new PDO('sqlite:' . $sqlitePath, null, null, $options);
        $this->driver = 'sqlite';
        $this->pdo->exec('PRAGMA busy_timeout = 5000;');
        $this->pdo->exec('PRAGMA foreign_keys = ON;');
        $this->ensureSqliteSchemaAndSeed($sqlitePath);
    }

    private function connectMysql(array $options): PDO {
        $host = getenv('DB_HOST') ?: '127.0.0.1';
        $db   = getenv('DB_NAME') ?: 'frame_friends';
        $user = getenv('DB_USER') ?: 'root';
        $pass = getenv('DB_PASS') !== false ? (string)getenv('DB_PASS') : '';
        $charset = 'utf8mb4';
        $dsn = "mysql:host=$host;dbname=$db;charset=$charset";
        return new PDO($dsn, $user, $pass, $options);
    }

    public static function getInstance(): Database {
        if (self::$instance === null) {
            self::$instance = new Database();
        }
        return self::$instance;
    }

    public static function resetInstance(): void {
        self::$instance = null;
    }

    public function getConnection(): PDO {
        return $this->pdo;
    }

    public function getDriver(): string {
        return $this->driver;
    }

    private static function buildAvatarUri(string $bg1, string $bg2, string $ring, string $innerSvg): string {
        $svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96">'
            . '<defs><linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">'
            . '<stop offset="0%" stop-color="' . $bg1 . '"/><stop offset="100%" stop-color="' . $bg2 . '"/>'
            . '</linearGradient></defs>'
            . '<circle cx="48" cy="48" r="48" fill="url(#g)"/>'
            . '<circle cx="48" cy="48" r="42" fill="none" stroke="' . $ring . '" stroke-opacity="0.4" stroke-width="2.5"/>'
            . $innerSvg
            . '</svg>';
        return 'data:image/svg+xml;utf8,' . rawurlencode($svg);
    }

    private function ensureSqliteSchemaAndSeed(string $sqlitePath): void {
        $lockFp = @fopen($sqlitePath . '.lock', 'c');
        if ($lockFp) {
            flock($lockFp, LOCK_EX);
        }
        try {
            $this->pdo->exec('PRAGMA journal_mode = WAL;');
            $this->pdo->exec("
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    names TEXT NOT NULL,
                    username TEXT UNIQUE NOT NULL,
                    password_hash TEXT NOT NULL,
                    profile_pic TEXT DEFAULT NULL,
                    qr_token TEXT UNIQUE NOT NULL,
                    total_games INTEGER DEFAULT 0,
                    average REAL DEFAULT 0.0,
                    hdcp INTEGER DEFAULT 0,
                    high_game INTEGER DEFAULT 0,
                    high_series INTEGER DEFAULT 0,
                    strike_pct INTEGER DEFAULT 0,
                    spare_pct INTEGER DEFAULT 0,
                    clean_frame_pct INTEGER DEFAULT 0,
                    handicap_basis INTEGER DEFAULT 220,
                    handicap_factor REAL DEFAULT 0.90,
                    games_history TEXT DEFAULT NULL,
                    webauthn_id TEXT DEFAULT NULL,
                    webauthn_credential TEXT DEFAULT NULL,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                );

                CREATE TABLE IF NOT EXISTS games (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    user_id INTEGER NOT NULL,
                    frame_data TEXT NOT NULL,
                    total_score INTEGER DEFAULT 0,
                    status TEXT DEFAULT 'active' CHECK (status IN ('active', 'finished')),
                    last_updated INTEGER NOT NULL,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_games_user_id ON games(user_id);
                CREATE INDEX IF NOT EXISTS idx_games_last_updated ON games(last_updated);
                CREATE INDEX IF NOT EXISTS idx_games_user_updated ON games(user_id, last_updated);

                CREATE TABLE IF NOT EXISTS friends (
                    user_id_1 INTEGER NOT NULL,
                    user_id_2 INTEGER NOT NULL,
                    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (user_id_1, user_id_2),
                    FOREIGN KEY (user_id_1) REFERENCES users(id) ON DELETE CASCADE,
                    FOREIGN KEY (user_id_2) REFERENCES users(id) ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_friends_user2 ON friends(user_id_2);

                CREATE TABLE IF NOT EXISTS teams (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    tagline TEXT DEFAULT '',
                    invite_code TEXT UNIQUE NOT NULL,
                    creator_id INTEGER NOT NULL,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS team_members (
                    team_id INTEGER NOT NULL,
                    user_id INTEGER NOT NULL,
                    role TEXT DEFAULT 'member' CHECK (role IN ('captain', 'member')),
                    status TEXT DEFAULT 'joined' CHECK (status IN ('invited', 'joined')),
                    joined_at TEXT DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (team_id, user_id),
                    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );
            ");

            $count = (int)$this->pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
            if ($count === 0) {
                $this->seedDemoData();
            }
        } finally {
            if ($lockFp) {
                flock($lockFp, LOCK_UN);
                fclose($lockFp);
            }
        }
    }

    private function seedDemoData(): void {
        $presets = [
            'neon-strike' => self::buildAvatarUri(
                '#312e81', '#0f172a', '#818cf8',
                '<circle cx="44" cy="54" r="21" fill="#1e1b4b" stroke="#38bdf8" stroke-width="3"/>'
                . '<circle cx="38" cy="46" r="2.7" fill="#f8fafc"/>'
                . '<circle cx="46" cy="42" r="2.7" fill="#f8fafc"/>'
                . '<circle cx="47" cy="51" r="2.7" fill="#f8fafc"/>'
                . '<path d="M62 22 L53 38 L61 38 L52 54" fill="none" stroke="#2dd4bf" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>'
            ),
            'cosmic-pins' => self::buildAvatarUri(
                '#1e1b4b', '#134e4a', '#38bdf8',
                '<g fill="#f8fafc"><ellipse cx="36" cy="54" rx="7" ry="15"/><circle cx="36" cy="34" r="5.5"/>'
                . '<ellipse cx="60" cy="54" rx="7" ry="15"/><circle cx="60" cy="34" r="5.5"/>'
                . '<ellipse cx="48" cy="57" rx="8" ry="16"/><circle cx="48" cy="35" r="6"/></g>'
                . '<rect x="42" y="42" width="12" height="3.2" rx="1.6" fill="#fb7185"/>'
                . '<rect x="42" y="47" width="12" height="2.4" rx="1.2" fill="#2dd4bf"/>'
            ),
            'teal-split' => self::buildAvatarUri(
                '#0f172a', '#0f766e', '#2dd4bf',
                '<ellipse cx="31" cy="56" rx="7" ry="14" fill="#f8fafc" transform="rotate(-12 31 56)"/>'
                . '<circle cx="28" cy="38" r="5.2" fill="#f8fafc"/>'
                . '<ellipse cx="65" cy="56" rx="7" ry="14" fill="#f8fafc" transform="rotate(12 65 56)"/>'
                . '<circle cx="68" cy="38" r="5.2" fill="#f8fafc"/>'
                . '<circle cx="48" cy="64" r="8" fill="#5eead4" stroke="#0f172a" stroke-width="2"/>'
                . '<path d="M44 33 L52 33 M48 29 L48 37" stroke="#f8fafc" stroke-width="2.5" stroke-linecap="round"/>'
            ),
            'sunset-alley' => self::buildAvatarUri(
                '#4c1d95', '#9a3412', '#fbbf24',
                '<path d="M24 74 L41 36 L55 36 L72 74 Z" fill="#1e1b4b" fill-opacity="0.72"/>'
                . '<path d="M48 36 L48 74" stroke="#fb923c" stroke-width="2" stroke-dasharray="4 4"/>'
                . '<polygon points="48,40 44,50 52,50" fill="#fbbf24"/>'
                . '<circle cx="48" cy="27" r="7" fill="#fbbf24"/>'
                . '<circle cx="48" cy="61" r="9" fill="#f43f5e"/>'
            ),
            'gold-trophy' => self::buildAvatarUri(
                '#1e293b', '#422006', '#f59e0b',
                '<path d="M32 30 H64 V44 C64 55 56 61 48 61 C40 61 32 55 32 44 Z" fill="#fbbf24"/>'
                . '<path d="M32 34 H24 C24 44 27 49 33 49" fill="none" stroke="#fbbf24" stroke-width="3.5" stroke-linecap="round"/>'
                . '<path d="M64 34 H72 C72 44 69 49 63 49" fill="none" stroke="#fbbf24" stroke-width="3.5" stroke-linecap="round"/>'
                . '<rect x="44" y="60" width="8" height="9" fill="#f59e0b"/>'
                . '<rect x="35" y="68" width="26" height="6" rx="3" fill="#fde68a"/>'
            ),
            'cyber-bowler' => self::buildAvatarUri(
                '#0c4a6e', '#3b0764', '#38bdf8',
                '<polygon points="48,20 71,34 71,62 48,76 25,62 25,34" fill="#1e1e24" stroke="#a78bfa" stroke-width="3"/>'
                . '<text x="48" y="57" text-anchor="middle" fill="#38bdf8" font-family="Outfit, sans-serif" font-size="30" font-weight="800">X</text>'
            ),
        ];

        $demoUsers = [
            [
                'names' => 'Alex Rivera', 'username' => 'LaneShark', 'pic' => $presets['neon-strike'],
                'qr' => 'ff_laneshark_01', 'games' => 24, 'avg' => 192.0, 'hdcp' => 25,
                'high_game' => 246, 'high_series' => 623, 'strike' => 43, 'spare' => 68, 'clean' => 79,
                'history' => [172, 189, 204, 165, 198, 212, 179, 186, 224, 191, 174, 246, 182, 195, 168, 201, 188, 177, 193, 205, 184, 196, 178, 202]
            ],
            [
                'names' => 'Maya Chen', 'username' => 'PinCrusher', 'pic' => $presets['cosmic-pins'],
                'qr' => 'ff_pincrusher_02', 'games' => 30, 'avg' => 198.0, 'hdcp' => 19,
                'high_game' => 258, 'high_series' => 664, 'strike' => 49, 'spare' => 71, 'clean' => 84,
                'history' => [190, 205, 214, 188, 197, 258]
            ],
            [
                'names' => 'Devon Ortiz', 'username' => 'TurkeyTime', 'pic' => $presets['sunset-alley'],
                'qr' => 'ff_turkeytime_03', 'games' => 18, 'avg' => 182.0, 'hdcp' => 34,
                'high_game' => 232, 'high_series' => 598, 'strike' => 38, 'spare' => 64, 'clean' => 73,
                'history' => [171, 184, 196, 178, 190, 232]
            ],
            [
                'names' => 'Casey Morgan', 'username' => 'PocketHit', 'pic' => $presets['gold-trophy'],
                'qr' => 'ff_pockethit_04', 'games' => 36, 'avg' => 206.0, 'hdcp' => 12,
                'high_game' => 279, 'high_series' => 702, 'strike' => 56, 'spare' => 76, 'clean' => 88,
                'history' => [201, 215, 224, 198, 279, 208]
            ],
            [
                'names' => 'Taylor Reed', 'username' => 'SplitHappens', 'pic' => $presets['cyber-bowler'],
                'qr' => 'ff_splithappens_05', 'games' => 15, 'avg' => 169.0, 'hdcp' => 45,
                'high_game' => 214, 'high_series' => 542, 'strike' => 31, 'spare' => 58, 'clean' => 66,
                'history' => [158, 166, 172, 180, 164, 214]
            ],
            [
                'names' => 'Sam Patel', 'username' => 'GutterGuard', 'pic' => $presets['teal-split'],
                'qr' => 'ff_gutterguard_06', 'games' => 21, 'avg' => 176.0, 'hdcp' => 39,
                'high_game' => 221, 'high_series' => 579, 'strike' => 34, 'spare' => 63, 'clean' => 71,
                'history' => [165, 172, 180, 189, 177, 221]
            ],
            [
                'names' => 'Jordan Kim', 'username' => 'CleanFrame', 'pic' => $presets['gold-trophy'],
                'qr' => 'ff_cleanframe_07', 'games' => 27, 'avg' => 201.0, 'hdcp' => 17,
                'high_game' => 266, 'high_series' => 678, 'strike' => 52, 'spare' => 74, 'clean' => 86,
                'history' => [198, 204, 212, 196, 209, 266]
            ],
            [
                'names' => 'Riley Brooks', 'username' => 'TenPinTamer', 'pic' => $presets['cyber-bowler'],
                'qr' => 'ff_tenpintamer_08', 'games' => 22, 'avg' => 184.0, 'hdcp' => 32,
                'high_game' => 238, 'high_series' => 605, 'strike' => 40, 'spare' => 66, 'clean' => 75,
                'history' => [176, 182, 191, 184, 195, 238]
            ],
            [
                'names' => 'Nora Diaz', 'username' => 'CosmicRoll', 'pic' => $presets['neon-strike'],
                'qr' => 'ff_cosmicroll_09', 'games' => 16, 'avg' => 189.0, 'hdcp' => 27,
                'high_game' => 241, 'high_series' => 612, 'strike' => 42, 'spare' => 69, 'clean' => 78,
                'history' => [180, 194, 188, 196, 202, 241]
            ],
            [
                'names' => 'Eli Park', 'username' => 'SpareMe', 'pic' => $presets['teal-split'],
                'qr' => 'ff_spareme_10', 'games' => 19, 'avg' => 174.0, 'hdcp' => 41,
                'high_game' => 218, 'high_series' => 558, 'strike' => 33, 'spare' => 67, 'clean' => 74,
                'history' => [162, 178, 170, 181, 175, 218]
            ],
            [
                'names' => 'Avery Walsh', 'username' => 'BrooklynHit', 'pic' => $presets['sunset-alley'],
                'qr' => 'ff_brooklynhit_11', 'games' => 25, 'avg' => 195.0, 'hdcp' => 22,
                'high_game' => 249, 'high_series' => 636, 'strike' => 46, 'spare' => 70, 'clean' => 81,
                'history' => [188, 192, 204, 191, 199, 249]
            ],
            [
                'names' => 'Quinn Foster', 'username' => 'AlleyCat', 'pic' => $presets['cosmic-pins'],
                'qr' => 'ff_alleycat_12', 'games' => 14, 'avg' => 163.0, 'hdcp' => 51,
                'high_game' => 204, 'high_series' => 521, 'strike' => 28, 'spare' => 55, 'clean' => 62,
                'history' => [152, 160, 168, 159, 171, 204]
            ],
        ];

        $this->pdo->beginTransaction();
        try {
            $pwHash = password_hash('frame-friends-demo-only', PASSWORD_DEFAULT);
            $stmtUser = $this->pdo->prepare("
                INSERT INTO users (
                    names, username, password_hash, profile_pic, qr_token,
                    total_games, average, hdcp, high_game, high_series,
                    strike_pct, spare_pct, clean_frame_pct,
                    handicap_basis, handicap_factor, games_history
                ) VALUES (
                    :names, :username, :password_hash, :profile_pic, :qr_token,
                    :total_games, :average, :hdcp, :high_game, :high_series,
                    :strike_pct, :spare_pct, :clean_frame_pct,
                    220, 0.90, :games_history
                )
            ");

            foreach ($demoUsers as $u) {
                $stmtUser->execute([
                    ':names' => $u['names'],
                    ':username' => $u['username'],
                    ':password_hash' => $pwHash,
                    ':profile_pic' => $u['pic'],
                    ':qr_token' => $u['qr'],
                    ':total_games' => $u['games'],
                    ':average' => $u['avg'],
                    ':hdcp' => $u['hdcp'],
                    ':high_game' => $u['high_game'],
                    ':high_series' => $u['high_series'],
                    ':strike_pct' => $u['strike'],
                    ':spare_pct' => $u['spare'],
                    ':clean_frame_pct' => $u['clean'],
                    ':games_history' => json_encode($u['history'])
                ]);
            }

            // Accepted friends of User 1: Users 2, 3, 4
            // Incoming friend request to User 1: User 5 -> User 1
            $stmtFriend = $this->pdo->prepare(
                'INSERT INTO friends (user_id_1, user_id_2, status) VALUES (:u1, :u2, :status)'
            );
            $stmtFriend->execute([':u1' => 1, ':u2' => 2, ':status' => 'accepted']);
            $stmtFriend->execute([':u1' => 1, ':u2' => 3, ':status' => 'accepted']);
            $stmtFriend->execute([':u1' => 1, ':u2' => 4, ':status' => 'accepted']);
            $stmtFriend->execute([':u1' => 5, ':u2' => 1, ':status' => 'pending']);

            // Seed 2 teams
            $stmtTeam = $this->pdo->prepare(
                'INSERT INTO teams (name, tagline, invite_code, creator_id) VALUES (:name, :tagline, :code, :creator)'
            );
            $stmtTeam->execute([
                ':name' => 'Pin Breakers',
                ':tagline' => 'Thursday Night Mixed',
                ':code' => 'PB-2026',
                ':creator' => 1
            ]);
            $team1Id = (int)$this->pdo->lastInsertId();

            $stmtTeam->execute([
                ':name' => 'Alley Cats',
                ':tagline' => 'Sunday Strikes Squad',
                ':code' => 'AC-7740',
                ':creator' => 4
            ]);
            $team2Id = (int)$this->pdo->lastInsertId();

            $stmtMember = $this->pdo->prepare(
                'INSERT INTO team_members (team_id, user_id, role, status) VALUES (:tid, :uid, :role, :status)'
            );
            $stmtMember->execute([':tid' => $team1Id, ':uid' => 1, ':role' => 'captain', ':status' => 'joined']);
            $stmtMember->execute([':tid' => $team1Id, ':uid' => 2, ':role' => 'member', ':status' => 'joined']);

            $stmtMember->execute([':tid' => $team2Id, ':uid' => 4, ':role' => 'captain', ':status' => 'joined']);
            $stmtMember->execute([':tid' => $team2Id, ':uid' => 3, ':role' => 'member', ':status' => 'joined']);

            $this->pdo->commit();
        } catch (\Throwable $e) {
            $this->pdo->rollBack();
            throw $e;
        }
    }
}
