# Deploy ขึ้นเครื่องหลัก (ให้คนอื่นทดสอบผ่านเบราว์เซอร์)

สรุปสถาปัตยกรรมตอนทดสอบบนเครื่องหลัก:

```
เครื่องนี้ (dev)                                   เครื่องหลัก (test server)
  D:\GAME\RO\web-client-poc  ──stage + upload──▶  web root (static: index.html, js/, assets/, api/)
  D:\GAME\RO\ws-gateway      ──stage + upload──▶  node server.js  (gateway :8096, bind 127.0.0.1)
                                                        │ TCP
                                                        ▼
                                                  rAthena (43.254.133.235:6900/6121/5121 หรือ 127.0.0.1 ถ้าอยู่เครื่องเดียวกัน)

ผู้ทดสอบ ── https://ro.example.com/ ──▶ web root
         └─ wss://ro.example.com/ws   ──▶ reverse proxy (Caddy/Nginx) ──▶ gateway 127.0.0.1:8096
```

- **client ไม่ได้ hardcode `127.0.0.1` อีกแล้ว** — `js/main.js` (`gatewayBaseUrl()`) เลือก URL ของ gateway อัตโนมัติ:
  - หน้าเว็บเป็น `http://...` → `ws://<hostname เดียวกับหน้าเว็บ>:8096`
  - หน้าเว็บเป็น `https://...` → `wss://<host เดียวกับหน้าเว็บ>/ws` (ต้องมี reverse proxy ต่อ `/ws` ไป gateway)
  - override ได้ด้วย `window.RO_CONFIG.gatewayUrl` ใน `web-client-poc/js/config.js` หรือ query `?gw=...` (เช่น `?gw=wss://ro.example.com/ws`, `?gw=192.168.1.20:8096`, `?gw=8097`)
- **gateway ฟังแค่ `127.0.0.1` โดยค่าเริ่มต้น** (`--bind` / `RO_GATEWAY_BIND` เปลี่ยนได้) และต่อ TCP ไปเกมเซิร์ฟเวอร์ `43.254.133.235` (override ด้วย `--host` / `RO_TARGET_HOST`)
- `api/char-stats.php` เป็น **ตัวเลือก**: ถ้าเครื่องหลักไม่มี PHP/DB ให้ข้ามได้ หน้าเลือกตัวละครจะแสดงค่า STR..LUK เป็น `—` (ในเกมค่าจริงมาจาก `ZC_STATUS` ของ map-server อยู่แล้ว) — อย่าเปิด MariaDB สู่สาธารณะ

---

## 1) บนเครื่องนี้ — stage ไฟล์ที่ต้องใช้

สคริปต์ `deploy/stage-deploy.js` จะคัดเฉพาะไฟล์ runtime (ไม่เอา `docs/`, `tools/`, `reference/`, `README.md`, `start-*.bat/vbs`)

```powershell
# เว็บ client — เลือก map ที่จะให้ทดสอบ
& "D:\GAME\RO\tools\nodejs\node.exe" D:\GAME\RO\deploy\stage-deploy.js D:\RO-deploy\web --maps=all

# ทดสอบเร็ว ๆ เฉพาะ 3 map (397 MB): prt_fild08, prontera, izlude_b
& "D:\GAME\RO\tools\nodejs\node.exe" D:\GAME\RO\deploy\stage-deploy.js D:\RO-deploy\web --maps=prt_fild08,prontera,izlude_b

# gateway (server.js + package*.json + node_modules + start-gateway.bat)
& "D:\GAME\RO\tools\nodejs\node.exe" D:\GAME\RO\deploy\stage-deploy.js D:\RO-deploy\gateway --gateway
```

- `--maps=all` = 1,043 maps / ประมาณ **20.5 GB** (ต้องมีที่ว่างบน `D:` พอ)
- `--maps=a,b,c` จะ rewrite `assets/maps/index.json` ให้เหลือเฉพาะ map ที่เลือก — map อื่นจะโหลดไม่ได้ (ขึ้น `โหลดแผนที่ไม่ได้`) ใช้เฉพาะรอบทดสอบสั้น ๆ; ก่อนให้คนอื่นทดสอบจริงควรใช้ `--maps=all`
- หลัง stage แล้ว ตรวจ `D:\RO-deploy\web\js\config.js` — ค่าเริ่มต้น `gatewayUrl: ''` (auto) ใช้ได้กับทั้งสองโหมดด้านล่าง

