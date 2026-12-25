# รายงานแผนที่และวาปที่ขาด (Missing maps / warps coverage)

อัปเดตล่าสุด: 2026-12-24T18:40:29.028Z — สร้างอัตโนมัติด้วย `node tools/report-map-coverage.js`

> ไฟล์นี้แทนที่รายงานเก่า (17 ธ.ค.) ที่ระบุว่าขาด 218 แผนที่จาก warp graph — ตอนนี้ asset แผนที่หลักถูก build ครบแล้ว

## สรุป

- แผนที่ที่ build ใน `assets/maps/index.json`: **1046 แผนที่** — มี GND/GAT/RSW/models ครบทุกแผนที่ (`verify-maps.js`: ok 1046/1046)
- วาปใน asset (`warps.json` ของทุกแผนที่): **3631 วาป** ครอบคลุม 1046 แผนที่
- แผนที่ที่ map-server โหลด (`conf/maps_athena.conf`): **1265 แผนที่** — มี asset แล้ว **1023 แผนที่**, ยังไม่มี asset **242 แผนที่** (ส่วนใหญ่เป็นแผนที่ทดสอบ/WoE/PvP/instance/quest ที่ไม่ได้ใช้เล่นปกติ)
- สคริปต์ NPC ที่โหลด (`npc/re/scripts_main.conf`): 835 ไฟล์ — NPC 19698 รายการ, มอนสเตอร์ 3609 รายการ, วาป 3877 วาป
- แผนที่ที่สคริปต์อ้างอิง: **848 แผนที่** — ไม่มี asset: **87 แผนที่** (อยู่ในกลุ่มที่ map-server โหลดแต่ยังไม่มี asset)
- ปลายทางวาปจากสคริปต์ที่ไม่มี asset: **38 แผนที่** (ในจำนวนนี้เป็นแผนที่ที่ map-server โหลดจริง 38 แผนที่)
- ปลายทางวาปใน `warps.json` ที่ไม่มี asset: **8 รายการ** จาก 3 แผนที่
- เดินทางจาก `prontera` ผ่านวาปใน asset ไปถึงได้: **296 / 1046 แผนที่** (28.3%)
- วาปจากแผนที่ที่ไปถึงจาก prontera ที่ปลายทางยังไม่มี asset: **4 จุด**
- แผนที่ใน `db/map_index.txt` (1295 รายการ) ที่ไม่ได้ build: 256 แผนที่

## แผนที่ที่ขาด (missing maps)

แผนที่ที่ build แล้วทั้งหมด **1046** มี asset ครบ (GND/GAT/RSW/models) และตรงกับที่ต้องการของเกมหลัก — ไม่มีแผนที่ในกลุ่ม warp graph เดิมที่ขาดอีก

แต่ยังมีแผนที่ที่ rAthena โหลดไว้ (1265 แผนที่) ซึ่ง **ไม่มี asset ในเว็บไคลเอนต์ 242 แผนที่** เช่น:

- แผนที่ทดสอบ/quest/อาชีพ (force_*, new_*, ordeal_*, sword_*, turbo_*, job test ฯลฯ): 122 แผนที่
- WoE / Guild Castle / Battleground (arug_cas04-05, nguild_*, schg_cas04-05, bat_*, 06guild_*, guild_*, gld_dun*_2, z_agit): 36 แผนที่
- Instance / Quest / Event (que_*, ch1*, vr_*, httyd_*, evt_*, rwc, arena ฯลฯ): 60 แผนที่
- อื่นๆ (เช่น `himinn`, `dic_dun03`, `itemmall`, `tra_fild01-03`, `jupe_core2`, `p_track02`, `quiz_test` ฯลฯ): 24 แผนที่

รายการแผนที่ที่ขาดทั้งหมด (map-server โหลดแต่ไม่มี asset ในเว็บ):

