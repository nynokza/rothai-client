param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'stop', 'restart', 'status')]
  [string]$Action = 'status'
)

$ErrorActionPreference = 'Stop'

$Root        = Split-Path -Parent $MyInvocation.MyCommand.Path
$Athena      = Join-Path $Root 'rathena-master'
$Web         = Join-Path $Root 'web-client-poc'
$GatewayDir  = Join-Path $Root 'ws-gateway'
$LogDir      = Join-Path $Root 'logs'
$Php         = Join-Path $Root 'Ragnarok\Server\bin\php\PHP-8.4.18\php.exe'
$Node        = Join-Path $Root 'tools\nodejs\node.exe'
$Caddy       = Join-Path $Root 'tools\caddy\caddy.exe'
$CaddyFile   = Join-Path $Root 'tools\caddy\Caddyfile'
$Laragon     = Join-Path $Root 'Ragnarok\Server\laragon.exe'
$PublicHost  = '43.254.133.235'
$WebPort     = 8095
$GatewayPort = 8096
# Gateway target/bind: defaults mirror the server deployment (rAthena on this machine, clients connect publicly).
# Override on a dev machine that bridges to a remote game server:  $env:RO_TARGET_HOST='43.254.133.235'; $env:RO_GATEWAY_BIND='127.0.0.1'
$GatewayTargetHost = if ($env:RO_TARGET_HOST) { $env:RO_TARGET_HOST } else { '127.0.0.1' }
$GatewayBindHost   = if ($env:RO_GATEWAY_BIND) { $env:RO_GATEWAY_BIND } else { '0.0.0.0' }

if (Test-Path (Join-Path $GatewayDir 'port.txt')) {
  try {
    $pt = (Get-Content (Join-Path $GatewayDir 'port.txt') -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($pt -match '^\d+$') { $GatewayPort = [int]$pt }
  } catch { }
}

# Order matters: start in this order, stop in reverse order.
$Services = @(
  [pscustomobject]@{ Key = 'login';   Label = 'rAthena login-server'; Port = 6900;        Exe = 'login-server.exe'; CmdMatch = '';           Kind = 'athena';  Bat = 'logserv.bat' },
  [pscustomobject]@{ Key = 'char';    Label = 'rAthena char-server';  Port = 6121;        Exe = 'char-server.exe';  CmdMatch = '';           Kind = 'athena';  Bat = 'charserv.bat' },
  [pscustomobject]@{ Key = 'map';     Label = 'rAthena map-server';   Port = 5121;        Exe = 'map-server.exe';   CmdMatch = '';           Kind = 'athena';  Bat = 'mapserv.bat' },
  [pscustomobject]@{ Key = 'web';     Label = 'PHP web server';       Port = $WebPort;    Exe = 'php.exe';          CmdMatch = '8095';       Kind = 'web';     Bat = '' },
  [pscustomobject]@{ Key = 'gateway'; Label = 'WebSocket gateway';    Port = $GatewayPort; Exe = 'node.exe';        CmdMatch = 'server\.js'; Kind = 'gateway'; Bat = '' },
  [pscustomobject]@{ Key = 'caddy';   Label = 'HTTPS/WSS proxy (Caddy)'; Port = 443;      Exe = 'caddy.exe';       CmdMatch = 'Caddyfile';  Kind = 'caddy';   Bat = '' }
)

function Write-Step([string]$Text) { Write-Host ("==> " + $Text) -ForegroundColor Cyan }
function Write-Ok([string]$Text)   { Write-Host ("  [OK] " + $Text) -ForegroundColor Green }
function Write-Warn([string]$Text) { Write-Host ("  [WARN] " + $Text) -ForegroundColor Yellow }
function Write-Err([string]$Text)  { Write-Host ("  [ERROR] " + $Text) -ForegroundColor Red }

function Get-Listener([int]$Port) {
  $conns = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
  if ($conns.Count -eq 0) { return $null }
  $procId = [int]($conns[0].OwningProcess)
  $proc = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $procId) -ErrorAction SilentlyContinue
  if (-not $proc) { return $null }
  return [pscustomobject]@{
    Pid         = $procId
    Name        = [string]$proc.Name
    CommandLine = [string]$proc.CommandLine
    ParentPid   = [int]$proc.ParentProcessId
  }
}

