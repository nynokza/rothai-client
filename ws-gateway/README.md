# RO WebSocket Gateway (ขั้น B1)

ตัวกลาง **WebSocket ↔ TCP** สำหรับ RO Web Client POC
รันด้วย Node.js (portable: `D:\GAME\RO\tools\nodejs\node.exe`, v26.15.0 LTS) + แพ็กเกจ `ws`

## วิธีรัน

ดับเบิลคลิก `start-gateway.bat` (หรือรัน `node server.js` ในโฟลเดอร์นี้)

ค่าเริ่มต้นฟังที่ `127.0.0.1:8096`

## URL / Endpoint

| URL | ใช้ทำอะไร |
|---|---|
| `ws://127.0.0.1:8096/?server=mock` | **Mock mode** — JSON mock protocol + binary echo (ใช้ทดสอบ client โดยไม่ต้องเปิด rAthena) |
| `ws://127.0.0.1:8096/?server=login` | **Bridge** — ส่ง binary frame ดิบไป-กลับ TCP `127.0.0.1:6900` (rAthena login-server) |
| `ws://127.0.0.1:8096/?server=char` | **Bridge** — TCP `127.0.0.1:6121` (char-server) |
| `ws://127.0.0.1:8096/?server=map` | **Bridge** — TCP `127.0.0.1:5121` (map-server) |
| `http://127.0.0.1:8096/health` | ดูสถานะ/stats ของ gateway (JSON) |
| `node server.js --mock-only` | ปิดโหมด bridge ทั้งหมด (mock เท่านั้น) |

## กติกาการรับส่ง
- **Bridge mode**
  - WS **binary frame** = ไบต์ของ RO packet ดิบ → gateway `socket.write()` ไป rAthena ตรง ๆ (TCP data ที่ได้กลับมาจะส่งเป็น WS binary frame)
  - WS **text JSON** = control ของ gateway เท่านั้น: `{"type":"ping","t":...}` → `{"type":"pong",...}`
  - gateway แจ้ง event เป็น text JSON: `gateway_event` (`tcp_connected`, `tcp_error`, `tcp_closed`)
  - ระหว่าง TCP ยังไม่ connect จะ queue binary frame ไว้แล้วค่อย flush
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