```
06guild_01, 06guild_02, 06guild_03, 06guild_04, 06guild_05, 06guild_06, 06guild_07, 06guild_08, 1@ch1b, 2009rwc_01, 2009rwc_02, 2009rwc_03,
2009rwc_04, 2009rwc_05, 2009rwc_06, 2009rwc_07, 2009rwc_08, 2009rwc_f01, 2012rwc_01, 2012rwc_02, 2012rwc_03, 2012rwc_04, 2012rwc_05, 2012rwc_06,
2012rwc_07, 2012rwc_08, 2025arena1, 2025arena2, 2025arena3, 2025arena4, 2025arena5, 25ros03_01, arug_cas04, arug_cas05, bat_a02, bat_b02,
bat_c02, bat_c03, bossnia_01, bossnia_02, bossnia_03, bossnia_04, ch1_dw, ch1_que01, ch1_vrgef1, ch1_vrgef2, ch1fild1, ch1zero1,
ch1zero2, ch1zero3, ch1zero4, dic_dun03, evt_swar_b, evt_swar_r, evt_swar_s, evt_swar_t, force_1-1, force_1-2, force_1-3, force_2-1,
force_2-2, force_2-3, force_3-1, force_3-2, force_3-3, force_4-1, force_5-1, g_room1-1, g_room1-2, g_room1-3, g_room2, gld_dun01_2,
gld_dun02_2, gld_dun03_2, gld_dun04_2, guild_room, guild_vs1-1, guild_vs1-2, guild_vs1-3, guild_vs1-4, guild_vs2-1, guild_vs2-2, himinn, httyd_01,
httyd_02, itemmall, iz_in_a, iz_in_b, iz_in_c, iz_in_d, job3_arch03, job3_rune03, job3_war02, jupe_core2, new_1-1, new_1-2,
new_1-3, new_1-4, new_2-1, new_2-2, new_2-3, new_2-4, new_3-1, new_3-2, new_3-3, new_3-4, new_4-1, new_4-2,
new_4-3, new_4-4, new_5-1, new_5-2, new_5-3, new_5-4, nguild_alde, nguild_gef, nguild_pay, nguild_prt, ordeal_1-1, ordeal_1-2,
ordeal_2-1, ordeal_2-2, ordeal_3-1, ordeal_3-2, p_track02, pvp_c_room, pvp_n_1-1, pvp_n_1-2, pvp_n_1-3, pvp_n_1-4, pvp_n_1-5, pvp_n_2-1,
pvp_n_2-2, pvp_n_2-3, pvp_n_2-4, pvp_n_2-5, pvp_n_3-1, pvp_n_3-2, pvp_n_3-3, pvp_n_3-4, pvp_n_3-5, pvp_n_4-1, pvp_n_4-2, pvp_n_4-3,
pvp_n_4-4, pvp_n_4-5, pvp_n_5-1, pvp_n_5-2, pvp_n_5-3, pvp_n_5-4, pvp_n_5-5, pvp_n_6-1, pvp_n_6-2, pvp_n_6-3, pvp_n_6-4, pvp_n_6-5,
pvp_n_7-1, pvp_n_7-2, pvp_n_7-3, pvp_n_7-4, pvp_n_7-5, pvp_n_8-1, pvp_n_8-2, pvp_n_8-3, pvp_n_8-4, pvp_n_8-5, pvp_n_room, pvp_y_1-1,
pvp_y_1-3, pvp_y_1-4, pvp_y_1-5, pvp_y_2-1, pvp_y_2-3, pvp_y_2-4, pvp_y_2-5, pvp_y_3-1, pvp_y_3-3, pvp_y_3-4, pvp_y_3-5, pvp_y_4-1,
pvp_y_4-3, pvp_y_4-4, pvp_y_4-5, pvp_y_5-1, pvp_y_5-3, pvp_y_5-4, pvp_y_5-5, pvp_y_6-1, pvp_y_6-3, pvp_y_6-4, pvp_y_6-5, pvp_y_7-1,
pvp_y_7-3, pvp_y_7-4, pvp_y_7-5, pvp_y_8-1, pvp_y_8-3, pvp_y_8-4, pvp_y_8-5, pvp_y_room, que_job03, que_moc_16, que_moon, que_qaru01,
que_qaru02, que_qaru03, que_qaru04, que_qaru05, que_qsch02, que_qsch03, que_qsch04, que_qsch05, que_san04, que_sign02, que_temsky, quiz_test,
sch_lab, schg_cas04, schg_cas05, schg_que01, sword_1-1, sword_2-1, sword_3-1, tra_fild01, tra_fild02, tra_fild03, turbo_e_16, turbo_e_4,
turbo_e_8, turbo_n_1, turbo_n_16, turbo_n_4, turbo_n_8, vr_cas, vr_clo1, vr_clo2, vr_gen, vr_po, vr_pop1, vr_pop2,
vr_pop3, z_agit
```

