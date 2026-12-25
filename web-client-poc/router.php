<?php
declare(strict_types=1);

/**
 * Front router for PHP's built-in web server (started by game-ctl.ps1):
 *   php -S 0.0.0.0:8095 -t C:\RO\web-client-poc router.php
 *
 * Responsibilities:
 *   - serve index.html with automatic ?v=<mtime> cache-busters on local js/css
 *   - send no-store + basic security headers for HTML
 *   - block docs/, tools/, reference/, router.php, api/db-config.php and backup/temp files
 *   - hand PHP endpoints and allowed static assets to the built-in server
 */

$uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
if (!is_string($uri) || $uri === '') {
    $uri = '/';
}
$uri = rawurldecode($uri);
$path = $uri === '/' ? '/index.html' : $uri;

$webRoot = realpath(__DIR__);
if ($webRoot === false) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo 'Web root unavailable';
    return true;
}

function router_not_found(): bool
{
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo 'Not found';
    return true;
}

// Never expose non-public folders, tooling, or the router/config helpers themselves.
$blockedExact = ['/router.php', '/api/db-config.php', '/README.md'];
if (in_array(strtolower($path), $blockedExact, true)) {
    return router_not_found();
}
foreach (['/docs/', '/tools/', '/reference/'] as $prefix) {
    if (stripos($path, $prefix) === 0) {
        return router_not_found();
    }
}

$base = basename($path);
if ($base === '' || $base[0] === '.' || preg_match('/\.(?:bak.*|log|tmp|swp|swo|old|orig|sql|zip|bat|vbs|ps1|sh|ini|env|md|pem|key|ts|map)$/i', $base)) {
    return router_not_found();
}
// Only static JSON allowed is under /assets/ (map index / manifests).
if (preg_match('/\.json$/i', $base) && stripos($path, '/assets/') !== 0) {
    return router_not_found();
}

// HTML: inject cache-busters on local js/css references so new builds are picked up after refresh.
if ($path === '/index.html' || $path === '/') {
    $index = $webRoot . DIRECTORY_SEPARATOR . 'index.html';
    if (!is_file($index)) {
        return router_not_found();
    }
    $html = (string)file_get_contents($index);
    $html = preg_replace_callback(
        '~\b(src|href)=(["\'])(js/[A-Za-z0-9_.\-/]+\.(?:js|css))(?:\?[^"\']*)?\2~i',
        static function (array $m) use ($webRoot): string {
            $rel = $m[3];
            $file = $webRoot . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, $rel);
            $ver = is_file($file) ? (string)filemtime($file) : '0';
            return $m[1] . '=' . $m[2] . $rel . '?v=' . $ver . $m[2];
        },
        $html
    );

    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store, must-revalidate');
    header('Pragma: no-cache');
    header('X-Content-Type-Options: nosniff');
    header('X-Frame-Options: SAMEORIGIN');
    header('Referrer-Policy: same-origin');
    echo $html;
    return true;
}

// Let the built-in server execute allowed PHP endpoints.
if (preg_match('/\.php$/i', $path)) {
    if ($path === '/register.php' || $path === '/api/char-stats.php') {
        return false;
    }
    return router_not_found();
}

// Only allow existing files that really live inside the web root.
$file = $webRoot . DIRECTORY_SEPARATOR . str_replace('/', DIRECTORY_SEPARATOR, ltrim($path, '/'));
$real = realpath($file);
if ($real === false || !is_file($real) || stripos($real, $webRoot . DIRECTORY_SEPARATOR) !== 0) {
    return router_not_found();
}
return false;