function Test-ServiceListener($svc, $info) {
  if (-not $info) { return $false }
  if ($info.Name.ToLowerInvariant() -ne $svc.Exe.ToLowerInvariant()) { return $false }
  if ($svc.CmdMatch -and ($info.CommandLine -notmatch $svc.CmdMatch)) { return $false }
  return $true
}

function Wait-Port([int]$Port, [int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    if (Get-Listener $Port) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return [bool](Get-Listener $Port)
}

function Wait-PortClosed([int]$Port, [int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  while ((Get-Date) -lt $deadline) {
    if (-not (Get-Listener $Port)) { return $true }
    Start-Sleep -Milliseconds 300
  }
  return (-not (Get-Listener $Port))
}

function Wait-MapOnline([int]$TimeoutSec) {
  $deadline = (Get-Date).AddSeconds($TimeoutSec)
  $log = Join-Path $LogDir 'map.out.log'
  while ((Get-Date) -lt $deadline) {
    if (Test-Path $log) {
      try {
        if (Select-String -Path $log -Pattern 'Map Server is now online' -SimpleMatch -Quiet -ErrorAction SilentlyContinue) { return $true }
      } catch { }
    }
    Start-Sleep -Milliseconds 800
  }
  return $false
}

function Show-LogTail([string]$Path, [int]$Lines) {
  if (Test-Path $Path) {
    try {
      $tail = @(Get-Content -Path $Path -Tail $Lines -ErrorAction SilentlyContinue)
      if ($tail.Count -gt 0) {
        Write-Host ("  --- ท้ายไฟล์ log: " + $Path + " ---") -ForegroundColor DarkGray
        foreach ($line in $tail) { Write-Host ("    " + $line) -ForegroundColor DarkGray }
      }
    } catch { }
  }
}

function Ensure-LogDir {
  if (-not (Test-Path $LogDir)) { New-Item -ItemType Directory -Path $LogDir -Force | Out-Null }
}

function Start-MySQLIfNeeded {
  if (Get-Listener 3306) { Write-Ok 'MySQL (port 3306) พร้อมอยู่แล้ว'; return $true }
  Write-Step 'ไม่พบ MySQL (port 3306) — กำลังเปิด Laragon...'
  if (Test-Path $Laragon) {
    try {
      Start-Process -FilePath $Laragon -WorkingDirectory (Split-Path -Parent $Laragon) | Out-Null
    } catch {
      Write-Warn ('เปิด Laragon ไม่สำเร็จ: ' + $_.Exception.Message)
    }
    if (Wait-Port 3306 35) { Write-Ok 'MySQL พร้อมแล้ว (port 3306)'; return $true }
  } else {
    Write-Warn 'ไม่พบไฟล์ Laragon.exe'
  }
  Write-Err 'MySQL (port 3306) ไม่ทำงาน — กรุณาเปิด Laragon (1-Server.bat) แล้วกด Start All / MySQL ก่อน จากนั้นรันสคริปต์นี้อีกครั้ง'
  return $false
}

function Start-GameService($svc) {
  $info = Get-Listener $svc.Port
  if ($info) {
    if (Test-ServiceListener $svc $info) {
      Write-Ok ($svc.Label + ' ทำงานอยู่แล้ว (port ' + $svc.Port + ', PID ' + $info.Pid + ')')
      return $true
    }
    Write-Err ('port ' + $svc.Port + ' ถูกใช้โดยโปรแกรมอื่น (' + $info.Name + ', PID ' + $info.Pid + ') — ไม่สามารถเริ่ม ' + $svc.Label + ' ได้')
    return $false
  }

  $exePath = $null
  switch ($svc.Kind) {
    'athena'  { $exePath = Join-Path $Athena $svc.Bat }
    'web'     { $exePath = $Php }
    'gateway' { $exePath = $Node }
    'caddy'   { $exePath = $Caddy }
  }
  if (-not (Test-Path $exePath)) {
    Write-Err ('ไม่พบไฟล์ที่ต้องใช้: ' + $exePath)
    return $false
  }

  $out = Join-Path $LogDir ($svc.Key + '.out.log')
  $err = Join-Path $LogDir ($svc.Key + '.err.log')
  try {
    switch ($svc.Kind) {
      'athena' {
        Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c', $svc.Bat, 'off') -WorkingDirectory $Athena -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
      }
      'web' {
        $router = Join-Path $Web 'router.php'
        $webArgs = @('-S', ('0.0.0.0:' + $WebPort), '-t', $Web)
        if (Test-Path $router) { $webArgs += $router }
        # หมายเหตุ: PHP built-in server เขียน access log ลง stderr — ถ้า redirect stderr ลงไฟล์บน Windows จะทำให้แต่ละ request ช้า ~6 วินาที จึงส่งเข้า NUL
        Start-Process -FilePath $Php -ArgumentList $webArgs -WorkingDirectory $Web -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError 'NUL' | Out-Null
      }
      'gateway' {
        $gwArgs = @('server.js', '--host', $GatewayTargetHost, '--bind', $GatewayBindHost)
        Start-Process -FilePath $Node -ArgumentList $gwArgs -WorkingDirectory $GatewayDir -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
      }
      'caddy' {
        $caddyArgs = @('run', '--config', $CaddyFile, '--adapter', 'caddyfile')
        Start-Process -FilePath $Caddy -ArgumentList $caddyArgs -WorkingDirectory (Split-Path -Parent $Caddy) -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
      }
    }
  } catch {
    Write-Err ('เริ่ม ' + $svc.Label + ' ไม่สำเร็จ: ' + $_.Exception.Message)
    return $false
  }

  if ($svc.Key -eq 'map') {
    if (-not (Wait-Port $svc.Port 60)) {
      Write-Err ('เริ่ม ' + $svc.Label + ' ไม่สำเร็จ — ไม่พบพอร์ต ' + $svc.Port + ' ภายใน 60 วินาที')
      Show-LogTail $out 15
      return $false
    }
    if (Wait-MapOnline 180) {
      Write-Ok ($svc.Label + ' ออนไลน์แล้ว (port ' + $svc.Port + ')')
      return $true
    }
    Write-Warn ('map-server เปิดพอร์ตแล้วแต่ยังโหลดไม่เสร็จภายใน 180 วินาที — อาจต้องรออีกสักครู่ ดู log: ' + $out)
    return $true
  }

  $timeout = 20
  if ($svc.Kind -ne 'athena') { $timeout = 15 }
  if (Wait-Port $svc.Port $timeout) {
    Start-Sleep -Milliseconds 400
    $info2 = Get-Listener $svc.Port
    if ($info2) {
      Write-Ok ($svc.Label + ' เริ่มทำงานแล้ว (port ' + $svc.Port + ', PID ' + $info2.Pid + ')')
    } else {
      Write-Ok ($svc.Label + ' เริ่มทำงานแล้ว (port ' + $svc.Port + ')')
    }
    return $true
  }
  Write-Err ('เริ่ม ' + $svc.Label + ' ไม่สำเร็จภายใน ' + $timeout + ' วินาที')
  Show-LogTail $out 10
  Show-LogTail $err 10
  return $false
}

function Stop-GameService($svc) {
  $info = Get-Listener $svc.Port
  if (-not $info) {
    Write-Ok ($svc.Label + ' ไม่ได้ทำงานอยู่ (port ' + $svc.Port + ' ว่าง)')
    return $true
  }
  if (-not (Test-ServiceListener $svc $info)) {
    Write-Warn ('port ' + $svc.Port + ' ถูกใช้โดยโปรแกรมอื่น (' + $info.Name + ', PID ' + $info.Pid + ') — ข้าม ไม่ได้ปิด')
    return $false
  }

  $parentInfo = $null
  if ($info.ParentPid -gt 0) {
    $parentInfo = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $info.ParentPid) -ErrorAction SilentlyContinue
  }

  try {
    Stop-Process -Id $info.Pid -Force -ErrorAction Stop
  } catch {
    Write-Err ('ปิด ' + $svc.Label + ' ไม่สำเร็จ: ' + $_.Exception.Message)
    return $false
  }

  # rAthena servers are wrapped by "cmd /c xxxserv.bat off" — clean up that wrapper too if it lingers.
  if ($svc.Kind -eq 'athena' -and $parentInfo -and $parentInfo.Name -ieq 'cmd.exe' -and ([string]$parentInfo.CommandLine -match [regex]::Escape($svc.Bat))) {
    Start-Sleep -Milliseconds 300
    try { Stop-Process -Id ([int]$parentInfo.ProcessId) -Force -ErrorAction SilentlyContinue } catch { }
  }

  if (Wait-PortClosed $svc.Port 6) {
    Write-Ok ('ปิด ' + $svc.Label + ' แล้ว (PID ' + $info.Pid + ')')
    return $true
  }
  Write-Warn ($svc.Label + ' ยังคงถือพอร์ต ' + $svc.Port + ' อยู่หลังสั่งปิด')
  return $false
}

function Show-Status {
  Write-Host ''
  Write-Host '=== สถานะเซิร์ฟเวอร์ RO Web Game ===' -ForegroundColor White
  foreach ($svc in $Services) {
    $info = Get-Listener $svc.Port
    if ($info -and (Test-ServiceListener $svc $info)) {
      Write-Host ('  [RUN ] ' + $svc.Label + ' — port ' + $svc.Port + ' (PID ' + $info.Pid + ')') -ForegroundColor Green
    } elseif ($info) {
      Write-Host ('  [BUSY] ' + $svc.Label + ' — port ' + $svc.Port + ' ถูกใช้โดย ' + $info.Name + ' (PID ' + $info.Pid + ')') -ForegroundColor Yellow
    } else {
      Write-Host ('  [STOP] ' + $svc.Label + ' — port ' + $svc.Port + ' หยุดอยู่') -ForegroundColor DarkGray
    }
  }
  $my = Get-Listener 3306
  if ($my) {
    Write-Host ('  [RUN ] MySQL — port 3306 (PID ' + $my.Pid + ')') -ForegroundColor Green
  } else {
    Write-Host '  [STOP] MySQL — port 3306 หยุดอยู่' -ForegroundColor DarkGray
  }
  Write-Host ''
  Write-Host ('  เปิดเล่นในเครื่องนี้ : http://127.0.0.1:' + $WebPort + '/') -ForegroundColor Cyan
  Write-Host ('  เปิดเล่นผ่านอินเทอร์เน็ต (แนะนำ) : https://' + $PublicHost + '/') -ForegroundColor Cyan
  Write-Host ('  เปิดเล่นผ่านอินเทอร์เน็ต (HTTP เดิม) : http://' + $PublicHost + ':' + $WebPort + '/') -ForegroundColor DarkGray
  Write-Host ('  WebSocket : wss://' + $PublicHost + '/ws -> gateway ' + $GatewayBindHost + ':' + $GatewayPort + ' -> rAthena ' + $GatewayTargetHost + ' (6900/6121/5121)') -ForegroundColor DarkGray
  Write-Host ('  ไฟล์ log ของเซิร์ฟเวอร์ : ' + $LogDir) -ForegroundColor DarkGray
}

function Test-WebAndGateway {
  $ok = $true
  try {
    $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Uri ('http://127.0.0.1:' + $WebPort + '/index.html')
    if ($r.StatusCode -eq 200) { Write-Ok 'เว็บไซต์ตอบสนองปกติ (HTTP 200)' }
    else { Write-Warn ('เว็บตอบ HTTP ' + $r.StatusCode); $ok = $false }
  } catch {
    Write-Warn ('ตรวจเว็บไม่สำเร็จ: ' + $_.Exception.Message)
    $ok = $false
  }
  try {
    $h = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 -Uri ('http://127.0.0.1:' + $GatewayPort + '/health')
    $j = $h.Content | ConvertFrom-Json
    if ($j.ok -eq $true) { Write-Ok 'WebSocket gateway ตอบสนองปกติ (/health ok)' }
    else { Write-Warn 'gateway /health ไม่ปกติ'; $ok = $false }
  } catch {
    Write-Warn ('ตรวจ gateway ไม่สำเร็จ: ' + $_.Exception.Message)
    $ok = $false
  }
  if (Test-Path $CaddyFile) {
    try {
      $s = Invoke-WebRequest -UseBasicParsing -TimeoutSec 8 -Uri ('https://' + $PublicHost + '/')
      if ($s.StatusCode -eq 200) { Write-Ok 'เว็บไซต์ผ่าน HTTPS ตอบสนองปกติ (https://' + $PublicHost + '/)' }
      else { Write-Warn ('HTTPS ตอบ HTTP ' + $s.StatusCode); $ok = $false }
    } catch {
      Write-Warn ('ตรวจ HTTPS ไม่สำเร็จ: ' + $_.Exception.Message)
      $ok = $false
    }
  }
  return $ok
}

function Start-Game {
  Ensure-LogDir
  Write-Host ''
  Write-Host '=== เริ่มเซิร์ฟเวอร์ RO Web Game ===' -ForegroundColor White
  if (-not (Start-MySQLIfNeeded)) { return $false }
  $allOk = $true
  foreach ($svc in $Services) {
    Write-Step ('เริ่ม/ตรวจสอบ ' + $svc.Label + ' (port ' + $svc.Port + ')')
    if (-not (Start-GameService $svc)) { $allOk = $false }
  }
  Start-Sleep -Milliseconds 500
  Write-Step 'ตรวจสอบการเชื่อมต่อเว็บและ gateway'
  if (-not (Test-WebAndGateway)) { $allOk = $false }
  Show-Status
  if ($allOk) {
    Write-Host '  เริ่มเกมเรียบร้อย — เปิดเบราว์เซอร์แล้วเข้าเล่นได้เลย' -ForegroundColor Green
  } else {
    Write-Host '  มีบางส่วนเริ่มไม่สำเร็จ — ตรวจสอบข้อความ [ERROR]/[WARN] ด้านบน' -ForegroundColor Yellow
  }
  return $allOk
}

function Stop-Game {
  Write-Host ''
  Write-Host '=== ปิดเซิร์ฟเวอร์ RO Web Game ===' -ForegroundColor White
  $allOk = $true
  $rev = @($Services)
  [array]::Reverse($rev)
  foreach ($svc in $rev) {
    Write-Step ('ปิด ' + $svc.Label + ' (port ' + $svc.Port + ')')
    if (-not (Stop-GameService $svc)) { $allOk = $false }
  }
  Write-Host '  หมายเหตุ: สคริปต์นี้ไม่ปิด MySQL/Laragon (ฐานข้อมูลใช้ร่วมกับเซิร์ฟเวอร์อื่น)' -ForegroundColor DarkGray
  Show-Status
  if ($allOk) {
    Write-Host '  ปิดเซิร์ฟเวอร์เรียบร้อย' -ForegroundColor Green
  } else {
    Write-Host '  ปิดได้บางส่วน — ตรวจสอบข้อความ [WARN]/[ERROR] ด้านบน' -ForegroundColor Yellow
  }
  return $allOk
}

$ok = $false
switch ($Action) {
  'start'   { $ok = Start-Game }
  'stop'    { $ok = Stop-Game }
  'restart' { $null = Stop-Game; Start-Sleep -Seconds 1; $ok = Start-Game }
  'status'  { Show-Status; $ok = $true }
}
if ($ok) { exit 0 } else { exit 1 }
