# RO Web Client — POC (ขั้น A: แผนที่ + ตัวละคร + เดินได้)

ทดลองเขียน web client สำหรับ Ragnarok Online:
- อ่าน `prontera.gnd` (พื้นแผนที่) + texture BMP 12 ไฟล์ → render top-down ด้วย Canvas2D
- อ่าน `prontera.gat` (ระดับความสูง/ช่องเดินได้) ใช้เป็นตาราง walkable
- ตัวละคร **Archer ชาย** ประกอบจาก body (`궁수_남`) + head (`2_남`) ด้วย `.spr` + `.act`
- **แอนิเมชัน idle / walk 8 ทิศทาง** (action 0–7 = idle, 8–15 = walk ตามทิศ S,SW,W,NW,N,NE,E,SE)
- **คลิกเพื่อเดิน** ด้วย A* บน GAT (เลี่ยงช่อง blocked, ไม่ตัดมุม, smooth เส้นทางด้วย line-of-sight)
- ลากเพื่อเลื่อนแผนที่, ล้อเมาส์ซูม, มี marker จุดหมาย + จุด waypoint

ยังไม่ต่อกับ rAthena — เป็น POC ฝั่ง client ล้วน (ขั้นต่อไปคือ WebSocket gateway + packet)

## วิธีรัน

1. เปิด WebSocket gateway (ขั้น B1) — ดับเบิลคลิก `D:\GAME\RO\ws-gateway\start-gateway.bat`
   (หรือ `D:\GAME\RO\tools\nodejs\node.exe server.js` ในโฟลเดอร์ `ws-gateway`)
   ค่าเริ่มต้น bridge ไปเซิร์ฟเวอร์เกม **`43.254.133.235`** (login 6900 / char 6121 / map 5121) — ถ้าจะเล่นกับ Emulator ในเครื่องให้รัน `start-gateway.bat 8096 127.0.0.1` (ดู Phase 13)
2. ดับเบิลคลิก `start-server.bat` (PHP built-in server จาก Laragon) แล้วเปิด <http://127.0.0.1:8095/>
   (client หา gateway อัตโนมัติจาก host ของหน้าเว็บ: http → `ws://<host>:8096`, https → `wss://<host>/ws`; override ได้ที่ `js/config.js` หรือ `?gw=` — ดู Phase 14)

```bat
"D:\GAME\RO\Ragnarok-Portable\Ragnarok\Server\bin\php\PHP-8.4.18\php.exe" -S 127.0.0.1:8095 -t "D:\GAME\RO\web-client-poc"
```

## B1: WebSocket Gateway + `js/net.js`

- `js/net.js` — `ROGateway` class: ต่อ WebSocket, ส่ง/รับ JSON control (`ping`/`pong`, `gateway_event`), ส่ง/รับ binary frame (RO packet), วัด RTT, auto-reconnect
- หน้าเว็บจะ auto-connect ไป `ws://127.0.0.1:8096/?server=mock` และทดสอบอัตโนมัติ:
  hello → welcome → binary echo (8 bytes) → mock_login → mock_chars → mock_enter (Prontera 156,208)
- แสดงผลที่แผงมุมซ้ายล่าง: `online (mock) · RTT x ms · binary OK · handshake OK`
- ถ้าไม่ได้เปิด gateway จะขึ้น `offline — retrying in 3s` แล้วลองใหม่ทุก 3 วินาที (แผนที่ยังเล่นได้ปกติ)
- โหมด bridge สำหรับต่อ rAthena จริง: `?server=login|char|map` (binary frame = RO packet ดิบ ผ่าน TCP 6900/6121/5121) — ดู `ws-gateway\README.md`

## Phase 5 — Warp (map transition) + Entity sync (other players / monsters / NPCs)
- **Warp / map transition**
  - `js/ro-protocol.js`: `parseZCNpcackMapMove(b)` → `0x0091 ZC_NPCACK_MAPMOVE` (map[16], x.W, y.W, 22B), `parseZCNpcackServerMove(b)` → `0x0092` / `0x0ac7 ZC_NPCACK_SERVERMOVE` (ip/port/domain), แก้ `0x0091` ใน `FIXED_LENGTH` จาก 18 → 22
  - `js/main.js` `onServerWarp(w)`: รับ 0x0091/0x0092/0x0ac7 → ถ้าเป็นคนละ map จะ `loadMap()` โหลด GND/GAT/textures/models/minimap ใหม่ + เคลียร์ entity แล้วส่ง `CZ_NOTIFY_ACTORINIT 0x007d` ให้ server spawn ของใหม่; ถ้าเป็น map เดิม (rewarp หลัง login / วาร์ปใน map) แค่ย้ายตำแหน่ง player + กล้อง แล้วส่ง 0x7d (ไม่โหลด asset ซ้ำ)
  - Login flow จริง: `ZC_ACCEPT_ENTER2` → ส่ง 0x7d → server ตอบ `0x0091` rewarp (izlude_b เดิม) → client ส่ง 0x7d อีกครั้ง → server ส่งชุด spawn (`0x09ff` NPC รอบตัว, status `0x00b0`/`0x0acb`, inventory, hotkey ฯลฯ)
  - ทดสอบจริงด้วย GM `@warp prontera 150 150` แล้ว `@warp izlude_b 160 67` → โหลด prontera (legacy GND 156×196) แล้วกลับ izlude_b พร้อม entity ครบ (ภาพ `docs/ui-game-warp-prontera.png`, `docs/ui-game-warp-back.png`)
- **Entity sync (ผู้เล่น/มอนสเตอร์/NPC อื่น)**
  - `js/ro-protocol.js`:
    - `parseEntitySpawn(b)` → `0x09ff ZC_NOTIFY_STANDENTRY11` (108B), `0x09fe ZC_NOTIFY_NEWENTRY11` (107B), `0x09fd ZC_NOTIFY_MOVEENTRY11` (114B, walking + MoveData WBUFPOS2) — layout ตาม PACKETVER 20211103: AID, GID, speed, job, head, weapon, shield, accessory, HP/maxHP, name[24], PosDir/MoveData
    - `parseZCNotifyMove` (`0x0086`, 16B), `parseZCStopMove` (`0x0088`, 10B), `parseZCNotifyVanish` (`0x0080`, 7B), `parseZCChangeDirection` (`0x009c`, 9B), `parseZCSpriteChange` (`0x01d7`, 15B)
    - `parseZCLongLongParChange` (`0x0acb`, 12B EXP 64-bit), `parseZCShortcutKeyList` (`0x0b20`, 271B → เติม hotbar จาก shortcut จริงของ server)
    - เพิ่ม packet length table ครบสำหรับชุด load: `0x0ade` (6B weight limit — ไม่ใช่ actor info), `0x099b`, `0x0141`, `0x013a`, `0x00bd`, `0x00be`, `0x02c9`, `0x02da`, `0x02d9`, `0x0446`, `0x0b0b`, `0x0b20`, และ LEN_AT_2: `0x09fd/0x09fe/0x09ff`, `0x010f`, `0x0b08/0x0b09/0x0b39/0x0b8d`, `0x0a9b`, `0x0201`
  - `js/main.js`: `entities` Map (aid → state), `upsertEntityFromSpawn`, `onEntityMove` (0x0086) / `setEntityMove` ( interpolate ตาม speed ms ต่อเซลล์), `onEntityStop`, vanish (`0x0080`), change dir (`0x009c`), `updateEntities(dt)` ใน frame loop
  - `drawEntities(W,H)`: ผู้เล่นอื่น (`objecttype 0`) วาดด้วย sprite archer body+head + ชื่อ; NPC (`objecttype 6`) / มอน (`objecttype 5`) วาดเป็น placeholder สีแยกประเภท + ชื่อ + HP bar (ยังไม่มีไฟล์ sprite มอน/NPC จาก GRF) เรียงตามระยะ, player name tag ใต้ตัวละคร
  - Minimap: marker ใช้ world size = `gat.width × gat.height` (268×300) ถูกต้องแล้ว + จุดสีของผู้เล่นอื่น (ฟ้า) / มอน (แดง) / NPC (ทอง); คลิก minimap ใช้ `findBudgetedTarget()` (BFS ≤15 ก้าวบน GAT) หาเซลล์เดินได้ใกล้จุดคลิกที่สุดเพื่อไม่ให้ server reject
  - ทดสอบ: login → entities มี NPC รอบตัว (`Scamp#iz_b` ฯลฯ) แสดงในโลก 3D + minimap; synthetic `0x09fd` walking packet (PC `SyncTest`) เดินจาก (160.5,67.5) → (163.5,67.5) ตามเวลา; ภาพ `docs/ui-game-entities.png`
- **Chat (ยืนยันโปรโตคอล)**: `CZ_REQUEST_CHAT` สำหรับ PACKETVER 20211103 คือ `0x00f3` (len-at-2, `<name> : <msg>\0`) ไม่ใช่ `0x0368` (0x0368 เป็น name request 6B) — ส่งแชทได้รวมถึงภาษาไทย, รับ `0x008e ZC_NOTIFY_PLAYERCHAT` (self/system) และ `0x008d ZC_NOTIFY_CHAT` (ผู้เล่นอื่น) แสดงในช่องแชท
### Phase 5 (ต่อ) — Real NPC/monster sprites + status stats
- **NPC/Monster sprites จาก GRF จริง**
  - `tools/npc_identity.json` — mapping job id → `JT_*` จาก `npcidentity.lub` (5284 ids; ถอด Lua 5.1 bytecode ด้วย `tools/prepare-sprites.js` flow)
  - `tools/entity_sprites.json` — รายชื่อ sprite ที่ bundle (NPC 41 + มอน 6: poring, lunatic, fabre, poporing, drops, rocker)
  - `tools/prepare-sprites.js <npcDir> <mobDir>` → copy `.spr/.act` ไป `assets/entities/` + สร้าง `assets/entities/index.json` (`byJob`: job id → sprite name) — รวม 47 sprites ≈ 2.1 MB
  - `js/main.js`: `loadEntitySpriteIndex()`, `getEntitySpriteSet(job)` (lazy load + cache), `drawSpriteSetFrames()` วาดด้วย `SPR/ACT` เดิม; NPC/มอนที่ไม่รู้จัก job จะ fallback เป็น placeholder; action walk = `8 + dir` (fallback idle action 0), มี shadow + ชื่อ + HP bar (ภาพ `docs/ui-game-sprites.png`)
- **ZC_STATUS (`0x00bd`)** → `parseZCStatus()`: แสดง STR/AGI/VIT/INT/DEX/LUK, Stat Point, HIT/FLEE/ASPD (คำนวณ `200 - amotion/10`) ในหน้า Basic Info (ภาพ `docs/ui-game-ui.png`)
- **Minimap prontera**: `assets/map/minimap.bmp` (512×512 จาก GRF `data\texture\...\map\prontera.bmp`) + `base: 'assets/map/'` ใน `MAP_CONFIGS.prontera`
### Phase 5 (ต่อ 2) — แผนที่ `prt_fild08b` + generalize `prepare-models.js`
- **`tools/prepare-models.js` รับชื่อ map ได้แล้ว**
  - Usage: `node tools/prepare-models.js <mapId> [--raw-model DIR] [--raw-tex DIR]` (default `izlude_b`, `raw_model/data/model`, `raw_tex2/data/texture`)
  - อ่านขนาด GND จาก header เอง (`gndW/gndH`), resolve ไฟล์ RSM/texture จาก raw dir แบบ relative path → basename (case-insensitive) รองรับโฟลเดอร์ที่แตกจาก GRF แบบ flat/wildcard
  - copy **ground textures** ตามลำดับ `textureNames` ของ GND → `assets/maps/<map>/tex<N>.bmp` อัตโนมัติ
  - ข้าม texture ปลอมที่ไม่มีนามสกุล (เช่น `Box01`, `Cylinder03`) และไม่ bake face เหล่านั้น
  - output: `models.json` (`map: <mapId>`, ground, water, light, groups), `models.bin`, `models/tex_<n>.<ext>`
- **เพิ่มแผนที่ `prt_fild08b`** (ปลายทาง portal จาก `izlude_b` ที่ (20,98))
  - แตกจาก `data.grf`: `prt_fild08b.gnd/gat/rsw`, ground textures 21 ไฟล์ (`data\texture\필드바닥\prt_*.bmp` + `BACKSIDE.bmp`), minimap `prt_fild08.bmp` (512×512), RSM 23 models จาก `*.rsm` + texture ของ model 44 ไฟล์
  - `node tools/prepare-models.js prt_fild08b --raw-model <extracted>\data\model --raw-tex <extracted>\data\texture` → **570 placements, 111,027 verts, 44 texture groups, models.bin 3.55 MB, ground tex 21/21, missing 0**; ขนาดรวม `assets/maps/prt_fild08b/` ≈ 14.7 MB (top 27 ไฟล์ 13.3 MB + models 44 ไฟล์ 1.5 MB)
  - `js/main.js`: เพิ่ม `MAP_CONFIGS.prt_fild08b` (gnd/gat/tex/base/models/modelBin) — โหลด 3D terrain + lightmap + models + water (`level=9.4`) + minimap อัตโนมัติผ่าน `loadMap()`
- **ทดสอบเดินทะลุ portal จริง** (ไม่ใช้ `@warp` ข้ามแมป):
  - `@warp izlude_b 27 104` → เดินด้วย `requestMove(20.5, 98.5)` เข้า portal (20,98) → server ส่ง `0x0091` → client โหลด `prt_fild08b` → `models loaded: groups=44/44 water level=9.4` → spawn (367,212) → ภาพ `docs/ui-game-portal-walk.png`
  - เดินกลับ: `requestMove(371.5, 212.5)` → portal กลับ `izlude_b (24,98)` → ภาพ `docs/ui-game-portal-walk-back.png`
- **ข้อจำกัดที่เหลือ**: portal อื่นใน izlude_b (`izlude_in` ที่ (110,182)/(52,172), `arena_room` (213,161)) และ `iz_ac02_b` ยังไม่มี asset — วาร์ปไปแล้วจะขึ้น error ในแชท; asset map ปัจจุบัน: `izlude_b`, `prt_fild08b`, `iz_ac01_b` (full), `prontera` (GND/GAT/textures เดิม + minimap ไม่มี models/water); NPC/Monster นอกเหนือ 47 sprite ที่ bundle จะเป็น placeholder

### Phase 5 (ต่อ 4) — แผนที่ `iz_ac01_b` (อาคารใน izlude) + fallback minimap
- **asset `iz_ac01_b`** (ปลายทาง portal ใน izlude_b ที่ (125,257)/(130,257) → spawn (99,29))
  - แตกจาก `data.grf`: `iz_ac01_b.gnd/gat/rsw` (GND 110×100, GAT 220×200), ground textures 35 ไฟล์, RSM 140 models (จาก `*.rsm`) + model textures 175 ไฟล์ (ข้าม placeholder ที่ไม่มีนามสกุล), water `{level:2, type:0}`
  - `node tools/prepare-models.js iz_ac01_b --raw-model <extracted>\data\model --raw-tex <extracted>\data\texture` → **563 placements · 121,131 verts · 175 groups · models.bin 3.88 MB · ground tex 35/35 · missingTex 0**; ขนาด `assets/maps/iz_ac01_b/` ≈ 15.8 MB (top 40 ไฟล์ 8.05 MB + models 175 ไฟล์ 7.76 MB)
  - หมายเหตุ: `iz_ac01_b` ไม่มีภาพ minimap ใน GRF (`*ac01*.bmp` = 0 ไฟล์) → เพิ่ม **fallback minimap** ใน `main.js` (`generateFallbackMinimap()`): เมื่อ `minimap.bmp` โหลดไม่ได้/ไม่มี base จะวาดแผนที่ top-down 512×512 จาก GND surfaces (สีเฉลี่ยของ texture ต่อ tile + shade ตามความสูง) → มินิแมพใช้ได้กับทุก map รวมทั้งแสดง marker จุดวาป/ผู้เล่น/entity
  - texture ของ model 1 ไฟล์เป็น `.tga` (`tex_47.tga`) → browser ข้าม ⇒ `models loaded: groups=174/175`
  - `js/main.js`: เพิ่ม `MAP_CONFIGS.iz_ac01_b`; `tools/build-warps.js` เพิ่ม `assets/maps/iz_ac01_b/warps.json` (3 warps: (100,24)→izlude_b, (78,25)/(122,25)→iz_ac02_b)
- **ทดสอบ**: `@warp izlude_b 126 254` → `requestMove(125.5, 257.5)` เข้า portal → โหลด `iz_ac01_b` → `models loaded: groups=174/175 water level=2`, warps=3, entities=1, spawn (99,29) → ภาพ `docs/ui-game-iz_ac01_b.png` (เห็น world beacon `◈ izlude_b` + fallback minimap); คลิก marker (100,24) บนมินิแมพ → auto-walk 5 ก้าว → วาร์ปกลับ `izlude_b (127,253)` สำเร็จ

### Phase 6 (ต่อ 4) — ปุ่ม MENU (สไลม์ชมพู) + popup ไอคอนเปิด/ปิดฟังก์ชั่น UI
- **`#menu-fab`** ปุ่มสไลม์ชมพูมุมขวาล่าง (มี animation เด้งขึ้นลง, ใบหน้า+คำว่า MENU, badge แจ้งเตือน) คลิกเปิด/ปิด **`#menu-popup`** (panel มุมขวาบนของปุ่ม คลิกนอกปุ่มหรือ `Esc` เพื่อปิด)
- **Popup grid 7×3 = 21 ไอคอน** (`MENU_ITEMS` ใน `main.js`) เลียนแบบหน้าตา RO Menu:
  - แถว 1: Basic Info, Inventory, Pushcart, Skills, Party, Guild, Guild Emblem
  - แถว 2: Quest, Map, Cash Shop, Camera, REC, Chat, Achievement
  - แถว 3: Ranking, Debug HUD, Hotbar, Events, Pet, Guild Castle, Boss
  - **ไอคอนที่ใช้งานได้จริง 5 ตัว** (ไฮไลต์สีทองเมื่อ ON / เทา+ป้าย OFF เมื่อปิด): `Basic Info` → `#status-window`, `Map` → `#minimap-window`, `Chat` → `#chat-box`, `Hotbar` → `#hotbar`, `Debug HUD` → `#hud` (toggle class `.ui-off { display:none !important }`)
  - ไอคอนที่ยังไม่มีหน้าต่างใน POC แสดงแบบ dimmed + tooltip "ยังไม่พร้อมใช้งาน" คลิกแล้วขึ้นข้อความในแชท
  - **Chat ที่ถูกปิด**: ข้อความใหม่จะนับ unread → แสดง badge ตัวเลขบนไอคอน Chat และบนปุ่ม MENU; เปิด Chat กลับมาแล้ว badge หาย
  - ~~บันทึกสถานะเปิด/ปิดใน `localStorage` (`ro-poc-ui-toggles-v1`)~~ → **เปลี่ยนภายหลังเป็น session-only และ reset กลับ default ทุกครั้งที่เข้าเกม** (ดูหัวข้อ "Phase 7 (ต่อ 2)")
  - ปุ่ม `↺ รีเซ็ตตำแหน่ง` ใน popup → เรียก `resetWindowPos()` ให้ Basic Info / Map / Chat กลับตำแหน่งเริ่มต้น
  - ย้าย default `#status-window` ขึ้นเป็น `bottom:98px` เพื่อไม่ทับปุ่ม MENU (`right:12px; bottom:14px`)
- **ทดสอบ CDP**: เปิด popup (21 ไอเทม), ปิดทั้ง 5 ฟังก์ชั่น → ทุก element เป็น `display:none` + ปุ่มเป็น `.off`, จำลองข้อความขณะ Chat ปิด → badge Chat = 1 / fab shown, เปิด Chat → ข้อความกลับมา + badge หาย, ปิด Hotbar แล้ว reload → ยังปิดอยู่ (persist) แล้วเปิดคืนครบ, ปุ่ม locked/reset ทำงาน — ภาพ `docs/ui-game-menu-popup.png`, `docs/ui-game-menu-off.png`

## Phase 6 (ต่อ 3) — แผนที่ `prontera` แบบสมบูรณ์ (3D models + textures + NPC sprites + minimap)
- เดิม prontera ใช้ asset เก่า Phase 1 (GND/GAT + texture 10 ไฟล์ไม่มี models, NPC เป็น placeholder, minimap มีแถบ magenta)
- **สร้าง asset ใหม่ครบที่ `assets/maps/prontera/`** (≈ 20.8 MB: top 19 ไฟล์ 12.6 MB + `models/` 207 ไฟล์ 8.16 MB)
  - แตกจาก `data.grf`: `prontera.gnd/gat/rsw` (GND 156×196, GAT 312×392), ground textures 12 ไฟล์, RSM 63 models (จาก 1,304 placements), model textures 207 groups, minimap `prontera.bmp` (512×512)
  - `node tools/prepare-models.js prontera --raw-model … --raw-tex …` → **1,304 placements · 185,883 verts · 207 groups · models.bin 5.95 MB · missingTex 0 · water `{level:4.6}`**; ground textures `prt_초원01.bmp` / `prt_도시01.bmp` ไม่มีใน GRF จึงแทนด้วย texture ตระกูลเดียวกัน (tex0←tex9, tex4←tex3)
  - `js/main.js`: เปลี่ยน `MAP_CONFIGS.prontera` ไป `assets/maps/prontera/` (gnd/gat/tex/base/models/modelBin) — โหลด terrain + lightmap + models + minimap + warps 23 จุด อัตโนมัติ
- **แก้ minimap magenta**: `sanitizeMinimapImage()` ใน `loadMinimap()` แปลงพิกเซลสี magenta (r>235, b>235, g<24 — palette index 2/7 ของ `prontera.bmp` ที่ client เดิมใช้เป็น transparent) เป็น alpha 0 → minimap prontera สะอาดไม่มีแถบชมพู
- **NPC sprites ของ prontera**: สแกน NPC scripts (`prontera`, `prt_castle`, `prt_fild08`) → ได้ชื่อ sprite 153 ชื่อ (รวม numeric job id → `tools/npc_identity.json`) รวมกับชุดเดิมเป็น `tools/entity_sprites.json` (166 NPC + 6 มอน) → `tools/prepare-sprites.js` bundle ครบ **172 sprites** (`assets/entities/` 345 ไฟล์ 8.48 MB); `prepare-sprites.js` รองรับ fallback ไฟล์เดิมใน OUT_DIR (คง sprite มอนที่ bundle ไว้ก่อนหน้า)
- **ทดสอบ**: `@warp prontera 146 91` → `models loaded: groups=207/207 water level=4.6`, warps 23, NPC `Kafra Employee`, `Warmhearted woman`, `Kafra Teleportation#pro`, `Zonda Teleportation#pro` แสดง sprite จริง (`4_f_kafra1`, `4_f_godemom`, `4_f_drkafra01`, `4_m_drzonda01`), minimap ไม่มีแถบ magenta — ภาพ `docs/ui-game-prontera-center.png`, `docs/ui-game-prontera-full.png`
- หมายเหตุ: asset เก่า `assets/map/*` + `assets/textures/*` (Phase 1) ไม่ถูกอ้างอิงแล้วแต่ยังเก็บไว้; `assets/map/warps.json` เดิมซ้ำกับ `assets/maps/prontera/warps.json` (ไม่ใช้)

## Phase 6 (ต่อ 2) — Kafra ที่ `izlude_b` มีวาปไป `prontera` (+ ฟรีถ้า Base Lv < 40)
- rAthena NPC script `npc/kafras/functions_kafras.txt` (Emulator + rathena-master, สำรอง `.bak-free-teleport` / `.bak-prontera-warp`):
  - `F_KafTele`: ถ้า `BaseLevel < 40` เมนูแสดง `-> Free` และข้ามการเช็ค/หัก Zeny + ไม่ใช้ Free Ticket (Level ≥ 40 คิดราคาปกติ)
  - `F_KafSet`: เพิ่ม branch `izlude_b` → `@wrpD$ = "Prontera"`, `@wrpP = 600` (warp chain เดิม `"Prontera" → prontera,116,72` ใช้งานได้ทันที) — ก่อนหน้านี้ Kafra ที่ `izlude_b` มีแค่ Cancel
  - reload script ด้วย `@reloadscript` (ไม่ต้อง restart map-server)
- ทดสอบจริง: `WebChar` Lv 2 / 0z คุย `Kafra Employee#iz_b` → Use Teleport Service → เมนู `["Prontera -> Free", "Cancel"]` (ภาพ `docs/ui-game-kafra-prontera-menu.png`) → เลือก → server ส่ง `0x0091` → client โหลด prontera ที่ `(116,72)` สำเร็จ (`mapReady=true`, entities=5, Zeny ยัง 0; ภาพ `docs/ui-game-prontera-arrival.png`)