## 2) อัปขึ้นเครื่องหลัก

```powershell
# ผ่าน SMB share / mapped drive / โฟลเดอร์ที่เครื่องหลักแชร์ไว้
# (ใช้ .bat wrapper เพราะ PowerShell execution policy ของเครื่องนี้บล็อก .ps1 โดยตรง)
.\deploy\upload-to-main.bat -Source D:\RO-deploy\web     -Destination \\MAIN-PC\ro-deploy\web
.\deploy\upload-to-main.bat -Source D:\RO-deploy\gateway -Destination \\MAIN-PC\ro-deploy\gateway

# ครั้งถัดไป (ส่งเฉพาะที่เปลี่ยน + ลบไฟล์ที่ไม่มีแล้วใน dest)
.\deploy\upload-to-main.bat -Source D:\RO-deploy\web -Destination \\MAIN-PC\ro-deploy\web -Mirror
```

- ถ้าเรียก `.ps1` ตรง ๆ แล้วขึ้น `running scripts is disabled on this system` ให้ใช้ `.bat` wrapper (ข้างบน) หรือ `powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy\upload-to-main.ps1 ...`

- สคริปต์ใช้ `robocopy /Z /MT:8 /E` (เพิ่ม `/MIR` เมื่อส่ง `-Mirror`; `/MIR` จะ **ลบ** ไฟล์ในปลายทางที่ไม่มีในต้นทาง — ระวังอย่าชี้ผิดโฟลเดอร์)
- ถ้าไม่มี SMB: zip/7z แล้ว copy ผ่าน RDP/USB หรือใช้ `scp`/`rsync` ถ้าเครื่องหลักเป็น Linux (stage โฟลเดอร์เดียวกันได้)
- รอบแรก 20 GB อาจใช้เวลานาน — robocopy `/Z` resume ได้ถ้าหลุด

## 3) เครื่องหลัก — prerequisites

- **Node.js 20+** (หรือ copy โฟลเดอร์ `D:\GAME\RO\tools\nodejs` ไปด้วย) — สำหรับรัน gateway
- **web server** สำหรับไฟล์ static: Caddy (แนะนำ, ตั้ง HTTPS อัตโนมัติ), Nginx, IIS, หรือแม้แต่ `npx serve`/PHP built-in server (เฉพาะทดสอบใน LAN)
- เปิด firewall: `80`/`443` (หรือ port ที่ใช้เสิร์ฟเว็บ) และ `8096` เฉพาะกรณีไม่ผ่าน reverse proxy
- เกมเซิร์ฟเวอร์ rAthena ต้องรันอยู่และเครื่องหลักต่อถึงได้ (ตรวจจากเครื่องหลัก: `Test-NetConnection 43.254.133.235 -Port 6900`)

## 4) เลือกโหมดรันบนเครื่องหลัก

### โหมด A — มีโดเมน + HTTPS (แนะนำสำหรับให้คนอื่นทดสอบ)

1. วางไฟล์ web ที่ `C:\RO\web`, gateway ที่ `C:\RO\gateway`
2. รัน gateway ให้ฟังแค่ localhost:
   ```powershell
   node C:\RO\gateway\server.js --host 43.254.133.235 --bind 127.0.0.1
   ```
   (ถ้า rAthena อยู่เครื่องเดียวกับ gateway: `--host 127.0.0.1`)
3. ใช้ config ตัวอย่าง `deploy/Caddyfile.example` หรือ `deploy/nginx-ro-web.conf.example` — แก้ domain/path แล้วรีโหลด
   - reverse proxy ต้องส่ง WebSocket upgrade ที่ path `/ws` ไป `127.0.0.1:8096` (ทั้งสองตัวอย่างตั้งไว้แล้ว)
   - client บนหน้า `https://` จะต่อ `wss://<โดเมน>/ws?server=login|char|map` เองอัตโนมัติ
