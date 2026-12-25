# RO Web Game (RO-THAI Web Client)

เว็บเกม Ragnarok Online ที่ใช้ **rAthena** เป็นเซิร์ฟเวอร์หลัก ผ่าน WebSocket gateway และ PHP built-in server
รองรับทั้งเดสก์ท็อปและมือถือ (สมัครสมาชิก / ล็อกอิน / สร้างตัวละคร / เดิน-ต่อสู้-เก็บเลเวล / อัพลัพสเตตัส / อัปเลเวลสกิล / วาร์ป）

> Repository นี้เก็บ **ซอร์สโค้ดเท่านั้น** ไม่รวม asset ขนาดใหญ่ (แผนที่/สไปรต์/ไอเทม ~20 GB), ตัวเกม rAthena,
> ฐานข้อมูล และไฟล์รันไทม์ (PHP/Node/MySQL)

## โครงสร้างโปรเจกต์

```
C:\RO\
├─ start-game.bat / stop-game.bat / restart-game.bat / status-game.bat
├─ game-ctl.ps1                     # ตัวสั่งงานจริงของสคริปต์เปิด/ปิด/รีสตาร์ท/ดูสถานะ
├─ web-client-poc\                  # เว็บไคลเอนต์
│  ├─ index.html                    # UI เกมทั้งหมด (HUD, หน้าต่างสถานะ/สกิล/กระเป๋า, แชท)
│  ├─ router.php                    # front router ของ PHP built-in server (cache-busting, headers, บล็อก docs/tools/reference/.bak)
│  ├─ register.php                  # หน้าสมัครสมาชิก (เขียนลงตาราง login ของ rAthena; CSRF + honeypot + rate limit)
│  ├─ api\char-stats.php            # อ่านค่า STR/AGI/VIT/INT/DEX/LUK สำหรับหน้าเลือกตัวละคร
│  ├─ api\db-config.php             # อ่านค่า DB จาก env / C:\RO\secrets\ro-web-db.php (ไม่เก็บรหัสในโค้ด)
│  ├─ js\                           # main.js, ro-protocol.js, net.js, gl-renderer.js, ...
│  ├─ tools\                        # สคริปต์ build asset/แผนที่/วาร์ป + report-map-coverage.js
│  ├─ docs\                         # รายงาน missing-maps.md/.txt (สร้างจาก report-map-coverage.js)
│  └─ reference\                    # โค้ดอ้างอิงตัวโหลดโมเดล/สไปรต์
├─ ws-gateway\                      # WebSocket <-> TCP bridge (login 6900 / char 6121 / map 5121)
│  ├─ server.js
│  ├─ package.json / package-lock.json
│  ├─ README.md
│  └─ start-gateway.bat
├─ tools\caddy\                     # Caddy v2 (HTTPS/WSS reverse proxy, Caddyfile + data สำหรับ ACME cert)
├─ secrets\                         # รหัสผ่าน DB (อยู่นอก web root, ถูก ignore ใน git)
└─ logs\                            # log ของทุกบริการ + register.log + register-ratelimit\
```

### ไม่ได้อยู่ใน repository (ต้องเตรียมเองบนเครื่องเซิร์ฟเวอร์)

| ส่วน | ตำแหน่งในเครื่อง | หมายเหตุ |
|---|---|---|
| Assets เกม | `web-client-poc\assets\` | maps (1,046 แผนที่), entities, sprite, textures, ui, items, weapons (~20 GB) — สร้างด้วย `web-client-poc\tools\` จากไคลเอนต์ RO |
| rAthena | `rathena-master\` | เซิร์ฟเวอร์ login/char/map + config + build |
| Runtime | `Ragnarok\Server\bin\php\PHP-8.4.18\php.exe`, `tools\nodejs\node.exe`, `tools\caddy\caddy.exe`, `Ragnarok\Server\laragon.exe` | PHP, Node.js, Caddy, Laragon |
| ฐานข้อมูล | MariaDB ที่ `127.0.0.1:3306` (bind localhost เท่านั้น) ฐาน `ragnarok` | rAthena ใช้ user `rathena`, เว็บใช้ user `ro_web` (จำกัดสิทธิ์) — รหัสอยู่ใน `secrets\` และ `rathena-master\conf\inter_athena.conf` |
| Logs | `logs\` | สร้างอัตโนมัติตอน `start-game.bat` (`login|char|map|web|gateway|caddy` `.out.log`/`.err.log`) |

## การติดตั้ง (ฝั่งเซิร์ฟเวอร์ Windows)

1. วางโปรเจกต์ที่ `C:\RO` (หรือแก้ path ใน `game-ctl.ps1` ให้ตรงกับเครื่อง)
2. ติดตั้ง/วาง runtime ให้ครบตามตารางด้านบน (PHP 8.4, Node.js + `npm install` ใน `ws-gateway`, MariaDB, rAthena ที่ build แล้ว)
3. ตั้งค่า rAthena (`rathena-master\conf\`):
   - `login_athena.conf`: `new_account: yes`, `use_MD5_passwords: no` (ให้ `register.php` เก็บรหัสผ่านตรงกับที่ login-server ตรวจ)
   - `inter_athena.conf` / `map_athena.conf` / `char_athena.conf`: ชี้ IP ภายในเป็น `127.0.0.1`, DB port `3306`, ฐาน `ragnarok` — ใช้ user `rathena` (รหัสผ่านตรงกับที่ตั้งใน MariaDB)
   - MariaDB (`Ragnarok\Server\bin\mysql\MariaDB-11.8.6\my.ini`): `bind-address=127.0.0.1` และตั้งรหัสผ่าน root (เก็บใน `secrets\mariadb-root.txt`); สร้าง user `ro_web` สิทธิ์ `SELECT` บน `char` + `SELECT, INSERT` บน `login` เท่านั้น (ค่าเชื่อมต่อเว็บอยู่ใน `secrets\ro-web-db.php`)
   - Apache/Laragon เดิมถูกย้ายไปพอร์ต `127.0.0.1:8080` / `8443` เพื่อให้ Caddy ถือพอร์ต 80/443 (HTTPS + WSS reverse proxy)
   - `battle\player.conf`: `quest_skill_learn: yes` (ถ้าต้องการให้ Novice เรียน `NV_FIRSTAID` / `NV_TRICKDEAD` ผ่านระบบอัปสกิล — มีคำเตือนในไฟล์ config เรื่อง quest skill reset)
4. รัน `start-game.bat` (หรือ `powershell -ExecutionPolicy Bypass -File C:\RO\game-ctl.ps1 start`)

### สคริปต์ควบคุมเซิร์ฟเวอร์

| ไฟล์ | การทำงาน |
|---|---|
| `start-game.bat` | ตรวจ/เปิด MySQL (ผ่าน Laragon ถ้ายังไม่รัน) → login-server (6900) → char-server (6121) → map-server (5121) → PHP (8095 + `router.php`) → gateway (8096) → Caddy HTTPS/WSS (443/80) แล้วตรวจ HTTP/HTTPS/gateway |
| `stop-game.bat` | ปิด Caddy → gateway → PHP → map → char → login (ไม่ปิด MySQL/Laragon โดยตั้งใจ) |
| `restart-game.bat` | ปิดแล้วเปิดใหม่ทั้งหมด |
| `status-game.bat` | แสดงสถานะทุกพอร์ต/PID และ URL ที่ใช้เล่น (HTTPS เป็นค่าแนะนำ) |

- เซิร์ฟเวอร์ทำงานแบบ hidden window — ปิดหน้าต่าง `.bat` ได้เลย
- log อยู่ที่ `C:\RO\logs\` (`login|char|map|gateway|caddy` `.out.log` / `.err.log`; ส่วน `web.out.log` เป็น stdout ของ PHP — stderr/access log ถูกส่งเข้า `NUL` โดยตั้งใจ เพราะถ้า redirect stderr ลงไฟล์บน Windows PHP built-in server จะช้าลง ~6 วินาทีต่อ request; error ของ PHP ยังลง `Ragnarok\Server\tmp\php_errors.log` ตาม `php.ini`)
- `game-ctl.ps1` ตรวจชื่อ process/command line ก่อนปิด เพื่อไม่ให้ไปยุ่งกับโปรแกรมอื่นที่ใช้พอร์ตเดียวกัน

## การเข้าเล่น

- **ผ่านอินเทอร์เน็ต (แนะนำ): `https://43.254.133.235/`** — TLS จาก Let's Encrypt (IP certificate แบบ short-lived ผ่าน ACME profile `shortlived`, Caddy ต่ออายุอัตโนมัติ), WebSocket ใช้ `wss://43.254.133.235/ws` ผ่าน Caddy → gateway `127.0.0.1:8096`
- สมัครสมาชิก: `https://43.254.133.235/register.php`
- ในเครื่อง (localhost): `http://127.0.0.1:8095/` (หรือ `https://127.0.0.1/` จะไม่ผ่านการตรวจใบรับรองเพราะใบรับรองออกให้ IP สาธารณะ)
- ทาง HTTP เดิม (ยังใช้ได้ ไม่มี TLS): `http://43.254.133.235:8095/` (client จะต่อ `ws://43.254.133.235:8096`)
- พอร์ต TCP ที่ต้องเปิดบน firewall: `443` (HTTPS/WSS), `80` (ACME/redirect ไป HTTPS), `8095`/`8096` (HTTP เดิม), `6900`/`6121`/`5121` (rAthena)
- WebSocket gateway (client): ต่ออัตโนมัติจาก URL ของหน้าเว็บ — หน้า `http` ใช้ `ws://<host เดียวกัน>:8096`, หน้า `https` ใช้ `wss://<host>/ws` (reverse proxy → gateway) ; override ด้วย `?gw=8097` / `?gw=wss://domain/ws` / `?gw=host:port` หรือ `gatewayUrl` ใน `web-client-poc\js\config.js`
- WebSocket gateway (server): `ws-gateway\server.js` — `--host <ip>` target rAthena (default `43.254.133.235`), `--bind <ip>` (default `127.0.0.1`; `0.0.0.0` = เปิดรับจากภายนอก), `--timeout-ms` (default 8000), `--allowed-hosts`, `--allowed-origins`, per-connection `?host=&port=` ; `start-gateway.bat [port] [target host] [bind host]`
- `game-ctl.ps1` เริ่ม gateway ด้วย `--host 127.0.0.1 --bind 0.0.0.0` (rAthena อยู่เครื่องเดียวกัน + ให้ client ต่อจากภายนอกได้) — override ด้วย `RO_TARGET_HOST` / `RO_GATEWAY_BIND` (เช่น บนเครื่อง dev ที่ bridge ไปเซิร์ฟเวอร์เกม remote: `$env:RO_TARGET_HOST='43.254.133.235'; $env:RO_GATEWAY_BIND='127.0.0.1'`)
- Caddy: `tools\caddy\Caddyfile` (`https://43.254.133.235` → `/ws*` ไป `127.0.0.1:8096`, อื่นๆ ไป `127.0.0.1:8095`; เพิ่ม security headers + zstd/gzip) — cert เก็บใน `tools\caddy\data\`; log ที่ `logs\caddy.out.log` / `logs\caddy.err.log`

## ระบบเกมที่สำคัญ (ฝั่งไคลเอนต์)

- **Stat allocation**: ปุ่ม `+` ที่ STR/AGI/VIT/INT/DEX/LUK ส่ง `CZ_STATUS_CHANGE (0x00bb)` → เซิร์ฟเวอร์ตอบ `0x00bc`, `0x0141`, `0x00be` (ต้นทุนถัดไป), `0x00b0` (แต้มคงเหลือ) — server-authoritative ทั้งหมด
- **Skill upgrade**: ปุ่ม `⬆ อัปเลเวล` ส่ง `CZ_UPGRADE_SKILLLEVEL (0x0112)` → `0x010e`, `SP_SKILLPOINT`, `0x010f` — สกิล Lv.0 ใช้ไม่ได้จนกว่าจะอัปเลเวล
- **EXP/Level up**: แสดง Base/Job EXP และแจ้งเลเวลอัพเมื่อกำจัดมอนสเตอร์
- **มือถือ**: หน้าต่าง Status/Skills/Inventory เป็น bottom sheet เหนือปุ่ม MENU เปิดได้ทีละหน้าต่าง

## เทคโนโลยี

- Vanilla JavaScript + WebGL/Canvas2D (ไม่ใช้ bundler)
- RO packet protocol เขียนเองใน `js/ro-protocol.js`
- WebSocket gateway: Node.js + `ws`
- Backend: rAthena (C++) + MariaDB + PHP

## หมายเหตุ

- `api/char-stats.php` และ `register.php` ใช้ `api/db-config.php` อ่านค่าเชื่อมต่อจาก env (`RO_DB_*` / `RAG_DB_*`) หรือไฟล์ `C:\RO\secrets\ro-web-db.php` (อยู่นอก web root และไม่ถูก track ใน git) — บัญชี `ro_web` มีสิทธิ์แค่ `SELECT` บน `char` และ `SELECT, INSERT` บน `login` เท่านั้น; MariaDB bind `127.0.0.1` และ root มีรหัสผ่านแล้ว
- `register.php` มี CSRF token (PHP session), honeypot field, ตรวจเวลาส่งฟอร์มขั้นต่ำ, จำกัดจำนวนครั้งต่อ IP (5 ครั้ง/10 นาที, 20 ครั้ง/ชั่วโมง — เก็บสถานะที่ `logs\register-ratelimit\`), ตรวจรหัสผ่าน 6–32 ตัว และบันทึก `logs\register.log`
- `router.php` (PHP built-in server router): ใส่ `?v=<filemtime>` ให้ script/CSS ใน `index.html`, ส่ง `Cache-Control: no-store` + `X-Content-Type-Options`/`X-Frame-Options`/`Referrer-Policy`, และตอบ 404 กับ `docs/`, `tools/`, `reference/`, `README.md`, `router.php`, `api/db-config.php`, ไฟล์ `.bak*`/`.log`/`.json` นอก `assets/` — ไฟล์ `.bak` เดิมถูกย้ายไป `backup\_legacy-baks\` แล้ว
- รายงานแผนที่/วาป: `node tools/report-map-coverage.js` (ใน `web-client-poc`) สร้าง `docs/missing-maps.md` / `.txt` และ `assets/maps/coverage-report.json` — ปัจจุบัน build ครบ 1,046 แผนที่ / 3,631 วาป; แผนที่ที่ map-server โหลดแต่ยังไม่มี asset มี 242 แผนที่ (ส่วนใหญ่เป็นแผนที่ทดสอบ/WoE/PvP/instance ดูรายการในไฟล์รายงาน)
- Path ภายใน `game-ctl.ps1` และสคริปต์ `.bat` อ้างอิงโครงสร้าง `C:\RO\...` — หากย้ายที่เก็บให้แก้ path เหล่านั้น
- ไฟล์ asset ทั้งหมดไม่ถูก track ใน git จึงควรสำรอง `web-client-poc\assets\` แยกต่างหาก