## Phase 6 (ต่อ 5) — ลากย้ายแถบ Hotbar (F1–F9) ได้
- `#hotbar` (เดิมล็อกกลางจอด้วย `left:50%; transform:translateX(-50%)`) ย้ายได้อิสระ: `initHotbarDrag()` ใช้ Pointer Events กับ threshold 5px
  - ลากจากส่วนไหนของแถบก็ได้ (รวมถึงบนช่อง F1–F9) → เกิน 5px เริ่มลาก: ตั้ง `left/top` จาก `getBoundingClientRect()` + `transform:none` แล้วย้ายผ่าน `setWindowPos()` (clamp ในจอ)
  - คลิกปกติ (ไม่ขยับ > 5px) ยังเลือกช่อง F1–F9 ได้ตามเดิม และคลิกหลังลากจะถูก suppress ไม่ให้ไปเปลี่ยนช่องโดยไม่ตั้งใจ
  - ~~บันทึกตำแหน่งลง `localStorage` (`ro-poc-window-pos-v1` → key `hotbar`) + คืนตำแหน่งหลัง reload/login~~ → **เปลี่ยนภายหลัง: ตำแหน่งเป็น session-only รีเซ็ตกลับ default ทุกครั้งที่เข้าเกม** (ยัง clamp เมื่อ resize)
  - เพิ่ม `'hotbar'` ใน `DRAGGABLE_WINDOW_IDS`; `resetWindowPos()` ล้าง `transform` ด้วย → ปุ่ม `↺ รีเซ็ตตำแหน่ง` ใน MENU คืน hotbar กลับกลางจอค่าเริ่มต้น
- ทดสอบ CDP: ลากแถบ (+140,-240) → rect 418,634 → 558,394 ตรงตาม delta, active slot ไม่เปลี่ยน; คลิกช่อง F3 → active=2, ตำแหน่งไม่ขยับ; ลากนิดเดียว 2px → ไม่ย้ายและยังเลือกช่องได้; reload → ตำแหน่งคงเดิม (558,394); reset layout → กลับ (418,634) ตรงค่าเริ่มต้น — ภาพ `docs/ui-game-hotbar-moved.png`

## Phase 6 (ต่อ) — ลากย้ายหน้าต่าง Basic Info / Map / Chat ได้
- เพิ่ม class `ro-drag-handle` ที่หัวหน้าต่าง 3 จุด: `#status-window .ro-title` (Basic Info), `#minimap-window .ro-title` (Map), `#chat-box .chat-tabs` (Chat) — มีไอคอน grip `⠿` + cursor `move` + tooltip "ลากเพื่อย้ายหน้าต่าง • ดับเบิลคลิกเพื่อรีเซ็ตตำแหน่ง"
- `js/main.js`: `initDraggableWindows()` ใช้ Pointer Events (`pointerdown/move/up` + `setPointerCapture`) ย้ายด้วย `left/top` (ล้าง `right/bottom`), `clampWindowPos()` กันหน้าต่างหลุดจอนอก (เหลือหัวหน้าต่างให้เห็น ≥64px และหัวไม่เกินขอบบน), ป้องกันการเริ่มลากเมื่อคลิกปุ่ม/input ภายในหัว
- ~~**บันทึกตำแหน่งอัตโนมัติ** ใน `localStorage` key `ro-poc-window-pos-v1` → คงตำแหน่งหลัง reload/login~~ → **เปลี่ยนภายหลัง: ไม่บันทึกตำแหน่งลง localStorage อีกต่อไป ทุกครั้งที่เข้าเกมหน้าต่างกลับไปตำแหน่ง default**; ยัง clamp ใหม่เมื่อ resize หน้าต่างเบราว์เซอร์
- **ดับเบิลคลิกที่หัวหน้าต่าง** = รีเซ็ตตำแหน่งกลับค่าเริ่มต้น (ล้าง inline style)
- ทดสอบผ่าน CDP: ลาก Basic Info (-520,-440), Map (-820,+360), Chat (+700,-420) → rect เปลี่ยนตรงตาม delta, `localStorage` บันทึกครบ, reload แล้วตำแหน่งคงเดิม, ปุ่ม zoom minimap (`176px → 212px`) และช่องแชท (ส่งข้อความได้) ยังทำงาน, ดับเบิลคลิกหัว Basic Info → กลับไปมุมขวาล่าง (994,445) — ภาพ `docs/ui-game-windows-moved.png`, `docs/ui-game-windows-reset.png`

## Phase 6 — NPC Dialogue (คุยกับ NPC / Kafra: Save, Storage, Teleport)
- **คลิก NPC ในโลก 3D** — `pickEntityAtScreen()` ตรวจ hit box ของ entity (NPC type 6/1/0x0c) ก่อน raycast พื้น; hover เปลี่ยน cursor เป็น pointer; คลิก → ส่ง **`0x0090 CZ_CONTACTNPC`** (`buildCZContactNpc`, [opcode, aid.L, type=1]) แล้วหันตัวละครไปทาง NPC
- **`js/ro-protocol.js` — dialog packets**
  - รับ: `0x00b4 ZC_SAY_DIALOG` (len@2, npcId, ข้อความ), `0x00b5 ZC_WAIT_DIALOG` (6B), `0x00b6 ZC_CLOSE_DIALOG` (6B), `0x00b7 ZC_MENU_LIST` (len@2, npcId, ตัวเลือกคั่นด้วย `:`), `0x0142 ZC_OPEN_EDITDLG` (ใส่ตัวเลข 6B), `0x01d4 ZC_OPEN_EDITDLGSTR` (ใส่ข้อความ 6B), `0x08d6 ZC_CLEAR_DIALOG` (6B)
  - ส่ง: `0x00b8 CZ_CHOOSE_MENU` [npcId.L, choice.B 1..254 / 255=cancel], `0x00b9 CZ_REQ_NEXT_SCRIPT` [npcId.L], `0x0146 CZ_CLOSE_DIALOG` [npcId.L], `0x0143 CZ_INPUT_EDITDLG` [npcId.L, value.L], `0x01d5 CZ_INPUT_EDITDLGSTR` [len.W, npcId.L, utf8+NUL]
  - **เพิ่ม packet length ที่ทำให้ stream ไม่ desync**: `0x01b3 ZC_SHOW_IMAGE` (67B: image[64]+type — server ส่ง `kafra_01` ก่อนชุด `ZC_SAY_DIALOG` หลาย packet ใน buffer เดียว), `0x080e ZC_NOTIFY_HP_TO_GROUPM` (14B — ก่อนหน้านี้ทำให้ chunk ที่มี NPC spawn ถูกกลืนทั้งก้อน), `0x00c4` (6B), `0x0144` (23B)
- **UI หน้าต่าง NPC dialog** (`#npc-dialog` ธีม RO กลางจอ) — หัวข้อชื่อ NPC, กล่องข้อความ (รองรับหลาย `mes` + ขึ้นบรรทัด), ปุ่ม `Next ▶` (เมื่อมี `ZC_WAIT_DIALOG`), ปุ่ม `Close` / `Esc` (ส่ง `0x0146`), เมนูตัวเลือก (`ZC_MENU_LIST` → ปุ่มเรียงแนวตั้ง + Cancel), ช่องกรอกตัวเลข/ข้อความ (`input`/`inputstr`) + ปุ่ม OK; `clearOnNext` เคลียร์ข้อความเมื่อกด Next (ตรงพฤติกรรม client จริง)
- **ทดสอบกับ Kafra จริง** (Chrome CDP + capture)
  - คลิก `Kafra Employee#iz_b` → dialog "Welcome to the Kafra Corporation... How may I assist you?" → Next → เมนู `Save | Use Storage | Use Teleport Service | Rent a Pushcart | Check Other Information | Cancel` (ภาพ `docs/ui-game-kafra-menu.png`, `docs/ui-game-npc-dialog.png`)
  - **Save** → server ตอบ "Your Respawn Point has been saved here in the city of Izlude..." ✅
  - **Use Storage** → Novice ยัง Basic Skill < 6 → server ตอบ "I'm sorry, but you need the Novice's Basic Skill Level 6 to use the Storage Service." (ยังต้องทำหน้าต่าง Storage/Inventory ต่อ)
  - **Use Teleport Service** ที่ prontera (`@warp prontera 146 91`) → เมนูปลายทาง `Izlude -> 600 z | Geffen -> 1200 z | Payon -> 1200 z | Morocc -> 1200 z | Orc Dungeon -> 1700 z | Alberta -> 1800 z | Cancel` (ภาพ `docs/ui-game-kafra-teleport.png`); เลือก Izlude → server ตอบ "you don't have enough zeny ... 600 zeny" (WebChar มี 0z) — flow ถูกต้อง; warp packet 0x0091 ทำงานแล้วจาก portal/`@warp`
  - NPC อื่นเช่น `Eden Teleport Officer#3` → dialog หลายหน้า + เมนู "Move to Eden Group." ทำงาน ✅
- **ข้อจำกัด**: ยังไม่มีหน้าต่าง Inventory/Storage (`CZ_MOVE_ITEM_TO_STORAGE` 0x0363 / `CZ_MOVE_ITEM_FROM_STORAGE` 0x0364) จึงยังฝาก/ถอนของผ่าน UI ไม่ได้; รูปประกอบ `ZC_SHOW_IMAGE` (kafra_01) แค่ log ยังไม่แสดง; ปลายทาง Kafra teleport ส่วนใหญ่เป็น map ที่ยังไม่มี asset (izlude, geffen, payon ฯลฯ)

## Phase 5 (ต่อ 5) — แก้ทิศทางตัวละคร (walk backward) + idle ไม่ส่ายหัว
- **สาเหตุที่เดินถอยหลัง/เดิน sideways ผิดทิศในบางมุมกล้อง**: sprite ACT เป็น 8 ทิศของกล้องแบบ classic RO (`0=toward camera/front, 2=left, 4=away/back, 6=right`) แต่โค้ดเดิมใช้ `player.dir` (world dir) ตรง ๆ ทำให้ตรงกับ sprite แค่ตอน `camera.yaw = 0` (กล้องอยู่ใต้ looking north) — ตอน yaw=π (ค่าเริ่มต้น) แกน X จะกลับด้าน (ตะวันออกอยู่ซ้ายจอ) ทำให้เดินซ้าย/ขวาแล้วตัวละครหันกลับ
- แก้โดยคำนวณ **sprite dir สัมพัทธ์กับกล้อง**: `cameraSpriteDir(dx, dy, yaw)` / `cameraSpriteDirFromWorldDir(worldDir, yaw)` ใน `js/main.js` — หมุนเวกเตอร์ทิศทางด้วย yaw ของกล้อง (`toward = dx*sinYaw + dy*cosYaw`, `right = dx*cosYaw - dy*sinYaw`, `idx = round(-atan2(right,toward)/(PI/4))`) แล้วใช้ค่านี้กับ `player.actionIndex` (คำนวณใหม่ทุกเฟรม จึงหมุนกล้องขณะยืนก็หันตาม) และ entity player-like/placeholder (`drawEntities`, `drawPlaceholderEntity`); ส่วน minimap arrow ยังใช้ `player.dir` (world) เหมือนเดิม
- **idle ส่ายหัวไปมา**: head ACT action 0 (idle) มี 3 เฟรม [ตรง, เอียงซ้าย, เอียงขวา] × 96ms วนซ้ำเร็วเกินไป → `spriteFrameIndex(action, compiled, animTime)` คืน **frame 0 คงที่เมื่อ action < 8 (idle)** ให้ทั้งผู้เล่นและ entity (เฉพาะ action เดิน ≥8 จึงเล่นแอนิเมชัน)
- เพิ่ม conversion dir ของ entity จาก server (`0=N..7=NE`) → world dir ฝั่ง client (`(4 - d) & 7`) ตอน spawn / `0x009c`
- ทดสอบแล้ว: `cameraSpriteDirFromWorldDir`: yaw=0 → `[0..7]`, yaw=π → `[4,5,6,7,0,1,2,3]`, yaw=π/2 → `[2,3,4,5,6,7,0,1]`; คลิกขวาบนจอที่ yaw=π → เดิน world dir W แต่ sprite action E (หันขวาตามจอ) ✓, คลิกซ้าย → world dir E แต่ sprite action W ✓, idle `actionIndex < 8` ใช้ frame 0 คงที่ ✓
- **แก้บั๊กเดินไม่ขยับแขนขา (walk pose ค้าง)**: `updatePlayer()` ยังคำนวณ `actionIndex` จาก world dir ขณะที่ frame loop ใช้ camera-relative dir → สลับ action กันทุกเฟรมและ `animTime` ถูก reset เป็น 0 ตลอด → ค้างที่ frame 0; เปลี่ยน `updatePlayer()` ให้ใช้ `cameraSpriteDirFromWorldDir(player.dir, camera.yaw)` เหมือนกัน + เพิ่ม `__poc.playerAnimInfo()` ตรวจสอบ; ทดสอบเดิน: `actionIndex=10` คงที่, `animTime` 100→217→350→483→617→750, frame 1→3→4→6→0→2 (body+head 8 เฟรม) ✓

## Phase 5 (ต่อ 3) — จุดวาปบน minimap + คลิกเดินไปจุดวาปอัตโนมัติ
- **`tools/build-warps.js`** — parse rAthena NPC scripts (`npc/` root + `npc/re/`; ข้าม `pre-re`) จากบรรทัด `map,x,y,dir warp name w,h,toMap,tx,ty` → เขียน `warps.json` ต่อ map ที่มี asset:
  - `assets/maps/izlude_b/warps.json` (6 warps: (20,98)→prt_fild08b, (110,182)/(52,172)→izlude_in, (125,257)/(130,257)→iz_ac01_b, (213,161)→arena_room)
  - `assets/maps/prt_fild08b/warps.json` (6 warps รวม (371,212)→izlude_b, (170,378)→prontera ฯลฯ)
  - `assets/map/warps.json` (prontera 23 warps)
  - Usage: `node tools/build-warps.js [npcRoot] [assetsRoot]`
- **มินิแมพ**
  - แสดง **จุดวาปทั้งหมด** เป็น marker วงกลมสีม่วง `#8b5cf6` ขอบขาว + glow ชีพจร (เห็นชัดแม้พื้นหลังมืด) และวงแหวนสีทองเมื่อเอาเมาส์ชี้ (hover) + เปลี่ยน cursor เป็น pointer + tooltip `จุดวาป → prt_fild08b (20,98) — คลิกเพื่อเดินไป`
  - **คลิกที่ marker จุดวาป** → `walkToWarp()` คำนวณเส้นทางบน GAT (`findPathGAT(..., rawCells=true)`) เป็นรายเซลล์ แล้วส่ง `CZ_REQUEST_MOVE 0x035f` เป็นช่วง ๆ ละ ≤14 เซลล์ (server `max_walk_path` = 17) รอ `ZC_NOTIFY_PLAYERMOVE 0x0087` แล้วส่งช่วงถัดไปจนถึงเซลล์วาป → server ทำการวาร์ปเอง; ระหว่างทางมี marker เป้าหมายสีฟ้า, ยกเลิกอัตโนมัติเมื่อคลิกพื้น/คลิกจุดอื่น/วาร์ป/ timeout 3.5 วิ
  - คลิกพื้นมินิแมพทั่วไปยังเรียก `requestMove()` (BFS ≤15 ก้าว) เหมือนเดิม
- **ในโลก 3D** — `drawWarpBeacons()` วาดวงแหวนม่วงเรืองแสงบนพื้น + เพชรลอย + ป้าย `◈ <map ปลายทาง>` ที่ตำแหน่งจุดวาป (รัศมี 55 เซลล์จากผู้เล่น) เห็นจุดวาปในเกมได้ชัดขึ้น (ภาพ `docs/ui-game-warp-beacon.png`)
- **ทดสอบ**: `@warp izlude_b 50 98` → ชี้เมาส์ที่ marker (20,98) บนมินิแมพ (`cursor=pointer`, title ถูกต้อง) → คลิก → auto-walk 30 ก้าวแบ่ง 2 ช่วง (14 + 16) → ถึงเซลล์วาป → วาร์ปเข้า `prt_fild08b` (367,212) สำเร็จ ภายใน ~5 วิ; ภาพ `docs/ui-game-warp-map.png`, `ui-game-warp-hover.png`, `ui-game-warp-clicked.png`

## Phase 4 — Game UI (Status / Hotbar / Minimap / Chat)
- `index.html` (markup + CSS ธีมหน้าต่าง RO: กรอบทองเข้ม พื้นโปร่งแสง)
  - **Status window (Basic Info)** มุมขวาล่าง — ชื่อตัวละคร, Job, Base Lv / Job Lv, แถบ HP/SP พร้อมตัวเลข, Zeny, ชื่อ map; ปุ่ม Chat / Debug / Logout
  - **Hotbar** กลางล่าง 9 ช่อง `F1`–`F9` (คลิกหรือกดปุ่ม F1–F9 เลือกช่อง, มี highlight/flash)
  - **Minimap** มุมขวาบน — ใช้ภาพ `assets/maps/izlude_b/minimap.bmp` (512×512 ดึงจาก `data.grf` path `data\texture\...\map\izlude_b.bmp`) + marker ทิศทางผู้เล่น (หมุนตาม dir), จุดเป้าหมาย, พิกัด; คลิก minimap เพื่อเดิน, ปุ่ม `+`/`−` ซูม
  - **Chat box** มุมซ้ายล่าง — ประวัติข้อความ (เวลา + สีตาม種類: sys/me/other/announce), ช่องพิมพ์ + ปุ่ม Send, ปุ่ม Enter โฟกัสแชท, Esc ออก, ลูกศร ↑/↓ เรียกข้อความเก่า
  - `#hud` เดิมย่อเป็น debug chip มุมซ้ายบน (กด `debug` เพื่อกางสถิติ)
- `js/ro-protocol.js`
  - `buildCZRequestChat(name, msg)` → `0x00f3 CZ_REQUEST_CHAT` (len-at-2, `<name> : <msg>\0`, UTF-8 รองรับภาษาไทย)
  - `parseZCNotifyChat(b)` → `0x008e ZC_NOTIFY_PLAYERCHAT` (ข้อความตัวเอง echo) / `0x008d ZC_NOTIFY_CHAT` (ผู้เล่นอื่น มี GID)
  - `parseZCBroadcast2(b)` → `0x01c3` ประกาศจาก server; `parseZCParChange(b)` → `0x00b0`/`0x00b1` ค่า HP/SP/Level/Zeny
  - เพิ่ม `0x00b1`, `0x0291` ใน `FIXED_LENGTH`, `0x008d`, `0x01c3` ใน `LEN_AT_2`
- `js/main.js`
  - `setPlayerStatsFromChar(ch)` ดึง stats จาก `HC_ACCEPT_ENTER` (`0x006b`) มาแสดงผล; `applyStatChange()` อัปเดตตาม packet `0x00b0`/`0x00b1` แบบ real-time (HP/SP/BaseLv/JobLv/Zeny)
  - `addChatMessage()` / `sendChat()` — ส่งแชทผ่าน map WS, รับ echo มาแสดง; ข้อความระบบ (welcome, ตัวละคร) แสดงใน chat box
  - `loadMinimap()` / `renderMinimap()` วาด minimap + marker ทุก 0.1s; คลิกเพื่อเดิน (clamp ระยะ ≤15 เซลล์), zoom ได้
  - `resetGameUI()` เคลียร์แชท/stats/minimap ตอน Logout
- ทดสอบผ่าน CDP + proxy capture: `CZ_REQUEST_CHAT 0x00f3` (UTF-8 ไทย) → `ZC_NOTIFY_PLAYERCHAT 0x008e` echo กลับมาแสดงในช่องแชท; status window แสดง `WebChar • Novice • Base Lv 2 / Job Lv 2 • HP 45/45 • SP 12/12`; hotbar F3 active; ภาพ `docs/ui-game-ui.png`, `docs/ui-game-ui-th.png`

## Phase 3 — Server-authoritative movement
- `js/ro-protocol.js`:
  - `packPos(x,y,dir)` / `buildCZRequestMove(x,y)` → `0x035f CZ_REQUEST_MOVE` (5B, WBUFPOS-packed)
  - `buildCZNotifyActorInit()` → `0x007d` (2B) แจ้ง server ว่าโหลด map เสร็จ
  - `buildCZTick(tick)` → `0x0360` (6B) sync client tick (ส่งทุก 12 วินาที)
  - `parseZCNotifyPlayerMove(b)` → `0x0087` (moveStartTime, x0,y0 → x1,y1, sx0/sy0)
  - `parseZCNotifyTime(b)` → `0x007f`
- `js/main.js`:
  - คลิกเดิน → ถ้า map WS เปิดอยู่จะ **ส่ง `CZ_REQUEST_MOVE 0x035f`** เท่านั้น (ไม่เดิน local เอง), จำกัดระยะคลิก ≤15 เซลล์ (server `max_walk_path` ~17)
  - รับ **`ZC_NOTIFY_PLAYERMOVE 0x0087`** → snap ตำแหน่งเริ่ม `(x0,y0)` ตาม server → เดินตาม path ไป `(x1,y1)`; ถ้า `x0==x1 && y0==y1` = หยุด/ซิงก์ตำแหน่ง
  - หลัง `ZC_ACCEPT_ENTER2` ส่ง `0x007d` + `0x0360` และส่ง tick ซ้ำทุก 12 วิ; รับ `0x007f` time sync
- ทดสอบจริงผ่าน proxy capture: client ส่ง `5f03 2cc460` → server ตอบ `8700 ...` (`ZC_NOTIFY_PLAYERMOVE from (179,70) to (177,68) speed=8,8`) และตัวละครเดินไปตำแหน่งที่ server ยืนยัน

## Phase 2 — RSW Models + Water (WebGL 3D)
- `tools/prepare-models.js` — preprocess `izlude_b.rsw` + 90 unique `.rsm` + textures → `assets/maps/izlude_b/models.json`, `models.bin` (3.7 MB), `models/tex_*.bmp` (182 textures; ข้าม `.tga` 1 ไฟล์)
  - RSW: 552 model placements, water `{level:9, waveHeight:0.2, waveSpeed:2, wavePitch:50, animSpeed:3}`, 5 lights, 110 sounds, 12 effects
  - Bake static model meshes เป็น world space grouped by texture (115,263 verts) — วาดครั้งเดียวต่อ texture
  - แก้แกน Y ให้ตรงกับ WebGL (RO GND/RSW เป็น Y ลง → ใช้ Y_up = -Y)
- `js/gl-renderer.js` — เพิ่ม model shader (texture + lighting + fog + magenta color-key/alpha discard), water shader (wave animation + translucent blue), `setModels()`, `setWater()`, `renderModels()`, `renderWater()`
- `js/main.js` — โหลด `models.json`/`models.bin` + textures ตอนเข้า map, เปิด water, กล้องเริ่มต้น `yaw=π` (มองจากด้านเหนือ), `pitch=0.72`, `dist=11.5`, คลิกเดิน/หมุน/ซูมทำงานในโลก 3D
- หมายเหตุ: models เป็น static pose (ไม่เล่น animation keyframes), ยังไม่รวม effect/sound/light ที่มีใน RSW, 1 texture `.tga` ถูกข้าม

## Phase 14 — เตรียม deploy ขึ้นเครื่องหลักให้คนอื่นทดสอบผ่านเบราว์เซอร์

- **client หา gateway อัตโนมัติ** (`js/main.js` `gatewayBaseUrl()`): เลิก hardcode `ws://127.0.0.1:8096`
  - ลำดับความสำคัญ: `?gw=...` > `window.RO_CONFIG.gatewayUrl` (`js/config.js`) > auto
  - auto: หน้า `http:` → `ws://<hostname ของหน้าเว็บ>:8096`; หน้า `https:` → `wss://<host ของหน้าเว็บ>/ws` (reverse proxy ต่อ `/ws` → gateway)
  - `?gw=` รับได้ทั้ง port (`8097`), `host[:port]` (`192.168.1.20:8096`) และ URL เต็ม (`wss://ro.example.com/ws`)
  - เพิ่ม `js/config.js` (โหลดก่อน `js/main.js` ใน `index.html`) — ค่าเริ่มต้น `gatewayUrl: ''` = auto; ตั้งค่าถาวรได้ถ้าเครื่องหลักใช้ URL พิเศษ
- **แจ้ง error เร็วขึ้นเมื่อต่อไม่ได้**
  - gateway ไม่ทำงาน/URL ผิด → `loginGw`/`charGw`/`mapGw` มี handler `close` → ขึ้น `เชื่อมต่อ gateway ไม่สำเร็จ (ws://...)` ทันที (เดิมรอ timeout 10 วิ) และคืนปุ่ม/login ให้กดใหม่
  - `tcp_error` ของ login ตั้ง `loginDone` + `clearROTimers()` → ข้อความ `เชื่อมต่อเซิร์ฟเวอร์เกมไม่สำเร็จ (ip:port)` ไม่ถูก timeout 10 วิเขียนทับ
- **gateway** (`ws-gateway/server.js`)
  - `--bind` / `RO_GATEWAY_BIND` (default `127.0.0.1`) — `0.0.0.0` สำหรับโหมด LAN/IP ตรง
  - `--allowed-hosts` / `RO_ALLOWED_HOSTS` — allowlist ของ `?host=` (default = target host เท่านั้น)
  - `--allowed-origins` / `RO_ALLOWED_ORIGINS` — ตรวจ `Origin` header (ตอบ `gateway_event rejected` + ปิด 1008)
  - `/health` เพิ่ม `bindHost`, `allowedTargetHosts`, `allowedOrigins`
  - `start-gateway.bat [port] [target host] [bind host]`