4. เปิด `https://ro.example.com/` → login → เลือกตัวละคร → เข้าเกม

### โหมด B — ไม่มีโดเมน (ทดสอบใน LAN หรือชั่วคราวผ่าน IP)

1. รัน gateway ให้ฟังทุก interface:
   ```powershell
   node C:\RO\gateway\server.js --host 43.254.133.235 --bind 0.0.0.0
   ```
   (หรือใช้ `start-gateway.bat 8096 43.254.133.235 0.0.0.0` ในโฟลเดอร์ `ws-gateway`)
2. เปิด firewall TCP 8096 (Windows Defender Firewall → Inbound Rule) และ port ที่เสิร์ฟเว็บ
3. เสิร์ฟโฟลเดอร์ `web` ด้วย web server ใดก็ได้ที่ฟังบน interface สาธารณะ (เช่น Caddy `:80` ชี้ `root * C:\RO\web` + `file_server`, หรือ IIS)
4. ผู้ทดสอบเปิด `http://<ip ของเครื่องหลัก>/` → client จะต่อ `ws://<ip>:8096/?server=login` เอง
   - ถ้าเสิร์ฟเว็บผ่าน reverse proxy ชี้ `/ws` แต่หน้าเว็บเป็น http ให้ตั้ง `gatewayUrl: 'ws://<ip>/ws'` ใน `js/config.js` หรือส่งลิงก์ `?gw=ws://<ip>/ws`

## 5) ตัวเลือก/hardening ของ gateway

| env / arg | ค่าเริ่มต้น | ความหมาย |
|---|---|---|
| `--host` / `RO_TARGET_HOST` | `43.254.133.235` | เกมเซิร์ฟเวอร์ปลายทาง (rAthena) |
| `--login-port` / `--char-port` / `--map-port` (หรือ `RO_*_PORT`) | `6900` / `6121` / `5121` | พอร์ตของ rAthena |
| `--bind` / `RO_GATEWAY_BIND` | `127.0.0.1` | interface ที่ gateway ฟัง (`0.0.0.0` = ทุก interface) |
| `--allowed-origins` / `RO_ALLOWED_ORIGINS` | ว่าง (อนุญาตทุก Origin) | เช่น `https://ro.example.com` — กันเว็บอื่นเปิด WebSocket มาที่ gateway |
| `--allowed-hosts` / `RO_ALLOWED_HOSTS` | เฉพาะ `--host` | host ที่ client ขอผ่าน `?host=` ได้ (IP/port ที่ char/map server โฆษณา) — **อย่าตั้ง `*`** |
| `--timeout-ms` / `RO_TARGET_TIMEOUT_MS` | `8000` | เวลารอ TCP connect ไป rAthena |

ตรวจสถานะหลังรัน: `http://127.0.0.1:8096/health` → `bindHost`, `targets`, `allowedTargetHosts`, `allowedOrigins`, `connectTimeoutMs`, `stats`

> หมายเหตุ: ถ้า rAthena ตั้ง `char_ip`/`map_ip` เป็น IP สาธารณะอีกตัวหนึ่ง (ไม่ใช่ `43.254.133.235`) client จะส่ง IP นั้นมาด้วย แต่ gateway จะไม่ยอมต่อถ้าไม่อยู่ใน allowed hosts — เพิ่มด้วย `--allowed-hosts <ip>` (หรือ `RO_ALLOWED_HOSTS`) แล้วดู log `[gateway]` / `/health` ว่ามี `(advertised)` หรือไม่

## 6) Checklist ก่อนบอกให้คนอื่นทดสอบ

