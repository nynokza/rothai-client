<?php
/**
 * RO-THAI Web Client — character base stats lookup for the character-select screen.
 *
 * The rAthena char-server's character list packets (HC_ACCEPT_ENTER / HC_ACCEPT_ENTER2)
 * do not carry STR/AGI/VIT/INT/DEX/LUK, so the browser asks this small local endpoint,
 * which reads them read-only from the same MariaDB that rAthena uses.
 *
 *   GET /api/char-stats.php?aid=<account_id>
 *   -> { "ok": true, "stats": { "<char_id>": { "str": 1, "agi": 1, ... }, ... } }
 *
 * The endpoint runs on the public PHP server, so it uses the least-privilege
 * read-only `ro_web` MariaDB account from C:\RO\secrets\ro-web-db.php (override
 * with RO_WEB_DB_CONFIG or RO_DB_* / RAG_DB_* environment variables).
 */
require_once __DIR__ . '/db-config.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function fail($code, $message) {
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $message]);
    exit;
}

$aid = isset($_GET['aid']) ? trim((string)$_GET['aid']) : '';
if ($aid === '' || !ctype_digit($aid)) {
    fail(400, 'missing or invalid aid');
}

$db = ro_web_db_config();
$host = $db['host'];
$port = $db['port'];
$name = $db['name'];
$user = $db['user'];
$pass = $db['pass'];

try {
    $pdo = new PDO(
        'mysql:host=' . $host . ';port=' . $port . ';dbname=' . $name . ';charset=utf8mb4',
        $user,
        $pass,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_TIMEOUT => 2,
        ]
    );
} catch (Exception $e) {
    error_log('char-stats.php: database connection failed: ' . $e->getMessage());
    fail(503, 'database unavailable');
}

try {
    $stmt = $pdo->prepare(
        'SELECT char_id, str, agi, vit, `int` AS `int`, dex, luk FROM `char` WHERE account_id = ?'
    );
    $stmt->execute([(int)$aid]);
    $stats = [];
    foreach ($stmt->fetchAll() as $row) {
        $stats[(string)$row['char_id']] = [
            'str' => (int)$row['str'],
            'agi' => (int)$row['agi'],
            'vit' => (int)$row['vit'],
            'int' => (int)$row['int'],
            'dex' => (int)$row['dex'],
            'luk' => (int)$row['luk'],
        ];
    }
    echo json_encode(['ok' => true, 'stats' => $stats]);
} catch (Exception $e) {
    fail(500, 'query failed');
}