## วาปที่ปลายทางยังไม่มี asset

- จาก `warps.json`: 8 รายการ (3 แผนที่): `aru_gld` → `arug_cas05`, `aru_gld` → `arug_cas04`, `n_castle` → `nguild_prt`, `n_castle` → `nguild_alde`, `n_castle` → `nguild_pay`, `n_castle` → `nguild_gef`, `sch_gld` → `schg_cas04`, `sch_gld` → `schg_cas05`
- จากสคริปต์ NPC: ปลายทาง 38 แผนที่ (ต้นทางส่วนใหญ่เป็นแผนที่ที่ไม่มี asset อยู่แล้ว เช่น que_*, pvp_*, new_*)

วาปที่ออกจากแผนที่ซึ่งไปถึงได้จาก prontera แต่ปลายทางยังไม่มี asset:

- `aru_gld` → `arug_cas05` (287,107)
- `aru_gld` → `arug_cas04` (289,347)
- `sch_gld` → `schg_cas04` (137,98)
- `sch_gld` → `schg_cas05` (65,315)

หมายเหตุ: ปลายทางเหล่านี้คือ WoE guild castle เพิ่มเติม (arug_cas04-05, nguild_*, schg_cas04-05) — ต้องมีไฟล์แผนที่จาก client GRF เพิ่มจึงจะ build ได้

## แผนที่ที่ไปไม่ถึงจาก prontera ผ่านวาป (`@warp` / NPC ใช้ได้)

แผนที่ที่ build แล้วแต่ไม่มีเส้นทางวาปจาก `prontera` ใน `warps.json`: 750 แผนที่ (เช่น dungeon, instance, battleground, แผนที่ทดสอบ)

