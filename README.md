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
│  ├─ register.php                  # หน้าสมัครสมาชิก (เขียนลงตาราง login ของ rAthena)
│  ├─ api\char-stats.php            # อ่านค่า STR/AGI/VIT/INT/DEX/LUK สำหรับหน้าเลือกตัวละคร
│  ├─ js\                           # main.js, ro-protocol.js, net.js, gl-renderer.js, ...
│  ├─ tools\                        # สคริปต์ build asset/แผนที่/วาร์ปจากไคลเอนต์ RO
│  ├─ docs\                         # เอกสาร missing-maps.md/.txt
│  └─ reference\                    # โค้ดอ้างอิงตัวโหลดโมเดล/สไปรต์
└─ ws-gateway\                      # WebSocket <-> TCP bridge (login 6900 / char 6121 / map 5121)
   ├─ server.js
   ├─ package.json / package-lock.json
   ├─ README.md
   └─ start-gateway.bat
```

### ไม่ได้อยู่ใน repository (ต้องเตรียมเองบนเครื่องเซิร์ฟเวอร์)

| ส่วน | ตำแหน่งในเครื่อง | หมายเหตุ |
|---|---|---|
| Assets เกม | `web-client-poc\assets\` | maps, entities, sprite, textures, ui, items, weapons (~20 GB) — สร้างด้วย `web-client-poc\tools\` จากไคลเอนต์ RO |
| rAthena | `rathena-master\` | เซิร์ฟเวอร์ login/char/map + config + build |
| Runtime | `Ragnarok\Server\bin\php\PHP-8.4.18\php.exe`, `tools\nodejs\node.exe`, `Ragnarok\Server\laragon.exe` | PHP, Node.js, Laragon/MySQL |
| ฐานข้อมูล | MySQL/MariaDB ที่ `127.0.0.1:3306` ฐาน `ragnarok` | มี schema/ข้อมูลจาก `db\ragnarok.sql` |
| Logs | `logs\` | สร้างอัตโนมัติตอน `start-game.bat` |

## การติดตั้ง (ฝั่งเซิร์ฟเวอร์ Windows)

1. วางโปรเจกต์ที่ `C:\RO` (หรือแก้ path ใน `game-ctl.ps1` ให้ตรงกับเครื่อง)
2. ติดตั้ง/วาง runtime ให้ครบตามตารางด้านบน (PHP 8.4, Node.js + `npm install` ใน `ws-gateway`, MariaDB, rAthena ที่ build แล้ว)
3. ตั้งค่า rAthena (`rathena-master\conf\`):
   - `login_athena.conf`: `new_account: yes`, `use_MD5_passwords: no` (ให้ `register.php` เก็บรหัสผ่านตรงกับที่ login-server ตรวจ)
   - `inter_athena.conf` / `map_athena.conf` / `char_athena.conf`: ชี้ IP ภายในเป็น `127.0.0.1`, DB port `3306`, ฐาน `ragnarok`
   - `battle\player.conf`: `quest_skill_learn: yes` (ถ้าต้องการให้ Novice เรียน `NV_FIRSTAID` / `NV_TRICKDEAD` ผ่านระบบอัปสกิล — มีคำเตือนในไฟล์ config เรื่อง quest skill reset)
4. รัน `start-game.bat` (หรือ `powershell -ExecutionPolicy Bypass -File C:\RO\game-ctl.ps1 start`)

### สคริปต์ควบคุมเซิร์ฟเวอร์

| ไฟล์ | การทำงาน |
|---|---|
| `start-game.bat` | ตรวจ/เปิด MySQL (ผ่าน Laragon ถ้ายังไม่รัน) → login-server (6900) → char-server (6121) → map-server (5121) → PHP (8095) → gateway (8096) แล้วตรวจ HTTP/gateway |
| `stop-game.bat` | ปิด gateway → PHP → map → char → login (ไม่ปิด MySQL/Laragon โดยตั้งใจ) |
| `restart-game.bat` | ปิดแล้วเปิดใหม่ทั้งหมด |
| `status-game.bat` | แสดงสถานะทุกพอร์ต/PID และ URL ที่ใช้เล่น |

- เซิร์ฟเวอร์ทำงานแบบ hidden window — ปิดหน้าต่าง `.bat` ได้เลย
- log อยู่ที่ `C:\RO\logs\` (`login|char|map|web|gateway` `.out.log` / `.err.log`)
- `game-ctl.ps1` ตรวจชื่อ process/command line ก่อนปิด เพื่อไม่ให้ไปยุ่งกับโปรแกรมอื่นที่ใช้พอร์ตเดียวกัน

## การเข้าเล่น

- ในเครื่อง: `http://127.0.0.1:8095/`
- ผ่านอินเทอร์เน็ต: `http://<PUBLIC_IP>:8095/` (ต้อง forward TCP 8095 และ 8096 ที่ router/firewall)
- สมัครสมาชิก: `http://<PUBLIC_IP>:8095/register.php`
- WebSocket gateway (client): ต่ออัตโนมัติจาก URL ของหน้าเว็บ — หน้า `http` ใช้ `ws://<host เดียวกัน>:8096`, หน้า `https` ใช้ `wss://<host>/ws` (reverse proxy → gateway) ; override ด้วย `?gw=8097` / `?gw=wss://domain/ws` / `?gw=host:port` หรือ `gatewayUrl` ใน `web-client-poc\js\config.js`
- WebSocket gateway (server): `ws-gateway\server.js` — `--host <ip>` target rAthena (default `43.254.133.235`), `--bind <ip>` (default `127.0.0.1`; `0.0.0.0` = เปิดรับจากภายนอก), `--timeout-ms` (default 8000), `--allowed-hosts`, `--allowed-origins`, per-connection `?host=&port=` ; `start-gateway.bat [port] [target host] [bind host]`
- `game-ctl.ps1` เริ่ม gateway ด้วย `--host 127.0.0.1 --bind 0.0.0.0` (rAthena อยู่เครื่องเดียวกัน + ให้ client ต่อจากภายนอกได้) — override ด้วย `RO_TARGET_HOST` / `RO_GATEWAY_BIND` (เช่น บนเครื่อง dev ที่ bridge ไปเซิร์ฟเวอร์เกม remote: `$env:RO_TARGET_HOST='43.254.133.235'; $env:RO_GATEWAY_BIND='127.0.0.1'`)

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

- `api/char-stats.php` และ `register.php` ใช้ environment variables ในการตั้งค่าฐานข้อมูล (`RAG_DB_*` / `RO_DB_*`) ค่าเริ่มต้นคือ `127.0.0.1`, user `root`, ไม่มีรหัสผ่าน — ควรตั้งรหัสผ่าน/จำกัดสิทธิ์ในสภาพแวดล้อมจริง
- Path ภายใน `game-ctl.ps1` และสคริปต์ `.bat` อ้างอิงโครงสร้าง `C:\RO\...` — หากย้ายที่เก็บให้แก้ path เหล่านั้น
- ไฟล์ asset ทั้งหมดไม่ถูก track ใน git จึงควรสำรอง `web-client-poc\assets\` แยกต่างหาก