- [ ] `http(s)://<host>/` เปิดหน้า Login ได้ (ธีม RO-THAI)
- [ ] `http://127.0.0.1:8096/health` บนเครื่องหลักแสดง `targets` ถูกต้อง และ `stats.connections` เพิ่มขึ้นเมื่อมีคนล็อกอิน
- [ ] ล็อกอินด้วยบัญชีจริง → เข้าหน้าเลือกตัวละคร → เข้าเกมได้
- [ ] ถ้าใช้ HTTPS: ไม่มี error `Mixed Content` / `wss` ใน Console (F12) และ reverse proxy ส่ง `Upgrade` ผ่าน
- [ ] ถ้าใช้โหมด B: เครื่องอื่นในวง/LAN เปิด `http://<ip>:80/` แล้วต่อ `ws://<ip>:8096` ได้ (ไม่ใช่ `127.0.0.1`)
- [ ] map ที่จะเล่นถูก stage ครบ (`assets/maps/<id>/` + `index.json`) — ไม่งั้นขึ้น `โหลดแผนที่ไม่ได้: ...`
- [ ] ถ้าไม่ได้ deploy `api/char-stats.php` ค่า STR..LUK ในหน้าเลือกตัวละครเป็น `—` (ปกติ) แต่ในเกมยังแสดงค่าจาก server

## 7) อัปเดตงานรอบถัดไป

1. แก้โค้ดใน `D:\GAME\RO\web-client-poc` (หรือ `ws-gateway`) ตามปกติ
2. stage ใหม่ทับ `D:\RO-deploy\web` (ไม่ต้อง stage gateway ถ้าไม่ได้แก้ gateway) — `--maps=all` จะ copy 20 GB ทุกครั้ง; ถ้าไม่ได้เพิ่ม map ใหม่ สามารถ stage เฉพาะไฟล์ที่แก้ หรือ robocopy จาก `web-client-poc` ตรง ๆ โดยไม่ copy `assets/maps`
3. upload ด้วย `upload-to-main.bat ... -Mirror` (หรือไม่ใส่ `-Mirror` เพื่อไม่ลบไฟล์)
4. ถ้าแก้ `server.js` ของ gateway → upload gateway แล้ว restart process gateway บนเครื่องหลัก (ปิดหน้าต่าง/`Stop-Process` แล้วรันใหม่)
5. reverse proxy ตั้ง `Cache-Control: no-cache` กับ `index.html` และ `js/*` แล้ว (ดูตัวอย่าง) — ผู้ทดสอบแค่ refresh ก็ได้โค้ดใหม่; `assets/*` cache 30 วัน (ถ้าเปลี่ยน asset ต้องเปลี่ยนชื่อไฟล์/เวอร์ชัน)

## 7b) ดึงไฟล์จากเครื่องหลักกลับมาแก้บนเครื่องนี้ (แก้บนเครื่องหลัก → ลงมาแก้ต่อที่ dev)

กรณีมีคนแก้ไฟล์บนเครื่องหลักโดยตรง (hotfix, แก้ `js/main.js`, `server.js`, `index.html` ฯลฯ) แล้วอยากดึงกลับมาแก้ต่อบนเครื่องนี้ ใช้ `deploy/pull-from-main.ps1` (robocopy จากเครื่องหลัก → เครื่องนี้) — เรียกผ่าน `.bat` wrapper `deploy\pull-from-main.bat` เพื่อเลี่ยง execution policy

```powershell
# 1) ดูก่อนว่าจะมีไฟล์อะไรถูกเขียนทับ (ไม่เขียนจริง)
.\deploy\pull-from-main.bat -Kind web     -Source \\MAIN-PC\ro-deploy\web     -DryRun
.\deploy\pull-from-main.bat -Kind gateway -Source \\MAIN-PC\ro-deploy\gateway -DryRun

# 2) ดึงจริง
.\deploy\pull-from-main.bat -Kind web     -Source \\MAIN-PC\ro-deploy\web
.\deploy\pull-from-main.bat -Kind gateway -Source \\MAIN-PC\ro-deploy\gateway
```

- ถ้าเครื่องหลักแชร์โฟลเดอร์เป็นชื่ออื่น (เช่น `\\MAIN-PC\C$\RO\web`) ให้ใช้ path นั้นเป็น `-Source`; ต้องเข้าถึง share ได้ (มีสิทธิ์อ่าน) และเครื่องหลักต้องเปิด File and Printer Sharing / SMB
- ถ้าเรียก `.ps1` ตรง ๆ แล้วขึ้น `running scripts is disabled on this system` ให้ใช้ `.bat` wrapper หรือ `powershell -NoProfile -ExecutionPolicy Bypass -File .\deploy\pull-from-main.ps1 ...`