```
06guild_r, 1@20cn1, 1@20cn2, 1@4cdn, 1@4drk, 1@4igd, 1@4inq, 1@4mag, 1@4mst, 1@4sac, 1@4tro, 1@4win, 1@adv, 1@advs,
1@air1, 1@air2, 1@ba_go, 1@bamn, 1@bamq, 1@begi, 1@cash, 1@cata, 1@ch1a, 1@ch_t, 1@ch_u, 1@cor, 1@crd, 1@def01,
1@def02, 1@def03, 1@dime, 1@drdo, 1@dth1, 1@dth2, 1@dth3, 1@ecl, 1@eom, 1@ep21a, 1@ep21b, 1@ep21c, 1@exds, 1@exhn,
1@exnw, 1@exse, 1@exsh, 1@exsr, 1@f_lake, 1@face, 1@ffp, 1@ge_sn, 1@ge_st, 1@gef, 1@gef_in, 1@ghg, 1@gl_he, 1@gl_he2,
1@gl_k, 1@gl_k2, 1@gl_kh, 1@gl_prq, 1@glast, 1@gol1, 1@gol2, 1@halo, 1@herbs, 1@hgd1, 1@infi, 1@iwp, 1@jorchs, 1@jorlab,
1@jtb, 1@lab, 1@lhz, 1@lost, 1@lvcb, 1@ma_b, 1@ma_c, 1@ma_h, 1@mcd, 1@md_gef, 1@md_pay, 1@mdtem, 1@mir, 1@mist,
1@mjo1, 1@mjo2, 1@nyd, 1@nyr, 1@odin, 1@orcs, 1@os_a, 1@os_b, 1@oz, 1@pdb, 1@pop1, 1@pop2, 1@pop3, 1@pump,
1@rev, 1@rgsr, 1@sara, 1@slug, 1@slw, 1@soul, 1@spa, 1@spa2, 1@sthb, 1@sthc, 1@sthd, 1@swat, 1@tcamp, 1@thts,
1@tnm1, 1@tnm2, 1@tnm3, 1@tower, 1@tre, 1@twas, 1@twbs, 1@twbs2, 1@twig, 1@twsd, 1@uns, 1@vrac1, 1@vrac2, 1@vrcas,
1@vrclo, 1@vrev, 1@vrgen, 1@vrhha, 1@vrpo, 1@vrpop, 1@vrsn, 1@whl, 1@wtgs, 1@xm_d, 1@xm_d2, 2@cata, 2@ch_t, 2@exds,
2@gl_k, 2@gl_k2, 2@gl_kh, 2@mdtem, 2@mir, 2@nyd, 2@nyr, 2@orcs, 2@pump, 2@thts, 2@tower, 2@vrclo, 2@vrpop, 3@ch_t,
3@thts, 3@tower, 3@vrpop, 4@thts, 4@tower, 5@thts, 5@tower, 6@thts, 6@tower, 7@thts, 8@thts, abbey01, abbey02, abbey03,
abyss_01, abyss_02, abyss_03, abyss_04, air_if, airplane2, alb2trea, alde_dun04, alde_tt02, alde_tt03, ama_dun01, ama_dun02, ama_dun03, ama_test,
amicit01, amicit02, amicitia1, amicitia2, ant_d02_i, arug_dun01, arug_que01, auction_01, auction_02, ayo_dun01, ayo_dun02, ayo_fild01, ayo_fild02, ayo_in01,
ayo_in02, ayothaya, ba_2whs01, ba_2whs02, ba_bath, ba_chess, ba_go, ba_in01, ba_lib, ba_lost, ba_maison, ba_pw01, ba_pw02, ba_pw03,
bat_a01, bat_b01, bat_c01, bat_room, bif_fild01, bif_fild02, bl_death, bl_depth1, bl_depth2, bl_grass, bl_ice, bl_lava, bl_soul, bl_temple,
bl_venom, bra_dun01, bra_dun02, bra_fild01, bra_in01, brasilis, c_tower2_, c_tower3_, c_tower4, ch1_gef_in, ch1_geffen, ch1_gfn01, ch1_gfn03, ch1_sf01,
ch1_sf02, ch1_sf03, clock_01, cmd_bhole, cmd_fild05, com_d02_i, conch_in, dali, dali02, dew_dun01, dew_dun02, dew_fild01, dew_in01, dewata,
dic_dun01, dic_dun02, dic_fild01, dic_fild02, dic_in01, dicastes01, dicastes02, e_hugel, e_tower, ecl_fild01, ecl_hub01, ecl_in01, ecl_in02, ecl_in03,
ecl_in04, ecl_tdun01, ecl_tdun02, ecl_tdun03, ecl_tdun04, eclage, ein_d02_i, ein_dun03, ein_fild02, evt_bomb, evt_mobroom, for_dun01, for_dun02, force_map1,
force_map2, force_map3, gef_d01_i, gef_dun03, gef_fild12, gef_fild14, gefenia01, gefenia02, gefenia03, gefenia04, gl_cas01_, gl_cas02_, gl_chyard_, gld2_ald,
gld2_gef, gld2_pay, gld2_prt, gld_dun01, gld_dun02, gld_dun03, gld_dun04, gon_dun01, gon_dun02, gon_dun03, gon_fild01, gon_in, gon_test, gonryun,
guild_vs1, guild_vs2, guild_vs3, guild_vs4, guild_vs5, gw_fild01, gw_fild02, har_in01, harboro1, harboro2, hem_dun01, hem_dun02, hem_fild, hero_dun1,
hero_ent1, hero_ent2, hero_ent3, hero_in1, hero_in2, hero_in3, hero_in4, hero_lb, hero_out1, hero_out2, hero_out3, hero_out4, hero_tra, herosria,
hu_fild03, hu_fild07, icas_in, icas_in2, ice_d03_i, ice_dun04, icecastle, in_hunter, int_land, int_land01, int_land02, int_land03, int_land04, iz_ac01_a,
iz_ac01_b, iz_ac01_c, iz_ac01_d, iz_ac02_a, iz_ac02_b, iz_ac02_c, iz_ac02_d, iz_d04_i, iz_d05_i, iz_dun00, iz_dun01, iz_dun02, iz_dun03, iz_dun04,
iz_dun05, iz_int, iz_int01, iz_int02, iz_int03, iz_int04, iz_ng01, izlu2dun, izlude_a, izlude_b, izlude_c, izlude_d, jalbe_in, jawaii,
jawaii_in, job3_arch01, job3_arch02, job3_guil02, job3_guil03, job3_rang01, job3_rang02, job3_rune01, job3_rune02, job3_sha01, job3_war01, job4_bio, job4_mag, job4_tro,
job_cru, job_duncer, job_gun, job_hunte, job_hunter, job_knight, job_knt, job_ko, job_monk, job_priest, job_prist, job_sage, job_soul, job_star,
job_sword1, job_thief1, job_wiz, job_wizard, jor_ab01, jor_ab02, jor_albe, jor_back1, jor_back2, jor_back3, jor_back4, jor_back5, jor_back6, jor_base,
jor_crk, jor_crk_p, jor_dun01, jor_dun02, jor_dun03, jor_maze, jor_mbase, jor_nest, jor_que, jor_raise1, jor_raise2, jor_root1, jor_root2, jor_root3,
jor_safty1, jor_safty2, jor_sanct, jor_sklf1, jor_sklf2, jor_tail, jor_tmple1, jor_tmple2, jor_twice, jor_twig, jupe_area1, jupe_area2, jupe_core, jupe_ele,
jupe_ele_r, jupe_gate, juperos_02, kh_dun01, kh_dun02, kh_kiehl01, kh_kiehl02, kh_rossi, kh_school, kh_vila, lasa_dun01, lasa_dun02, lasa_dun03, lasa_dun_q,
lasa_fild01, lasa_fild02, lasa_in01, lasa_sea, lasagna, lhz_cube, lhz_d_n2, lhz_dun01, lhz_dun02, lhz_dun03, lhz_dun04, lhz_dun_n, lhz_que01, lou_dun01,
lou_dun02, lou_dun03, lou_fild01, lou_in01, lou_in02, louyang, luna_sf1, luna_sf2, ma_dun01, ma_fild01, ma_fild02, ma_in01, ma_scene01, ma_zif01,
ma_zif02, ma_zif03, ma_zif04, ma_zif05, ma_zif06, ma_zif07, ma_zif08, ma_zif09, mag_dun03, mal_dun01, mal_in01, mal_in02, malangdo, malaya,
man_fild01, man_fild02, man_fild03, man_in01, manuk, mbase_in, memohall, mid_camp, mid_campin, mjo_wst01, mjolnir_04_1, moc_akhet, moc_castle, moc_fild04,
moc_fild05, moc_fild06, moc_fild08, moc_fild09, moc_fild10, moc_fild14, moc_fild15, moc_fild21, moc_fild22, moc_fild22b, moc_para01, moc_prydn1, moc_prydn2, mora,
moro_cav, moro_vol, moscovia, mosk_dun01, mosk_dun02, mosk_dun03, mosk_fild01, mosk_fild02, mosk_in, mosk_que, mosk_ship, mu_fild01, n_castle, nakhyang,
nameless_i, nameless_in, nameless_n, new_event, new_zone01, new_zone02, new_zone03, new_zone04, nif_dun01, nif_dun02, nif_fild03, niflxmas, nyd_dun01, nyd_dun02,
odin_past, odin_tem01, odin_tem02, odin_tem03, ordeal_a00, ordeal_a02, oz_dun01, oz_dun02, p_track01, paramk, pay_d03_i, pay_dun04, pay_fild05, pay_fild11,
poring_w01, poring_w02, pprontera, prt_are01, prt_are_in, prt_cas_q, prt_castle, prt_elib, prt_evt_in, prt_fild08a, prt_fild08b, prt_fild08c, prt_fild08d, prt_lib,
prt_lib_q, prt_mk, prt_mz03_i, prt_pri00, prt_prison, prt_q, prt_sewb1, prt_sewb2, prt_sewb3, prt_sewb4, pvp_2vs2, pvp_room, pvp_y_1-2, pvp_y_2-2,
pvp_y_3-2, pvp_y_4-2, pvp_y_5-2, pvp_y_6-2, pvp_y_7-2, pvp_y_8-2, que_avan01, que_ba, que_dan01, que_god02, que_house_s, que_hugel, que_job01, que_job02,
que_lhz, que_qsch01, que_rachel, que_sign01, que_swat, que_thor, que_thr, quiz_00, quiz_01, quiz_02, ra_fild02, ra_fild07, ra_fild09, ra_fild13,
ra_pol01, ra_san01, ra_san02, ra_san03, ra_san04, ra_san05, ra_temin, ra_temsky, rag_fes, rag_fes_a, rebel_in, rgsr_in, rockmi1, rockmi2,
rockrdg1, rockrdg2, schg_dun01, sec_in01, sec_in02, sec_pri, siege_test, silk_lair, slabw01, sp_cor, sp_os, sp_rudus, sp_rudus2, sp_rudus3,
sp_rudus4, spl_fild01, spl_fild02, spl_fild03, spl_in01, spl_in02, splendide, star_frst, star_in, t_garden, te_aldecas1, te_aldecas2, te_aldecas3, te_aldecas4,
te_aldecas5, te_prtcas01, te_prtcas02, te_prtcas03, te_prtcas04, te_prtcas05, teg_dun01, teg_dun02, tha_scene01, tha_t01, tha_t02, tha_t03, tha_t04, tha_t05,
tha_t06, tha_t07, tha_t08, tha_t09, tha_t10, tha_t11, tha_t12, thana_boss, thana_step, thor_camp, tra_fild, treasure01, treasure02, treasure_n1,
treasure_n2, tur_d03_i, tur_d04_i, tur_d04ia, tur_d04ib, tur_dun01, tur_dun02, tur_dun03, tur_dun04, tur_dun05, tur_dun06, turbo_room, uknw_ruin, uknw_ruin2,
um_dun01, um_dun02, un_bk_q, un_bunker, un_myst, valkyrie, ve_fild05, ver_eju, ver_tunn, verus01, verus02, verus02_a, verus02_b, verus03,
verus04, vis_h01, vis_h02, vis_h03, vis_h04, vr_bob, wolfvill, x_lhz, x_prt, x_prt_evt, x_prt_in, x_ra, xmas, xmas_dun01,
xmas_dun02, xmas_fild01, xmas_in, ygg_edge, ygg_fruit, ygg_roots, yuno_fild05, yuno_fild10
```

