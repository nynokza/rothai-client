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
```bat
D:\GAME\RO\tools\nodejs\node.exe D:\GAME\RO\packet-capture\parse.js
```
อ่าน session ล่าสุด → เขียน `parsed.json` + สรุป:
- login: `0x0064 CA_LOGIN` → `0x0ac4 AC_ACCEPT_LOGIN` (aid, loginId1/2, sex, token, char server ip:port)
- char: `0x0065 CH_ENTER` → raw 4-byte AID + `0x082d HC_ACCEPT_ENTER2` + `0x006b HC_ACCEPT_ENTER` (CHARACTER_INFO 175B/ตัว) + `0x09a0` + `0x020d` + `0x08b9` + `0x0b72` ต่อ_page
- selected char → `0x0ac5 HC_NOTIFY_ZONESVR` (cid, map, map server ip:port)
- map: เริ่ม parse ได้บาง packet (`0x0436 CZ_ENTER`, `0x035f`, `0x0087` ฯลฯ) — packet variable-length อื่นยังต้องเพิ่มตาราง length

## Web client login
ดู `web-client-poc\js\ro-protocol.js` + แผง **RO Login (B3)** ในหน้าเว็บ (ต้องเปิด proxy + Emulator + gateway ไว้)
บัญชีทดสอบที่สร้างไว้: `webtest / webtest123` (ไม่มีตัวละคร) — หรือ `testgame / 123455` (มีตัวละคร `TestGame`) เมื่อปิด client เกมเดิมก่อน
