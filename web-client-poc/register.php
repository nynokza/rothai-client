<?php
declare(strict_types=1);

require_once __DIR__ . '/api/db-config.php';

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: SAMEORIGIN');
header('Referrer-Policy: same-origin');
header('Cache-Control: no-store, must-revalidate');

$DB = ro_web_db_config();

$errors = [];
$success = false;
$form = ['userid' => '', 'email' => '', 'sex' => 'M'];

// ---------------------------------------------------------------- session + CSRF
$isHttps = (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off')
    || (isset($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string)$_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https');
if (session_status() !== PHP_SESSION_ACTIVE) {
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'secure' => $isHttps,
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
    session_name('rosess');
    session_start();
}

function h(string $s): string {
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function loginUsesMd5(): bool {
    $conf = __DIR__ . '/../rathena-master/conf/login_athena.conf';
    if (!is_readable($conf)) return false;
    foreach (file($conf) as $line) {
        $line = trim($line);
        if (preg_match('/^use_MD5_passwords\s*:\s*(\S+)/i', $line, $m)) {
            return strtolower($m[1]) === 'yes';
        }
    }
    return false;
}

function registerClientIp(): string {
    $remote = (string)($_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    // Trust X-Forwarded-For only from the local reverse proxy (Caddy).
    if ($remote === '127.0.0.1' || $remote === '::1') {
        $xff = (string)($_SERVER['HTTP_X_FORWARDED_FOR'] ?? '');
        if ($xff !== '') {
            $first = trim(explode(',', $xff)[0]);
            if ($first !== '' && filter_var($first, FILTER_VALIDATE_IP)) return $first;
        }
    }
    return $remote;
}

/**
 * Sliding-window rate limit per client IP: 5 attempts / 10 min and 20 / hour.
 * State lives outside the web root in C:\RO\logs\register-ratelimit.
 *
 * @return array{limited: bool, retry: int}
 */
function registerRateLimit(string $ip): array {
    $dir = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'logs' . DIRECTORY_SEPARATOR . 'register-ratelimit';
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        error_log('register.php: rate-limit directory unavailable');
        return ['limited' => false, 'retry' => 0];
    }
    if (random_int(1, 100) === 1) {
        foreach (glob($dir . DIRECTORY_SEPARATOR . '*.json') ?: [] as $old) {
            if (@filemtime($old) < time() - 3600) @unlink($old);
        }
    }
    $file = $dir . DIRECTORY_SEPARATOR . hash('sha256', $ip) . '.json';
    $fp = @fopen($file, 'c+');
    if (!$fp) {
        error_log('register.php: rate-limit file unavailable');
        return ['limited' => false, 'retry' => 0];
    }
    $limited = false;
    $retry = 0;
    try {
        if (!flock($fp, LOCK_EX)) {
            return ['limited' => false, 'retry' => 0];
        }
        $data = json_decode((string)stream_get_contents($fp), true);
        $now = time();
        $shortWindow = 600;  $shortMax = 5;
        $longWindow = 3600;  $longMax = 20;
        $hits = [];
        if (is_array($data) && isset($data['hits']) && is_array($data['hits'])) {
            foreach ($data['hits'] as $t) {
                $t = (int)$t;
                if ($now - $t < $longWindow) $hits[] = $t;
            }
        }
        sort($hits);
        $inShort = array_values(array_filter($hits, static fn(int $t): bool => $now - $t < $shortWindow));
        if (count($inShort) >= $shortMax) {
            $limited = true;
            $retry = max(1, $shortWindow - ($now - $inShort[count($inShort) - $shortMax]));
        } elseif (count($hits) >= $longMax) {
            $limited = true;
            $retry = max(1, $longWindow - ($now - $hits[count($hits) - $longMax]));
        } else {
            $hits[] = $now;
            ftruncate($fp, 0);
            rewind($fp);
            fwrite($fp, json_encode(['hits' => $hits]));
            fflush($fp);
        }
    } finally {
        flock($fp, LOCK_UN);
        fclose($fp);
    }
    return ['limited' => $limited, 'retry' => $retry];
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    // New token + issue time for every rendered form.
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
    $_SESSION['csrf_at'] = time();
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $form['userid'] = trim((string)($_POST['userid'] ?? ''));
    $form['email'] = trim((string)($_POST['email'] ?? ''));
    $form['sex'] = (string)($_POST['sex'] ?? 'M');
    $password = (string)($_POST['password'] ?? '');
    $password2 = (string)($_POST['password2'] ?? '');

    $limit = registerRateLimit(registerClientIp());
    if ($limit['limited']) {
        http_response_code(429);
        header('Retry-After: ' . (int)$limit['retry']);
        $mins = max(1, (int)ceil($limit['retry'] / 60));
        $errors[] = 'พยายามสมัครสมาชิกบ่อยเกินไป กรุณารออีกประมาณ ' . $mins . ' นาทีแล้วลองใหม่';
    } else {
        $token = (string)($_POST['csrf'] ?? '');
        $sessionToken = (string)($_SESSION['csrf'] ?? '');
        $issuedAt = (int)($_SESSION['csrf_at'] ?? 0);
        if ($sessionToken === '' || $token === '' || !hash_equals($sessionToken, $token)) {
            http_response_code(403);
            $errors[] = 'เซสชันของแบบฟอร์มไม่ถูกต้อง กรุณารีเฟรชหน้าแล้วลองใหม่อีกครั้ง';
        } elseif (trim((string)($_POST['website'] ?? '')) !== '') {
            // Honeypot filled: generic rejection for bots.
            $errors[] = 'ไม่สามารถส่งข้อมูลได้ กรุณาลองใหม่อีกครั้ง';
        } elseif (time() - $issuedAt < 1) {
            $errors[] = 'การส่งฟอร์มเร็วเกินไป กรุณารอสักครู่แล้วลองใหม่อีกครั้ง';
        }

        if (!$errors) {
            if (!preg_match('/^[A-Za-z0-9_]{4,23}$/', $form['userid'])) {
                $errors[] = 'ชื่อผู้ใช้ต้องความยาว 4-23 ตัว และใช้ได้เฉพาะ a-z A-Z 0-9 _';
            }
            if ($form['email'] === '' || strlen($form['email']) > 39 || !filter_var($form['email'], FILTER_VALIDATE_EMAIL)) {
                $errors[] = 'กรุณากรอกอีเมลให้ถูกต้อง (ไม่เกิน 39 ตัวอักษร)';
            }
            if ($form['sex'] !== 'M' && $form['sex'] !== 'F') {
                $errors[] = 'กรุณาเลือกเพศ';
            }
            if (strlen($password) < 6 || strlen($password) > 32) {
                $errors[] = 'รหัสผ่านต้องความยาว 6-32 ตัวอักษร';
            } elseif (preg_match('/[\x00-\x1F\x7F]/', $password)) {
                $errors[] = 'รหัสผ่านต้องไม่มีอักขระควบคุม';
            }
            if ($password !== $password2) {
                $errors[] = 'รหัสผ่านและยืนยันรหัสผ่านไม่ตรงกัน';
            }
        }

        if (!$errors) {
            try {
                $db = new mysqli($DB['host'], $DB['user'], $DB['pass'], $DB['name'], $DB['port']);
                $db->set_charset('utf8mb4');

                $check = $db->prepare('SELECT account_id FROM login WHERE userid = ? LIMIT 1');
                $check->bind_param('s', $form['userid']);
                $check->execute();
                $check->store_result();
                if ($check->num_rows > 0) {
                    $errors[] = 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว กรุณาเลือกชื่ออื่น';
                }
                $check->close();

                if (!$errors) {
                    $storedPass = loginUsesMd5() ? md5($password) : $password;
                    $insert = $db->prepare(
                        'INSERT INTO login (userid, user_pass, sex, email, group_id, state, unban_time, expiration_time, logincount, character_slots, pincode_change, vip_time, old_group, web_auth_token_enabled) VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0)'
                    );
                    $insert->bind_param('ssss', $form['userid'], $storedPass, $form['sex'], $form['email']);
                    $insert->execute();
                    $insert->close();
                    $success = true;
                    $_SESSION['csrf'] = bin2hex(random_bytes(32));
                    $_SESSION['csrf_at'] = time();
                    @file_put_contents(
                        dirname(__DIR__) . DIRECTORY_SEPARATOR . 'logs' . DIRECTORY_SEPARATOR . 'register.log',
                        sprintf("%s register ok user=%s ip=%s\n", date('c'), $form['userid'], registerClientIp()),
                        FILE_APPEND | LOCK_EX
                    );
                }
                $db->close();
            } catch (mysqli_sql_exception $e) {
                if ((int)$e->getCode() === 1062) {
                    $errors[] = 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว กรุณาเลือกชื่ออื่น';
                } else {
                    error_log('register.php: DB error: ' . $e->getMessage());
                    $errors[] = 'ไม่สามารถสมัครสมาชิกได้ในขณะนี้ กรุณาลองใหม่ภายหลัง';
                }
            } catch (Throwable $e) {
                error_log('register.php: unexpected error: ' . $e->getMessage());
                $errors[] = 'ไม่สามารถสมัครสมาชิกได้ในขณะนี้ กรุณาลองใหม่ภายหลัง';
            }
        }
    }
}
?>
<!DOCTYPE html>
<html lang="th">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no">
<title>สมัครสมาชิก — RO-THAI</title>
<style>
  :root { --gold:#e8c26a; --blue:#3aa0ff; --panel:#131823; --line:#2c3749; }
  * { box-sizing:border-box; }
  html, body { margin:0; min-height:100%; background:#0a0c12; color:#e6e8ee; font-family:"Segoe UI", Tahoma, sans-serif; overscroll-behavior:none; }
  body { min-height:100vh; display:flex; align-items:center; justify-content:center; padding:calc(18px + env(safe-area-inset-top)) 14px calc(18px + env(safe-area-inset-bottom)); background:radial-gradient(900px 500px at 50% 20%, rgba(58,160,255,.18), transparent 65%), radial-gradient(700px 400px at 80% 90%, rgba(232,194,106,.10), transparent 65%), linear-gradient(160deg, #0b1020 0%, #0a0c12 55%, #11131a 100%); }
  .card { width:430px; max-width:100%; background:rgba(19,24,35,.94); border:1px solid var(--line); border-radius:16px; padding:26px 24px 20px; box-shadow:0 24px 80px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,255,255,.04); }
  h1 { margin:0 0 4px; text-align:center; color:var(--gold); font-size:26px; letter-spacing:2px; }
  .sub { margin:0 0 18px; text-align:center; color:#8b95a7; font-size:12px; letter-spacing:1px; }
  label { display:block; margin:0 0 6px; color:#9aa5b8; font-size:12px; }
  input, select { width:100%; height:46px; border-radius:12px; border:1px solid rgba(150,180,255,.28); background:rgba(6,12,32,.58); color:#fff; padding:0 12px; font-size:15px; outline:none; font-family:inherit; }
  input:focus, select:focus { border-color:#7db4ff; box-shadow:0 0 0 3px rgba(80,150,255,.22); }
  .field { margin-bottom:12px; }
  .sex-row { display:flex; gap:10px; }
  .sex-opt { flex:1; display:flex; align-items:center; justify-content:center; gap:8px; height:46px; border-radius:12px; border:1px solid rgba(150,180,255,.28); background:rgba(6,12,32,.58); cursor:pointer; color:#c8d4ea; font-size:14px; }
  .sex-opt:has(input:checked) { border-color:#7db4ff; background:rgba(45,100,200,.28); color:#fff; }
  .sex-opt input { width:auto; height:auto; }
  .btn { width:100%; height:50px; margin-top:6px; border-radius:25px; border:2px solid rgba(200,225,255,.75); cursor:pointer; font-size:17px; font-weight:800; color:#fff; text-shadow:0 2px 4px rgba(20,50,130,.6); background:linear-gradient(180deg,#a9ccff 0%, #5592ff 45%, #2a6ae6 100%); box-shadow:0 10px 26px rgba(27,80,200,.45), inset 0 2px 0 rgba(255,255,255,.5); font-family:inherit; }
  .btn.secondary { height:44px; margin-top:10px; background:rgba(255,255,255,.06); border:1px solid var(--line); box-shadow:none; color:#cfd8e8; text-shadow:none; }
  .hint { margin-top:10px; color:#7d8799; font-size:11px; line-height:1.5; }
  .msg { margin:0 0 14px; padding:10px 12px; border-radius:10px; font-size:13px; line-height:1.5; }
  .msg.err { background:rgba(180,50,50,.16); border:1px solid rgba(255,120,120,.35); color:#ffc9c9; }
  .msg.ok { background:rgba(50,180,90,.16); border:1px solid rgba(120,255,160,.35); color:#c9ffd8; }
  .hp-field { position:absolute !important; left:-9999px !important; top:-9999px !important; width:1px; height:1px; overflow:hidden; opacity:0; pointer-events:none; }
  @media (max-width:520px) { .card { padding:20px 16px 16px; } h1 { font-size:22px; } }
</style>
</head>
<body>
<div class="card">
  <h1>สมัครสมาชิก</h1>
  <p class="sub">RO-THAI WEB CLIENT</p>

  <?php if ($success): ?>
    <div class="msg ok">สมัครสมาชิกเรียบร้อยแล้ว<br>ชื่อผู้ใช้: <b><?= h($form['userid']) ?></b><br>สามารถนำชื่อผู้ใช้และรหัสผ่านไปเข้าสู่เกมได้เลย</div>
    <a href="index.html"><button class="btn" type="button">กลับไปเข้าสู่เกม</button></a>
  <?php else: ?>
    <?php if ($errors): ?>
      <div class="msg err"><?= implode('<br>', array_map('h', $errors)) ?></div>
    <?php endif; ?>
    <form method="post" action="register.php" autocomplete="on">
      <input type="hidden" name="csrf" value="<?= h((string)($_SESSION['csrf'] ?? '')) ?>">
      <div class="hp-field" aria-hidden="true">
        <label for="website">Website</label>
        <input id="website" name="website" type="text" tabindex="-1" autocomplete="off">
      </div>
      <div class="field">
        <label for="userid">ชื่อผู้ใช้</label>
        <input id="userid" name="userid" type="text" maxlength="23" required autocomplete="username" spellcheck="false" value="<?= h($form['userid']) ?>" placeholder="เช่น myid">
      </div>
      <div class="field">
        <label for="email">อีเมล</label>
        <input id="email" name="email" type="email" maxlength="39" required autocomplete="email" value="<?= h($form['email']) ?>" placeholder="name@example.com">
      </div>
      <div class="field">
        <label>เพศ</label>
        <div class="sex-row">
          <label class="sex-opt"><input type="radio" name="sex" value="M" <?= $form['sex'] === 'M' ? 'checked' : '' ?>> ชาย</label>
          <label class="sex-opt"><input type="radio" name="sex" value="F" <?= $form['sex'] === 'F' ? 'checked' : '' ?>> หญิง</label>
        </div>
      </div>
      <div class="field">
        <label for="password">รหัสผ่าน</label>
        <input id="password" name="password" type="password" maxlength="32" required autocomplete="new-password" placeholder="6-32 ตัวอักษร">
      </div>
      <div class="field">
        <label for="password2">ยืนยันรหัสผ่าน</label>
        <input id="password2" name="password2" type="password" maxlength="32" required autocomplete="new-password" placeholder="กรอกรหัสผ่านอีกครั้ง">
      </div>
      <button class="btn" type="submit">สมัครสมาชิก</button>
      <a href="index.html"><button class="btn secondary" type="button">กลับไปหน้าเข้าสู่เกม</button></a>
      <div class="hint">ชื่อผู้ใช้ใช้ได้เฉพาะ a-z A-Z 0-9 _ ความยาว 4-23 ตัว<br>ระบบจะบันทึกบัญชีและเพศลงเซิร์ฟเวอร์เกมโดยตรง<br>แบบฟอร์มมีระบบป้องกัน CSRF และจำกัดจำนวนครั้งต่อ IP</div>
    </form>
  <?php endif; ?>
</div>
</body>
</html>
