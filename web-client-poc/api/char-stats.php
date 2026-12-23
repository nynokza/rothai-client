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
 * Local POC only: the PHP built-in server listens on 127.0.0.1. Connection settings can be
 * overridden with the RAG_DB_HOST / RAG_DB_PORT / RAG_DB_NAME / RAG_DB_USER / RAG_DB_PASS
 * environment variables.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function fail($code, $message) {
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $message]);
    exit;
}

$aid = isset($_GET['aid']) ? trim((string)$_GET['aid']) : '';
if ($aid === '' || !ctype_digit($aid)) {
    fail(400, 'missing or invalid aid');
}

$host = getenv('RAG_DB_HOST') ?: '127.0.0.1';
$port = getenv('RAG_DB_PORT') ?: '3310';
$name = getenv('RAG_DB_NAME') ?: 'ragnarok';
$user = getenv('RAG_DB_USER') ?: 'root';
$pass = getenv('RAG_DB_PASS');
if ($pass === false) $pass = '';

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