- ปลายทางเริ่มต้น: `web` → `D:\GAME\RO\web-client-poc`, `gateway` → `D:\GAME\RO\ws-gateway` (กำหนดเองได้ด้วย `-Destination`)
- **ไม่ดึงกลับโดยอัตโนมัติ** (กัน dev พัง):
  - `assets\` (20 GB; และถ้าเครื่องหลัก stage แบบ `--maps=...` เฉพาะบาง map `assets\maps\index.json` จะมีแค่ไม่กี่ map — ดึงกลับมาจะทำให้ manifest ของ dev หายไป 1,040 maps) — ถ้าจำเป็นใช้ `-IncludeAssets` หรือ copy เฉพาะโฟลเดอร์ map ที่เพิ่มใหม่
  - `js\config.js` (เครื่องหลักอาจตั้ง `gatewayUrl` เป็นของ production; ฝั่ง dev ควรเป็น `''` = auto) — ถ้าเครื่องหลักแก้ config ไว้ ให้ copy เอง
  - `node_modules\`, `port.txt`, `*.log`, `docs\`, `tools\`, `reference\`
  - ไฟล์ที่ **บนเครื่องนี้ใหม่กว่า** (`/XO`) — กันงาน dev ที่ยังไม่ upload ถูกทับ; ถ้าต้องการให้เครื่องหลักชนะจริง ๆ ใส่ `-Force`
- ไม่มีการลบไฟล์ฝั่ง dev (robocopy `/E` ไม่มี `/MIR`) — ไฟล์ที่มีเฉพาะใน dev (`README.md`, `docs/`, `start-server.bat` ฯลฯ) อยู่ครบ
- หลังดึง `web`: ถ้ามีไฟล์ใหม่บนเครื่องหลัก (เช่น `js/foo.js`) มันจะมาอยู่ใน `web-client-poc/` ตามชื่อเดิม — ถ้าเป็น path นอกเหนือจาก `js/`, `api/`, `index.html` ให้ตรวจว่าเป็นไฟล์ runtime ที่ควรเก็บใน repo หรือไม่
- **ควร backup ก่อนดึงทุกครั้ง** ถ้ายังไม่มี git: copy โฟลเดอร์ `js`, `api`, `index.html`, `server.js` เก็บไว้ หรือเริ่มใช้ git กับไฟล์โค้ด (ไม่รวม `assets/` ซึ่งเป็นไฟล์ generate) เพื่อเทียบ/ย้อนกลับได้ง่ายกว่า robocopy
- ลำดับการทำงานที่แนะนำเมื่อต้องสลับไปมา: แก้บนเครื่องนี้ → stage + upload → ถ้ามีแก้บนเครื่องหลัก → `pull-from-main.bat -DryRun` → ตรวจรายการ → `pull-from-main.bat` → แก้ต่อ → stage + upload รอบถัดไป
- ทดสอบแล้ว (กับโฟลเดอร์ staged จำลองเป็นเครื่องหลัก): `-DryRun` ไม่เขียนไฟล์; `index.html`, `js/main.js`, ไฟล์ใหม่ (`js/new-from-main.js`) ถูกดึงลงมา; `js/config.js` และ `assets/maps/index.json` ของ dev ไม่ถูกแตะ; ไฟล์ที่ฝั่ง dev ใหม่กว่าถูกข้าม (คงเวอร์ชัน dev) จนกว่าจะใส่ `-Force`; `port.txt`/`node_modules` ของ gateway ไม่ถูกแตะ; `-Source` ผิด → ขึ้น `ERROR: Source not found` exit 2

## 8) อาการที่พบบ่อย

| อาการ | สาเหตุ/วิธีแก้ |
|---|---|
| `เชื่อมต่อ gateway ไม่สำเร็จ (ws://... )` | gateway ไม่ได้รัน / URL ผิด / firewall ปิด 8096 / reverse proxy ไม่ได้ตั้ง `/ws` |
| `เชื่อมต่อเซิร์ฟเวอร์เกมไม่สำเร็จ (ip:6900)` | gateway ต่อ rAthena ไม่ได้ — เช็ก rAthena รันอยู่, firewall, `--host`/`--login-port` |
| `เชื่อมต่อเซิร์ฟเวอร์ตัวละคร/แผนที่ไม่สำเร็จ (ip:port)` | char/map server ไม่พร้อม หรือพอร์ต/IP ที่โฆษณาไม่ตรง — ดู log gateway |
| เปิดผ่าน https แล้วค้าง `กำลังเชื่อมต่อ…` | reverse proxy ไม่ส่ง WebSocket upgrade หรือ `gatewayUrl` ชี้ผิด |
| `โหลดแผนที่ไม่ได้: ...` | map ยังไม่ได้ stage (หรือ manifest ไม่มี) — stage ใหม่หรือใช้ `--maps=all` |
| หน้าเว็บไม่เปลี่ยนหลังอัปเดต | cache ของ browser/reverse proxy — กด Ctrl+F5 หรือเช็ก `Cache-Control` ของ `js/main.js` |

## 9) ใช้ Git + GitHub (แนะนำเมื่อแก้ทั้งสองเครื่องบ่อย)

ที่ root `D:\GAME\RO` มี `.gitignore` + `.gitattributes` เตรียมไว้แล้ว — repo เก็บ **เฉพาะซอร์สโค้ด** (~1-2 MB) ส่วน `web-client-poc/assets/` (20 GB), `Ragnarok-Portable/`, `tmp/`, `backup/`, `tools/nodejs/`, `node_modules/`, `ws-gateway/port.txt`, `packet-capture/logs/`, `docs/*.png` ถูก ignore

### ติดตั้ง + ตั้งค่าครั้งแรก (เครื่องนี้ยังไม่มี git)

```powershell
winget install --id Git.Git -e --source winget        # Git for Windows (มี Credential Manager)
winget install --id GitHub.cli -e --source winget     # (ตัวเลือก) gh CLI
# เปิด terminal ใหม่ แล้ว:
git config --global user.name  "Your Name"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
```

### สร้าง repo + push ขึ้น GitHub

```powershell
cd D:\GAME\RO
git init
git add .
git status                 # ตรวจว่าไม่มี assets/, Ragnarok-Portable/, tmp/, backup/, node_modules/ ถูก stage
git commit -m "Initial commit: RO web client POC + ws-gateway + deploy scripts"
git branch -M main
# สร้าง repo บน GitHub (แนะนำ Private) แล้ว:
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
# หรือใช้ gh: gh auth login ; gh repo create <repo> --private --source . --remote origin --push
```

- HTTPS push ครั้งแรก Git Credential Manager จะเปิดเบราว์เซอร์ให้ล็อกอิน GitHub (ถ้าใช้ PAT ให้ใช้ fine-grained token สิทธิ์ Contents: Read/Write)
- ทางเลือก SSH: `ssh-keygen -t ed25519 -C "you@example.com"` → เพิ่ม `~/.ssh/id_ed25519.pub` ที่ GitHub Settings → SSH keys → ใช้ remote `git@github.com:<user>/<repo>.git`
- ตรวจขนาด repo หลัง commit: `git count-objects -vH` (ควรไม่กี่ MB) — **ห้าม** commit ไฟล์ >100 MB (GitHub ปฏิเสธ) หรือ `assets/`
- ถ้าเผลอ commit ไฟล์ใหญ่/ความลับ: `git rm --cached <file>` + commit, ถ้าเข้า history แล้วใช้ `git filter-repo`/BFG ล้าง และเปลี่ยนรหัสผ่าน/token ที่หลุดทันที

### โครงสร้างบนเครื่องหลัก (แทน stage + robocopy สำหรับโค้ด)

```powershell
# ครั้งแรก: clone repo (เฉพาะโค้ด) แล้ววาง assets ที่ ignore ไว้ข้างใน
git clone https://github.com/<user>/<repo>.git C:\RO\repo
# copy assets จากเครื่องนี้ (20 GB ครั้งเดียว; ภายหลัง copy เฉพาะเมื่อเพิ่ม/แก้ map)
robocopy \\DEV-PC\RO\assets C:\RO\repo\web-client-poc\assets /E /Z /MT:8

# เสิร์ฟเว็บจาก checkout นี้ (assets ถูก ignore จึงไม่ถูก git pull แตะ)
#   web root = C:\RO\repo\web-client-poc
# gateway:
cd C:\RO\repo\ws-gateway
npm ci
node server.js --host 43.254.133.235 --bind 127.0.0.1
```

- อัปเดตโค้ดบนเครื่องหลัก: `cd C:\RO\repo; git pull` → static (js/index.html/api) มีผลทันทีหลัง refresh; ถ้า `server.js` เปลี่ยนค่อย restart gateway
- อย่าแก้ `js/config.js` บนเครื่องหลัก (tracked) — ใช้ auto-detect หรือ `?gw=...`; ถ้าจำเป็นต้องแก้บนเครื่องหลักให้ commit แล้ว push กลับมาแทน
- ถ้าเครื่องหลักต้องรัน `stage-deploy.js` อยู่ ก็ stage จาก `C:\RO\repo` ได้ (`node deploy\stage-deploy.js ...`) โดย assets ยังใช้ตัวที่ copy ไว้

### ลำดับงานที่แนะนำ (solo dev)

1. `git pull` ก่อนเริ่มงาน (ถ้ามีการแก้จากเครื่องหลัก)
2. แก้บนเครื่องนี้ → ทดสอบ → `git add -p` / `git commit -m "..."` (commit เล็ก ๆ ต่อฟีเจอร์)
3. `git push` → บนเครื่องหลัก `git pull` (หรือใช้ branch `main` = เวอร์ชันที่ deploy จริง, ทำงานบน `dev` แล้ว merge เข้า `main` เมื่อทดสอบผ่าน)
4. งานใหญ่/เสี่ยง: สร้าง branch `feature/<ชื่อ>` → commit → push → merge เข้า `main` (หรือเปิด Pull Request บน GitHub)
5. ติดป้ายเวอร์ชันที่ deploy: `git tag -a v0.2.0 -m "..."` ; `git push --tags` + สร้าง Release บน GitHub (แนบโน้ตการเปลี่ยนแปลง)

### สิ่งที่ไม่ควรขึ้น GitHub (`.gitignore` กันไว้แล้ว)

| ไฟล์/โฟลเดอร์ | เหตุผล |
|---|---|
| `web-client-poc/assets/` | 20 GB สร้างใหม่จาก `data.grf` ด้วย `tools/build-*.js`; GitHub ไม่เหมาะกับไฟล์ชุดนี้ |
| `Ragnarok-Portable/` | rAthena/ไคลเอนต์/GRF/DB + config อาจมีรหัสผ่านฐานข้อมูล — ห้ามขึ้น repo |
| `backup/*.sql` | ข้อมูลบัญชี/ตัวละคร |
| `tmp/`, `tools/nodejs/`, `node_modules/` | ไฟล์รันไทม์/ดึงใหม่ได้ (`npm ci`) |
| `packet-capture/logs/`, `packet-capture/backup/` | แพ็กเก็ต/สำเนา config ในเครื่อง |
| `docs/*.png` (105 MB) | ภาพหน้าจอประกอบ; ถ้าต้องการเก็บใน repo ใช้ Git LFS หรือย่อขนาดก่อน (docs/*.md, *.txt ยัง track) |
| `ws-gateway/port.txt`, `*.log`, `.env*` | ค่าเฉพาะเครื่อง/ความลับ |

> หมายเหตุ: `web-client-poc/reference/` เป็นโค้ดอ้างอิง (มีขนาดเล็ก) เก็บใน repo ได้ แต่ถ้าจะเปิด repo เป็น Public ให้ตรวจ license ของไฟล์เหล่านั้นก่อน; repo แนะนำเป็น **Private** + เชิญผู้ร่วมงานผ่าน Settings → Collaborators
