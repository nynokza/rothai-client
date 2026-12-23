# RO WebSocket Gateway (ขั้น B1)

ตัวกลาง **WebSocket ↔ TCP** สำหรับ RO Web Client POC
รันด้วย Node.js (portable: `D:\GAME\RO\tools\nodejs\node.exe`, v26.15.0 LTS) + แพ็กเกจ `ws`

## วิธีรัน

ดับเบิลคลิก `start-gateway.bat` (หรือรัน `node server.js` ในโฟลเดอร์นี้)

ค่าเริ่มต้นฟังที่ `127.0.0.1:8096` และ bridge ไป **เซิร์ฟเวอร์เกม `43.254.133.235`** (login 6900 / char 6121 / map 5121)

เปลี่ยนปลายทางได้โดยไม่ต้องแก้โค้ด:
- `start-gateway.bat 8096 127.0.0.1` — กลับไปใช้ Emulator ในเครื่อง (หรือ `node server.js --host 127.0.0.1`)
- `set RO_TARGET_HOST=1.2.3.4` / `RO_LOGIN_PORT` / `RO_CHAR_PORT` / `RO_MAP_PORT` (หรือ `--host`, `--login-port`, `--char-port`, `--map-port`)
- ต่อ connection ระบุปลายทางเองได้จาก client: `ws://127.0.0.1:8096/?server=char&host=1.2.3.4&port=6121` (client ใช้ IP/port ที่ login-server / char-server โฆษณามาใน `AC_ACCEPT_LOGIN` / `HC_NOTIFY_ZONESVR`; host ที่ไม่ถูกรูปแบบหรือไม่อยู่ใน allowlist จะถูกเมินแล้วใช้ target host เดิม)
- `RO_TARGET_TIMEOUT_MS` / `--timeout-ms` — เวลารอ TCP connect (default 8000ms; กันเบราว์เซอร์ค้างรอ OS timeout ~21 วิ เมื่อเซิร์ฟเวอร์ปลายทางไม่ตอบ)
- `RO_GATEWAY_BIND` / `--bind` — interface ที่ฟัง (default `127.0.0.1`; ใช้ `0.0.0.0` เมื่อให้เครื่องอื่นต่อตรงโดยไม่มี reverse proxy)
- `RO_ALLOWED_HOSTS` / `--allowed-hosts` — รายการ host เพิ่มเติม (คั่นด้วย `,`) ที่ client ขอผ่าน `?host=` ได้ นอกเหนือจาก target host; `*` = อนุญาตทุก host (ไม่แนะนำเมื่อเปิดสู่สาธารณะ)
- `RO_ALLOWED_ORIGINS` / `--allowed-origins` — allowlist ของ `Origin` header (เช่น `https://ro.example.com`) เพื่อกันเว็บอื่นเปิด WebSocket มาที่ gateway; เว้นว่าง = อนุญาตทุก Origin (ยังตรวจกับ client ที่ไม่ส่ง Origin เช่น script ไม่ได้)
- `start-gateway.bat 8096 43.254.133.235 0.0.0.0` — พารามิเตอร์: `[port] [target host] [bind host]`

## Deploy ขึ้นเครื่องหลัก

ดูขั้นตอนทั้งหมดใน `D:\GAME\RO\deploy\README.md` (stage → upload → รันบนเครื่องหลัก → Caddy/Nginx)

- โหมดแนะนำ (โดเมน + HTTPS): รัน `node server.js --host 43.254.133.235 --bind 127.0.0.1` หลัง reverse proxy ที่ `/ws` → client หน้า https จะต่อ `wss://<โดเมน>/ws` เอง
- โหมด LAN/ทดสอบผ่าน IP: `node server.js --host 43.254.133.235 --bind 0.0.0.0` + เปิด firewall TCP 8096 → client หน้า http จะต่อ `ws://<host เดียวกับหน้าเว็บ>:8096` เอง
- ตรวจสถานะ: `GET /health` → `bindHost`, `targets`, `allowedTargetHosts`, `allowedOrigins`, `connectTimeoutMs`, `stats`

## URL / Endpoint

| URL | ใช้ทำอะไร |
|---|---|
| `ws://127.0.0.1:8096/?server=mock` | **Mock mode** — JSON mock protocol + binary echo (ใช้ทดสอบ client โดยไม่ต้องเปิด rAthena) |
| `ws://127.0.0.1:8096/?server=login` | **Bridge** — ส่ง binary frame ดิบไป-กลับ TCP `<target host>:6900` (rAthena login-server) |
| `ws://127.0.0.1:8096/?server=char` | **Bridge** — TCP `<target host>:6121` (char-server) |
| `ws://127.0.0.1:8096/?server=map` | **Bridge** — TCP `<target host>:5121` (map-server) |
| `ws://127.0.0.1:8096/?server=char&host=<ip>&port=<port>` | **Bridge** — ระบุปลายทางต่อ connection (ใช้กับ IP/port ที่ server โฆษณา) |
| `http://127.0.0.1:8096/health` | ดูสถานะ/stats ของ gateway (JSON) — มี `targets`, `bindHost`, `allowedTargetHosts`, `allowedOrigins`, `connectTimeoutMs`, `stats` |
| `node server.js --mock-only` | ปิดโหมด bridge ทั้งหมด (mock เท่านั้น) |

## กติกาการรับส่ง
- **Bridge mode**
  - WS **binary frame** = ไบต์ของ RO packet ดิบ → gateway `socket.write()` ไป rAthena ตรง ๆ (TCP data ที่ได้กลับมาจะส่งเป็น WS binary frame)
  - WS **text JSON** = control ของ gateway เท่านั้น: `{"type":"ping","t":...}` → `{"type":"pong",...}`
  - gateway แจ้ง event เป็น text JSON: `gateway_event` (`tcp_connected`, `tcp_error`, `tcp_closed`) — `tcp_error`/`tcp_connected` มี `host`/`port` ของปลายทางที่ลองต่อด้วย
  - ระหว่าง TCP ยังไม่ connect จะ queue binary frame ไว้แล้วค่อย flush
  - ถ้าต่อ TCP ไม่สำเร็จหรือเกิน `connectTimeoutMs` → ส่ง `tcp_error` แล้วปิด WS (1011)
- **Mock mode**
  - text JSON: `hello` → `welcome`, `ping` → `pong`, `mock_login` → `login_ok`,
    `mock_chars` → `char_list`, `mock_enter` → `map_enter`, `mock_move` → `move_ack`, `echo` → `echo`
  - binary frame: echo กลับไปตรง ๆ (ทดสอบ binary transport)
- มี heartbeat `ws.ping()` ทุก 15 วินาที + ตัด client ที่ไม่ตอบ

## ทดสอบแล้ว
- `/health` → `ok: true, mode: mock+bridge, port: 8096`
- หน้า POC (`http://127.0.0.1:8095/`) แสดงสถานะ:
  `online (mock) · RTT 5ms · binary OK · handshake OK`
  และ log: welcome → binary echo OK (8 bytes) → mock login OK → char list → map_enter Prontera (156,208)
- Bridge mode ทดสอบด้วย TCP echo server ที่ 6900: ส่ง `aabbccdd` ผ่าน WS → กลับมาตรงกัน (exit 0)

## ขั้นต่อไป (B2)
ต่อ gateway โหมด bridge เข้ากับ rAthena จริง แล้วดัก packet จาก client จริง (`Ragexe`) เพื่อดู handshake ของ `PACKETVER 20250604`