## แผนที่ใน db/map_index.txt ที่ไม่ได้ build (256)

รายการนี้รวมแผนที่ที่ไม่ได้โหลดใน `conf/maps_athena.conf` ด้วย — ใช้ตรวจสอบย้อนหลังเมื่อมี GRF/rAthena เวอร์ชันใหม่

```
06guild_01, 06guild_02, 06guild_03, 06guild_04, 06guild_05, 06guild_06, 06guild_07, 06guild_08, 1@ch1b, 2009rwc_01, 2009rwc_02, 2009rwc_03,
2009rwc_04, 2009rwc_05, 2009rwc_06, 2009rwc_07, 2009rwc_08, 2009rwc_f01, 2012rwc_01, 2012rwc_02, 2012rwc_03, 2012rwc_04, 2012rwc_05, 2012rwc_06,
2012rwc_07, 2012rwc_08, 2025arena1, 2025arena2, 2025arena3, 2025arena4, 2025arena5, 25ros03_01, arug_cas04, arug_cas05, bat_a02, bat_b02,
bat_c02, bat_c03, bossnia_01, bossnia_02, bossnia_03, bossnia_04, ch1_dw, ch1_que01, ch1_vrgef1, ch1_vrgef2, ch1fild1, ch1zero1,
ch1zero2, ch1zero3, ch1zero4, dic_dun03, evt_swar_b, evt_swar_r, evt_swar_s, evt_swar_t, force_1-1, force_1-2, force_1-3, force_2-1,
force_2-2, force_2-3, force_3-1, force_3-2, force_3-3, force_4-1, force_5-1, g_room1-1, g_room1-2, g_room1-3, g_room2, gld_dun01_2,
gld_dun02_2, gld_dun03_2, gld_dun04_2, guild_room, guild_vs1-1, guild_vs1-2, guild_vs1-3, guild_vs1-4, guild_vs2-1, guild_vs2-2, himinn, httyd_01,
httyd_02, hunter_1-1, hunter_2-1, hunter_3-1, itemmall, iz_in_a, iz_in_b, iz_in_c, iz_in_d, job3_arch03, job3_rune03, job3_war02,
jupe_core2, knight_1-1, knight_2-1, knight_3-1, new_1-1, new_1-2, new_1-3, new_1-4, new_2-1, new_2-2, new_2-3, new_2-4,
new_3-1, new_3-2, new_3-3, new_3-4, new_4-1, new_4-2, new_4-3, new_4-4, new_5-1, new_5-2, new_5-3, new_5-4,
nguild_alde, nguild_gef, nguild_pay, nguild_prt, ordeal_1-1, ordeal_1-2, ordeal_2-1, ordeal_2-2, ordeal_3-1, ordeal_3-2, p_track02, poring_c01,
poring_c02, priest_1-1, priest_2-1, priest_3-1, pvp_c_room, pvp_n_1-1, pvp_n_1-2, pvp_n_1-3, pvp_n_1-4, pvp_n_1-5, pvp_n_2-1, pvp_n_2-2,
pvp_n_2-3, pvp_n_2-4, pvp_n_2-5, pvp_n_3-1, pvp_n_3-2, pvp_n_3-3, pvp_n_3-4, pvp_n_3-5, pvp_n_4-1, pvp_n_4-2, pvp_n_4-3, pvp_n_4-4,
pvp_n_4-5, pvp_n_5-1, pvp_n_5-2, pvp_n_5-3, pvp_n_5-4, pvp_n_5-5, pvp_n_6-1, pvp_n_6-2, pvp_n_6-3, pvp_n_6-4, pvp_n_6-5, pvp_n_7-1,
pvp_n_7-2, pvp_n_7-3, pvp_n_7-4, pvp_n_7-5, pvp_n_8-1, pvp_n_8-2, pvp_n_8-3, pvp_n_8-4, pvp_n_8-5, pvp_n_room, pvp_y_1-1, pvp_y_1-3,
pvp_y_1-4, pvp_y_1-5, pvp_y_2-1, pvp_y_2-3, pvp_y_2-4, pvp_y_2-5, pvp_y_3-1, pvp_y_3-3, pvp_y_3-4, pvp_y_3-5, pvp_y_4-1, pvp_y_4-3,
pvp_y_4-4, pvp_y_4-5, pvp_y_5-1, pvp_y_5-3, pvp_y_5-4, pvp_y_5-5, pvp_y_6-1, pvp_y_6-3, pvp_y_6-4, pvp_y_6-5, pvp_y_7-1, pvp_y_7-3,
pvp_y_7-4, pvp_y_7-5, pvp_y_8-1, pvp_y_8-3, pvp_y_8-4, pvp_y_8-5, pvp_y_room, que_job03, que_moc_16, que_moon, que_qaru01, que_qaru02,
que_qaru03, que_qaru04, que_qaru05, que_qsch02, que_qsch03, que_qsch04, que_qsch05, que_san04, que_sign02, que_temsky, quiz_test, sch_lab,
schg_cas04, schg_cas05, schg_que01, sword_1-1, sword_2-1, sword_3-1, tra_fild01, tra_fild02, tra_fild03, turbo_e_16, turbo_e_4, turbo_e_8,
turbo_n_1, turbo_n_16, turbo_n_4, turbo_n_8, vr_cas, vr_clo1, vr_clo2, vr_gen, vr_po, vr_pop1, vr_pop2, vr_pop3,
wizard_1-1, wizard_2-1, wizard_3-1, z_agit
```