- **สคริปต์ deploy** (`D:\GAME\RO\deploy\`)
  - `stage-deploy.js` — คัดเฉพาะไฟล์ runtime (ไม่ copy `docs/`, `tools/`, `reference/`, README, bat) ไปโฟลเดอร์ staging; `--maps=all` (1,043 maps ~20.5 GB) หรือ `--maps=id1,id2,...` (rewrite `assets/maps/index.json` ให้เหลือเฉพาะที่เลือก) ; `--gateway` สำหรับ stage `ws-gateway` (server.js, package*.json, node_modules, start-gateway.bat)
  - `upload-to-main.ps1` / `upload-to-main.bat` — robocopy `/Z /MT:8 /E` (หรือ `/MIR` เมื่อส่ง `-Mirror`) ไป SMB share/โฟลเดอร์ปลายทาง (`.bat` wrapper เลี่ยง execution policy ที่บล็อก `.ps1`)
  - `pull-from-main.ps1` / `pull-from-main.bat` — ดึงไฟล์จากเครื่องหลักกลับมาแก้บนเครื่องนี้: `-Kind web|gateway -Source <path> [-DryRun] [-Force] [-IncludeAssets]`; ไม่แตะ `assets/` (กัน manifest ของ dev หาย), `js/config.js`, `node_modules/`, `port.txt`, `docs/`, `tools/`, `reference/`; ไม่ทับไฟล์ที่ฝั่ง dev ใหม่กว่า (`/XO`) เว้นแต่ `-Force`; ไม่ลบไฟล์ฝั่ง dev (`/E` ไม่มี `/MIR`)
  - `Caddyfile.example`, `nginx-ro-web.conf.example` — static + reverse proxy `/ws` → `127.0.0.1:8096` + cache header (`assets/*` 30 วัน, `index.html`/`js/*` no-cache)
  - `README.md` — คู่มือขั้นตอน, checklist, hardening, troubleshooting
- **ทดสอบแล้ว**
  - stage 3 maps (`prt_fild08,prontera,izlude_b`) → 397 MB, มีเฉพาะ `api/ assets/ js/ index.html`, `js/config.js` อยู่ก่อน `js/main.js`, manifest เหลือ 3 maps + summary ถูกต้อง; `--gateway` มี `start-gateway.bat` + `node_modules`
  - gateway ทดสอบโหมด policy (พอร์ต 8108, `--allowed-hosts 1.2.3.4,ro.example.com --allowed-origins https://ro.example.com --timeout-ms 3000`): `Origin` ที่ไม่อนุญาต → `rejected` (1008); `?host=9.9.9.9` ไม่อยู่ใน allowlist → ใช้ default `43.254.133.235:6900`; `?host=1.2.3.4&port=6901` → ต่อ `1.2.3.4:6901` จริง
  - headless Chrome: หน้า `http://127.0.0.1:8095/` ต่อ `ws://127.0.0.1:8096/?server=login`; `?gw=8108` → `ws://127.0.0.1:8108/?server=login`; `?gw=wss://ro.example.com/ws` → `wss://ro.example.com/ws?server=login`; ตั้ง `RO_CONFIG.gatewayUrl` → ใช้ค่านั้น
  - gateway ปิดอยู่ → ขึ้น `เชื่อมต่อ gateway ไม่สำเร็จ (ws://127.0.0.1:8108)` ภายใน ~1 วิ และปุ่ม login กลับมาใช้ได้; remote 8096 → `เชื่อมต่อเซิร์ฟเวอร์เกมไม่สำเร็จ (43.254.133.235:6900)` ที่ 8.3 วิ และยังคงข้อความเดิมที่ 11 วิ
  - ทดสอบถอยหลังกับ Emulator ในเครื่องผ่าน gateway 8117 (`--host 127.0.0.1`): login → char-select → เข้าเกมผ่าน

## Phase 13 — เชื่อมต่อเซิร์ฟเวอร์เกมจริงที่ IP `43.254.133.235`

client ยังคุยผ่าน WebSocket gateway ในเครื่อง (`ws://127.0.0.1:8096`) เหมือนเดิม แต่ gateway ถูกเปลี่ยนปลายทาง TCP จาก Emulator ในเครื่อง (`127.0.0.1`) ไปเป็นเซิร์ฟเวอร์เกม **`43.254.133.235`** เป็นค่าเริ่มต้น (login `6900` / char `6121` / map `5121`)

- **`ws-gateway/server.js`**
  - `TARGET_HOST` default = `43.254.133.235` (override ด้วย `--host <ip|host>` หรือ env `RO_TARGET_HOST`; port override ด้วย `--login-port/--char-port/--map-port` หรือ `RO_LOGIN_PORT/RO_CHAR_PORT/RO_MAP_PORT`) — เช่น `node server.js --host 127.0.0.1` เพื่อกลับไปใช้ Emulator ในเครื่อง
  - ต่อ connection ระบุปลายทางเองได้: `?server=char&host=1.2.3.4&port=6121` (`resolveTarget()` ตรวจรูปแบบ host/port; ค่าผิดจะ fallback เป็น default) — ใช้กับ IP/port ที่ server โฆษณามา
  - TCP connect timeout `CONNECT_TIMEOUT_MS` = 8000ms (override `--timeout-ms` / `RO_TARGET_TIMEOUT_MS`) กันเบราว์เซอร์ค้างรอ OS SYN timeout (~21 วิ) เมื่อปลายทางไม่ตอบ; `gateway_event` `tcp_connected`/`tcp_error` แนบ `host`/`port` มาด้วย; `/health` แสดง `targets` + `connectTimeoutMs`; ข้อความหน้า `/` แสดงปลายทางจริง
  - `start-gateway.bat [port] [host]` — `start-gateway.bat 8096 127.0.0.1` สลับกลับไป local ได้ (ค่าเริ่มต้นไม่ใส่ host = `43.254.133.235`)
- **`js/main.js`**
  - `gatewayWsUrl(server, endpoint)` + `advertisedEndpoint(ip, port)`: ขั้น char ใช้ char-server จาก `AC_ACCEPT_LOGIN` (`info.charServers[0].ip/port`) และขั้น map ใช้ map-server จาก `HC_NOTIFY_ZONESVR` (`zonesvr.ip/port`) ส่งเป็น `?host=&port=` ให้ gateway แทนที่จะยิงไป `127.0.0.1:6121/5121` ตายตัว
  - ถ้า server โฆษณาเป็น loopback (`127.*`), `0.0.0.0` หรือ `localhost` จะส่งแค่ `port` แล้วให้ gateway ใช้ target host ที่ตั้งไว้ (รองรับเซิร์ฟเวอร์ที่ตั้ง `char_ip`/`map_ip` เป็น 127.0.0.1; ส่วนเซิร์ฟเวอร์ในเครื่องที่รัน gateway ด้วย `--host 127.0.0.1` ก็ยังทำงานเหมือนเดิม)
  - `roLog` บันทึก `char-server endpoint: … → ws://…` และ `map-server endpoint: … → ws://…`
  - `gateway_event` `tcp_error` ตอน login/char/map → อัปเดต `#ro-status` เป็น `เชื่อมต่อเซิร์ฟเวอร์เกมไม่สำเร็จ (43.254.133.235:6900)` / `เชื่อมต่อเซิร์ฟเวอร์ตัวละครไม่สำเร็จ` / `เชื่อมต่อเซิร์ฟเวอร์แผนที่ไม่สำเร็จ` + เปิดปุ่ม/login ให้ลองใหม่ได้ (เดิม char/map error แค่เขียน log แล้วค้าง)
- **ทดสอบ**
  - `GET http://127.0.0.1:8096/health` → `targets.login/char/map.host = 43.254.133.235` (ports 6900/6121/5121), `connectTimeoutMs: 8000`
  - ต่อ WS `?server=login` ตรง → 8.0 วิ ได้ `{"event":"tcp_error","host":"43.254.133.235","port":6900,"message":"connect timeout 8000ms"}` แล้วปิด 1011; ต่อ `?server=login&host=127.0.0.1&port=6900` → `tcp_connected` ที่ `127.0.0.1:6900` (per-connection override ทำงาน)
  - headless Chrome: กรอก login → รอ ~8.2 วิ → `#ro-status` = `เชื่อมต่อเซิร์ฟเวอร์เกมไม่สำเร็จ (43.254.133.235:6900)`, ปุ่มกลับมา กดได้ (ภาพ `docs/ui-login-remote-fail.png`)
  - ทดสอบถอยหลังกับ Emulator ในเครื่อง (gateway instance ที่ 2 พอร์ต 8097 รัน `--host 127.0.0.1`, เปิดหน้าเว็บ `?gw=8097`): login → char-select (10 ตัว) → เข้าเกม `izlude_b` → `mapReady=true`, inventory โหลดครบ, อาวุธ/ATK แสดงถูก; gateway log เป็น `TCP connected -> 127.0.0.1:6900/6121/5121` ตามที่ client ส่ง `port` มาจาก server
  - **หมายเหตุ**: ขณะทดสอบ (2026-12-23) เครื่องนี้ต่อ `43.254.133.235` ไม่ได้เลย — TCP 6900/6121/5121 (รวม 6901/6122/5122/80/443) timeout ทุกพอร์ต, ping ไม่ตอบ, tracert หลุดหลัง hop 6 จึงยังยืนยันไม่ได้ว่า login/char/map ของเซิร์ฟเวอร์ปลายทางตอบโปรโตคอลจริง; ถ้าเซิร์ฟเวอร์ใช้พอร์ตอื่นให้ตั้ง `RO_LOGIN_PORT/RO_CHAR_PORT/RO_MAP_PORT` หรือ `--login-port/--char-port/--map-port` และถ้า server คอมไพล์ด้วย `PACKETVER` อื่น โครงสร้าง packet อาจไม่ตรงกับ client (POC นี้ยึด 20250604)
  - `api/char-stats.php` ยังอ่านจาก MariaDB ในเครื่อง (ใช้แสดงค่า STR..LUK บนหน้าเลือกตัวละครเท่านั้น; ในเกมใช้ `ZC_STATUS` จาก server จริง)

## Phase 10 — แก้บัคต่อสู้ (chase + stream desync) / แสดงอาวุธ–โล่–ชุดบนตัวละคร / ไอเทมไอคอน+คำอธิบาย 6,722 ชิ้น / หน้าจอตาย–เกิดใหม่ / ร้านค้า NPC ซื้อ–ขาย

### 1) ต่อสู้กับมอนสเตอร์ใช้ได้จริง + มีดาเมจลอย (แก้บัคหลัก)
- **ต้นเหตุที่ทำให้ตีมอนแล้วไม่มีดาเมจ**: (a) เมื่อเป้าอยู่ไกล server ส่ง `ZC_ATTACK_FAILURE_FOR_DISTANCE 0x0139` กลับมาแทนการเดินเข้าหาเอง (rAthena `unit.cpp` `check_distance_client_bl` → `clif_movetoattack`) และ client เดิมไม่รู้จัก opcode นี้; (b) `ROPacketStream` เดิมเจอ opcode ที่ไม่รู้จักจะกลืนทุกอย่างที่เหลือใน WS chunk เดียวเป็น packet เดียว (ทำให้ spawn / `ZC_NOTIFY_ACT` / skill list หายเป็นช่วง ๆ) โดย opcode ที่ขาดคือ `0x09e7` (3B), `0x0a24` (66B), `0x0a23` (len@2), `0x0a23`/`0x09f8`/`0x0aff` (quest/achievement), `0x0adf` (58B `ZC_ACK_REQNAMEALL_NPC`), `0x01c8` (15B `ZC_USE_ITEM_ACK`), `0x0acc` (18B), `0x0add` (24B), `0x019b` (10B), `0x00a1` (6B), `0x0b77` (len@2), `0x00c7` (len@2), `0x00c4` (6B), `0x00ca` (3B), `0x00cb` (3B), `0x0b41` (70B) ฯลฯ
- **ที่แก้ใน `js/ro-protocol.js`**: เพิ่มความยาว opcode เหล่านี้ครบ + `ROPacketStream` มีกลไก **resync อัตโนมัติ** เมื่อเจอ opcode แปลกที่ไม่มีในตาราง (สแกนหาจุดเริ่ม packet ถัดไปที่ header 2 ตัวติดกัน valid แล้วตัด unknown packet แบบ `unknown: true` โดยไม่ทิ้งส่วนที่เหลือของ chunk) + `parseZCAttackFailureForDistance` (targetAid.L, targetX.W, targetY.W, x.W, y.W, range.W)
- **ที่แก้ใน `js/main.js`**: รับ `0x0139` → `onAttackTooFar()` เข้าสถานะ `attackChase`; ใน frame loop `updateAttackChase()` จะเดินเข้าหาเป้าด้วย `CZ_REQUEST_MOVE 0x035f` แบบ budget ≤15 เซลล์ (`findBudgetedTarget`) ทีละช่วงจนระยะถึง range + 1.15 เซลล์ แล้วส่ง `CZ_ACTION_REQUEST 0x088e (action=7)` ซ้ำอัตโนมัติ → server จึงเริ่มตีจริงและส่ง `ZC_NOTIFY_ACT 0x08c8` / `ZC_HP_INFO 0x0977` / `ZC_NOTIFY_VANISH 0x0080`
- **ทดสอบสดกับ rAthena** (Chrome headless + บัญชี `webtest`, เดินเข้าไปใกล้ Poring ด้วยการคลิก minimap แล้ว `attackEntity`): ดาเมจ `14` ขึ้นทันที (ภาพ `docs/ui-game-combat-hit.png`), Poring HP `55 → 27 → 13 → 0`, Poring ตีกลับ `5` (HP ผู้เล่น `45 → 40 → 36`), มอนตาย → แชท `มอนสเตอร์ถูกกำจัด!`, EXP `202 → 352`, Job Lv `3 → 4`, เป้าถูกล้าง, ไม่มี runtime exception; ตรวจ stream `map_203_s2c.bin` ใหม่: parse ได้ 124/124 packets, leftover 0 (เดิมเจอ `0x09e7(11591)` กลืนทั้ง chunk), ตรวจ 25 ไฟล์ capture ล่าสุด: 24/25 clean (เหลือแค่ `0x09f9` ที่ resync ข้ามให้อัตโนมัติ)

### 2) แสดงอาวุธ / โล่ / ชุด / หมวก บนตัวละคร
- เพิ่ม `drawPlayerEquipment(sx, sy, sc, bodyLayer)` ใน `drawCharacter()` — วาด overlay แบบ pixel-art ในพิกัดเดียวกับ layer ของ body (ผูกกับ `equipState` ที่อัปเดตจาก server: `ZC_REQ_WEAR_EQUIP_ACK 0x0999`, `ZC_REQ_TAKEOFF_EQUIP_ACK 0x099a`, รายการ equip ตอน login, mirror ตามทิศกล้อง)
  - **อาวุธ**: แยกทรงตามหมวดจาก `weaponCategoryInfo()` — Dagger (ดาบสั้น), Sword (ดาบยาว+กระบัง+ด้าม), Axe (ขวาน), Mace/Club (กระบองหัวเหล็ก), Staff (ไม้เท้า+ลูกแก้ว), Bow (ธนู+สาย), Spear (หอก), อื่น ๆ เป็นดาบ
  - **โล่**: โล่มือซ้าย (วงกลมเงินขอบเข้ม + ปุ่มทอง) เมื่อมีไอเทมในช่อง `shield`
  - **ชุด**: shoulder pads + เข็มขัด + หัวเข็มขัด สีตามชื่อชุด (Cotton Shirt ขาว, Adventurer's Suit น้ำตาล, อื่น ๆ ฟ้า)
  - **หมวก**: ปีกกวาด + ตัวหมวก + สายรัด (สีตามชื่อ Hat/Cap)
- **ทดสอบสด**: ค่าเริ่มต้น Knife + Cotton Shirt + Hat → เห็นหมวกฟางเหลือง + ไหล่/เข็มขัดขาว + มีดสั้น (ภาพ `docs/ui-game-equip-knife-hat.png`); `sendWearEquip` Sword + Guard → ถอด Knife, สวม Sword, สวม Guard สำเร็จ → เห็นดาบยาวเงินข้างมือขวา + โล่กลมมือซ้าย + หมวก/ชุดเดิม เปลี่ยนตาม equip จริง (ภาพ `docs/ui-game-equip-sword-shield.png`), ATK 27, DEF 38, ไม่มี runtime exception

### 3) ไอเทมไอคอน + คำอธิบายเพิ่ม
- **ไอคอน 6,722 ชิ้น** (จากเดิม 10): แตก BMP ไอเทมจาก `data.grf` (`data\texture\유저인터페이스\item\*.bmp` 9,709 ไฟล์) → ถอดชื่อไฟล์ที่ GrfCL เขียนเพี้ยน (CP949 bytes ถูกอ่านเป็น Windows-874) กลับเป็นชื่อเกาหลี → จับคู่รหัสไอเทมผ่าน `data\idnum2itemresnametable.txt` (7,874 รายการ) → แปลง BMP 8-bit palette/24-bit เป็น PNG RGBA (พื้นหลัง magenta โปร่งใส, มี CRC32/zlib encoder ในตัว) เขียน `assets/items/icons/<id>.png` + `manifest.json` (6722 ids, 36 KB; รวมไฟล์ ~2.45 MB) — ครอบคลุมโพชั่น 501+, อาวุธ/ชุด/โล่คลาสสิก, วัสดุ ฯลฯ ส่วนไอเทมใหม่ที่ไม่อยู่ในตารางคลาสสิกจะ fallback เป็น glyph เดิม
- **คำอธิบายไอเทมภาษาไทย** (`itemDescriptionLines()`): สร้างจาก metadata ของ `items.json` (ชนิด/หมวดอาวุธ/ตำแหน่งสวมใส่/ATK/DEF/ระยะ/ระดับอาวุธ-เกราะ/ช่องการ์ด/Req Lv/น้ำหนัก) แสดงเป็นการ์ดบรรทัด `• …` ใต้ตัวเลข stat ในแผงรายละเอียด Inventory (`renderInventoryDetail`) และ Storage (`renderStorageDetail`) + มี tooltip เดิม; ตัวอย่าง Knife: `อาวุธดาบสั้น — เพิ่มพลังโจมตีทางกายภาพ (ATK) เมื่อสวมใส่ในมือขวา / โจมตี 17 · ระดับอาวุธ 1 · ระยะโจมตี 1 เซลล์ · ช่องการ์ด 3 / ต้องมีเลเวลตัวละครอย่างน้อย 1 / น้ำหนักต่อชิ้น 400 หน่วย` (ภาพ `docs/ui-game-inventory-desc.png` — เห็น PNG icon Knife โหลดจริง `naturalWidth > 0`)

### 4) หน้าจอเสียชีวิต + เกิดใหม่
- `ZC_NOTIFY_VANISH 0x0080` type=1 (CLR_DEAD) ของตัวเองใช้ **GID ของตัวละคร** (`clif_clearunit_single(sd->id, CLR_DEAD)`) ไม่ใช่ AID — แก้ detection ให้เทียบ `player.stats.gid` → `onSelfDeath()`: ตั้ง `playerDead`, HP 0, หยุดเดิน/โจมตี/ยกเลิก skill ที่ค้าง, แสดง overlay `#death-overlay` (การ์ดแดง "💀 คุณเสียชีวิต" + คำอธิบาย + ปุ่ม `#death-respawn-btn` "กลับจุดเซฟ")
- ปุ่มกลับจุดเซฟ → `requestRespawn()` ส่ง `CZ_RESTART 0x00b2 type=0` + ส่ง `CZ_NOTIFY_ACTORINIT 0x007d` ซ้ำ (rAthena `pc_respawn()` → `pc_setpos(save point)` ตั้ง `state.rewarp=1` และจะส่ง `ZC_NPCACK_MAPMOVE 0x0091` เมื่อ client ack map load) → `onServerWarp` โหลด map ใหม่/ย้ายจุดเกิด; ซ่อน overlay เมื่อได้รับ `0x0091`, `0x02eb`, self spawn (`0x09ff/0x09fe/0x09fd` ที่ `aid === selfAid`) หรือ HP กลับมา > 0 (`applyStatChange`)
- บล็อกการเดิน/โจมตีขณะตาย (`requestMove`, `attackEntity` return ถ้า `playerDead`); รีเซ็ต overlay ตอน logout/เข้าเกมใหม่
- **ทดสอบ**: UI overlay + สถานะ dead + ข้อความแชท + reset ผ่าน (ภาพ `docs/ui-game-death-overlay.png`); ยังไม่ได้ทดสอบเส้นตายจริงจากมอนตีจน HP 0 → กดปุ่ม → respawn เต็มรอบ (ดูข้อจำกัด)

### 5) ร้านค้า NPC ซื้อ–ขาย
- **Protocol (PACKETVER 20250604, MAIN)**: S→C `0x00c4 ZC_SELECT_DEALTYPE` (6B, npcId.L) → C→S `0x00c5 CZ_ACK_SELECT_DEALTYPE` (7B: npcId.L, type.B 0=ซื้อ/1=ขาย) → S→C `0x0b77 ZC_PC_PURCHASE_ITEMLIST` (len@2, entry 19B: itemId.L, price.L, discountPrice.L, itemType.B, viewSprite.W, location.L) หรือ `0x00c7 ZC_PC_SELL_ITEMLIST` (len@2, entry 10B: index.W, price.L, overcharge.L); C→S `0x00c8 CZ_PC_PURCHASE_ITEMLIST` (len@2, entry 6B: amount.W, itemId.L) หรือ `0x00c9 CZ_PC_SELL_ITEMLIST` (len@2, entry 4B: index.W, amount.W); S→C `0x00ca ZC_PC_PURCHASE_RESULT` (3B: result.B), `0x00cb ZC_PC_SELL_RESULT` (3B: result.B); S→C `0x0b41 ZC_ITEM_PICKUP_ACK` (70B: index.W, count.W, nameid.L, identified, damaged, cards[4], location, type, result, expire, bind, options[5], favorite, look.W, refine, grade) ใช้ sync ไอเทมที่ซื้อเข้า `inventory`
- **UI `#shop-window`** (ลากย้ายได้, มีปุ่ม ✕): เฟส `deal` มีปุ่ม `ซื้อสินค้า / ขายสินค้า / ยกเลิก`; เฟสถัดไปเป็นรายการสินค้า (icon + ชื่อ + ราคา/ราคาลด + จำนวนที่มี), แถบจำนวน `− qty +`, ยอดรวม `รวม N z`, ปุ่ม `ซื้อ`/`ขาย`
  - ซื้อ: เลือกสินค้า → จำนวน 1..99 → `CZ_PC_PURCHASE_ITEMLIST` → ผลลัพธ์ `0x00ca` แสดงข้อความไทยต่อรหัส (`Zeny ไม่พอ`, `น้ำหนักเกินกำหนด`, `ไอเทมในกระเป๋าเต็ม` ฯลฯ) แล้วปิดหน้าต่าง
  - ขาย: เลือกไอเทมในกระเป๋า → จำนวน 1..count → `CZ_PC_SELL_ITEMLIST` → ผล `0x00cb` สำเร็จ/ไม่สำเร็จ + ตัดจำนวนในกระเป๋าฝั่ง client
  - `onItemPickupAck` (0x0b41): เพิ่ม/อัปเดตไอเทมใน `inventory.equip/normal` ตามชนิด แล้ว re-render หน้าต่าง Inventory/Storage/Shop
- **ทดสอบสดกับ rAthena** (ส่ง packet จาก client จริงในเกม): กดปุ่มซื้อในหน้าต่างร้าน → server ตอบ `ZC_PC_PURCHASE_RESULT 0x00ca result=1` → แชท `ซื้อสินค้าไม่สำเร็จ: Zeny ไม่พอ` + ปิดหน้าต่าง; กดปุ่มขาย → server ตอบ `ZC_PC_SELL_RESULT 0x00cb result=1` → แชท `ขายสินค้าไม่สำเร็จ` + ปิดหน้าต่าง (ยืนยันว่า packet 0x00c8/0x00c9 ที่ส่งไป parse ได้ถูกต้องและ handler 0x00ca/0x00cb/0x0b41 ทำงาน) — UI buy/sell list + qty + total ผ่าน (ภาพ `docs/ui-game-shop-buy.png`, `docs/ui-game-shop-sell.png`); ยังไม่ได้คุยกับ NPC ร้านค้าจริงเพื่อเปิดรายการ `0x0b77/0x00c7` จาก server (ดูข้อจำกัด)

### ไฟล์ที่แก้
- `js/ro-protocol.js`: เพิ่ม FIXED_LENGTH (`0x0139:16, 0x09e7:3, 0x0a24:66, 0x0adf:58, 0x01c8:15, 0x0acc:18, 0x0add:24, 0x019b:10, 0x00a1:6, 0x0b41:70, 0x00c4:6, 0x00ca:3, 0x00cb:3`), LEN_AT_2 (`0x0a23, 0x09f8, 0x0aff, 0x02c1, 0x0b77, 0x00c7`), `ROPacketStream` resync, builders/parsers: `buildCZRestart`, `buildCZSelectDealType`, `parseZCPurchaseItemList`, `buildCZPurchaseItems`, `parseZCPurchaseResult`, `parseZCSellItemList`, `buildCZSellItems`, `parseZCSellResult`, `parseZCItemPickupAck`, `parseZCAttackFailureForDistance`
- `js/main.js`: `attackChase`/`onAttackTooFar`/`updateAttackChase` + case `0x0139`; `drawPlayerEquipment`+hook ใน `drawCharacter`; `itemDescriptionLines` + `.d-desc` ใน detail ทั้ง Inventory/Storage; `playerDead`/`onSelfDeath`/`showDeathOverlay`/`hideDeathOverlay`/`requestRespawn`, case `0x0080` self GID, hide overlay ใน `0x0091/0x02eb/self spawn`/`applyStatChange`; shop state & `renderShopWindow/openShopDeal/chooseShopDeal/onShopBuyList/onShopSellList/confirmShopBuy/confirmShopSell/closeShopWindow/onItemPickupAck/initShopWindow` + cases `0x00c4/0x0b77/0x00c7/0x00ca/0x00cb/0x0b41`; `DRAGGABLE_WINDOW_IDS` + `shop-window`; `initGameUI` + `initShopWindow`; `resetGameUiLayout`/`resetGameUI`/`resetShopState`/`hideDeathOverlay`; `__poc` เพิ่ม getters/hooks (`shop`, `playerDead`, `attackChase`, `onAttackTooFar`, `onShopBuyList`, `onShopSellList`, `confirmShopBuy/Sell`, `onItemPickupAck`, `onSelfDeath`, `requestRespawn`, `itemDescriptionLines`)
- `index.html`: `#shop-window` (deal buttons, `.shop-list`, `.shop-row`, `.shop-ic`, `.shop-name`, `.shop-price`, `.shop-foot`, `.shop-qty`, `.shop-ok`), `#death-overlay` (`.death-card`, `.death-title`, `#death-text`, `#death-respawn-btn`), CSS `.d-desc`
- `assets/items/icons/*.png` + `manifest.json` (สร้างใหม่ 6,722 ไอคอน), `docs/ui-game-*.png` ใหม่ 7 ภาพ

### ข้อจำกัดที่เหลือในรอบนี้
- ภาพอาวุธ/โล่/ชุด/หมวกบนตัวละครเป็น **pixel-art overlay แบบ procedural** (ไม่ใช่ SPR/ACT ของอาวุธจาก GRF) — ตำแหน่งมือ/หัวเป็นสัดส่วนเทียบกรอบ body layer; ยังไม่รองรับ animation ท่าตี/เดินของอาวุธจริง และยังไม่รองรับหาง/ปีก/ชุดพิเศษ
- ยังไม่ได้ทดสอบเส้นตายจริง (มอนตีจน HP 0 → overlay → กดกลับจุดเซฟ → respawn) กับ server — โค้ด طرف client พร้อมและทดสอบ UI แล้ว; ต้องระวังว่า `pc_setpos` กรณีจุดเซฟอยู่ map เดียวกันใช้กลไก `rewarp` (ส่ง `0x7d` หลัง `0x00b2` เพื่อรับ `0x0091`)
- ยังไม่ได้เปิดร้าน NPC จริงในเกม (ต้องเดินไปหา NPC ประเภทร้านค้า เช่น ใน Prontera) — ยืนยันเฉพาะ packet ขาออก/ผลลัพธ์ผ่าน server (`0x00c8→0x00ca`, `0x00c9→0x00cb`) และ UI; ยังไม่มีการยืนยันว่าซื้อสำเร็จแล้ว `0x0b41` อัปเดตกระเป๋าครบทุกกรณี (ซื้อหลายชิ้น/ไอเทม stack/กระเป๋าเต็ม)
- ไอคอนใหม่ครอบคลุมเฉพาะไอเทมในตาราง classic (6,722 ids) ไอเทมยุคใหม่ยังใช้ glyph; คำอธิบายไอเทมเป็นข้อความไทยที่สร้างจาก metadata (ไม่ใช่คำอธิบายผลของไอเทมจาก iteminfo.lub ของ client)
- ยังไม่มีเสียง/เอฟเฟกต์ต่อสู้, ไม่มีคูลดาวน์สกิล, บัค/ฟีเจอร์อื่นตาม Phase ก่อนหน้า

## Phase 9 — Kafra Storage + หน้าต่าง Skills + Hotbar ใช้งานได้จริง (F1–F9)

### ภาพรวม
- **หน้าต่าง Kafra Storage** (`#storage-window`): แสดงเมื่อ server ส่งรายการคลัง (`invType = 2`) — 4 แท็บ (`ทั้งหมด / อาวุธ / ชุดสวมใส่ / อื่น ๆ`), กริด 5 คอลัมน์, badge `+n` refine / จำนวน, แผงรายละเอียด + ปุ่ม `ถอนออก`, ปุ่ม `✕` ปิดส่ง `CZ_CLOSE_STORE 0x00f7`
  - **ฝากของ**: ดับเบิลคลิกไอเทมใน Inventory ขณะหน้าต่าง Storage เปิด, ปุ่ม `ฝากเข้าคลัง` ในแผงรายละเอียด, หรือลากไอเทมจากกระเป๋าไปวางบนกริด Storage → `CZ_MOVE_ITEM_FROM_BODY_TO_STORE 0x0364` (index = client index เดิมจาก list packet, amount = count; ไอเทมที่สวมใส่อยู่ต้องถอดก่อน)
  - **ถอนของ**: ดับเบิลคลิกไอเทมใน Storage หรือปุ่ม `ถอนออก` → `CZ_MOVE_ITEM_FROM_STORE_TO_BODY 0x0365` (index = storage index จาก list packet)
  - server ส่งรายการกระเป๋า/คลังชุดใหม่กลับมาหลังย้ายของ (`0x0b08/0x0b09/0x0b39/0x0b0b` ทั้ง invType 0 และ 2) → client อัปเดตทั้งสองหน้าต่างอัตโนมัติ
- **หน้าต่าง Skills** (`#skills-window`, เมนู `MENU → Skills` ปลดล็อกเป็น toggle `uiToggles.skills` ค่าเริ่มต้นปิด): รายชื่อสกิลจาก `ZC_SKILLINFO_LIST 0x010f` (glyph ตามชนิด, ชื่อ, `Lv. / SP` หรือ `Passive`), แผงรายละเอียด (ชนิดสกิล, Lv., SP, Range, อัปเลเวลได้), ปุ่ม `ใช้งาน`, ดับเบิลคลิกเพื่อใช้, ลากไปวางบน Hotbar ได้
- **Hotbar ใช้งานจริง**: ช่อง F1–F9 ที่ผูกไว้ (จาก `ZC_SHORTCUT_KEY_LIST 0x0b20`) แสดง glyph + ชื่อไอเทม/สกิล; **กด F1–F9 = เลือกช่อง + ใช้ทันที** (คลิกช่อง = เลือกอย่างเดียว), ลากไอเทมจาก Inventory หรือแถวสกิลจาก Skills มาวางบนช่องเพื่อผูกปุ่ม → ส่ง `CZ_SHORTCUT_KEY_CHANGE2 0x0b21` (server บันทึก hotkey ถาวรที่ตัวละครผ่าน `HOTKEY_SAVING` ใน `mmo.hpp`)
- **การใช้สกิล**
  - self/support (`inf & 4` หรือ `inf & 0x10`): กด `ใช้งาน`/F-key → ส่ง `CZ_USE_SKILL 0x0438` target = self GID ทันที
  - attack (`inf & 1`): กดแล้วเข้าสถานะเลือกเป้าหมาย → คลิกมอนในฉาก → ส่ง `CZ_USE_SKILL 0x0438` target = AID ของมอน
  - ground (`inf & 2`): กดแล้วคลิกบนพื้นในฉาก → ส่ง `CZ_USE_SKILL_TOGROUND 0x0366` (x, y ของเซลล์)
  - ยกเลิกการเลือกด้วยคลิกขวาบนฉาก หรือ `Esc`; passive (`inf == 0`) → ข้อความ "สกิลติดตัว ไม่ต้องกดใช้"
  - `ZC_ACK_TOUSESKILL 0x0110` → ข้อความบอกเหตุผลที่ใช้ไม่ได้ (เลเวล/SP/HP ไม่พอ, ติดดีเลย์, ต้องใช้วัตถุดิบ, ต้องสวมอุปกรณ์)
  - `ZC_ADD_SKILL 0x0111`, `ZC_SKILLINFO_UPDATE 0x010e`, `ZC_SKILLINFO_UPDATE2 0x07e1`, `ZC_SKILLINFO_DELETE 0x0441` อัปเดตรายการสกิลแบบเรียลไทม์

### Protocol (PACKETVER 20250604 — MAIN build: `PACKETVER_MAIN_NUM = 20250604`; `PACKETVER_RE_NUM` / `PACKETVER_ZERO_NUM` ไม่ถูก define)
- **C→S**
  - `CZ_USE_SKILL 0x0438` 10B: `opcode.W, skillLv.W, skillId.W, targetId.L` (opcode จาก block `#elif PACKETVER > 20180307` ใน `clif_shuffle.hpp` — ค่า canonical หลัง 2018-03-07)
  - `CZ_USE_SKILL_TOGROUND 0x0366` 10B: `opcode.W, skillLv.W, skillId.W, x.W, y.W` (packet เดียวกันใน block เดียวกัน)
  - `CZ_SHORTCUT_KEY_CHANGE2 0x0b21` 13B: `opcode.W, tab.W, index.W, isSkill.B, id.L, count.W` (`clif_parse_Hotkey`: idx = index + tab*38)
  - `CZ_MOVE_ITEM_FROM_BODY_TO_STORE 0x0364` 8B: `opcode.W, index.W (client index = slot+2), amount.L`
  - `CZ_MOVE_ITEM_FROM_STORE_TO_BODY 0x0365` 8B: `opcode.W, index.W (storage index = slot+1), amount.L`
  - `CZ_CLOSE_STORE 0x00f7` 2B: `opcode.W`
- **S→C storage**: ใช้ชุดเดียวกับ inventory แต่ `invType = 2` (INVTYPE_STORAGE) — `0x0b08` start (มีชื่อคลังต่อท้าย), `0x0b09` normal list (unified `inventorylistnormalType = storageListNormalType = 0x0b09`), `0x0b39` equip list (`0x0b39`), `0x0b0b` end; ดัชนีฝั่ง storage = slot+1 (`client_storage_index`) ต่างจาก inventory = slot+2 (`client_index`)
- **S→C skills (MAIN-only build → ไม่มี `RE_NUM >= 20190807` จึงเป็น struct เก่า)**
  - `ZC_SKILLINFO_LIST 0x010f` len@2: `SKILLDATA[37]` → `id.W, inf.L, level.W, sp.W, range2.W, name[24], upFlag.B`
  - `ZC_ADD_SKILL 0x0111` 39B = opcode.W + `SKILLDATA[37]`
  - `ZC_SKILLINFO_UPDATE 0x010e` 11B: `id.W, level.W, sp.W, range2.W, upFlag.B`
  - `ZC_SKILLINFO_UPDATE2 0x07e1` 15B: `id.W, inf.L, level.W, sp.W, range2.W, upFlag.B`
  - `ZC_SKILLINFO_DELETE 0x0441` 4B: `id.W`
  - `ZC_ACK_TOUSESKILL 0x0110` 14B: `skillId.W, btype.L, itemId.L, flag.B, cause.B` (flags/cause: `clif_skill_fail`: flag=0 = ใช้ไม่ได้, cause 0=เลเวล, 1=SP, 2=HP, 4=interval, 71=need item, 72=need equipment)
- **ยืนยันกับ packet capture จริง**: `logs/session-20261217-043601/map_144_s2c.bin` @1145 พบ `0f 01 29 00 …` → len = 0x29 = 41 = 4 + 37×1, entry `NV_BASIC` (id=1, inf=0, level=0, sp=0, range=0, up=1; name `"NV_BASIC"` ที่ offset 16 ของ packet = +12 ของ entry) และ packet `0x0b20` 271B อยู่ที่ offset 1186 = 1145 + 41 พอดี → ยืนยันทั้ง SKILLDATA 37B และ `ZC_SHORTCUT_KEY_LIST`

### ไฟล์ที่แก้
- `js/ro-protocol.js`: `FIXED_LENGTH` เพิ่ม `0x0110: 14`, `0x010e: 11`, `0x07e1: 15`, `0x0111: 39`, `0x0441: 4`; builders `buildCZUseSkill`, `buildCZUseSkillToGround`, `buildCZShortcutKeyChange`, `buildCZMoveItemToStorage`, `buildCZMoveItemFromStorage`, `buildCZCloseStore`; parsers `parseZCSkillInfoList`, `parseZCAddSkill`, `parseZCSkillInfoUpdate`, `parseZCSkillInfoUpdate2`, `parseZCSkillInfoDelete`, `parseZCUseSkillAck`, `parseSkillData` (exported)
- `js/main.js`:
  - state `storage` (`open, loaded, name, equip, normal, tab, selectedKey`), `skills` (Map id → skill), `skillsLoaded`, `selectedSkillId`, `pendingSkillUse`
  - handlers: `0x010f` (list ใหม่ทั้งหมด), `0x0111`, `0x010e`, `0x07e1`, `0x0441`, `0x0110`; route `invType === 2` ของ `0x0b08/0x0b09/0x0b39/0x0b0b` เข้า storage (ไม่ปนกับ inventory) + เปิดหน้าต่าง Storage อัตโนมัติ
  - ฟังก์ชัน storage: `resetStorageState`, `setStorageWindowVisible`, `closeStorageWindow`, `storageByKey`, `selectedStorageItem`, `storageItemsForTab`, `renderStorageDetail`, `renderStorageWindow`, `initStorageWindow`, `sendMoveItemToStorage`, `sendMoveItemFromStorage`
  - ฟังก์ชัน skills: `resetSkillsState`, `skillTypeLabel`, `isPassiveSkill`, `skillGlyph`, `renderSkillsDetail`, `renderSkillsWindow`, `initSkillsWindow`, `cancelPendingSkill`, `useSkillFromUI`, `castSkillTargeted`, `castSkillGround`, `SKILL_FAIL_CAUSE`, `INF`
  - hotbar: `hotkeyLabel`, `refreshHotbarLabels`, `triggerHotkey`, `assignHotkey` + drag/drop ใน `buildHotbar`/`renderHotbarSlot`; keydown F1–F9 เรียก `triggerHotkey` (ยกเว้นตอนพิมพ์ข้อความ), `Esc` ยกเลิก `pendingSkillUse`; `endPointer`: pending attack skill → คลิกมอนยิง `castSkillTargeted`, pending ground skill → คลิกพื้นยิง `castSkillGround`; `contextmenu`: ยกเลิก pending skill
  - inventory: เซลล์ `draggable` + `dragstart` (`rohot:item:<index>`), ดับเบิลคลิกขณะ storage เปิด = ฝากของ, ปุ่ม `ฝากเข้าคลัง` (`data-act="store"`) ในแผงรายละเอียด (ซ่อนถ้าไอเทมสวมใส่อยู่), `storage-grid` รับ drop; เมนู `Skills` ใน `MENU_ITEMS` เปลี่ยนเป็น `toggle: 'skills'`; `DEFAULT_UI_TOGGLES.skills = false`; `UI_TOGGLE_TARGETS.skills = 'skills-window'`; `DRAGGABLE_WINDOW_IDS` เพิ่ม `skills-window`, `storage-window`; `resetGameUiLayout` เรียก `closeStorageWindow(false)` + `cancelPendingSkill(true)`; `resetGameUI` เพิ่ม `resetStorageState()` + `resetSkillsState()`; `initGameUI` เพิ่ม `initStorageWindow()` + `initSkillsWindow()`; `__poc` เพิ่ม getters/hooks (`storage`, `skills`, `serverHotkeys`, `pendingSkillUse`, `triggerHotkey`, `assignHotkey`, `useSkillFromUI`, `castSkillTargeted`, `castSkillGround`, `sendMoveItemToStorage`, `sendMoveItemFromStorage`, `closeStorageWindow`, `renderStorageWindow`, `renderSkillsWindow`)
- `index.html`: หน้าต่าง `#storage-window` (`#storage-title`, `#storage-count`, `#storage-close`, `.storage-tab`, `#storage-grid`, `#storage-detail`, `#storage-hint`) และ `#skills-window` (`#skills-count`, `#skills-grid`, `.skill-row`, `#skills-detail`, `#skills-hint`); CSS `.skills-body`, `.skills-grid`, `.skill-row*`, `.inv-act-btn.store`, `.inv-grid.drop-hover`, `.hot-name`, `.hot-slot.bound`, `.hot-slot.drop-hover`

### ทดสอบ
- **Protocol unit test** (`test_proto.js` รันด้วย Node VM โหลด `ro-protocol.js`): build/parse round-trip ของ `0x0364/0x0365/0x00f7/0x0438/0x0366/0x0b21` และ parse `0x010f/0x0111/0x010e/0x07e1/0x0441/0x0110` + stream แบบ split ข้าม chunk → **ALL PASS**
- **ตรวจ packet จริงจาก capture**: `map_144_s2c.bin` @1145 `0f 01 29 00 …` len 41 = 4 + 37 → `NV_BASIC` ตามด้วย `0x0b20` 271B ที่ 1186 (= 1145 + 41) → SKILLDATA 37B (name[24] @+12, upFlag @+36) และ hotkey list ตรงกับ parser
- **CDP UI test** (Chrome headless 1280×720 เปิดหน้าเว็บจริง + seed state ผ่าน `__poc`; ไม่มี runtime exception, หน้าโหลดผ่านไม่มี error):
  - MENU toggle Skills เปิด/ปิด `#skills-window` ได้; เรนเดอร์ 3 แถว (`✚First Aid Lv.1 · SP 3`, `⚔Bash Lv.2 · SP 7`, `Basic Skill Passive`); คลิกแถว → รายละเอียด `First Aid | ใช้งาน | สนับสนุน · อัปเลเวลได้ | Lv.1 · SP 3 · Range 9`; ดับเบิลคลิก passive → ข้อความ "เป็นสกิลติดตัว"; กดใช้งาน support → เรียกส่ง (ขึ้น "ยังไม่ได้เชื่อมต่อ map server" เพราะไม่ได้ login); attack skill → `pendingSkillUse = 5` + ข้อความเลือกเป้าหมาย
  - Storage: แสดง 2 ไอเทม, title `Storage`, `Slots 2 / 100`; แท็บอาวุธ/อื่น ๆ กรองถูก (1/1/2); คลิกเซลล์ Knife → รายละเอียด `Knife | ถอนออก | อาวุธ · ดาบสั้น (Dagger) | ATK 17 · Weight 400 · Req Lv 1`; ดับเบิลคลิกใน Storage → เรียก `sendMoveItemFromStorage`; โหมดคลังใน Inventory: Red Potion มีปุ่ม `ฝากเข้าคลัง`, Sword (สวมใส่อยู่) ซ่อนปุ่ม + ดับเบิลคลิกแล้วขึ้นข้อความ "ต้องถอดไอเทมก่อนฝากเข้าที่เก็บของ", ดับเบิลคลิก Red Potion → เรียก `sendMoveItemToStorage`; `dragstart` ให้ `rohot:item:3`; drop `rohot:skill:3` บนช่อง hotbar → เข้า `assignHotkey`; `triggerHotkey(0)` → ช่อง 0 เป็น `active` + เรียกใช้สกิล; ปิด storage → `storage.open=false`, หน้าต่างได้ `.ui-off`, state ถูกล้าง — **ALL UI TESTS PASS**
  - ตรวจภาพหน้าต่าง Storage (2 ไอเทม: Knife +2, Wood ×12 / แผงรายละเอียด + ปุ่มถอนออก) และ Skills (3 แถว) ที่ 1280×720 วางต่อจาก Inventory โดยไม่ทับกัน (ภาพชั่วคราว `ui_new_windows.png` — seed ข้อมูลผ่าน `__poc` ไม่ใช่การเล่นจริง)
- **ยังไม่ได้ทดสอบ e2e กับ server จริง**: ตอนทดสอบ บัญชี `webtest` ถูก browser session อื่นที่เปิดค้างอยู่ถือสิทธิ์ online อยู่ (login ใหม่ค้างที่ "กำลังเชื่อมต่อเซิร์ฟเวอร์ตัวละคร", `char_*_c2s/s2c` เป็น 0 bytes) → วิธีทดสอบเมื่อว่าง: login `webtest / webtest123` → `WebChar` → เปิด Storage ผ่าน Kafra (Novice ต้องมี Basic Skill ≥ 6 หรือใช้คำสั่ง/NPC ที่เปิด storage) ให้ server ส่งชุด `0x0b08` invType 2 → ดับเบิลคลิกฝาก/ถอนของ; เปิด `MENU → Skills` → กดใช้งาน/ลากใส่ Hotbar → กด F1–F9 จริง

### ข้อจำกัดที่ยังไม่มีในรอบนี้
- ยังไม่มีการถามจำนวนตอนฝาก/ถอน (ย้ายทั้งกองเป็นค่า default), ยังไม่มีการอัปเดตแบบ optimistic (รอ server ส่ง list ชุดใหม่)
- Storage ยังแสดง `Slots n / 100` คงที่ (ยังไม่รองรับ guild storage / premium storage / cart), ปุ่ม `✕` ปิดเฉพาะ state ฝั่ง client + ส่ง `0x00f7`
- สกิล ground ใช้พิกัดเซลล์จากจุดที่คลิก (ยังไม่มี targeting ring), ยังไม่มีการแสดงคูลดาวน์/เอฟเฟกต์ (`ZC_SKILL_POSTDELAY 0x043d` ยังไม่ parse), ป้ายชื่อบนช่อง Hotbar จะอัปเดตหลังได้รับ `0x0b20`/ผูกปุ่มใหม่ (ยังไม่ได้เห็นภาพจริงจาก server ในรอบทดสอบนี้)

## Phase 8 — ระบบต่อสู้กับมอนสเตอร์ + กระเป๋า/อาวุธ/ชุดสวมใส่ (Inventory & Equipment)

### ภาพรวม
- **โจมตีมอนสเตอร์**: คลิกที่มอน (objecttype 5 เช่น Poring / Lunatic) ในฉาก → ส่ง `CZ_ACTION_REQUEST (0x088e, action = 7)` → rAthena (`unit_attack` แบบต่อเนื่อง) เดินเข้าหาเป้าและตีให้เอง; คลิกพื้นเพื่อเดินจะหยุดโจมตี
- **แสดงผลการต่อสู้**: ตัวเลขดาเมจลอยจาก `ZC_NOTIFY_ACT 0x08c8` (ขาว = เราตีมอน, แดง = เราถูกตี, ส้ม+`!` = คริติคอล, ฟ้า = SP damage, `Miss` = หลบ), วงเป้าแดงกะพริบ + แถบ HP มอนพร้อมตัวเลข `hp / maxhp` จาก `ZC_HP_INFO 0x0977`, มอนตาย (`ZC_NOTIFY_VANISH 0x0080` type 1) → ข้อความ `มอนสเตอร์ถูกกำจัด!` + ค่า EXP/Job EXP อัปเดตผ่าน `ZC_LONGLONGPAR_CHANGE 0x0acb`
- **กระเป๋า + ชุดสวมใส่**: เมนู `MENU` (มุมขวาล่าง) → `Inventory` เปิดหน้าต่าง `Inventory & Equipment` (เดิมล็อกอยู่ ปลดล็อกเป็น toggle `uiToggles.inventory`, ค่าเริ่มต้นปิด และรีเซ็ตกลับ default ทุกครั้งที่เข้าเกมเหมือน UI อื่น ๆ)
  - ซ้าย: ช่องชุดสวมใส่ 8 ช่อง — มือขวา (อาวุธ), มือซ้าย (โล่), ชุดสวมใส่ (เกราะ), รองเท้า, ผ้าคลุม, หมวก, เครื่องประดับ 1, เครื่องประดับ 2 — คลิกช่องที่สวมอยู่เพื่อถอด
  - ขวา: แท็บ `ทั้งหมด / อาวุธ / ชุดสวมใส่ / อื่น ๆ`, กริดไอเทม 6 คอลัมน์ (Badge `E` = สวมใส่อยู่, ตัวเลขมุมขวาล่าง = จำนวน, `+n` = refine, glyph มุมขวาบน = หมวดอาวุธ), แผงรายละเอียด (ชื่อ, ประเภท + หมวดอาวุธ/ตำแหน่งสวมใส่, ATK/MATK/DEF/Range/Slots/Weight/Req Lv) + ปุ่ม `สวมใส่` / `ถอดออก` / `ใช้งาน`
  - ดับเบิลคลิกไอเทมเพื่อสวม/ถอด (หรือใช้กับไอเทม Healing/Usable) ได้; หัวหน้าต่างแสดง `Weight now / maxWeight` จาก `SP_WEIGHT 24` / `SP_MAXWEIGHT 25`
  - **หมวดอาวุธ** (`WEAPON_CATEGORIES`): Dagger, 1hSword, 2hSword, 1hSpear, 2hSpear, 1hAxe, 2hAxe, Mace, 2hMace, Staff, 2hStaff, Bow, Musical, Whip, Book, Katar, Knuckle, Revolver, Rifle, Gatling, Shotgun, Grenade, Huuma — แสดงชื่อไทย + อังกฤษ ในช่องสวมใส่ / รายละเอียด / tooltip / บรรทัด `อาวุธ: …` ในหน้า Basic Info
  - หน้า Basic Info เพิ่มบรรทัด `ATK`, `DEF` และ `อาวุธ: …` — ค่าจาก server ล้วน ๆ (`ZC_PAR_CHANGE 0x00b0`: ATK1 41, ATK2 42, MATK1/2 43/44, DEF1/2 45/46, MDEF1/2 47/48, HIT 49, FLEE1/2 50/51, CRITICAL 52, ASPD 53, WEIGHT 24, MAXWEIGHT 25; `ZC_COUPLESTATUS 0x0141`: STR..LUK base+bonus; `ZC_NOTIFY_HP_TO_GROUPM 0x0bab`: HP/SP)

### Protocol (PACKETVER 20250604 — ตรวจจากซอร์ส rAthena ในเครื่อง)
- `CZ_ACTION_REQUEST 0x088e` 7B: `[type.W][targetId.L][action.B]` — action `7` = DMG_REPEAT (ตีต่อเนื่อง), server จัดการเดินเข้าหาเป้า/ระยะตีเอง
- `ZC_NOTIFY_ACT 0x08c8` 34B: `[type.W][srcID.L][targetID.L][serverTick.L][srcSpeed.L][dmgSpeed.L][damage.L][isSPDamage.B][div.W][type.B][damage2.L]` — `type` 0 normal, 4 endure, 5 splash, 6 single, 8 multi-hit, 9 multi-hit endure, 10 critical, 11 lucky dodge, 13 multi-hit crit, 14 splash endure (1/2/3 = pickup/sit/stand ไม่แสดงเลข)
- `ZC_HP_INFO 0x0977` 14B: `[type.W][gid.L][hp.L][maxhp.L]` (server ส่งทุกครั้งที่มอนโดนตี/ฟื้น)
- `CZ_REQ_WEAR_EQUIP 0x0998` 8B: `[type.W][index.W][position.L]` — `position` = บิต `e_equip_point` (ต้อง intersect กับ `location` ของไอเทมจาก server; ส่งบิตเดียว: `Right_Hand 2`, `Left_Hand 32`, `Armor 16`, `Shoes 64`, `Garment 4`, `Head_* 256/512/1`, `Accessory_Right 8` / `Left 128`)
- `ZC_REQ_WEAR_EQUIP_ACK 0x0999` 11B: `[type.W][index.W][wearLocation.L][viewId.W][result.B]` — **result `0` = สำเร็จ, `1` = เลเวลไม่พอ (FAILLEVEL), `2` = ล้มเหลว** (`clif_equipitemack_flag`: `ITEM_EQUIP_ACK_OK = 0`, `FAILLEVEL = 1`, `FAIL = 2` สำหรับ PACKETVER ≥ 20121205)
- `CZ_REQ_TAKEOFF_EQUIP 0x00ab` 4B: `[type.W][index.W]`; `ZC_REQ_TAKEOFF_EQUIP_ACK 0x099a` **9B (packed)**: `[type.W][index.W][wearLocation.L][flag.B]` — **flag `0` = สำเร็จ** (`clif_unequipitemack` invert ค่า success เมื่อ PACKETVER ≥ 20110824)
- เมื่อสลับช่องสวมใส่ server จะส่ง `0x099a` (ถอดชิ้นเดิม) ตามด้วย `0x0999` (ใส่ชิ้นใหม่) — client อัปเดต `wearState` ของทั้งสองชิ้นจาก ack โดยตรง (server ไม่ส่งรายการกระเป๋าซ้ำหลัง equip/unequip)
- `ZC_INVENTORY_START 0x0b08` `[type.W][len.W][invType.B][name…]`; `ZC_INVENTORY_END 0x0b0b` 4B `[type.W][invType.B][flag.B]` (invType 0 = กระเป๋าปกติ)
- **`0x0b09` = ZC_INVENTORY_ITEMLIST_NORMAL** (`inventorylistnormalType = 0xb09`, NORMALITEM_INFO 34B: index i16@0, ITID u32@2, type u8@6, count i16@7, WearState u32@9, card[4] u32@13, expire i32@29, flag u8@33)
- **`0x0b39` = ZC_INVENTORY_ITEMLIST_EQUIP** (`inventorylistequipType = 0xb39`, PACKETVER ≥ 20200916, EQUIPITEM_INFO 68B: index i16@0, ITID u32@2, type u8@6, location u32@7, WearState u32@11, card[4] u32@15, expire i32@31, bind u16@35, viewId u16@37, option_count u8@39, option_data[5×5B]@40, refine u8@65, grade u8@66, flag u8@67) — **ชื่อ opcode สลับกับที่สันนิษฐานตอนแรก** (ดูจาก `packets_struct.hpp` บรรทัด 138–153) และรายการ equip จะมีไอเทม non-stackable ทุกชิ้นในกระเป๋า (ทั้งที่สวมและไม่สวม) โดย `WearState` = บิตช่องที่สวมอยู่
- `CZ_USE_ITEM 0x0439` 8B: `[type.W][index.W][aid.L]` — ปุ่ม `ใช้งาน` ของไอเทม Healing/Usable
- `ZC_COUPLESTATUS 0x0141` 14B: `[type.W][statusType.L][base.L][plus.L]`; `ZC_NOTIFY_HP_TO_GROUPM 0x0bab` 22B (PACKETVER ≥ 20141016): `[type.W][aid.L][hp.L][maxhp.L][sp.L][maxsp.L]`; `ZC_ATTACK_RANGE 0x013a` 4B; `ZC_SPRITE_CHANGE 0x01d7` 15B (server ส่ง LOOK_WEAPON/LOOK_SHIELD หลังสวม/ถอด)

### ไฟล์ที่แก้
- `js/ro-protocol.js`: `FIXED_LENGTH` เพิ่ม `0x08c8: 34`, `0x0977: 14`, `0x0999: 11`, `0x099a: 9`, `0x0bab: 22`; builders `buildCZActionRequest`, `buildCZUseItem`, `buildCZReqWearEquip`, `buildCZReqTakeoffEquip`; parsers `parseZCNotifyAct`, `parseZCHpInfo`, `parseZCWearEquipAck`, `parseZCTakeoffEquipAck`, `parseZCInventoryStart/End/EquipList/NormalList`, `parseZCAttackRange`, `parseZCNotifyHpToGroupm(22)`, `parseZCCoupleStatus`
- `js/main.js`:
  - state `inventory` (`equip` = non-stackable, `normal` = stackable, `loaded`, `weight/maxWeight`, `tab`, `selectedKey`), `equipState` (weapon/shield/armor/shoes/garment/head/acc_r/acc_l), `floatTexts`, `attackTargetAid`, `playerAttackAnimT0/Dur`, `player.extStats`; `resetGameUI()` เรียก `resetInventoryState()` + `clearAttackState()` และล้าง `floatTexts`
  - ฟังก์ชัน: `onNotifyAct`, `onMonsterHpInfo`, `onHpToGroupm`, `onCoupleStatus`, `attackEntity`, `onWearEquipAck`, `onTakeoffEquipAck`, `sendWearEquip`, `sendTakeoffEquip`, `useInventoryItem`, `itemAction`, `preferredEquipPos`, `getEquippedItem`, `renderInventoryWindow`, `renderInventoryDetail`, `initInventoryWindow`, `drawFloatTexts`
  - `endPointer`: คลิกมอน → `attackEntity(ent)`; hover เปลี่ยน cursor เป็น pointer เมื่อชี้ NPC/มอน; `requestMove()` เคลียร์เป้าโจมตี; `frame()` เล่นท่าโจมตี `40+dir` (action 40–47 = attack2 ใน ACT มาตรฐาน 104 actions) ระหว่าง `playerAttackAnimDur`, ล้างเป้าถ้า entity หาย, วาด `drawFloatTexts`; `drawEntities()` วาดวงเป้าแดง + แถบ HP/ตัวเลขมอน + เล่น action `32+dir` เมื่อมอนเป็นฝ่ายตี (`ZC_NOTIFY_ACT`), `upsertEntityFromSpawn()` คงค่า HP ที่รู้จาก `0x0977` ไม่ให้ทับด้วย -1
  - `applyStatChange()` รองรับ SP ของ combat/weight (ATK/DEF/MATK/MDEF/HIT/FLEE/CRITICAL/ASPD/WEIGHT/MAXWEIGHT) + `renderCombatStats()`; `renderBaseStats()` ใช้ `extStats` ถ้ามี
  - `__poc` เพิ่ม `inventory`, `equipState`, `floatTexts`, `attackTargetAid`, `itemDb`, `attackEntity`, `sendWearEquip`, `sendTakeoffEquip`, `useInventoryItem`, `itemAction`, `renderInventoryWindow`
- `index.html`: หน้าต่าง `#inv-window` (`.equip-slot`, `.inv-tab`, `#inv-grid`, `#inv-detail`, `#inv-weight`, `#inv-hint`), CSS `.inv-*` / `.equip-*` / `.cell-*` / `.inv-act-btn`; หน้า Basic Info เพิ่ม `#status-atk`, `#status-def`, `#status-weapon`; `DRAGGABLE_WINDOW_IDS` เพิ่ม `inv-window`
- `assets/items.json` (29,106 ไอเทม: `n, t, st, atk, matk, rng, sl, wl, def, al, lv, wt, loc[]`), `assets/items/icons/<id>.png` 10 ไอเทม (1201 Knife, 1101 Sword, 1501 Club, 1601 Rod, 2301 Cotton Shirt, 2305 Adventurer's Suit, 2401 Sandals, 2101 Guard, 23484 First Aid Box, 6008 Wood) แปลงจาก `data\texture\유저인터페이스\item\<ชื่อเกาหลี>.bmp` ใน `data.grf` → PNG พื้นหลัง magenta โปร่งใส (`C:\Users\thaib\AppData\Local\Temp\opencode\prepare_item_icons.js`); ไอเทมที่ไม่มีไอคอนจะแสดง glyph แทน (เช่น Axe 🪓, Hat 🎩, การ์ด 🃏) — รายชื่อ id ที่มีไฟล์ไอคอนอยู่ใน `assets/items/icons/manifest.json` (client เช็ก manifest ก่อน ไม่ยิง request 404)

### ข้อมูลทดสอบ (DB `ragnarok`)
- seed ไอเทมให้ `WebChar` (char_id 150002, account 2000002 `webtest`): `1201 Knife`, `1101 Sword`, `1301 Axe` (Req Lv 3 — ใช้ทดสอบ FAILLEVEL กับ Lv 2), `1501 Club`, `1601 Rod`, `2301 Cotton Shirt`, `2305 Adventurer's Suit`, `2401 Sandals`, `2101 Guard` (โล่), `2220 Hat`, `23484 First aid Box (5)` (normal/usable)
- ย้าย `last_map` ของ `WebChar` เป็น `prt_fild08` (166,314) — อยู่กลางทุ่ง Poring/Lunatic ใกล้ Prontera (เดิม `izlude_b` ในเมืองไม่มีมอน)

### ผลทดสอบ CDP (Chrome headless)
- **กระเป๋า/ชุดสวมใส่** (login `webtest` → WebChar → MENU → Inventory → คลิกจริงด้วยเมาส์):
  - โหลดกระเป๋าครบ 11 ไอเทม: equip list 10 ชิ้น (Knife wear=2, Cotton Shirt wear=16, Sandals 64, Hat 256 ฯลฯ) + normal list 1 ชิ้น (First aid Box count=1), น้ำหนัก 3900 / 20300
  - สวม Sword → `0x099a` ถอด Knife + `0x0999` OK → `weapon=1101`, `ATK 27 (2+25)`, ASPD 129.0, `อาวุธ: Sword · ดาบมือเดียว (1H Sword)`
  - สวม Axe (Lv 3) → `0x0999` result 1 → ข้อความ `ไม่สามารถสวมใส่ Axe ได้: เลเวลไม่พอ` (อาวุธเดิมไม่เปลี่ยน)
  - สวม Guard → `shield=2101`, `DEF 38`; ถอด → `DEF 18`; ถอด/สวม Cotton Shirt → `DEF 8` → `DEF 18`
  - สวม Rod → `weapon=1601`, `ATK 17 (2+15)`; สวม Knife กลับ → `ATK 19 (2+17)`
  - คลิกเซลล์ → แผงรายละเอียด + ปุ่ม `สวมใส่` ทำงาน; คลิกช่องสวมใส่ → ถอด; ดับเบิลคลิกเซลล์ Knife → สวม; แท็บ `อาวุธ` (Knife, Sword, Axe, Club, Rod) / `ชุดสวมใส่` (Cotton Shirt, Adventurer's Suit, Sandals, Guard, Hat) / `อื่น ๆ` (First aid Box) กรองถูกต้อง; toggle MENU เปิด/ปิดหน้าต่างได้
- **ต่อสู้** (คลิก Poring ด้วยเมาส์จริงที่ตำแหน่งบนจอ): `attackTargetAid=110151377` → `ZC_NOTIFY_ACT` ดาเมจ `14` (ขาว) หลายครั้ง, Poring โดนตี 5 ครั้ง: `hp 55 → 41 → 27 → 13 → 0` (มี `ZC_HP_INFO` ทุกครั้ง), Poring ตีกลับดาเมจ `5` (แดง) ผู้เล่น HP `45 → 40 → 41` (regen), Poring ตายที่ ~4.0 วิ → `ZC_NOTIFY_VANISH` → เป้าเคลียร์ + แชท `มอนสเตอร์ถูกกำจัด!`, Base EXP `52 → 202`, Job Lv `2 → 3`, ได้ `ZC_COUPLESTATUS 0x0141` / `ZC_PAR_CHANGE 0x00b0` อัปเดต stats ระหว่างไฟต์
- ภาพ: `docs/ui-game-inventory.png` (หน้าต่าง Inventory & Equipment), `docs/ui-game-inventory-equipped.png` (Knife + Sword สลับ), `docs/ui-game-inventory-tab-weapon.png` (แท็บอาวุธ), `docs/ui-game-combat.png` (วงเป้าแดง + แถบ HP 41/55 + ดาเมจลอย 14), `docs/ui-game-combat-after.png` (หลังมอนตาย: HP 41/45, Job Lv 3, แชทแจ้งกำจัด)

### วิธีลองเล่น
1. เข้า `http://127.0.0.1:8095/` → login `webtest / webtest123` → เลือก `WebChar` → `เข้าเกม` (ตัวละครอยู่ที่ `prt_fild08` มี Poring/Lunatic รอบ ๆ)
2. คลิกที่มอนในฉาก → ตัวละครจะเดินเข้าไปตีเองจนกว่ามอนจะตายหรือคลิกพื้นเพื่อหยุด (ถ้ามอนอยู่นอกจอ ให้เดินเข้าไปใกล้ ๆ)
3. กดปุ่ม `MENU` มุมขวาล่าง → `Inventory` → คลิก/ดับเบิลคลิกไอเทมเพื่อสวมใส่/ถอด/ใช้งาน ดูค่า ATK/DEF/ASPD/อาวุธที่หน้า Basic Info เปลี่ยนตามจริงจาก server

### ข้อจำกัดที่ยังไม่มีในรอบนี้
- ยังไม่มี UI หยิบ/ทิ้งไอเทมบนพื้น, ร้านค้า, storage, การแลกเปลี่ยน; การใช้ไอเทมส่ง `CZ_USE_ITEM` ได้แต่ยังไม่ sync ผลลัพธ์ (ไม่มี handler `ZC_USE_ITEM_ACK`/ไอเทมใหม่ที่ได้จากกล่อง — จำนวน/ไอเทมใหม่จะอัปเดตเมื่อ login ใหม่)
- ยังไม่แสดงอาวุธ/โล่/หมวกเป็น sprite ซ้อนบนตัวละคร (รับ `ZC_SPRITE_CHANGE 0x01d7` แล้วแต่ยังไม่เปลี่ยนชุด sprite; ช่องสวมใส่/สถิติทำงานครบ)
- ยังไม่มีหน้าจอตาย/เกิดใหม่ (ถ้า HP หมดจะขึ้นข้อความ `คุณเสียชีวิต` ในแชท)
- แอนิเมชันตีของผู้เล่นใช้ action `40+dir` (5 เฟรม) และของมอนใช้ `32+dir` ตามรูปแบบ ACT มาตรฐาน; ไม่มีเสียง/เอฟเฟกต์ตี

## Phase 7 (ต่อ) — หน้า Login ใหม่ "RO-THAI" + จำไอดี + พื้นหลังภาพ keyart
- เอา hint บัญชีทดสอบ (`testgame / 123455`, `webtest / webtest123`) ออกจากหน้า login แล้ว; เปลี่ยน `<title>` เป็น `RO-THAI — Web Client`
- **ดีไซน์ใหม่ตามภาพตัวอย่าง** (`#screen-login`):
  - **พื้นหลังภาพ keyart** — `<img class="login-bg" src="assets/ui/login-bg.png">` (ภาพล่าสุดคัดลอกจาก `C:\Users\thaib\Desktop\bg02.png`, 1814×867 — ฉากกลางคืน นักธนู/นักบวช/อัศวินพร้อมโล่) แสดงเต็มจอด้วย `object-fit:cover; object-position:right center` (ตัวละครฝั่งขวาไม่ถูกตัด), มี vignette บาง ๆ คลุมขอบ; ซ่อน `<canvas id="login-hero">` (`display:none`) เพราะภาพมีตัวละครอยู่แล้ว
  - **โลโก้ `RO-THAI`** top-left (`left:4.2%`): ตัวอักษรขาว italic หนา มีแถบแดงเอียงด้านหลัง + `— ONLINE —`; ปุ่ม **`ซับไอดี`** มุมขวาบน
  - **การ์ด Login แบบ glassmorphism** (`left:4.2%`, กว้าง 396px, blur 14px, ขอบฟ้าโปร่ง, เงา) วางฝั่งซ้ายของภาพ: ช่อง `ชื่อผู้ใช้` + ไอคอน SVG, ช่อง `รหัสผ่าน` + ไอคอนกุญแจ + ปุ่มตา 👁 สลับแสดง/ซ่อน (`#ro-pass-toggle`), checkbox **`จำไอดี`** (`#ro-remember` → บันทึก `localStorage['ro-remember-user']`, prefill ให้อัตโนมัติเมื่อกลับมา), ปุ่ม **`เข้าเกมส์`** สีฟ้า pill ใหญ่ (`#ro-login-btn`), ลิงก์ `สมัครสมาชิก | ลืมรหัสผ่าน` (คลิกแล้วขึ้นข้อความยังไม่เปิดให้บริการ), Debug log แบบย่อ, footer `© RO-THAI · Web Client POC`
  - คง id เดิมทั้งหมด (`ro-user`, `ro-pass`, `ro-login-btn`, `ro-status`, `btn-logout`, `btn-game-logout` ฯลฯ) เพื่อไม่ให้ flow login/charselect/game เดิมพัง; `ensureSprites()` ยัง preload sprite ตั้งแต่หน้า login (idempotent promise) เพื่อให้ preview/thumbnail ในหน้าเลือกตัวละครพร้อมใช้
  - **นำ `Debug log (packets)` (`#ro-log`) และปุ่ม `ซับไอดี` (`#login-support-btn`) ออกจากหน้า login แล้ว** — `roLog()` ยังทำงานภายในโดยเช็ก `if (roLogEl)` (ไม่มี element ก็ไม่ error) และลบ CSS/JS listener ที่เกี่ยวข้องออก; การ์ด login เหลือช่องชื่อผู้ใช้/รหัสผ่าน, จำไอดี, ปุ่ม `เข้าเกมส์`, ลิงก์ `สมัครสมาชิก | ลืมรหัสผ่าน`
  - **แปลข้อความสถานะระบบล็อกอินเป็นภาษาไทย + เพิ่มเว็บไซต์ใน footer**: `connecting login server…` → `กำลังเชื่อมต่อเซิร์ฟเวอร์ล็อกอิน…`, `login OK · connecting char server…` → `เข้าสู่ระบบสำเร็จ กำลังเชื่อมต่อเซิร์ฟเวอร์ตัวละคร`, `login refused (error N)` → `เข้าสู่ระบบไม่สำเร็จ`, `login rejected: ban/result N` → `ปฏิเสธการเข้าสู่ระบบ บัญชีถูกระงับ`, `timeout` → `หมดเวลารอการเชื่อมต่อเซิร์ฟเวอร์`, `gateway TCP error` → `เชื่อมต่อเกตเวย์ไม่สำเร็จ` (error code ยังอยู่ใน debug log `roLog`); footer หน้า login = `© RO-THAI · Web Client POC www.ro-thai.com`
  - **นำภาพพื้นหลังออก + จัดช่อง login ไว้กลางจอ** — ลบ `<img class="login-bg">`, `.login-vignette`, `<canvas id="login-hero">` ออกจากหน้า login (ไฟล์ `assets/ui/login-bg.png` ยังเก็บไว้แต่ไม่ถูกอ้างอิง) แล้วเปลี่ยน `#screen-login.active` เป็น `display:flex; flex-direction:column; align-items:center; justify-content:center; gap:24px` → โลโก้ `RO-THAI — ONLINE —` อยู่กึ่งกลางเหนือการ์ด และการ์ด login (กว้าง 410px) อยู่กึ่งกลางจอทั้งแนวตั้ง/แนวนอนบนพื้นหลังไล่สีเข้มเรียบ ๆ (`linear-gradient(160deg,#0b1020,#0a0c12,#11131a)` + แสงเรืองจาง 2 จุด ไม่มีภาพ)
- ทดสอบ CDP: title `RO-THAI — Web Client`, ข้อความ hint ไม่มีแล้ว (`hint:false`), logo `RO-THAI`, placeholder ชื่อผู้ใช้/รหัสผ่าน, ปุ่ม `เข้าเกมส์`, links 2 ปุ่ม, support `ซับไอดี`; ปุ่มตา: `password → text → password`; login `webtest/webtest123` → charselect + จำ `ro-remember-user=webtest`; กด `←` กลับ login → ช่อง user prefill `webtest` + checkbox checked — ภาพ `docs/ui-login.png`, `docs/ui-login-remembered.png`

## Phase 7 (ต่อ 7) — เพิ่มเมืองหลัก 11 เมือง + field 61 แผนที่ (d1–d4) รวม 72 maps
- เพิ่ม asset ครบ **72 maps** (~1,615 MB; รวมคลังแผนที่ทั้งหมด **97 maps / 2,091 MB**): เมืองหลัก 11 เมือง + field 61 แผนที่ (`*_fildNN`, `mjolnir_NN`, `lasa_fild02`) ที่ระยะวาป d1–d4
  - **เมืองหลัก 11**: `morocc`, `geffen`, `payon`, `aldebaran`, `yuno`, `lighthalzen`, `rachel`, `veins`, `comodo`, `umbala`, `niflheim`
    - ขนาด: comodo 32.3 · rachel 43.4 · lighthalzen 55.2 · payon ~30 · aldebaran 21.5 · yuno 40.5 · veins 32.0 · umbala 20.3 · niflheim 31.5 · morocc 19.7 · geffen 19.0 MB
  - **field 61**: `prt_fild00–04,09–11` · `moc_fild02,03,07,12,13,19,20` · `mjolnir_03–12` · `gef_fild00–03,09–11,13` · `pay_fild01,02,04,07,08` · `ra_fild04,05,06,08,10,11,12` · `ve_fild01,02,04` · `yuno_fild02,03,04,06,07` · `lhz_fild01–03` · `ein_fild03,05,06,07` · `lasa_fild02`
  - ทุกแผนที่ **models missing=0, missingTex=0, ground textures ครบ 100%** (มี parse error ข้ามไปเล็กน้อย: `ra_fild11` 1, `ra_fild12` 1, `rachel` 1, `ve_fild02` 1, `lasa_fild02` 2 ไฟล์); minimap มีในบางแผนที่ นอกนั้น fallback จาก GND
  - `build-warps.js` → warps ครบ **96 asset maps / 618 warps**
  - `js/main.js`: เพิ่มทั้ง 72 ชื่อใน loop `MAP_CONFIGS` + `MAP_PRETTY_NAMES` (ชื่อไทย/อังกฤษ เช่น `Sograt Desert 02`, `Mt. Mjolnir 09`, `Prontera Field 05`, `Geffen Field 01`, `Yuno Field 03`, `Lighthalzen Field 02`, `Einbroch Field 03` ฯลฯ)
- **แก้ `prepare-models.js` + `lasa_prep.js` รองรับ RSW v2.6 build ≥162**: model object (type 1) มี byte เพิ่ม 1 ไบต์หลัง `blockType` ก่อนชื่อไฟล์ (spec RSW 2.6.162) — ก่อนแก้ `payon.rsw` (v2.6 build 227) parse ผิดเป็น `unknown RSW type 320`; หลังแก้ `payon` → 145/145 models, 330,123 verts, 269 groups, missingTex 0
- **ทดสอบโหลดจริง**:
  - เมืองหลัก 11 เมือง: CDP สลับ `last_map` ของ `WebChar` → login → `เข้าเกม` → ผ่านทั้ง 11/11 (1.2–4.4 วิ), warps/entities ตรง — ภาพ `docs/ui-game-morocc.png`, `ui-game-geffen.png`, `ui-game-payon.png`, `ui-game-aldebaran.png`, `ui-game-yuno.png`, `ui-game-lighthalzen.png`, `ui-game-rachel.png`, `ui-game-veins.png`, `ui-game-comodo.png`, `ui-game-umbala.png`, `ui-game-niflheim.png`
  - field 61 แผนที่: 11 แผนที่แรกผ่านการ login/enter จริง (ein_fild03/05/06/07, gef_fild00/01/02/03/09/10/11) ส่วนที่เหลือทดสอบด้วย `__poc.testLoadMap(mapId, spawn?)` ในเซสชันเดียว (เพิ่ม debug hook ใน `__poc`) → ผ่านทั้งหมด; `mjolnir_06` ต้องส่ง spawn ชี้จุดเดินได้ (warp coords 265,32) เพราะกลางแมปไม่มีช่องเดินได้ → ผ่าน 0.3 วิ (ภาพ `docs/ui-game-mjolnir_06.png`)
  - หมายเหตุทดสอบ: การ login/logout ถี่ ๆ ~25 รอบติดต่อกันทำให้ rAthena login-server (PID 39564) ค้าง/ไม่ตอบสนอง → แก้โดย restart `login-server.exe` (Start-Process working dir `Emulator`) แล้ว login กลับมาปกติ; char/map server และผู้เล่นที่ออนไลน์อยู่ไม่ได้รับผลกระทบ
- อัปเดตรายงาน `docs/missing-maps.txt` / `.md`: เหลือ **218 maps** (ชั้น d1 รอบใหม่ = 80 maps: ห้องในเมือง/ดันเจี้ยน/WoE/field ต่อ เช่น `geffen_in`, `gef_tower`, `alde_alche`, `aldeba_in`, `c_tower1`, `in_orcs01`, `in_sphinx1`, `hu_fild01/04`, `ein_fild01/04/08/10`, `iz_ac01`, `cmd_in01/02`, `beach_dun*`, `gefg_cas*`, `airplane*` ฯลฯ)

## Phase 7 (ต่อ 6) — เพิ่มแผนที่ d1 ทั้ง 14 แผนที่ (ปิดทางตันรอบ Prontera / Izlude / Lasagna)
- ทำครบทั้ง 14 แผนที่ในลิสต์ `docs/missing-maps.txt` ระดับ d1 ด้วย pipeline เดิม (`lasa_prep.js` + `prepare-models.js` + `build-warps.js`; ถอดรหัส DES ได้ไฟล์ครบทุกแผนที่, ทุกแผนที่ **model missing=0, missingTex=0, ground textures ครบ**):

| map | asset | models (parsed/unique) | verts | load (CDP test) | หมายเหตุ |
|---|---|---|---|---|---|
| `arena_room` | 3.5 MB | 11/11 | 25,560 | 0.4 s | minimap fallback GND |
| `grademk` | 32.8 MB | 337/350 | 284,850 | 1.2 s | parse error 13 ไฟล์ (ดอกไม้/ต้นไม้เล็ก) skipped 17 placements |
| `iz_ac02_b` | 19.9 MB | 149/149 | 210,945 | 4.1 s | minimap fallback GND |
| `izlude` | 20.2 MB | 90/90 | 139,719 | 3.6 s | minimap มี |
| `izlude_in` | 4.0 MB | 21/21 | 39,486 | 0.8 s | minimap fallback GND |
| `lasagna` | 88.3 MB | 215/221 | 1,822,695 | 4.0 s | ใหญ่สุด (models.bin 58 MB), parse error 6 ไฟล์ skipped 53 |
| `moc_fild01` | 18.9 MB | 13/13 | 289,350 | 1.6 s | minimap มี |
| `prt_cas` | 34.1 MB | 217/225 | 390,078 | 4.1 s | parse error 8 ไฟล์ skipped 142 placements |
| `prt_church` | 3.9 MB | 24/24 | 25,863 | 0.8 s | minimap fallback GND |
| `prt_fild05` | 36.3 MB | 21/21 | 804,054 | 1.6 s | minimap มี |
| `prt_fild06` | 19.4 MB | 17/17 | 288,117 | 1.7 s | minimap มี |
| `prt_fild07` | 24.3 MB | 19/19 | 466,701 | 1.3 s | minimap มี |
| `prt_in` | 9.7 MB | 85/85 | 83,862 | 2.0 s | minimap fallback GND |
| `s_atelier` | 14.0 MB | 156/156 | 80,655 | 4.1 s | minimap fallback GND |
- รวม asset ของ 14 แผนที่ ≈ 330 MB; `build-warps.js` เขียน warps ครบ **25 asset maps / 221 warps**
- `js/main.js`: เพิ่มทั้ง 14 ชื่อใน loop `MAP_CONFIGS` + `MAP_PRETTY_NAMES` (Izlude Arena, Grademk, Izlude Academy 2F, Izlude, Izlude Inn, Lasagna, Sograt Desert 01, Prontera Castle, Prontera Church, Prontera Field 05/06/07, Prontera City, S Atelier)
- ทดสอบ CDP ครบทั้ง 14 แผนที่ (สลับ `last_map` ของ `WebChar` ทีละแผนที่ผ่าน mysql → login `webtest` → `เข้าเกม` → รอ `mapReady` → logout; คืนค่า `izlude_b 128,155` ตอนจบ): **ผ่านทั้ง 14/14** (0.4–4.1 วิ), warps/entities ตรงกับ `warps.json` — ภาพ `docs/ui-game-izlude.png`, `ui-game-lasagna.png`, `ui-game-prt_cas.png`, `ui-game-prt_in.png`, `ui-game-moc_fild01.png`, `ui-game-prt_fild05.png`
- อัปเดตรายงานแผนที่ขาด: `docs/missing-maps.txt` / `docs/missing-maps.md` (เหลือ **290 maps**; ชั้น d1 รอบใหม่ = 14 maps: `gef_fild02, iz_ac01, lasa_fild02, lighthalzen, mjolnir_09, moc_fild02, pay_fild04, prt_fild02, prt_fild04, prt_fild09, prt_gld, rachel, …`)

## Phase 7 (ต่อ 5) — เพิ่มแผนที่ `prt_fild08` (Prontera Field 08) + ถอดรหัส DES ของไฟล์ใน GRF
- อาการ: ตัวละคร (`TestGame`) อยู่ที่ `prt_fild08` → กดเข้าเกม/วาปจาก `prontera` (จุด `prt001` 156,22 → `prt_fild08` 170,375) → ขึ้น `โหลดแผนที่ไม่ได้: ยังไม่มี asset แผนที่ prt_fild08`
- **ถอดรหัสไฟล์ GRF ที่ encrypted (flags 3 = compressed+mixed DES, flags 5 = compressed+DES header)**: port `decodeFull`/`decodeHeader` จาก grf-loader (`src/des.ts`) เป็น `grf_des.js` ใช้ใน `lasa_prep.js getData()` → ดึง model/texture ที่เคยถูก skip ได้ครบ (ของ `prt_fild08`: 23/23 models, 57/57 textures; ก่อนหน้านี้ skip 3 models + 13 textures)
- **เพิ่ม asset `assets/maps/prt_fild08/`** (64 ไฟล์ ~27.5 MB): `prt_fild08.gnd` (200×200) / `.gat` / `.rsw` (v2.1, 570 placements, water level 9.4 type 1), `minimap.bmp` (`data\texture\유저인터페이스\map\prt_fild08.bmp` 263 KB), `prepare-models.js prt_fild08` → 23 models parsed, 506,982 verts, 36 groups, `models.bin` 16.2 MB, ground tex 21/21, missingTex 0; `build-warps.js` → `warps.json` 6 จุด; เติมชื่อสวย `Prontera Field 08`
- `js/main.js`: เพิ่ม `'prt_fild08'` ใน `MAP_CONFIGS` loop (เดียวกับ `iz_int*`, `lasa_fild01`)
- ทดสอบ CDP (สลับ `last_map` ของ `WebChar` ชั่วคราวเป็น `prt_fild08 170,375` แล้วคืนค่าเป็น `izlude_b 128,155`): login `webtest` → `WebChar` → `เข้าเกม` → โหลด `prt_fild08` สำเร็จใน ~1.0 วิ (`mapReady=true`, chat "Welcome to prt_fild08 (200×200)", warps=6, entities=4: ประตูเมือง prontera + NPC) — ภาพ `docs/ui-game-prt_fild08.png`
- หมายเหตุ: จุดวาปจากแผนที่ที่มี asset ไปแผนที่ที่ยังไม่มี asset (จะขึ้น "ยังไม่มี asset แผนที่ …" เช่นเดิม): `iz_ac01_b→iz_ac02_b`, `izlude_b→arena_room/izlude_in`, `lasa_fild01→lasagna`, `prontera→prt_in/prt_cas/prt_church/prt_fild05/prt_fild06/grademk/s_atelier`, `prt_fild08→izlude/moc_fild01/prt_fild07`, `prt_fild08b→moc_fild01/prt_fild07`

## Phase 7 (ต่อ 4) — เพิ่มแผนที่ `lasa_fild01` (จุดเกิด Doram) แก้ปัญหา "กดเข้าเกมแล้วโหลดแผนที่ไม่ได้"
- อาการ: ล็อกอิน `testgame / 123455` → เลือก `TestGame02` (Doram, class 4218, `last_map = lasa_fild01`) → กด `เข้าเกม` → ขึ้น `โหลดแผนที่ไม่ได้: ยังไม่มี asset แผนที่ lasa_fild01` (ค้างหน้าเลือกตัวละคร; `WebChar` ที่ `izlude_b` เข้าได้ปกติ)
- **เพิ่ม asset `assets/maps/lasa_fild01/`** (74 ไฟล์ ~42.7 MB) จาก `data.grf`:
  - `lasa_fild01.gnd` (200×200), `.gat`, `.rsw` (version 2.1, 1,731 placements), `minimap.bmp` (`data\texture\유저인터페이스\map\lasa_fild01.bmp` 263 KB)
  - ใช้ `lasa_prep.js` (GRF reader + parse GND/RSW/RSM) ดึงเฉพาะไฟล์ที่ต้องใช้: 97 model `.rsm` + 68 texture (ground 32/32, model tex ครบ), `prepare-models.js lasa_fild01` → `models.bin` 26.5 MB, `models.json` (35 groups, 827,826 verts, parsed 95/98 models, ground textures 32/32, missingTex 0; ข้าม `테이블01.rsm` ที่ encrypted flags=3 และ parse error 2 ไฟล์ `station_h_01.rsm`, `leaf_h_01.rsm` → skipped 37 placements จาก 1,731)
  - `build-warps.js` → `warps.json` 2 จุด
  - หมายเหตุเทคนิค: RSW/RSM อ้างชื่อไฟล์เกาหลีผ่าน EUC-KR, `prepare-models.js` resolve ด้วย `cp874()`-mapped basename → ต้องบันทึก raw_model ด้วยชื่อแบบ cp874-mapped (ไม่ใช่ UTF-8 Korean) ไม่งั้นจะเจอ `missing=4`
- `js/main.js`: เพิ่ม `'lasa_fild01'` ใน loop `MAP_CONFIGS` (เดียวกับ `iz_int*`) + `MAP_PRETTY_NAMES.lasa_fild01 = 'Lasa Fild 01'`
- ทดสอบ CDP: `testgame` → `TestGame02` → `เข้าเกม` → โหลด `lasa_fild01` สำเร็จใน ~2 วิ (`mapReady=true`, chat "Welcome to lasa_fild01 (200×200)", minimap แสดง, entities: Grass Fabre / Vigilante Aegena ฯลฯ, Player `TestGame02` เป็น sprite หญิงผมชมพู) — ภาพ `docs/ui-game-lasa_fild01.png`
- หมายเหตุ: Doram ในหน้าสร้างตัวละครยังล็อกอยู่ (ยังไม่มี Doram body/head sprite + palette) แต่ตัวละคร Doram ที่มีอยู่เข้าแผนที่ได้แล้ว; `WebChar` (`izlude_b`) ยังเข้าเกมได้ตามปกติ

## Phase 7 (ต่อ 3) — สร้างตัวละครใหม่ (Character Creation) + แผนที่ `iz_int*`
- **คลิกช่องว่าง `+` ในหน้าเลือกตัวละคร → เปิดหน้าต่าง `Character Creation`** (`#cc-modal`) ดีไซน์ตามภาพ reference:
  - ซ้าย: การ์ด **Human** (เลือกได้, JOB = Novice 🧑, ไอคอนอาชีพอื่นล็อก "เปลี่ยนอาชีพในเกม") + **Doram** (ล็อก 🔒 "ยังไม่พร้อมใน POC — ไม่มีแผนที่ lasa_fild01") + canvas วาด sprite ตัวอย่าง
  - กลาง: ปุ่มเพศ **♂ / ♀** (`#cc-sex-male` / `#cc-sex-female`), canvas preview `#cc-preview` (sprite จริง + bob เบา ๆ, ใส่ `ctx.filter` hue ตามสีผมที่เลือก), ช่องชื่อ `#cc-name` (กรองให้เหลือ `A-Za-z0-9` อัตโนมัติ, 4–23 ตัวอักษร) + hint เขียว/แดง
  - ขวา: **Hair Style 18 แบบ** (การ์ด canvas ย่อส่วนหัว + tint ต่างกันเพื่อแยกทรง) และ **Hair Color 8 สี** (ทอง/เงินขาว/แดง/ชมพู/ม่วง/น้ำเงิน/เขียว/ส้ม — default ชมพู = สีเดิมของ sprite)
  - ล่าง: ปุ่ม `Return` / `Create` + ข้อความสถานะ `#cc-status`; ⌨ Enter ในช่องชื่อ = สร้าง, Esc / คลิกนอกหน้าต่าง = ปิด, ระหว่างรอ server จะล็อกปุ่มทั้งหมด
- **Protocol (`js/ro-protocol.js`)** — อิง rAthena `src/common/packets.hpp` + `src/char/char_clif.cpp` (PACKETVER 20250604):
  - ส่ง `0x0a39 CH_MAKE_CHAR` 36B (`buildCHMakeChar`): `name[24]`, `slot.B`, `hairColor.W`, `hairStyle.W`, `job.L`, `sex.B` (`0=หญิง, 1=ชาย`; job `0=Novice`)
  - รับ `0x0b6f HC_ACCEPT_MAKECHAR` 177B (`parseHCAcceptMakeChar` = `CHARACTER_INFO` 175B ที่ offset 2 ตัวเดียวกับ char list) และ `0x006e HC_REFUSE_MAKECHAR` 3B (`parseHCRefuseMakeChar`, error: `0x00` ชื่อซ้ำ, `0x01` underaged, `0x02` อักขระต้องห้าม, `0x03` ช่องไม่ว่าง/ไม่พอใจ, `0xFF` ปิดสร้าง)
  - `FIXED_LENGTH` เพิ่ม `0x0a39:36`, `0x006e:3`, `0x0b6f:177`
- **Flow (`js/main.js`)**: `startCharPhase()` เพิ่ม `makeChar(req)` ใน `charSelectState` (ส่งผ่าน char WebSocket เดิม + timeout 8s), รับ `0x0b6f` → push char ใหม่เข้า `chars` → `onCharCreateAccepted()` เรียก `showCharacterSelect()` ใหม่ + `selectCharacter(ตัวใหม่)` + toast `สร้างตัวละคร <ชื่อ> สำเร็จ (ช่อง N)`; รับ `0x006e` → `onCharCreateRefused()` แสดงข้อความไทยใน `#cc-status` ให้แก้ชื่อแล้วส่งใหม่ได้; empty card เปลี่ยนเป็น cursor pointer + tooltip "คลิกเพื่อสร้างตัวละคร"
- **แผนที่ใหม่ 5 map สำหรับจุดเกิดตัวละครใหม่** (`start_point` ของ rAthena = `iz_int`, `iz_int01..04`): แตกจาก `data.grf` (gnd 40×40 / gat / rsw) + `prepare-models.js` → `models.json/bin` (63 placements, 12 models, 3,822 verts, 11 groups, missingTex 0, ground tex 9/9) + `build-warps.js` → `warps.json` 2 จุด/map (room_out/room_in); เพิ่ม `MAP_CONFIGS.iz_int*` และชื่อสวย `Izlude Inn` / `Izlude Inn 01..04` — แผนที่ไม่มี minimap bmp จึงใช้ `generateFallbackMinimap()` จาก GND อัตโนมัติ
- **ทดสอบผ่าน CDP** (1280×800, `webtest`):
  - เปิด modal จากช่อง `+` → 18 hair tiles, 8 สี, preview/race art วาดจริง, `Create` disabled ตอนชื่อสั้น/ว่าง; ใส่ `RoTest01` + หญิง + style 3 + color 5 → hint ✓, `Create` enabled → คลิก → `HC_ACCEPT_MAKECHAR` สำเร็จ: modal ปิด, grid `filled=2`, count `2`, auto-select ตัวใหม่ (Lv.1, Novice, HP 40, SP 11, สีผม/เพศตามที่เลือกใน DB), toast สำเร็จ (ภาพ `docs/ui-char-create.png`, `ui-char-create-filled.png`, `ui-charselect-created.png`)
  - เปิดช่องถัดไปใส่ชื่อ `RoTest01` ซ้ำ → server ตอบ `0x006e error 0x00` → `#cc-status` = "ชื่อตัวละครนี้ถูกใช้ไปแล้ว", modal ยังเปิดให้แก้ชื่อ (ภาพ `docs/ui-char-create-error.png`)
  - กด `Return` → modal ปิด; กด `Enter` ในช่องชื่อ = submit
  - เข้าเกมด้วยตัวละครที่สร้าง (`iz_int03`) → โหลดแผนที่สำเร็จ `mapReady=true`, warps=2, chat "Welcome to iz_int03 (40×40)" (ภาพ `docs/ui-game-iz_int03.png`)
  - ลบตัวละครทดสอบออกจาก DB หลังเทสแล้ว (`webtest` เหลือ `WebChar` เหมือนเดิม); `Doram`/job 4218 ยังล็อก (แผนที่ `lasa_fild01` ไม่มี asset), preview ใช้ sprite เดิม + hue tint (ยังไม่มี head sprite หลายทรงใน client)
- **รองรับตัวละครหญิงจริง + ทรงผมจริงจาก data.grf (sprite แยกชาย/หญิง + head style 28–42)** — เดิมมีแต่ sprite ชาย (`archer_male` + `head_male`) ทำให้กด ♀ ในหน้าสร้างตัวละครแล้ว preview ไม่เปลี่ยน; เวอร์ชันแรกเคยใช้ `4_f_kafra6` แทนชั่วคราว จึงเปลี่ยนมาใช้ไฟล์ตัวละครจริงจาก GRF:
  - เขียน GRF v0x200 reader (`grf_reader.js` ชั่วคราว: header 46B → `fileTableOffset+46`, zlib table, entries `<IIIBI>` ตาม spec) ใช้ดึงไฟล์ที่ GrfCL ทำไม่ได้เพราะชื่อไฟล์เกาหลี (args ถูกแปลงเป็น `?`):
    - **body หญิงจริง** `data\sprite\인간족\몸통\여\초보자_여.spr/.act` (153,088 + 48,276 B, flags=1) → `assets/sprite/female_body.spr/.act`
    - **head/ทรงผมจริง 15 แบบ (style id 28–42)** ทั้งหญิง `data\sprite\인간족\머리통\여\<n>_여` → `assets/sprite/head_female/<n>.spr/.act` และชาย `...\남\<n>_남` → `assets/sprite/head_male_set/<n>.spr/.act` (styles 1–27 ใน GRF เป็น DES-encrypted flags 3/5 จึงเลือกเฉพาะชุดที่ถอดได้ flags=1; ชุดละ ~68 KB act + ~8–11 KB spr)
  - `js/main.js`: `HEAD_STYLES = [28..42]`, `headSetsBySex = {0: Map, 1: Map}`, `playerSpriteSets(sex, style)` คืน `[body, headSet]` ตามเพศ + style id (`ch.head` = `hair_style` ที่เซิร์ฟเวอร์ส่งกลับมา; ถ้าไม่รู้จัก fallback เป็น style 28) — ใช้ทั้ง `drawCharCreatePreview()` (preview หน้าสร้างตัวละคร), `drawCcHairTiles()` (15 การ์ดทรงผมแสดง head sprite จริงของแต่ละ style ตามเพศที่เลือก), `drawCharPreview()` + `drawCharThumbs()` (`data-sex`, `data-style`), `drawCharacter()` ในเกม (`player.stats.sex` + `player.stats.style` จาก `ch.sex`/`ch.head`) และ `drawEntities()` (`e.sex`, `e.head`)
  - **สีผม (palette swap จริงจาก `.pal` — หน้าไม่เปลี่ยนสี)**: เดิมใช้ CSS filter กับทั้ง layer head ทำให้สีหน้าติดไปด้วย; เปลี่ยนมาใช้ไฟล์ palette ผมจริงจาก GRF `data\palette\머리\머리<style>_<남|여>_<color>.pal` (flags=1, 0..8) → คัดลอกเฉพาะ styles 28–42 เป็น `assets/sprite/hair_pal/{female,male}/<style>_<color>.pal` (263 ไฟล์ ~263 KB; ขาด `_0` 7 ชุดเพราะ encrypted)
    - `js/spr.js`: `new SPR(buffer, paletteBuffer)` รับ external 1024-byte palette แทน palette เดิมในไฟล์ SPR → `frameToCanvas()` remap สีตาม palette index ทำให้เฉพาะพิกเซลผมเปลี่ยนสี ส่วนสีผิว/หน้า/ตา (palette entry เดียวกันทุกสีผม) คงเดิม
    - `js/main.js`: `headRawBySex` เก็บ raw buffer ของ head แต่ละ style, `getHeadSet(sex, style, color)` สร้าง `SPR(raw.sprBuf, pal)` + cache ตาม `sex:style:color` (ระหว่างรอ palette ใช้ base set ไม่มี palette ไปก่อนแล้ว rAF loop จะสลับเป็นชุดลงสีเอง), `loadHairPalette()` โหลด/แคช `.pal` (แชร์ in-flight promise เดียวกัน), `playerSpriteSets(sex, style, color)` ส่งต่อทั้งสีผมของตัวละคร (`ch.hairColor` → `player.stats.hairColor`) ใช้ใน creation preview, hair tiles, charselect preview/thumbs (`data-color`), ในเกม และ entity ผู้เล่นอื่น (`e.hairColor`); `prefetchCharPalettes()` โหลด palette ของตัวละครทุกตัวในหน้า charselect แล้ว redraw thumbnails/preview (thumbnail เป็น canvas นิ่ง)
    - **แก้บั๊ก palette id**: `_0.pal` คือสี default ประจำแต่ละ style ไม่ใช่สีที่เลือกได้ — สีที่เลือกได้จริงคือ palette id **1..8** (`머리<style>_<gender>_<1..8>.pal`); ของเดิม UI ส่ง 0..7 ทำให้ช่องแรกได้สี default ของแต่ละ style (สีไม่ตรงกัน/เลือก "แดง" แล้วไม่เปลี่ยน)
    - สีผม 8 อัปเดตเป็น `CC_HAIR_COLORS` idx 1..8: ทอง/ม่วง/ส้มแดง/เขียว/ฟ้าเงิน/เงินขาว/น้ำตาล/ชมพูแดง (default = 8 ชมพูแดง = `DEFAULT_HAIR_COLOR`), `prefetchCcHairPalettes()` โหลด palette ของทุก style เมื่อเปิดหน้าต่าง/เปลี่ยนเพศ/เปลี่ยนสี แล้ว redraw tiles + race art (ต้องแชร์ in-flight promise ไม่คืน `Promise.resolve(null)` ระหว่างโหลด ไม่งั้น `Promise.all` จะ resolve ก่อน palette มาถึงแล้ว tiles ค้างเป็น base palette)
    - ทดสอบ CDP: เลือกสี palette id 1..8 ทั้งหญิงและชาย → tiles 15 ช่องได้โทนสีเดียวกันทั้งหมดตาม swatch (avg RGB เช่น male id 1 ทอง ~[214,162,126], female id 3 ส้มแดง ~[190,135,106], female id 8 ชมพูแดง ~[206,121,118]) และ preview เปลี่ยนสีผมตาม, avg RGB ช่องหน้าคงที่ทุกสี (หญิง ~[182,142,120]); ภาพ `docs/ui-char-create-male-default.png`, `docs/ui-char-create-female.png`, `docs/ui-char-create-male-color.png`, `docs/ui-charselect-female.png`, `docs/ui-game-female.png` (in-game หญิงผมชมพู)`
  - `ensureSprites()` โหลด female body + head sets 15×2 แบบ (fallback: ถ้าไม่มี female body → ใช้ชุดชาย; ถ้าไม่มี head set → `head_male` เดิม)
  - ทดสอบ CDP: `testgame` → `TestGame02` (sex 0) preview/thumbnail เป็นตัวละครหญิงจริง (body หญิง + head style); หน้าสร้างตัวละครคลิก ♀ → preview ตัวละครหญิงจริง + tiles 15 ทรงเปลี่ยนเป็นของผู้หญิง, สร้าง `FemTest01` (sex 0) → สำเร็จ; เข้าเกม `iz_int01` → ตัวละครในเกมเป็น sprite หญิงจริง + `statsSex=0, statsStyle=28` + Basic Info แสดง `F` (ภาพ `docs/ui-char-create-female.png`, `docs/ui-charselect-female.png`, `docs/ui-game-female.png`); ลบตัวละครทดสอบออกจาก DB แล้ว (`webtest` เหลือ `WebChar` เหมือนเดิม)

## Phase 7 (ต่อ 2) — หน้าต่าง UI ในเกมกลับสู่ default layout ทุกครั้งที่เข้าเกม
- ปัญหา: ตำแหน่งหน้าต่าง Basic Info / Map / Chat / Hotbar และสถานะเปิด/ปิดจาก MENU ถูกเก็บใน `localStorage` (`ro-poc-window-pos-v1`, `ro-poc-ui-toggles-v1`) ทำให้เข้าเกมครั้งถัดไปหน้าต่างยังอยู่ตำแหน่งที่ลากไว้หรือซ่อนอยู่ ไม่กระจายเป็น layout เริ่มต้น
- แก้ใน `js/main.js`:
  - เพิ่ม `DEFAULT_UI_TOGGLES = { status:true, map:true, chat:true, hotbar:true, debug:true }` และ **`resetGameUiLayout()`** — คืนตำแหน่งหน้าต่างทั้ง 4 (`resetWindowPos()` ล้าง inline `left/top/right/bottom/transform` → กลับไปใช้ CSS default: Basic Info ขวาล่าง, Map ขวาบน, Chat ซ้ายล่าง, Hotbar กลางล่าง), คืน `uiToggles` เป็น default (ทุกแผงแสดง), ล้าง badge unread, ปิด MENU popup, และลบ key เก่าทั้งสองออกจาก `localStorage`
  - เรียก `resetGameUiLayout()` ทุกครั้งใน `loadMap()` ก่อน `showScreen('game')` (ครอบคลุมทุกเส้นทางที่เข้าเกมใหม่/วาร์ปย้าย map) และใน `resetGameUI()` ตอน logout
  - `saveWindowPosition()` เปลี่ยนเป็น no-op, `setUiToggle()` / `resize` / `initDraggableWindows()` / `initMenuPopup()` ไม่เขียน/อ่าน `localStorage` อีก — ลากย้ายและซ่อน/แสดงระหว่างเล่นในรอบนั้นยังทำงานได้ตามปกติ; ปุ่ม `↺ รีเซ็ตตำแหน่ง` และดับเบิลคลิกหัวหน้าต่างยังใช้ได้
- ทดสอบ CDP: เข้าเกม `izlude_b` → default rects Status `(994,359)`, Minimap `(1056,12)`, Chat `(12,477)`, Hotbar `(418,634)`, `uiOff=[]`, key ทั้งสองเป็น `null` → ลาก 3 หน้าต่าง + `setUiToggle('chat'|'hotbar'|'debug', false)` → ย้าย/ซ่อนจริง, key ยัง `null` → logout → login → เข้าเกมใหม่ → rect ทั้ง 4 กลับเท่า default เดิมเป๊ะ (`default restored: true`), `uiOff=[]`, toggles กลับเป็น true ทั้งหมด — ภาพ `docs/ui-game-default-layout.png`, `docs/ui-game-layout-moved.png`

## Phase 7 — หน้าเลือกตัวละครแบบใหม่ (RO-style) + จำตัวที่เข้าล่าสุด
- `#screen-charselect` ออกแบบใหม่ตามภาพ reference:
  - พื้นหลังวิวหมู่บ้านพระอาทิตย์ตกแบบเบลอ (CSS gradient/sun/hills/houses/vignette)
  - **Topbar**: ปุ่มลูกศรกลับ `←` (`#btn-logout` → หน้า Login), หัวข้อ "ตัวละคร", `AID`, ตัวนับ `👤 n / 30` (`#cs-count-num`)
  - **Left panel "รายละเอียดตัวละคร:"** — ไอคอนอาชีพ (`JOB_ICONS`), ชื่อ, Job, `Lv.N`, แถบ HP สีเขียว / SP สีฟ้า (กวาดตาม `hp/maxhp`, `sp/maxsp` จาก char info), แถว STR/AGI/VIT/INT/DEX/LUK + EXP จริง
  - **STR/AGI/VIT/INT/DEX/LUK แสดงค่าจริงแล้ว**: เพราะ `HC_ACCEPT_ENTER`/`HC_ACCEPT_ENTER2` ของ char-server ไม่มี stat มาให้ — เพิ่ม endpoint `api/char-stats.php?aid=<account_id>` (PHP PDO อ่านอย่างเดียวจาก MariaDB `ragnarok.char` คอลัมน์ `str, agi, vit, int, dex, luk` โดย `account_id = ?`, คืน `{ok:true, stats:{<char_id>:{...}}}`; ตั้งค่า DB override ได้ผ่าน env `RAG_DB_HOST/PORT/NAME/USER/PASS`) และ frontend `fetchCharStats()` เรียกตอน `showCharacterSelect()` แล้วอัปเดตแถว stat ทันที; ถ้า endpoint ใช้ไม่ได้จะ fallback เป็น cache `localStorage['ro-poc-char-stats-v1']` ที่บันทึกจาก `ZC_STATUS 0x00bd` ตอนอยู่ในเกม (คีย์ตาม `gid`) — ถ้ายังไม่เคยเข้าเกมและ API ล่มจึงจะแสดง `—`
  - **Center**: `<canvas id="cs-preview" width="260" height="300">` วาด sprite ตัวละครจริง (`archer_male` + `head_male`) แบบ idle ช้า ๆ (frame 0 นาน แล้วเอียงซ้าย/ขวา) พร้อมเงา; `ensureSprites()` ถูกเรียกตอนหน้า charselect เพื่อให้ preview/thumbnail แสดงได้ก่อนเข้าเกม
  - **Right "เลือกตัวละคร:"** — grid 3 คอลัมน์ **12 ช่อง** (ไม่ต้องเลื่อน) การ์ดใหญ่ขึ้น: ช่องที่มีตัวละครเป็นการ์ดพื้นไลแลเวนเดอร์/ขาว มีไอคอนอาชีพมุมซ้ายบน, badge เลข slot (สีชมพู), `<canvas class="cs-thumb" width="104" height="110">` ภาพตัวละคร, `Lv.N` (15px) มุมซ้ายล่าง; ช่องว่างเป็นสี่เหลี่ยมสีฟ้าอมม่วงมีวงกลม `+` (48px); การ์ดที่เลือกขอบชมพู `#ff5d82` + glow; ตัวนับ `n / 12`
  - **ขยายขนาดหน้าจอ**: ตัวละคร preview กลางจอ `<canvas id="cs-preview" width="430" height="540">` **ซูมใกล้มาก scale 4.3** (ตัวละครสูง ~515px เต็มความสูงจอ, เงาขยาย 250×56), แผงซ้ายกว้าง 322px (ชื่อ 22px, Lv 21px, ตัวเลข stat 17px), แผงขวา 400px, ปุ่ม `เข้าเกม` 300×64px ตัวอักษร 22px
  - **Bottom bar**: ปุ่ม `🗑 ลบตัวละคร` (กดแล้วขึ้น toast "ยังไม่รองรับการลบตัวละครในเวอร์ชัน POC"), ข้อมูล "แผนที่ปัจจุบัน:" + ชื่อ map pretty (`MAP_PRETTY_NAMES`: izlude_b → Izlude Island, prontera → Prontera, ฯลฯ), ปุ่ม **`เข้าเกม`** สีฟ้า pill ใหญ่ (`#btn-enter-game`)
  - `#cs-status` เปลี่ยนเป็น toast ลอยกลางบน (ซ่อนเมื่อว่าง)
- **เลือกตัวที่เข้าล่าสุดไว้เสมอ**: `showCharacterSelect()` หา `localStorage['ro-poc-last-char-v1'][aid]` (บันทึกใน `enterSelectedChar()` เป็น `{slot,gid,ts}`) → match ด้วย `gid` ก่อน แล้ว `slot` → ถ้าไม่พบ fallback ช่องแรก; เรียก `selectCharacter(initial)` ทันที → การ์ดถูก highlight, รายละเอียด/preview/map อัปเดต และ **ปุ่ม `เข้าเกม` พร้อมกดทันที** (ดับเบิลคลิกการ์ดเพื่อเข้าเลยก็ยังทำงาน)
- ทดสอบ CDP: charselect แสดง count `1` / 30 ช่อง (1 filled + 29 empty), auto-selected slot 0 (`WebChar`, Novice, Lv.2, HP 45, SP 12, EXP 52, map Izlude Island), preview มี pixels วาดจริง (8829/78000), thumbnail วาดจริง, ปุ่มเข้าเกม enabled ตั้งแต่ยังไม่คลิกการ์ด; กด `เข้าเกม` ตรง ๆ → เข้า `izlude_b` สำเร็จ + บันทึก `{"2000002":{"slot":0,"gid":150002,...}}`; logout→login ใหม่ → auto-select WebChar เหมือนเดิม; ปุ่ม `←` กลับหน้า login; ปุ่มลบตัวละครขึ้น toast — ภาพ `docs/ui-charselect.png`

## UI Flow (3 หน้าจอ)
- **Login screen** (`#screen-login`) — ฟอร์ม user/pass + สถานะ + Debug log แบบพับเก็บ (ไม่มีแผนที่โชว์ก่อน)
- **Character Select** (`#screen-charselect`) — การ์ดตัวละคร (ชื่อ, slot, Lv, job, map), คลิกเลือก + ปุ่ม **Enter Game** (double-click เพื่อเข้าเลย), Logout
- **Game screen** (`#screen-game`) — canvas แผนที่จริงตาม map ที่ server ส่งมา (`izlude_b` รองรับแล้ว: `assets/maps/izlude_b/` GND/GAT/21 textures), ตัวละครเกิดที่ตำแหน่งจาก `ZC_ACCEPT_ENTER2` (เช่น 181,72), HUD + Logout
- สคริปต์ `web-client-poc\docs\ui-login.png`, `ui-charselect.png`, `ui-game.png` เป็นภาพหน้าจอแต่ละหน้า

## B3: RO Login ผ่าน gateway (packet จริง)
- `js/ro-protocol.js` — packet builder/parser/stream ของ `PACKETVER 20250604` (login + char handshake)
- แผง **RO Login (B3)** มุมขวาบน: `webtest / webtest123` (บัญชีทดสอบ) หรือ `testgame / 123455`
  - `?server=login` → ส่ง `CA_LOGIN 0x0064` → parse `AC_ACCEPT_LOGIN 0x0ac4` (token/char server)
  - `?server=char` → ส่ง `CH_ENTER 0x0065` → parse `HC_ACCEPT_ENTER2 0x082d`, `HC_ACCEPT_ENTER 0x006b`, รายชื่อตัวละคร
- ทดสอบแล้ว: `login OK · AID 2000002 · chars 0` (webtest) ผ่าน Chrome CDP
- ต้องเปิด `packet-capture\start-capture.bat` + Emulator ด้วย เพราะ rAthena ถูกตั้ง bind ไว้ที่ `127.0.0.2` (ดู `packet-capture\README.md`)

> ต้องเสิร์ฟผ่าน HTTP เพราะเบราว์เซอร์ไม่อนุญาตให้ `fetch()` ไฟล์ binary จาก file://

## โครงสร้าง
```
web-client-poc/
├─ index.html
├─ start-server.bat
├─ js/
│  ├─ reader.js   BinaryReader (DataView)
│  ├─ gnd.js      ตัวอ่าน .gnd (Ground) — อ้างอิง roBrowserLegacy
│  ├─ gat.js      ตัวอ่าน .gat + A* pathfinding บน walkable grid
│  ├─ spr.js      ตัวอ่าน .spr (indexed/RLE + palette)
│  ├─ act.js      ตัวอ่าน .act (actions / animations / layers)
│  ├─ net.js      ROGateway — WebSocket client (JSON control + binary frames + RTT)
│  └─ main.js     render แผนที่ + ตัวละคร body/head + คลิกเดิน + กล้อง + gateway panel
├─ assets/
│  ├─ map/        prontera.gnd / .gat / .rsw
│  ├─ textures/   tex0.bmp .. tex11.bmp (ตามลำดับใน GND)
│  └─ sprite/     archer_male.spr/.act, head_male.spr/.act
├─ reference/     ไฟล์ JS ต้นฉบับจาก roBrowserLegacy (สเปกไฟล์)
└─ docs/          ภาพ screenshot (poc-walk-screenshot.png)
```

## รายละเอียดที่ implement
- GND v1.7: 156×196 cells, 28,511 tiles, 12 textures
- GAT: 312×392 cells, walkable 61,476 cells
- SPR body: 116 frames; head: 8,505 bytes; ACT v2.5: 104 actions (= 13 ชุด × 8 ทิศทาง)
- ทิศทาง: 0=S, 1=SW, 2=W, 3=NW, 4=N, 5=NE, 6=E, 7=SE
  แปลงจากเวกเตอร์การเคลื่อนที่ → `round((atan2(dy,dx) - π/2) / (π/4)) mod 8`
- คลิกแล้วถ้าจุดที่คลิกไม่ walkable จะหาช่อง walkable ที่ใกล้ที่สุด (รัศมี 8 เซลล์)
- เริ่มเกมที่ถนนกลางเมืองด้านใต้ของลานน้ำพุ (ค้นหา nearest walkable จาก (156, 208))

## ข้อจำกัด / ขั้นต่อไป
1. แผนที่ยังแบน top-down (ยังไม่ใช้ความสูง GND / lightmap / โมเดล `rsw` / NPC)
2. ตัวละครยังไม่มีชุด/อาวุธ/โล่; ใช้ `.pal` เฉพาะสีผม (head sprite) — palette ชุด/อาวุธยังไม่รองรับ (ใช้สี default จาก SPR)
3. ยังไม่มี WebSocket gateway ไปยัง rAthena (login 6900 / char 6121 / map 5121)
4. ยังไม่ได้ implement RO packet สำหรับ `PACKETVER 20250604`
5. ยังใช้ Canvas2D — ขั้นถัดไปคือย้าย ground rendering ไป WebGL (กล้องเอียงแบบ RO + lightmap + height)

## Asset ที่ใช้
แตกจาก `D:\GAME\RO\Ragnarok-Portable\Ragnarok\Game\data.grf` ด้วย `GrfCL.exe`
- `data\prontera.gnd/.gat/.rsw`
- `data\texture\필드바닥\prt_초원01.bmp` ฯลฯ, `data\texture\프론테라\pron-ctwr4.bmp`
- `data\sprite\인간족\몸통\남\궁수_남.spr/.act`
- `data\sprite\인간족\머리통\남\2_남.spr/.act` (head style 1 → HairIndexTable[1][1] = 2)

> หมายเหตุ: asset เป็นลิขสิทธิ์ของ Gravity — ใช้เพื่อทดลองส่วนตัวเท่านั้น

---

## Phase 11 — Full Map / NPC / Monster / Warp Asset Pipeline (ทุกแผนที่จาก `data.grf`)

ทำ pipeline ครบทุกขั้น (A–E) เพื่อให้ web client โหลดแผนที่ได้ครบทุกแผนที่มีใน GRF โดยไม่ต้อง hardcode `MAP_CONFIGS` อีกต่อไป

### ผลลัพธ์รวม
| รายการ | จำนวน |
|---|---|
| แผนที่ที่ build สำเร็จ (GND + GAT + RSW + ground textures + models + minimap ถ้ามี) | **1,043 / 1,043 แผนที่** (จาก `maps_athena.conf` + `db/map_index.txt` + ไฟล์ `.gnd` ใน GRF) |
| Ground textures (`texN.bmp`) | 16,710 ไฟล์ |
| Model groups (RSM 1.x + RSM2 `.rsm2`) | 66,555 กลุ่ม / `models.bin` รวม ~11.2 GB |
| Minimap (`minimap.bmp`) | 655 แผนที่ |
| Warp portals (`warps.json`, จาก `warp` ใน active scripts) | **3,612 ประตู ใน 578 แผนที่** (เขียน `warps.json` ให้ครบทั้ง 1,043 แผนที่) |
| NPC declarations (static ใน `entities.json`) | 16,432 ตัว ใน 752 แผนที่ |
| Monster spawn points (static ใน `entities.json`) | 2,939 จุด ใน 752 แผนที่ |
| NPC / Monster sprites ที่ bundle ใน `assets/entities/` | 1,576 รายการ (NPC 974 + Monster 602; unique 1,502 ชื่อ), job mappings **1,849** รายการ |
| ขนาด `assets/maps` ทั้งหมด | ~20.0 GB (verify รวมทุก asset 21.5 GB) |

### Pipeline (A–E) — ไฟล์เครื่องมือใน `tools/`
| ขั้น | คำสั่ง | ไฟล์ที่ได้ |
|---|---|---|
| A | `node tools/extract-grf.js` | แตก `data.grf` → `D:\GAME\RO\tmp\grf\raw\data\` (`*.gnd/.gat/.rsw`, `model\*`, `texture\*`, `sprite\*` ~16 GB, ชื่อเกาหลีเป็น CP874 mangled) |
| B | `node tools/build-all-maps.js --raw D:/GAME/RO/tmp/grf/raw/data --force --verbose` | `assets/maps/<map>/`: `<map>.gnd/.gat/.rsw`, `texN.bmp`, `minimap.bmp`, `models.json`, `models.bin`, `models/tex_N.*` + `assets/maps/build-status.json` + `assets/maps/index.json` |
| C | `node tools/build-warps.js` | `assets/maps/<map>/warps.json` ทุกแผนที่ (จาก 3,877 warp lines ใน scripts → 3,612 ประตูใน 578 แผนที่ asset; ที่เหลือเป็นซ้ำ/แผนที่ที่ไม่มีใน GRF) |
| D | `node tools/build-map-data.js` → `node tools/prepare-sprites.js` | `<map>/entities.json`, `tools/entity_sprites.json`, `tools/entity_job_map.json`, `assets/maps/npc-mob-scan.json`, `assets/entities/*.spr/.act`, `assets/entities/index.json`, `tools/entity_bundle_report.json` |
| E | `node tools/build-map-manifest.js` → `node tools/verify-maps.js` | `assets/maps/index.json` (client manifest), `assets/maps/verify-report.json` |
| รวม | `node tools/build-all-assets.js --raw D:/GAME/RO/tmp/grf/raw/data --force --verbose` | รัน A–E ต่อกันทีเดียว ( setelah `extract-grf.js`) |

### รายละเอียดทางเทคนิค
- **RSW 2.7 (build ≥ 221)**: `parseRSW` รองรับ field `UnknownByte2` (int32) ของ model placement ที่เพิ่มใน RSW 2.7 — แผนที่รุ่นใหม่ 44 แผนที่ (เช่น `1@ep21a`, `ch1_geffen`, `ygg_edge`, `ra_temple`, `jor_*`) parse ผ่านทั้งหมด
- **RSM2 (`.rsm2`, GRSM 2.2/2.3)**: เพิ่ม `parseRSM2` + transform แบบ absolute 3×4 ต่อ node (2,239 ไฟล์) ทำให้แผนที่ใหม่ (เช่น `1@4*`, `lasagna`, `verus*`, `amatsu`) โหลดโมเดลได้
- **Legacy RSM 1.4/1.5**: แก้บั๊ก node ชื่อซ้ำกัน (เช่น `flowerpot_*.rsm`) ที่ทำให้ build error
- **ชื่อไฟล์เกาหลี**: `GrfCL` แปลงชื่อเป็น CP874 mangled — `prepare-models.js` ใช้ basename index แบบ exact + normalized (`?`) fallback
- **Manifest-driven client**: `js/main.js` เลิก hardcode `MAP_CONFIGS` 97 แผนที่ → `loadMap()` เรียก `ensureMapManifest()` โหลด `assets/maps/index.json` (1,043 แผนที่) แล้วสร้าง config ตามชื่อแผนที่; `loadMap` normalize ชื่อเป็นตัวพิมพ์เล็ก, รองรับ fallback texture สีเทาเมื่อ ground texture หาย (แผนที่ `1@exhn` ขาด 2 texture)
- **Sprites**: `prepare-sprites.js` สร้าง index ครั้งเดียว (ไม่ walk ซ้ำต่อ sprite) และเลือก pool `npc/` สำหรับ NPC กับโฟลเดอร์มอนสเตอร์สำหรับ Monster; rAthena summon/guild/event variants ที่ชื่อต่างจาก base sprite ใช้ alias (เช่น `g_poison_spore → poison_spore`, `whisper_ → whisper_boss`, `c5_deniro → deniro`) 347 กรณี และ `entity_job_map.json` ผูก job/mob id ของ alias เข้ากับ sprite ที่ bundle (เช่น byJob[1185]=`whisper_boss`, byJob[1428]=`poison_spore`) รวม job mappings 1,849 รายการ
- **Entity data**: `entities.json` ต่อแผนที่เป็น static spawn/NPC positions จาก scripts (ใช้เป็นข้อมูลแผนที่/ตรวจสอบ; ตอนเล่นจริง client ยังใช้ packet spawn จาก server เป็นหลัก)
- **Warp data**: ดึงจาก script ที่ map-server โหลดจริงโดยเริ่มจาก `npc/re/scripts_main.conf` ตาม `import:`/`npc:` (835 ไฟล์; ข้าม `pre-re` และ custom ที่ comment ไว้) — NPC teleport/เมนู Kafra ยังต้องใช้ packet จาก server

### ข้อจำกัดที่ทราบ
- Model texture นามสกุล `.tga` จำนวน 1,163 ไฟล์ (281 แผนที่) ถูกข้ามเพราะ browser โหลดตรงไม่ได้ (client ข้าม group ที่เป็น `.tga` เช่นเดิม)
- rAthena มี monster/dummy/event บางตัวที่ไม่มี sprite ใน `data.grf` (220 ชื่อ เช่น `dummy_10*`, `s_dummy_*`, `chonchon`, `steel_chonchon`, `bow_guardian` — บางส่วนเป็น mob ที่ official client ไม่มีไฟล์จริง) และ NPC หลอก/Pseudo (`hidden_npc`, `warpnpc`, `hidden_warp_npc`, `guild_flag`) ไม่มี sprite
- warp 14 แห่งชี้ไปแผนที่ที่ไม่มีใน GRF (instance/custom เช่น `bossnia_*`) — ไม่มี asset ให้โหลด
- `tools/entity_bundle_report.json` และ `assets/maps/verify-report.json` เก็บรายละเอียด/คำเตือนทั้งหมด

### ไฟล์รายงาน / ข้อมูลที่ได้
- `assets/maps/index.json` — manifest: `{ version, generatedAt, count, summary, maps: { <map>: { gnd, gat, rsw, textures, models, modelGroups, minimap, warps, npcs, mobs, water, sizeBytes } } }`
- `assets/maps/build-status.json` — สถานะ/สถิติต่อแผนที่ (1043 ok, 0 failed, 0 missing models, 0 parse errors)
- `assets/maps/verify-report.json` — ผลตรวจ static ครบ 1043 แผนที่ (failures 0)
- `assets/maps/npc-mob-scan.json` — สรุปการสแกน scripts + รายชื่อ sprite ที่ขาด/alias
- `tools/entity_sprites.json`, `tools/entity_job_map.json`, `tools/entity_bundle_report.json`, `assets/entities/index.json`
- ภาพทดสอบ: `docs/ui-map-prontera-pipeline.png`, `docs/ui-map-lasagna-pipeline.png`, `docs/ui-map-1ge_st-pipeline.png`

### ทดสอบ (headless Chrome CDP)
- **Static verify ทุกแผนที่** (`verify-maps.js`): **1,043 / 1,043 ผ่าน** (failures 0) — ตรวจ GND/GAT, ground textures ครบทุก index, `models.json`/`models.bin` + model textures, `warps.json`, `entities.json`
- **Dynamic browser smoke** (`__poc.testLoadMap(mapId)` ใน headless Chrome + WebGL): ทดสอบ **144 แผนที่** (ทุกๆ แผนที่ลำดับที่ 12 ของ manifest 87 แผนที่ + แผนที่ RSW 2.7 ทั้ง 44 แผนที่ที่เคย parse ไม่ผ่าน + เมือง/field/instance ตัวแทน รวม `prontera`, `lasagna`, `rachel`, `amatsu`, `1@ge_st`, `1@bamn`, `ayo_in02`, `1@ch1a`) — **ok 144 / fail 0 / runtime exceptions 0**; ตรวจ minimap, warp portals และ 3D models ทำงานครบ (prontera 23 warps)
- **Login flow ผ่าน manifest ใหม่**: `cdp` ล็อกอิน `webtest` → เลือก `WebTEst01` → เข้า `prt_fild08` สำเร็จ (Swordman Lv.99, skills 12, mapReady=true, runtime exceptions 0)
- หมายเหตุ: smoke test แบบวน dynamic ทั้ง 1,043 แผนที่ใน headless (software WebGL) ใช้เวลานานมาก จึงใช้ static verify ครบทุกแผนที่ + dynamic spot-check 144 แผนที่แทน

### Bugfix — หัว/คอหลุดจากตัวตอนเดินหรือโจมตี (Head anchor)
- **อาการ**: ตัวละคร (เช่น Swordman `WebTEst01`) หัวลอยแยกจากลำตัวระหว่างเดิน (action 8–15), โจมตี (40–47), นั่ง/ลุก (24–31) โดยเห็นชัดตอนตีมอน
- **สาเหตุ**: ACT v2.3+ มี per-frame position track (`animation.pos[0]`) สำหรับ anchor ของแต่ละเฟรม แต่ `compileAction()` เดิมทิ้งข้อมูลนี้ แล้ววาดหัวด้วย `layer.pos` ของ head ACT ตรง ๆ — พอ body ACT ขยับตัว (โยก/พุ่ง/ก้ม) ระหว่างแอนิเมชัน หัวจึงไม่ขยับตาม
- **วิธีแก้ (ตามวิธีของ official client / roBrowserLegacy `EntityRender.js`)**:
  - `compileAction()` เก็บ `framePos[]` จาก `animation.pos[0]` ของทุกเฟรม
  - เพิ่ม `collectCharacterParts()` / `drawCharacterParts()` / `drawCharacterFixed()`: body วาดที่ `layer.pos` ตามเดิม; head/หมวกวาดที่ `layer.pos + (bodyFramePos − headFramePos)` และ sync เลขเฟรมของหัวให้ตรงกับ body
  - ใช้กับทุกจุด: ตัวผู้เล่นในเกม (`drawCharacter`), ผู้เล่นคนอื่น (`drawEntities` objecttype 0), charselect preview/thumbnail, charcreate preview/hair tiles
- **ผลทดสอบ**: animation sheet ของ Swordman (`docs/ui-fix-head-anchor-walk.png`, `docs/ui-fix-head-anchor-attack2.png`) หัวเกาะคอ/ไหล่ทุกเฟรม; ทดสอบเดินในเกมจริงผ่าน headless CDP (login `webtest` → `WebTEst01` → เดินบน `prt_fild08`) ไม่มี runtime exception

### อาวุธจริงในมือ + ท่าถือ/ท่าโจมตีสมจริง (Weapon overlay sprites)
- **ที่มา**: แตก sprite อาวุธจริงจาก `data.grf` path `data/sprite/인간족/<อาชีพ>/<อาชีพ>_<남|여>_<suffix>.spr/.act` ผ่าน `tools/prepare-weapons.js`
  - ได้ **460 ชุด / 20.1 MB** ใน `assets/weapons/<jobPrefix>_<male|female>/<key>.spr/.act` + `assets/weapons/index.json`
  - `<key>` = weapon item/view id (เช่น `1116` Katana) หรือ generic key (`dagger`, `sword`, `2hsword`, `spear`, `2hspear`, `axe`, `2haxe`, `club`, `rod`, `candyrod`, `bow`) — ครอบคลุม 7 อาชีพ base × ชาย/หญิง
  - เลือก sprite: `viewId` → `itemId` → ชนิดอาวุธจาก `items.json` (`st`) → fallback ช่วง item id คลาสสิก (เช่น 1201 Knife → `dagger`)
- **การแสดงผล (ตาม ACT layout ของ PC)**:
  - ถืออาวุธตอนยืน/เดิน: ใช้ท่า **READYFIGHT = ACT 32..39** (ท่ายืนถืออาวุธจริง) แทน idle 0..7
  - โจมตีปกติ: ใช้ **ATTACK2 = ACT 80..87** (9 เฟรม ท่าเหวี่ยงอาวุธจริง; ไฟล์อาวุธใน GRF มีเลเยอร์วาดเฉพาะ action 32..39 และ 80..87)
  - weapon layer วาดด้วย anchor เดียวกับหัว: `layer.pos + (bodyFramePos − weaponFramePos)` และ sync เฟรมกับ body
  - ปิด procedural sword overlay เดิมเมื่อใช้ sprite อาวุธจริง (ยังคง overlay เกราะ/โล่/หมวกแบบ procedural ไว้); ถ้าโหลด sprite ไม่ได้จะ fallback เป็นของเดิม
  - ผู้เล่นคนอื่น: ใช้ฟิลด์ `weapon` จาก spawn packet (view/item id) + อัปเดตผ่าน `ZC_SPRITE_CHANGE 0x01d7 type=2` (แก้ enum เป็น 0=job, 1=hair, 2=weapon, 6=hair colour, 8=shield)
- **ผลทดสอบ**: `WebTEst01` (Swordman ถือ Knife 1201) → action 36 (READYFIGHT) แสดงมีดในมือ, โจมตี Poring → action 83 (ATTACK2) 9 เฟรม; ภาพ: `docs/ui-weapon-idle-dagger.png`, `docs/ui-weapon-attack-dagger.png`, `docs/ui-weapon-attack-katana.png`, `docs/ui-weapon-attack-bow.png`

### แก้ระบบตาย / เกิดใหม่ (Death & Respawn)
- **บั๊กเดิม**: ตรวจ `ZC_NOTIFY_VANISH 0x0080` สำหรับตัวเองโดยเทียบกับ `player.stats.gid` (char id 150009) เท่านั้น แต่ rAthena ส่ง **account id (selfAid 2000002)** มาใน 0x0080 (ยืนยันจาก capture `map_3_s2c.bin`: `0x0080 gid=2000002 type=1`) → `onSelfDeath()` ไม่เคยถูกเรียก เดี๋ยว overlay ไม่ขึ้น/ตัวละครไม่ตาย
- **แก้**:
  - ตรวจ `v.gid === selfGid || v.gid === selfAid` เมื่อ `type === 1` แล้วเรียก `onSelfDeath()`
  - เล่นท่าตายจริง: **DIE = ACT 64..71** (ท่าล้มนอนกับพื้น + หัว/อาวุธอยู่ในท่าเดียวกัน) แทนที่จะยืน idle; บล็อกการเดิน/โจมตี/ใช้สกิล/ใช้ไอเทมขณะตาย
  - ปรับ overlay ใหม่: การ์ดกระชับอยู่ด้านล่างจอ (เห็นตัวละครล้มอยู่) ข้อความ/ปุ่มใหม่ `⚡ กลับไปเกิดที่จุดเซฟ (Return to Save Point)` + แสดงสถานะกำลังส่งคำขอ
  - `requestRespawn()` ส่ง `CZ_RESTART 0x00b2 type=0` แล้วส่ง `CZ_NOTIFY_ACTORINIT 0x007d` ซ้ำ; ถ้าเซิร์ฟเวอร์ไม่ตอบกลับภายใน 4.2 วินาที จะเปิดปุ่มให้ลองใหม่พร้อมข้อความแจ้ง (ไม่ค้าง disabled)
  - `hideDeathOverlay()` ล้าง timer/คืนสถานะปุ่ม และเรียกเมื่อ respawn/warp/HP>0 เหมือนเดิม
- **ผลทดสอบ**: จำลอง `onSelfDeath()` บน `WebTEst01` ในเกมจริง → `playerDead=true`, action 67 (64+DIE dir), overlay + ข้อความ/ปุ่มแสดงถูกต้อง, กดปุ่มแล้วขึ้นสถานะส่งคำขอและ retry หลัง 4.2 วิ; runtime exceptions 0 — ภาพ: `docs/ui-death-pose.png`, `docs/ui-death-overlay.png`, `docs/ui-death-retry.png`

---

## Phase 12 — ระบบบอทอัตโนมัติ (Auto Hunt / Auto Potion) ตามภาพตัวอย่าง

เพิ่มระบบบอทช่วยเล่นฝั่ง client ล้วน (คำนวณเป้าหมาย/เส้นทาง/จับเวลาเอง แล้วส่งคำสั่ง packet จริงไปยัง map server ผ่าน gateway) — ไม่ได้แก้ไขฝั่ง emulator

### UI
- **ปุ่มลอย 3 ปุ่ม** มุมขวาล่าง (`#bot-fab-bar` อยู่ซ้ายของปุ่ม MENU):
  - ⚔ `#bot-hunt-fab` — เปิด/ปิด **ล่าอัตโนมัติ** (ตีมอน + เก็บของ + เดินหา + ใช้ยา + นั่งพัก); ติดไฟสีทอง + จุดสีเขียวเมื่อทำงาน
  - 🧪 `#bot-potion-fab` — เปิด/ปิด **ใช้ยาอัตโนมัติ** (HP/SP + ไอเทมบัฟ ไม่ตี ไม่เดิน; นั่งพักได้)
  - ⚙ `#bot-settings-fab` — เปิด/ปิดหน้าต่างตั้งค่า (ลากหน้าต่างได้เหมือนหน้าต่างอื่นในเกม)
- **หน้าต่าง `#bot-window` "ลำอัตโนมัติ (Auto Hunt / Bot)"** มี 7 แท็บ: `พื้นฐาน`, `มอนสเตอร์`, `สกิล`, `Potion`, `เก็บไอเทม`, `เคลื่อนที่`, `ไอเทมบัฟ` — ด้านบนมีแถบสถานะ (สถานะ / แผนที่ / HP% / SP% / นน.%) ด้านล่างมีปุ่ม `Reset` / `หยุดล่าอัตโนมัติ` / `ปิด`
- **ไอเทมตกพื้น**: วาดไอคอนจาก `assets/items/icons/<itemId>.png` + ชื่อ + จำนวน (fallback กล่อง 📦) และลบออกเมื่อถูกเก็บหรือหายไป
- **นั่ง/ลุก**: เพิ่มสถานะ `playerSitting` — ตัวละครใช้ action 16..23 (ท่าตอนนั่ง) และลุกขึ้นยืนเป็นท่าถืออาวุธ 32..39; รับรู้สถานะจาก `ZC_NOTIFY_ACT 0x08c8` type=2 (นั่ง) / type=3 (ลุก) ของตัวเอง
- ภาพ: `docs/ui-bot-window.png` (แท็บพื้นฐาน), `docs/ui-bot-monsters.png`, `docs/ui-bot-skills.png`, `docs/ui-bot-active.png` (กำลังล่าบน `prt_fild08`), `docs/ui-bot-sitting.png` (สถานะ "กำลังล่าอัตโนมัติ (พักฟื้น)")

### แท็บและการตั้งค่า (ค่าเริ่มต้นใน `BOT_DEFAULTS`)
1. **พื้นฐาน**
   - รูปแบบการโจมตี: `โจมตีปกติ + สกิล` (`normalAtk: true`) หรือ `โจมตีเฉพาะสกิล` (`skillsOnly: false`) — เลือกอันใดอันหนึ่ง
   - `ตอบโต้มอนสเตอร์ที่เข้ามาโจมตี แม้จะไม่อยู่ในรายการ` (`respondAttackers: true`)
   - `Support: เดินตาม` + เลือกผู้เล่นในฉาก (`followEnabled: false`, `followAid: 0`) — เดินตามเมื่อไกลกว่า 3 เซลล์ และใช้สกิลซัพพอร์ตกับคนที่ตาม; โหมดนี้จะไม่ล่ามอนสเตอร์
   - `นั่งพักเมื่อ HP/SP ต่ำ` (`sitEnabled: true`) — นั่งเมื่อ HP ≤ `sitHpLow` 30% หรือ SP ≤ `sitSpLow` 10%, ลุกเมื่อ HP ≥ `sitHpHigh` 90% **และ** SP ≥ `sitSpHigh` 90%
   - `หยุดบอทเมื่อน้ำหนักเกิน` (`weightStop: false`, `weightPct: 1`%)
2. **มอนสเตอร์** — รายชื่อมอนจาก `assets/maps/<map>/entities.json` ของแผนที่ + ชื่อที่เคยเห็นในฉาก, ช่องค้นหา, `โจมตีเฉพาะมอนสเตอร์ที่เลือกในรายการ` (`onlyList: false`); ถ้าเปิดเฉพาะรายการแต่ไม่ได้เลือกอะไร จะไม่โจมตีมอนปกติ (ยังตอบโต้ตัวที่เข้ามาตีถ้าเปิด `respondAttackers`)
3. **สกิล** — เลือกสกิลที่ไม่ใช่ Passive (แสดงประเภท · Lv · SP · Rng) + `ใช้สกิลที่เลือกอัตโนมัติ` (`useSkills: true`); สกิลโจมตี/ร่ายบนพื้นใช้กับเป้าเมื่ออยู่ในระยะ (cooldown 1.5 วิ), สกิลตนเอง/ซัพพอร์ตใช้เป็นบัฟเป็นระยะ (cooldown 12 วิ), ต้องมี SP พอ, มี `nextSkillAt` เว้นระยะ 1.3 วิระหว่างการร่าย
4. **Potion** — `ใช้ยา HP/SP อัตโนมัติเมื่อล่าอัตโนมัติ` (`usePotionsInHunt: true`), `ใช้ยา HP เมื่อ HP ต่ำกว่า` (`hpPotionPct: 50`)%, `ใช้ยา SP เมื่อ SP ต่ำกว่า` (`spPotionPct: 30`)% + รายการยา Healing ในกระเป๋า (แยก HP/SP จากชื่อไอเทม) — ปุ่ม 🧪 ใช้เกณฑ์เดียวกันนี้เสมอแม้ปิด `usePotionsInHunt`
5. **เก็บไอเทม** — `เก็บไอเทมที่ตกอยู่บนพื้นอัตโนมัติ` (`pickupEnabled: true`), `ระยะเก็บไอเทม` (`pickupRange: 18` เซลล์), `เก็บเฉพาะไอเทมในรายการที่เลือก` (`pickOnly: false`) + รายการไอเทมที่เคยเห็นบนพื้น; `botGroundPick` ส่ง `CZ_ITEM_PICKUP2` ทุก 550ms เมื่ออยู่ห่าง ≤ 1.35 เซลล์
6. **เคลื่อนที่** — `เดินหามอนสเตอร์เมื่อไม่มีเป้า` (`roam: true`), `รัศมีเดินหา` (`roamRadius: 22` เซลล์; ถ้าไม่เจอมอน > 6 วิ จะขยายรัศมีเป็น 2 เท่า และถ้าไม่เจอ > 12 วิ จะเลื่อนศูนย์กลางการค้นตามตำแหน่งปัจจุบัน), `ระยะตามเป้าหมายสูงสุด` (`chaseRange: 30` เซลล์), ปุ่ม `📍 ตั้งจุดตั้งบอทเป็นตำแหน่งปัจจุบัน`
7. **ไอเทมบัฟ** — เลือกไอเทมประเภท Usable / DelayConsume ในกระเป๋า + `ใช้ไอเทมบัฟทุกๆ` (`buffIntervalSec: 30` วินาที); ทำงานทั้งโหมด ⚔ และ 🧪

### การทำงานของเอนจิน (`botTick`)
- เรียกจาก `frame()` ทุกเฟรมหลัง `updateAttackChase`; ลำดับในโหมดล่า: ใช้ยา/ไอเทมบัฟ → นั่งพักฟื้น → เดินตาม (ถ้าเปิด support) → เก็บของใกล้ตัว (≤ 6 เซลล์ เมื่อไม่มีเป้า) → หาเป้า → ตี/ใช้สกิล → เก็บของตาม `pickupRange` → เดินหา
- **เป้าหมาย**: ถ้ามอนเป้าปัจจุบัน HP หมดแล้ว (`hp === 0`) จะยังไม่สลับเป้า แต่รอ `ZC_NOTIFY_VANISH 0x0080` เพื่อให้แน่ใจว่าตายจริง → เมื่อ vanish type=1 ตรงกับ `attackTargetAid` จะเคลียร์เป้าและขึ้นข้อความ `มอนสเตอร์ถูกกำจัด!`; ถ้าเป้าหมายถูกมอนอื่นโจมตีจะสลับไปตอบโต้ภายใน 9 วินาที (เมื่อเปิด `respondAttackers`)
- **โจมตี**: ส่ง `CZ_ACTION_REQUEST 0x088e action=7`; ถ้า server ตอบ `ZC_ATTACK_FAILURE_FOR_DISTANCE 0x0139` (`attackChase`) ระบบจะเดินเข้าไปแล้วส่งซ้ำ; ระหว่างตามเป้าจะส่งซ้ำทุก ~1.2 วิ; ตอนหยุดบอทจะส่ง `CZ_REQUEST_MOVE 0x035f` เซลล์เดิมเพื่อให้ server เรียก `unit_stop_attack()` (ยกเลิกการโจมตีต่อเนื่อง)
- **ใช้ยา/บัฟ**: `useInventoryItem()` → `CZ_USE_ITEM 0x0439` (index.W, aid.L) พร้อม cooldown 900ms; เกณฑ์เทียบเป็น % ของ HP/SP ปัจจุบันจาก status ฝั่ง client; บัฟไอเทมใช้ตาม interval ที่ตั้ง (ไม่เช็คว่ามีบัฟอยู่แล้วหรือไม่)
- **นั่งพัก**: ส่ง `CZ_ACTION_REQUEST 0x088e action=2` (นั่ง) / `action=3` (ลุก) ซ้ำทุก 1.2 วิระหว่างรอสถานะจาก `ZC_NOTIFY_ACT 0x08c8`; ระหว่างนั่งจะยกเลิกเป้า/การเดิน
- **น้ำหนัก**: ตรวจ `inventory.weight / maxWeight` ก่อนเริ่มและทุก tick; เกินเกณฑ์ → ปิดโหมดล่า + แจ้งเตือนในแชท
- **ตาย/วาร์ป**: `onSelfDeath()` → `stopBotOnDeath()` หยุดบอททันที; `loadMap()` ล้าง `groundItems`, `playerSitting`, `bot.resting`, `mapStaticMobNames`; จุด `home` ถูกตั้งใหม่ทุกครั้งที่เริ่มล่าอัตโนมัติ (`toggleBotHunt`)
- **ดีบัก**: `__poc.bot`, `__poc.groundItems`, `__poc.playerSitting`, `toggleBotHunt`, `toggleBotPotion`, `openBotWindow`, `closeBotWindow`, `resetBotSettings`, `stopBotActivity`, `botTick`

### Protocol ที่เพิ่ม/ยืนยัน (PACKETVER 20250604)
| ทิศทาง | Opcode | ชื่อ | ขนาด | ใช้ทำอะไร |
|---|---|---|---|---|
| S→C | `0x009d` | `ZC_ITEM_ENTRY` | 19B | ไอเทมตกพื้นปรากฏ (`parseZCItemEntry`: aid.L, itemId.L, identify.B, x.W, y.W, amount.W, subX.B, subY.B) |
| S→C | `0x00a1` | `ZC_ITEM_DISAPPEAR` | 6B | ไอเทมตกพื้นหายไป (`parseZCItemDisappear`) |
| C→S | `0x0362` | `CZ_ITEM_PICKUP2` | 6B | เก็บไอเทมตกพื้น (aid.L) — `buildCZItemPickup` |
| S→C | `0x0080` | `ZC_NOTIFY_VANISH` | 7B | type=1 = ตาย → ข้อความ `มอนสเตอร์ถูกกำจัด!` / ตรวจ self death |
| S→C | `0x08c8` | `ZC_NOTIFY_ACT` | 34B | type=2 นั่ง / type=3 ลุก (อัปเดต `playerSitting`), type=1 หยิบของ |
| C→S | `0x088e` | `CZ_ACTION_REQUEST` | 7B | action=7 โจมตีเป้า, action=2 นั่ง, action=3 ลุก (`buildCZActionRequest`) |
| C→S | `0x0439` | `CZ_USE_ITEM` | 8B | ใช้ยา/ไอเทมบัฟ (index.W, aid.L) ผ่าน `useInventoryItem()` เดิม |
| C→S | `0x0438` / `0x0366` | `CZ_USE_SKILL` / `CZ_USE_SKILL_TOGROUND` | 10B | ร่ายสกิลโจมตี/บัฟ/บนพื้น ผ่าน `castSkillTargeted()` / `castSkillGround()` เดิม |
| S→C | `0x0b41` | `ZC_ITEM_PICKUP_ACK` | 70B | อัปเดตกระเป๋าหลังเก็บของ + ลบ `groundItems` ที่ itemId เดียวกันและอยู่ใกล้ตัวที่สุด (ภายใน 9 เซลล์; `0x00a1` อาจตามมาอีกที) |

- ตรวจ layout/ความยาว `0x009d`, `0x00a1`, `0x0362` เทียบกับ rAthena `packets_struct.hpp` + capture เดิม (`map_18_s2c.bin` มี `0x009d` ที่ offset 4392) และซอร์ส `clif.cpp` (`pc_takeitem` ระยะเก็บ 2 เซลล์, `CZ_ITEM_PICKUP2` 0x0362, `clif_parse_ActionRequest_sub` นั่ง/ลุก = DMG 2/3)

### ไฟล์ที่แก้
- `index.html` — CSS ของปุ่มลอย/หน้าต่างบอท + markup `#bot-fab-bar` (3 ปุ่ม) และ `#bot-window` (7 แท็บ) ก่อนปิด `#screen-game`
- `js/main.js` — เอนจินบอท (`botTick`, `botTryUsePotion`, `botSitRest`, `botFindTarget`, `botGroundPick`, `botFollowTarget`, `botRoam`, `botCastSkill`, `botMoveTowardCell`), UI บอท (`renderBotTab`, `applyBotInput`, `updateBotUi`, `updateBotStatusLine`, `initBotUI`), ระบบไอเทมตกพื้น (`onGroundItemEntry/Disappear`, `drawGroundItems`), สถานะนั่ง/ลุก (`playerSitting`, `ensureStandUp`), hooks ใน `__poc`
- `js/ro-protocol.js` — `parseZCItemEntry` (0x009d), `parseZCItemDisappear` (0x00a1), `buildCZItemPickup` (0x0362), `buildCZActionRequest` (0x088e) + ความยาว packet ในตาราง
- `README.md`, `docs/ui-bot-*.png`

### ทดสอบ (headless Chrome CDP + เซิร์ฟเวอร์จริง)
- **โฟลว์ UI/ปุ่ม**: ครบ 7 แท็บเรนเดอร์ถูกต้อง, แถบสถานะ/ปุ่ม/ทูลทิปตรงกับสถานะจริง, ปุ่ม ⚔ เปิด-ปิดได้ (`bot.hunt=true/false`), ปุ่ม 🧪 เปิด-ปิดได้, ปุ่ม `Reset` คืนค่าเริ่มต้น + ล้างรายการที่เลือก, ปุ่ม `หยุดล่าอัตโนมัติ` หยุดได้, หน้าต่างลากได้
- **ล่าอัตโนมัติจริงบน `prt_fild08`** (`webtest` → `WebTEst01` ที่ (166,316), mobs 3 ตัวในฉากตอนเข้าเกม, HP 8117/8117):
  - ระหว่างทดสอบ ~22 วินาที: ฆ่ามอน **6 ตัว** (ข้อความ `มอนสเตอร์ถูกกำจัด!` 6 ครั้ง, ครั้งแรกที่ 2.8 วิ), เปลี่ยนเป้า 6 AID, มีทั้งท่าเดิน 8..15, ท่าถืออาวุธ 32/39 และท่าโจมตี 80/83/87
  - **เก็บของตกพื้นสำเร็จ**: `ZC_ITEM_ENTRY` แจ้ง Fly Wing (item 601) ที่ 17.4 วิ → บอทเดินไปเก็บ → inventory เปลี่ยนจาก `23484:1` เป็น `23484:1,601:1` และ `groundItems` 1 → 0 ที่ 22.1 วิ
  - **นั่งพักฟื้น** (ทดสอบแยกด้วยการลด HP/SP ฝั่ง client): เข้าโหมดพัก `playerSitting=true`, action 18 (16+dir), ข้อความ `[Bot] พักฟื้น: นั่งพักจนกว่า HP/SP จะถึงเกณฑ์แล้วจึงลุก`, พอ HP/SP ถึงเกณฑ์ลุกขึ้นยืนเอง (`playerSitting=false`) — ดู `docs/ui-bot-sitting.png`
  - **ใช้ยาอัตโนมัติ**: ใส่ Red Potion (501) จำลองฝั่ง client + ลด HP/SP เป็น 50% แล้วตั้งเกณฑ์ 90% → กดปุ่ม 🧪 ได้ `bot.potion=true` และ `nextItemAt > 0` (ส่ง `CZ_USE_ITEM` ไปเซิร์ฟเวอร์) โดยตัวละครไม่เดิน/ไม่โจมตี
  - runtime exceptions **0** ตลอดการทดสอบ
- **หมายเหตุการทดสอบผ่าน SQL**: ต้องตั้ง `last_x, last_y` เป็นช่องที่เดินได้จริงบน GAT ของแผนที่นั้นด้วย (เช่น `prt_fild08` 166,316) — ถ้าตั้งช่องที่ blocked (เช่น `prt_fild01` 150,150) client จะย้ายตัวเองไปช่องเดินได้ใกล้สุด แต่ server ยังถือว่าตัวละครอยู่ช่อง blocked และปฏิเสธคำขอเดินทุกครั้ง (บอทจะไม่เดิน)

### ข้อจำกัด / ที่ยังไม่มีในรอบนี้
- **Teleport ยังไม่รองรับ** — บอทใช้การเดินบน GAT ไปหาเป้าหมาย/มอนเท่านั้น (แบนเนอร์ด้านบนหน้าต่างเป็นข้อความคงที่ตามภาพตัวอย่าง "สามารถตั้งค่า Teleport / จุดเคลื่อนที่ ได้ทันที" ยังไม่มีฟังก์ชันจริง; แท็บ `เคลื่อนที่` ระบุว่า "Teleport ยังไม่รองรับใน POC นี้")
- โหมด Support (เดินตาม) ไม่โจมตีมอน และไม่มี logic รักษาเพื่อนตาม HP — ใช้สกิลซัพพอร์ตที่เลือกกับคนที่ตามตาม interval เท่านั้น
- การแยกยา HP/SP ใช้การ match ชื่อไอเทม (`blue potion|grape|lemon|mint|berries|juice|sp potion`) — ยาที่ฟื้นทั้ง HP/SP อาจถูกจัดเป็นยา HP
- เลือกมอนจากชื่ออย่างเดียว ไม่มีตัวกรองเลเวล/บอส/MVP; สกิล/บัฟใช้ cooldown คงที่และไม่ตรวจสถานะบัฟที่มีอยู่
- บอททำงานฝั่ง client ล้วน: ปิดหน้าเว็บ/หลุดการเชื่อมต่อ = บอทหยุด, ค่าตั้งไม่บันทึกลง localStorage (รีโหลดแล้วกลับเป็นค่าเริ่มต้น), ไม่มีกัน Detect
- พื้นที่ที่ต้องวาร์ป/คนละแผนที่ บอทจะเดินหาได้เฉพาะบริเวณที่เชื่อมถึงกันได้บน GAT ของแผนที่ปัจจุบัน
