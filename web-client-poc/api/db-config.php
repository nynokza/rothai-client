<?php
declare(strict_types=1);

/**
 * Shared DB settings for the public web endpoints (register.php, api/char-stats.php).
 *
 * Resolution order (first non-empty value wins):
 *   1. Environment: RO_DB_* then legacy RAG_DB_*
 *   2. C:\RO\secrets\ro-web-db.php (outside the web root, not tracked by git)
 *   3. Local defaults (127.0.0.1:3306 / ragnarok / root / empty password)
 *
 * Production uses the least-privilege MariaDB account `ro_web` kept in the
 * secrets file - never the rAthena root account.
 */
function ro_web_db_config(): array
{
    static $cfg = null;
    if ($cfg !== null) {
        return $cfg;
    }

    $file = getenv('RO_WEB_DB_CONFIG');
    if ($file === false || $file === '') {
        $file = dirname(__DIR__, 2) . DIRECTORY_SEPARATOR . 'secrets' . DIRECTORY_SEPARATOR . 'ro-web-db.php';
    }
    $fileCfg = [];
    if (is_file($file)) {
        $loaded = @include $file;
        if (is_array($loaded)) {
            $fileCfg = $loaded;
        }
    }

    $pick = static function (string $key, $fallback) use ($fileCfg) {
        foreach (['RO_DB_' . $key, 'RAG_DB_' . $key] as $envName) {
            $v = getenv($envName);
            if ($v !== false && $v !== '') {
                return $v;
            }
        }
        $lower = strtolower($key);
        if (array_key_exists($lower, $fileCfg) && $fileCfg[$lower] !== null && $fileCfg[$lower] !== '') {
            return $fileCfg[$lower];
        }
        return $fallback;
    };

    $cfg = [
        'host' => (string)$pick('HOST', '127.0.0.1'),
        'port' => (int)$pick('PORT', 3306),
        'name' => (string)$pick('NAME', 'ragnarok'),
        'user' => (string)$pick('USER', 'root'),
        'pass' => (string)$pick('PASS', ''),
    ];
    return $cfg;
}
