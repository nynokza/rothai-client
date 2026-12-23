# RO Packet Capture Proxy (ขั้น B2)

proxy สำหรับดักแพ็กเก็ตระหว่าง **client เกมจริง** กับ **rAthena** โดยไม่ต้องใช้ Wireshark/admin

## หลักการ
- client ต่อเข้า `127.0.0.1:6900` (login), `:6121` (char), `:5121` (map) → **proxy**
- proxy forward ไป **rAthena backend ที่ bind อยู่บน `127.0.0.2`** พอร์ตเดียวกัน
- rAthena ยังประกาศ `char_ip`/`map_ip` เป็น `127.0.0.1` ให้ client จึงวิ่งผ่าน proxy ครบทุกช่วง
- inter-server traffic (login↔char↔map) ใช้ `127.0.0.2` ตรง ๆ ไม่ผ่าน proxy

## วิธีใช้
1. ปิด client เกม (`3-Client.bat`) และปิดหน้าต่าง server ของ Emulator ทั้งหมด (Ctrl+C / ปิด cmd ทุกอัน)
2. ดับเบิลคลิก **`start-capture.bat`** (เปิดหน้าต่างนี้ค้างไว้)
3. เปิด `2-Emulator.bat` (หรือ `rathena-master\runserver.bat`) รอจน server พร้อม
4. เปิด `3-Client.bat` แล้วล็อกอินเข้าเกม (login → เลือกตัวละคร → เข้า map)
5. ดูไฟล์ที่ `logs\session-<วันเวลา>\`
   - `capture.log` — บรรทัดละแพ็กเก็ต: `[เวลา] [service#conn] DIR len hex`
   - `<service>_<conn>_c2s.bin` / `_s2c.bin` — raw bytes ดิบของแต่ละทิศทาง
6. เมื่อเก็บพอแล้ว ปิด proxy แล้วรัน **`restore-direct.bat`** เพื่อคืน config กลับโหมดปกติ (ต่อตรง 127.0.0.1)

## Config ที่ถูกแก้ (สำรองไว้ใน `backup\`)
| ไฟล์ | ค่าที่แก้ |
|---|---|
| `login_athena.conf` | `bind_ip: 127.0.0.2` |
| `char_athena.conf` | `login_ip: 127.0.0.2`, `bind_ip: 127.0.0.2` (คง `char_ip: 127.0.0.1`) |
| `map_athena.conf` | `char_ip: 127.0.0.2`, `bind_ip: 127.0.0.2` (คง `map_ip: 127.0.0.1`) |

แก้ทั้งชุด `Ragnarok-Portable\Ragnarok\Emulator\conf` และ `Ragnarok-Portable\rathena-master\conf`

## ทดสอบ proxy
ทดสอบด้วย TCP echo server ที่ `127.0.0.2:15997` + proxy listen `127.0.0.1:15997`:
ส่ง `aabbcc` → echo กลับ `aabbcc`, ได้ไฟล์ `capture.log`, `test_1_c2s.bin`, `test_1_s2c.bin` ถูกต้อง

> หมายเหตุ: `capture.log` เป็น hex ของข้อมูลดิบตามที่รับมาในแต่ละ `data` event (TCP อาจรวม/แบ่งแพ็กเก็ตได้)

## Parser (B3)
```powershell
# session ล่าสุด
D:\GAME\RO\tools\nodejs\node.exe D:\GAME\RO\packet-capture\parse.js

# ระบุ session + ดูรายละเอียดทุกแพ็กเก็ต
D:\GAME\RO\tools\nodejs\node.exe D:\GAME\RO\packet-capture\parse.js D:\GAME\RO\packet-capture\logs\session-20261223-212456 --verbose
```
ใช้ตารางความยาวแพ็กเก็ตร่วมกับ web client (`web-client-poc\js\ro-protocol.js` → `FIXED_LENGTH` / `LEN_AT_2`) สำหรับ S→C และตาราง C→S ของ client จริงใน `parse.js` — แต่ละ stream ถูก split เป็นแพ็กเก็ตครบ (ไม่เหลือ unknown/trailing) เขียนไฟล์ในโฟลเดอร์ session:
- `parsed.json` — ทุกแพ็กเก็ต (opcode, ชื่อ, offset, length, decoded เฉพาะ login/char/ไอเทม/การเคลื่อนที่-แอ็กชัน)
- `opcode-report.json` / `report.txt` — สรุปความถี่/ไบต์ต่อ opcode ต่อ stream (อ่านง่าย)
- console แสดงตาราง opcode ต่อ stream; `--verbose` แสดงทุกแพ็กเก็ตพร้อม decoded

ผลกับ `session-20261223-212456` (real client 2025-06-04):
- login/char/map ทุก stream: unknown = 0, trailing = 0
  - `map_1_c2s` 51 แพ็กเก็ต / 265B, `map_1_s2c` 438 / 24,126B
  - `map_2_c2s` 630 / 3,378B, `map_2_s2c` 2,377 / 89,606B
- login: `0x0acf CT_AUTH` → `0x0ae3` → `0x0064 CA_LOGIN` → `0x0ac4 AC_ACCEPT_LOGIN`
- char: `0x0065 CH_ENTER` → raw AID + `0x082d` + `0x006b` (CHARACTER_INFO 175B) + `0x09a0` + `0x020d` + `0x08b9` + `0x0b72` + `0x0ac5`
- map C→S ที่เจอบ่อย: `0x035f` move (240), `0x0360` tick (61), `0x00b9` NPC next (47), `0x0368` char name (46), `0x0361` dir (41), `0x00bb` status up (23), `0x0437` action (22), `0x00b8` NPC menu (22), `0x0362` take/drop item (11), `0x0439` use item (5), `0x0112` skill up (9), `0x0438` use skill (1), `0x0447` cancel, `0x00ab` unequip
- length table ของ web client ถูกเพิ่ม opcode ที่เจอใน capture (เช่น `0x0a30`, `0x0983`, `0x0b1a`, `0x0147`, `0x0196`, `0x0229`, `0x07fa`, `0x0b6e`, `0x09f9`, `0x08fe`, `0x09fa`) เพื่อไม่ให้ stream desync กับ server จริง

## Web client login
ดู `web-client-poc\js\ro-protocol.js` + แผง **RO Login (B3)** ในหน้าเว็บ (ต้องเปิด proxy + Emulator + gateway ไว้)
บัญชีทดสอบที่สร้างไว้: `webtest / webtest123` (ไม่มีตัวละคร) — หรือ `testgame / 123455` (มีตัวละคร `TestGame`) เมื่อปิด client เกมเดิมก่อน
