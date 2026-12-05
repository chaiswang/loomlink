# MarketMate: เตรียม cPanel สำหรับ PWA และ Backend

**สถานะ: เตรียมโค้ดเท่านั้น ยังไม่ Deploy และยังไม่ยืนยันว่าโฮสติ้งรองรับครบ** การเลือกใหม่วันที่ 5 ธันวาคม 2026 คือ Username/Password และสิทธิ์รายคนสำหรับ `/marketmate-stage2` เท่านั้น ตามหัวข้อถัดไป; คำแนะนำ Firebase ด้านล่างคงไว้สำหรับโหมดเดิม ไม่ใช่ขั้นตอนที่ต้องทำเพิ่มในโหมดใหม่. ไม่เปลี่ยน provider ของ production, `marketmate.la`, DNS, SSL, document root หรือฐานข้อมูลจริงระหว่างเตรียมโค้ด. การ push GitHub ไม่ใช่การเปิดใช้ฟีเจอร์; ห้าม Update from Remote/Deploy/restart จนได้รับอนุญาตแยก.

## Username/Password Admin — Stage 2 เท่านั้น (โหมดใหม่ที่อนุมัติ)

บัญชีล็อกอินแอปกับบัญชี MySQL แยกกันทั้งหมด แม้ชื่อ Super Admin `ztcpszw1_mangostorelao` จะเหมือนชื่อ MySQL user. รหัสของแอปให้เจ้าของตั้งเองในหน้า setup ไม่ใช่ password ใน `DATABASE_URL` และไม่ใช่รหัส Google/Firebase. โหมดนี้ไม่ต้องสร้างบัญชี Firebase/Firestore หรือ provision Firebase UID ใหม่; บัญชีและข้อมูลเดิมไม่ถูกลบหรือ link อัตโนมัติ. Production/default Manus OAuth คงเดิม.

ตารางบัญชี local แยกจาก `users`; เก็บเฉพาะ scrypt hash พร้อม salt ไม่เก็บ plaintext. migration เพิ่มเฉพาะใน staging journal ของ `production-stage/drizzle/` และไม่เพิ่มลง root migration journal. Source schema อยู่ใน `drizzle/localAdminSchema.ts`; SQL ของ Stage 2 อยู่ `drizzle/staging/0003_local_admin.sql`. ห้ามใช้ root `db:push`/`db:migrate` สร้างหรือดูแลตาราง local เหล่านี้; การเปลี่ยน schema local ในอนาคตต้องเตรียม SQL additive และ overlay journal ใน staging package เช่นเดียวกัน โดยไม่ generate/drop ตารางจาก schema production. ไม่มี migration, seed, user, password, product หรือ order ถูกสร้างบนฐานจริงจากการ build/startup.

### ก่อนเปิดใช้บน cPanel (ยังไม่ดำเนินการในรอบเตรียมโค้ด)

เมื่อได้รับอนุญาตให้เปลี่ยน staging จริง ให้สำรองและยืนยัน Application Root `production-stage`, URL `/marketmate-stage2`, Node 22.12+ และฐาน `ztcpszw1_marketmate_stage` ที่แยกจาก production. แก้ HTTP 503/database unavailable ให้เชื่อมฐานได้ก่อน อย่าถือว่า health `database: ready` ยืนยันว่า schema auth/permissions ผ่านแล้ว. MySQL runtime user ต้องมีสิทธิ์อ่าน/เขียนข้อมูล; migration ต้องใช้สิทธิ์ DDL ที่เพียงพอผ่านผู้ปฏิบัติงานที่ได้รับอนุญาตแยก (สิทธิ์ SELECT/INSERT/UPDATE/DELETE อย่างเดียวสร้างตารางไม่ได้). อย่าเพิ่มสิทธิ์ Production.

ตั้ง environment เฉพาะแอป Stage 2: `MARKETMATE_AUTH_PROVIDER=username-password`, `MARKETMATE_BASE_PATH=/marketmate-stage2`, `MARKETMATE_PUBLIC_ORIGIN=https://marketmate.la`, `DATABASE_URL` เฉพาะ staging, และ secret ใหม่สองค่า `APP_ADMIN_SESSION_SECRET` กับ `APP_ADMIN_SETUP_TOKEN` ซึ่งสุ่มอิสระอย่างน้อย 32 ตัวอักษรและไม่ซ้ำกัน. กรอกค่าลับใน cPanel โดยตรง ห้ามใส่ Git/browser/URL/แชต. runtime local auth ยอมรับชื่อฐาน `ztcpszw1_marketmate_stage` ตรงตัวเท่านั้น (รวม `DRIZZLE_DATABASE_URL` หากมี) และปฏิเสธ flag เป้าหมาย production. คง `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_API_URL`, `MANUS_API_KEY` เดิมไว้สำหรับ storage/สลิป; ไม่ใช้ค่าพวกนี้หรือ MySQL password แทน local signing/setup secret. Firebase variables ไม่จำเป็นสำหรับ local mode และยังไม่ควรลบ key/config เดิมนอกขอบเขตที่อนุมัติ.

หลังสำรองและยืนยันเป้าหมายอย่างอิสระ จึงรันจาก environment ของแอป staging ด้วยคำสั่ง `npm run check:env` และ (เฉพาะเมื่อได้รับอนุญาต migration) `npm run db:migrate:staging -- --confirm-staging=ztcpszw1_marketmate_stage`. Guard ตรวจชื่อฐานตรงกันและ `SELECT DATABASE()` ก่อนรัน แต่ไม่สามารถพิสูจน์ว่า staging แยกจาก production ได้เอง. Migration สร้างตารางและ singleton setup lock เท่านั้น ไม่สร้างบัญชีเริ่มต้น. ห้ามแก้ consumed flag เพื่อลัดขั้นตอน/เปิด setup กลับมา และห้ามแก้ journal เพื่อข้าม SQL ที่ล้มเหลว.

เมื่อได้รับอนุญาต deploy/restart และ schema พร้อมแล้ว เปิดหน้า `/marketmate-stage2/admin`: ระบบจะแสดง setup เฉพาะก่อนสร้าง Super Admin ครั้งแรก. เจ้าของกรอก setup token จาก cPanel พร้อมตั้งรหัสผ่านใหม่ 12–128 ตัวอักษรและยืนยันรหัสเอง โดย username ถูกล็อกเป็น `ztcpszw1_mangostorelao`. Setup token คือกุญแจเปิดขั้นตอนแรก ไม่ใช่รหัสล็อกอินประจำ. การสร้างครั้งแรกใช้ transaction lock ป้องกันการ claim ซ้ำ; setup ปิดถาวรหลังสำเร็จ แม้ deactivate บัญชีภายหลัง. เก็บ secret ทั้งสองไว้ใน private environment ตามข้อกำหนด checker; consumed flag ป้องกันการเปิด setup ซ้ำแม้ token ยังอยู่.

### สิทธิ์และการดูแลบัญชี

Super Admin ได้ทุกสิทธิ์. บัญชีอื่นเลือกได้เฉพาะ Orders ดู/จัดการ, Products ดู/เพิ่ม/แก้ไข/ลบ, Users ดู/สร้าง/แก้ไข/ลบ โดยสิทธิ์เขียนต้องมีสิทธิ์ดูหมวดนั้นด้วย. Backend ตรวจทุก API และตรวจซ้ำก่อน mutation ภายใต้ transaction ไม่พึ่งซ่อนปุ่ม. เฉพาะ Super Admin มอบ/เปลี่ยนสิทธิ์ระดับสูงและดูแลบัญชี Super Admin; ผู้สร้างบัญชีทั่วไปมอบได้ไม่เกินสิทธิ์งานของตัวเองและมอบ Users permissions ต่อไม่ได้. บัญชีใหม่/รีเซ็ตรหัสผ่านต้องเปลี่ยนรหัสก่อนเข้าทำงาน; รหัสผ่านชั่วคราวต้องส่งผ่านช่องทางส่วนตัว ไม่ใส่แชตหรือเอกสารนี้.

การลบคือ deactivate เก็บ users/order actor history ไว้และเพิกถอน session. ห้ามลบบัญชีตัวเองหรือถอด/ลบ Super Admin คนสุดท้าย. การเปลี่ยนรหัส/สิทธิ์/ปิดบัญชีทำให้ session เดิมใช้ต่อไม่ได้; session ใช้ cookie ชื่อ/Path เฉพาะ Stage 2 แบบ HttpOnly/Secure และมีอายุจำกัด. ป้องกัน CSRF ด้วย origin/header และ nonce ใน local auth/users APIs; มี rate limit และ account lockout. Browser ที่บล็อก third-party cookies อาจต้องเปิด staging ในแท็บปกติ ไม่ใช้ auth bypass.

ก่อนถือว่าพร้อมจริง ต้องทดสอบบน Stage 2 ที่ได้รับอนุญาต: setup ครั้งเดียว, login/logout, เปลี่ยนรหัสครั้งแรก, หมดอายุ/เพิกถอน session, API อ่านอย่างเดียวเทียบกับแก้ไข, การป้องกันยกระดับสิทธิ์/ลบตัวเอง/last Super Admin และสลิป/storage โดยไม่สร้างสินค้า/ออร์เดอร์จริงโดยไม่ได้รับอนุญาต. การทดสอบ unit ด้วย mock และการ build ใน sandbox ไม่ใช่หลักฐานว่า cPanel/database/Login จริงพร้อมแล้ว.

## ทำไม HTML demo ใช้หลังบ้านและไอคอนใหม่ไม่ได้

root `index.html` เป็นตัวอย่าง HTML ไม่ใช่ React/Express แอปตัวเต็ม ไฟล์ PWA อยู่ใน `client/public` และต้องผ่าน frontend build เพื่อให้เป็น URL เช่น `/manifest.json` และ `/brand/marketmate-app-icon-180.png` โดย HTML ใช้ `manifest.json` ชื่อ `MarketMate` และ `display: standalone`; คง `/manifest.webmanifest` เป็น alias เนื้อหาเดียวกันสำหรับความเข้ากันได้ Backend ต้องรัน Express เพื่อใช้ `/admin`, Login, MySQL, สินค้า ออร์เดอร์และสลิป ไม่ใช่แค่คัดลอก source ทั้ง repository ลง public_html

`.cpanel.yml` อยู่ที่ root ของ Git repository ไม่ใช่ Application Root และมี deployment task จริงสำหรับ **staging `/marketmate-stage2` เท่านั้น**. Application Root คือ `/home/ztcpszw1/repositories/loomlink/production-stage` ซึ่งอยู่ใน Git checkout เดียวกัน จึงใช้ไฟล์ build ที่ commit มาโดยตรง ไม่ต้อง copy source ทับตัวเองหรือใช้ wildcard. Task ตรวจ physical path, ไฟล์ startup/build/PWA, staging base-path marker และการมี `node_modules` ก่อนสร้าง/อัปเดต `tmp/restart.txt` เฉพาะ staging. Passenger จะตรวจ timestamp และ restart เมื่อมี request ถัดไป ไม่ใช่การยืนยันว่าแอปหรือฐานข้อมูลพร้อมใช้งาน [1] [2]

Task ไม่ build, ไม่ติดตั้ง dependencies, ไม่รัน migration/seed/provision บัญชี, ไม่อ่านหรือแก้ `.env`, ไม่เปลี่ยน DNS/document root และไม่เขียนไปยัง `production/`. หาก dependencies หรือ lockfile เปลี่ยน ให้ใช้ Node.js environment ของแอป stage2 ที่ cPanel แสดงเพื่อติดตั้ง `npm ci --omit=dev` ก่อน Deploy; ตรวจ Node ให้ตรงกับแอปและตรวจ env ผ่าน cPanel แยกต่างหาก เพราะ Git deployment shell อาจไม่ได้รับ environment ของแอป. การมี `node_modules` อย่างเดียวไม่ได้ยืนยันว่า dependencies ครบหรือตรง lockfile และ task นี้ไม่แก้ HTTP 503/database unavailable.

หลัง push ให้ตรวจ revision และสำรอง staging แล้วจึงใช้ Git Version Control → Manage → Pull or Deploy → Update from Remote. เนื่องจาก Application Root อยู่ใน working tree โดยตรง ขั้นตอน Update from Remote เปลี่ยนไฟล์ staging บนดิสก์แล้ว แม้ยังไม่กด Deploy; วิธีนี้ไม่ใช่ atomic release. เมื่อผ่านการตรวจที่จำเป็นและอนุญาตให้ restart staging แล้วจึงกด Deploy HEAD Commit. Task จะร้องขอ restart staging ทุกครั้งที่ deploy สำเร็จ ไม่ใช่สิทธิ์ restart ครั้งเดียว และไม่มีการ Deploy อัตโนมัติจากการแก้ไฟล์ใน sandbox นี้. หากปุ่มยัง disabled ต้องตรวจสถานะ cPanel/branch/working tree/permissions ต่อ ไม่ใช่ยืนยันว่าเปลี่ยน task แล้วปุ่มจะใช้ได้เสมอ.

## สิ่งที่ต้องทราบจาก cPanel ก่อน

ขอภาพหน้า cPanel ที่เห็นเมนู **Setup Node.js App** หรือ **Application Manager** พร้อมรายการเวอร์ชัน Node และภาพ Git Version Control ส่วน Pull or Deploy โดยปิดบังรหัสผ่าน/token ไว้ ไม่ต้องส่งรหัสผ่านผ่านแชต ถ้าไม่มีเมนู ให้ผู้ให้บริการยืนยันว่ารองรับ Node.js/Passenger หรือ Web Apps แบบใด การมี cPanel ไม่ได้ยืนยันว่ามี runtime นี้ ผู้ให้บริการเปิด/ปิด Application Manager และติดตั้ง Passenger, mod_env และ Node ให้ได้ [2] [3]

แพ็กเกจนี้กำหนดขั้นต่ำ **Node.js 22.12.0** และแนะนำ Node 22 รุ่น patch ที่ผู้ให้บริการดูแล พร้อม **pnpm 10.18.0** ต้องมีวิธีติดตั้ง production dependencies และรองรับ native `sharp` บนระบบจริง หากมีเฉพาะ Node รุ่นเก่าหรือ PHP/HTML โฮสติ้งนี้ยังรันชุดนี้ไม่ได้โดยตรง

ต้องทราบ application root, document root, วิธีเลือก startup และวิธีตั้ง environment variables จริงด้วย UI ของ CloudLinux Setup Node.js App และ Application Manager อาจต่างกัน จึงยังไม่เขียน Passenger directives ลง `.htaccess` หรือแก้ vhost โดยเดา หากเป็น cPanel รุ่นใหม่ที่มี Web Apps ให้ตรวจวิธีเลือก startup/root ตาม UI และผู้ให้บริการอีกครั้ง

## โครงสร้างแพ็กเกจและตำแหน่งที่ควรใช้

รันจาก source workspace ด้วย `pnpm build:cpanel` จะได้โฟลเดอร์ `production/` ที่มี `app.js` และ `package.json` อยู่ที่รากของ Application Root พร้อมไฟล์ build สำหรับ cPanel คำสั่งนี้ build frontend/backend, ตัด Vite/build plugins ออกจาก runtime และรวมเฉพาะ allowlist ไม่มี `.git`, `.env`, source tree, `node_modules` หรือ root HTML demo โฟลเดอร์นี้ถูกเตรียมให้ commit/push ขึ้น GitHub แล้ว cPanel จึงดึง source และ production build พร้อมกันได้ สำหรับ staging ใต้ URL prefix ให้ใช้ `pnpm build:cpanel:stage`; คำสั่งนี้สร้าง `production-stage/` แยกต่างหากและไม่ลบหรือ build ทับ `production/`

```text
production/                         # เลือกโฟลเดอร์นี้เป็น Application Root
  app.js                  # CommonJS Passenger bootstrap → import ESM backend
  check-env.cjs           # ตรวจชื่อ/รูปแบบ env; ไม่ติดต่อ network/DB
  environment.example     # ช่องว่าง ไม่มี credential จริง
  package.json            # อยู่ระดับเดียวกับ app.js
  package-lock.json       # npm lock สำหรับ Application Manager
  public/                 # public root ว่างสำหรับ Passenger integration ที่รองรับ
  dist/
    package.json          # type: module
    index.js              # Express/tRPC backend
    public/               # React + PWA manifest/icons/service worker
      manifest.json       # MarketMate, standalone, icons 192/512/maskable
      manifest.webmanifest # compatibility alias, เนื้อหาเดียวกัน
  CPANEL-SETUP.md
  PREPARATION-ONLY.txt
```

ใน cPanel Application Manager ให้เลือก Application Root เป็น path ไปยัง `production/` ภายใน clone ของ repository เช่น `repositories/loomlink/production` (ชื่อ path จริงขึ้นกับที่คุณสร้าง repo) ซึ่งต้องอยู่นอก `public_html`/document root สาธารณะ จากนั้นเลือก domain `marketmate.la`, Base Application URL `/`, Environment `Production`, Node.js **22.12 หรือสูงกว่า** และ Startup File `app.js` ช่อง Application Root เป็น directory ที่มี `app.js` กับ `package.json` อยู่ระดับเดียวกัน ห้ามเลือก repository root แทน `production/` และห้ามวาง `production/` ไว้ใต้ document root

สำหรับแพ็กเกจ staging ให้เลือก Application Root `repositories/loomlink/production-stage` (หรือตำแหน่ง absolute ที่ชี้ไปยังโฟลเดอร์เดียวกัน), Application URL `/marketmate-stage2`, Environment `Production`, Node.js 22.12+ และ Startup File `app.js` ตัว bootstrap staging กำหนด base path `/marketmate-stage2` ให้เอง; frontend routes, API, Firebase session routes, storage paths, cookies และ PWA scope ถูกจำกัดอยู่ใต้ prefix นี้ รองรับ Passenger ที่ส่ง path แบบมี prefix หรือ strip prefix แล้ว โดยไม่เปลี่ยน base path ของ production. เมื่อเปิด Firebase password mode จะไม่มี Manus OAuth callback/fallback ใน staging

ใช้ domain `marketmate.la`, Base URL `/`, Environment Production, Node 22.12+ และ startup `app.js` **เมื่อตั้งค่าจริง** เท่านั้น Node 22 เป็นเวอร์ชันที่แนะนำในกลุ่ม “Node 20 ขึ้นไป” เพราะ package build กำหนดขั้นต่ำ 22.12 CommonJS wrapper มีไว้โหลด backend ESM โดยไม่ให้ Passenger `require` backend ESM โดยตรง แต่ยังต้องทดสอบกับ Passenger รุ่นจริงของโฮสต์ [2] [3]

แพ็กเกจไม่บรรจุ `node_modules` และมีเฉพาะ runtime dependencies ที่ backend ใช้จริง พร้อม `package-lock.json` สำหรับ npm ตามรูปแบบ Application Manager ใช้ปุ่ม **Enable Dependencies** หลัง register แอป หรือให้ผู้ให้บริการติดตั้ง dependencies จาก Application Root ตาม lockfile (เช่น `npm ci --omit=dev`) ต้องติดตั้งบน OS จริงเพื่อให้ `sharp` เลือก native binary ที่ตรงกับเซิร์ฟเวอร์ ไม่ต้อง build frontend ซ้ำบน cPanel หากใช้โฟลเดอร์ `production/` ที่ build แล้ว

Passenger ควบคุม socket เอง ตัวเลข `PORT` ของแอปไม่ใช่พอร์ตที่ต้องเปิดให้ลูกค้าเข้าและไม่ควรแก้ firewall เพื่อเหตุนี้ ปกติปล่อย `PORT` ว่าง แอปใช้ค่าเริ่มต้น 3000 ภายใน และ `http.Server.listen()` เพียงตัวเดียวเข้ากับ reverse port binding ของ Passenger [4]

## Environment, Login และไฟล์เดิม

ตั้ง `NODE_ENV=production` และ `DATABASE_URL` สำหรับ MySQL ที่เลือก URL ต้อง encode อักขระพิเศษใน username/password ให้ถูกต้อง ต้องตรวจ network/TLS/สิทธิ์จาก cPanel ไปฐานข้อมูลก่อน ไม่สมมติว่า Managed MySQL ของ Manus เปิดให้ external host เชื่อมได้ ไม่ควรนำ DSN ที่มีค่าจริงใส่ GitHub หรือเอกสาร หากจะใช้ MySQL ใหม่ใน cPanel ต้องวางแผน backup/export/import ทั้ง schema และข้อมูล รวม users/roles, products, productImages, orders, orderItems, orderEvents และ migration journal ไม่ใช่สร้างตารางว่างแล้วถือว่าย้ายสำเร็จ

Production และ Preview ยังคงใช้ Manus OAuth ตามค่า provider เดิม ต้องมี `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_OAUTH_PORTAL_URL` และ `MANUS_OAUTH_API_URL` พร้อม callback allowlist ที่ถูกต้อง ผู้ใช้เลือกเปลี่ยนเฉพาะ staging เป็น Firebase Email/Password; โหมด Firebase จะปิด Manus OAuth routes และไม่ fallback ไป Manus หาก config ผิดพลาด ค่าของ Manus ไม่ได้ถูก provision อัตโนมัติให้ cPanel และการมี env ครบไม่ได้ยืนยันว่า login สำเร็จ

### Firebase Email/Password สำหรับ staging เท่านั้น

ห้ามใส่ `MARKETMATE_AUTH_PROVIDER=firebase-password` ใน `production/` หรือ environment ของเว็บหลัก. ตั้งค่าเฉพาะแอป `production-stage/` และใช้ `MARKETMATE_BASE_PATH=/marketmate-stage2`; bootstrap ของ staging บังคับ path นี้อีกชั้น. ใน Firebase Console ให้เลือก project สำหรับ staging แล้วเปิด Authentication → Sign-in method → Email/Password. เพิ่ม `marketmate.la` ใน Authorized Domains หาก flow/อีเมลยืนยันใช้ redirect กลับโดเมนนี้; Firebase ระบุรายการนี้เป็น allowlist ของ host ที่ Firebase อนุญาตให้ redirect หลัง sign-in จึงไม่ใช่ Manus OAuth callback allowlist [5].

เพิ่ม Firebase Web app ใน project แล้วนำเฉพาะ public web fields `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID` และ `FIREBASE_WEB_APP_ID` ไปใส่ใน cPanel staging environment. Browser อ่านได้เฉพาะค่าเหล่านี้; ห้ามใส่ service-account private key ในหน้าเว็บ, `VITE_*`, repository หรือแชต. สร้าง/เลือก service account สำหรับ Firebase Admin SDK แล้วตั้ง `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL` และ `FIREBASE_PRIVATE_KEY` ใน cPanel staging เท่านั้น. เก็บ private key เป็น secret ใน cPanel; ถ้า UI ต้องรับ escaped newlines ให้ใช้ `\\n` ตามที่ตัวตรวจรองรับ. อย่าดาวน์โหลดหรือส่ง private key ผ่านแชต. Firebase แยก Web SDK สำหรับ password sign-in/manage users ออกจาก Admin SDK credentials ฝั่ง server [6] [7] [8].

ตั้งค่าผ่าน environment ของ staging ใน cPanel เท่านั้น: `MARKETMATE_AUTH_PROVIDER=firebase-password`, `MARKETMATE_BASE_PATH=/marketmate-stage2`, `MARKETMATE_PUBLIC_ORIGIN=https://marketmate.la`, Firebase web/admin fields ข้างต้น, `DATABASE_URL` ที่ชี้เฉพาะ MySQL staging และ Manus Storage keys ที่จำเป็นสำหรับไฟล์เดิม. Manus OAuth URL variables ไม่ต้องใช้ใน Firebase mode. ห้ามเปลี่ยน `MANUS_PROJECT_ID` หรือ `MANUS_JWT_SECRET` เพราะสลิปเดิม derive encryption key จากคู่นี้. รัน `npm run check:env`; การผ่านตรวจเพียงว่ามีค่าตามชื่อและรูปแบบพื้นฐาน ไม่ได้ยืนยัน provider, account, database, credentials หรือ storage ใช้งานได้จริง.

ไม่มี signup form ใน MarketMate. เจ้าของต้องสร้าง Email/Password account ใน Firebase Console ด้วยอีเมลของตนและตั้งรหัสผ่านเอง จากนั้น sign in ที่ staging เพื่อส่งอีเมลยืนยันและทำ verification ให้เสร็จ. Firebase Web SDK รองรับ password sign-in, email verification และ password reset [6] [7]. ก่อนสร้างบัญชีให้ตรวจว่าไม่มี identity อื่นใช้ email นี้ใน MySQL; provisioning จะปฏิเสธ email-only linking.

หลังตั้ง config/restart staging และยืนยันอีเมลแล้ว ให้เปิด terminal ของ Application Root `production-stage/` และรันคำสั่งนี้ โดยแทน `<EXACT_STAGING_DB_NAME>` ด้วยชื่อฐานข้อมูลที่ตรวจใน cPanel และ `<OWNER_EMAIL>` ด้วยอีเมลบัญชีจริง:

```sh
npm run auth:provision-firebase -- --confirm-staging=<EXACT_STAGING_DB_NAME> --email=<OWNER_EMAIL> --role=admin
```

คำสั่งนี้ตรวจว่าฐานข้อมูลมีชื่อ staging และตรงกับ `DATABASE_URL` ทุกตัวอักษร, Firebase account มีอยู่และยืนยันอีเมลแล้ว, `SELECT DATABASE()` ตรงกัน และไม่มี identity อื่นใช้อีเมลเดียวกัน ก่อนเพิ่ม/ปรับ role ของ Firebase UID ที่ระบุ. มันไม่รับหรือเก็บ password และไม่ link บัญชีด้วยอีเมลอย่างเดียว. คำสั่ง provisioning เขียน MySQL จริง จึงต้องตรวจชื่อ DB staging อย่างอิสระก่อนเรียกเสมอ. จากนั้นทดสอบ login/logout, session cookie, Admin/Staff API permissions และการปฏิเสธ account ที่ไม่ได้ provision บน staging จริง.

ไฟล์สินค้าและสลิปยังใช้ Manus Storage ต้องมี `MANUS_API_URL`, `MANUS_API_KEY` ที่ใช้ได้จากโฮสต์จริงและสิทธิ์ project เดิม ส่วน `MANUS_API_BROWSER_KEY` เป็นทางเลือกสำหรับฟังก์ชัน browser ที่ใช้จริงเท่านั้น ห้ามเอา server API key มาใส่แทน browser key หรือใช้ตัวแปร `VITE_*` เก็บ secrets หาก platform ไม่รองรับการใช้บริการเหล่านี้จาก third-party hosting ต้องแก้ provider/storage strategy แยกหลังตกลงกับผู้ใช้ ไม่ให้ถือว่าการคัดลอก env ทำให้พร้อมแล้ว

เมื่อใช้ cPanel bootstrap จะเปิด public-image resolver ของแอปแทน Manus gateway รองรับ public image keys และ legacy `products/`/`async-images/` ตามรูปแบบที่กำหนดเท่านั้น บล็อก `private/`, traversal และ keys อื่นทุกกรณี หากฐานข้อมูลมี asset namespace อื่นต้องตรวจ mapping แยกก่อน ไม่เปิด proxy แบบอ่านได้ทุก key สลิปให้ผ่าน endpoint เดิมที่ตรวจ Admin/Staff และผูกกับออร์เดอร์เท่านั้น

**ห้ามสุ่มเปลี่ยน `MANUS_PROJECT_ID` หรือ `MANUS_JWT_SECRET` ระหว่างย้าย** สลิปเดิมเข้ารหัสด้วย key ที่ derive จากสองค่านี้ การเปลี่ยนอาจทำให้เปิดสลิปเดิมไม่ได้ ต้องมีแผน migrate/re-encrypt และเก็บ credentials เดิมอย่างปลอดภัย รวมทั้งรักษา user openId/roles และ order IDs ที่ใช้ผูกสลิปไว้ ไม่ควรตั้ง `OWNER_OPEN_ID` ใหม่เพื่อข้ามการจัดการสิทธิ์เดิม

ตัวตรวจ `npm run check:env` (หรือ `node check-env.cjs`) ตรวจเพียงว่าค่าจำเป็นมีและรูปแบบพื้นฐานถูกต้อง ไม่แสดงค่า ไม่เชื่อม network ไม่ตรวจสิทธิ์ ไม่ยืนยัน schema/data และไม่เขียน DB. Firebase-only mode ต้องมี base path `/marketmate-stage2`; production/default Manus mode มีชุด env แยก. หากจะใช้ไฟล์ `.env` แทน UI ของ host ให้สร้างเฉพาะใน private app root หลังได้รับอนุญาต ตั้งสิทธิ์จำกัด เช่น 0600 และห้ามอัปโหลดลง public_html

WhatsApp ยังรอเบอร์ธุรกิจจริง `VITE_WHATSAPP_NUMBER` เป็นค่าระดับ **build** ที่เห็นได้สาธารณะ ต้องใส่ก่อน `pnpm build:cpanel` การเพิ่มเป็น runtime env หลัง build จะไม่เปิดปุ่มที่ถูกปิดไว้ขึ้นมาเอง ไม่มีการเดาเบอร์ในแพ็กเกจนี้

## ขั้นตอนที่จะทำได้หลังอนุญาตเท่านั้น

ยืนยัน Node/Passenger/paths และปิด auto-deploy ที่ไม่ต้องการก่อน สำรองไฟล์เว็บเดิมรวม `.htaccess` และข้อมูลที่เกี่ยวข้องให้กู้คืนได้ จากนั้นจึงตั้ง env ที่อนุญาตและทดสอบเฉพาะ staging. หาก staging เลือก Firebase Email/Password ให้ตั้ง provider/domain และ Firebase credentials ตามหัวข้อข้างต้น; ไม่ต้องยืนยัน Manus OAuth callback สำหรับ mode นี้. ไม่ใช้บัญชี/ฐานข้อมูลจริงทำรายการทดสอบโดยไม่บอกผู้ใช้

ก่อนเปลี่ยน domain mapping ให้ตรวจข้อมูลเดิมและแผนฐานข้อมูลเรียบร้อย แพ็กเกจ production ไม่มีคำสั่ง migration/seed/admin grant และ startup ไม่รันคำสั่งเหล่านี้อัตโนมัติ การสร้างหรือย้าย schema/data ต้องเป็นงานแยกที่ระบุฐานข้อมูลปลายทางและได้รับอนุญาต ห้ามทดสอบสร้างออร์เดอร์/สลิปในฐานข้อมูลร่วมโดยไม่ได้รับอนุญาต แพ็กเกจ `production-stage/` เท่านั้นที่รวม `migrate-staging.cjs` สำหรับ migration แบบ manual โดยต้องมี token `stage`/`staging`/`test` แยกด้วย `_` หรือ `-`, ปฏิเสธ production-like token (รวม token ที่ขึ้นต้นด้วย `prod` ยกเว้น `product`/`products`), รับชื่อ DB ยืนยันที่ตรงกับ `DATABASE_URL` ทุกตัวอักษร และตรวจ `SELECT DATABASE()` ให้ตรงกันก่อนเรียก Drizzle migrator อย่างไรก็ตาม guard นี้เป็นการป้องกันแบบ fail-closed ไม่ใช่หลักฐานยืนยันการแยกข้อมูล: ผู้ปฏิบัติงานต้องตรวจใน cPanel ก่อนว่าฐานข้อมูลเป้าหมายเป็น staging แยกจาก production จริง

หลังได้รับอนุญาตให้เปิดจริงแล้วค่อย register/activate แอปและเปลี่ยนการเสิร์ฟโดเมน ตรวจว่า `/`, `/admin`, `/manifest.json`, `/manifest.webmanifest`, `/service-worker.js` และไอคอนตอบชนิดไฟล์ถูกต้อง, `/api/health` เป็น JSON พร้อม `database: ready`, API ที่ไม่มีสิทธิ์ยังปฏิเสธ, private storage ไม่เปิดสาธารณะ และ Login/รูปสินค้า/สลิปทำงานด้วยบัญชีจริงตามขอบเขตที่อนุญาต. สำหรับ staging ให้ตรวจ Firebase real login/logout และ MySQL role guard แยกจาก production. หาก health ตอบ 200 แต่ database เป็น `not_configured` ยังไม่ถือว่า Backend พร้อมสำหรับงานจริง

ต้องตรวจว่าไฟล์จากการคัดลอก source tree รอบเก่าไม่ถูก Apache เสิร์ฟต่อ โดยเฉพาะ `.git`, `.env`, source/server/config และไฟล์ demo ที่บังแอป ห้ามลบไฟล์บนเว็บจริงแบบเหมารวม ให้ backup และย้ายเฉพาะรายการที่ตรวจแล้วตามแผนที่อนุมัติ หากแอปมีปัญหาให้คืน domain mapping/ไฟล์เดิมจาก backup ไม่ใช้การ rollback code แทนการกู้ฐานข้อมูลที่ถูกแก้ไขไปแล้ว

การ restart ด้วย `tmp/restart.txt` หรือปุ่มใน cPanel เป็นการเปลี่ยนแอปที่รันอยู่. `.cpanel.yml` ปัจจุบันร้องขอ restart เฉพาะ stage2 เมื่อรัน deployment task แต่การเตรียม/ตรวจ/ส่งโค้ดชุดนี้ยังไม่ได้กด Deploy หรือ restart cPanel จริง [2]. Git cPanel แบบ direct-push มี post-receive deploy; แบบ pull ปกติต้อง Update from Remote และ Deploy HEAD Commit แต่ webhook/Actions ของบัญชีนี้ยังไม่ทราบแน่ชัด จึงต้องตรวจระบบอัตโนมัติแยกก่อนส่งโค้ดเข้า cPanel repository โดยตรง [1]

เมื่อ full app เผยแพร่ผ่าน HTTPS ที่ใช้งานได้แล้วจึงทดสอบ Add to Home Screen บน Android/iOS ไอคอนเก่าอาจต้องลบแล้วเพิ่มใหม่ การเตรียมแพ็กเกจยังไม่แก้ไอคอนที่ผู้ใช้เห็นบนโดเมนปัจจุบันในทันที

## ขั้นตอน staging แบบแยกจาก production

1. จาก repository root ให้สร้าง staging package ด้วย `pnpm build:cpanel:stage`; ตรวจว่า output คือ `production-stage/`, `STAGING-BASE-PATH.txt` ระบุ `/marketmate-stage2/`, และ `production/` ไม่เปลี่ยน. ห้ามคัดลอกไฟล์จาก `production-stage/` ไปทับ `production/`.
2. หลังโค้ดล่าสุดอยู่ใน GitHub ให้ตรวจ/สำรอง staging revision และ config ก่อนใช้ Git Version Control → Update from Remote เพื่อดึง source/build; ขั้นตอนนี้เปลี่ยนไฟล์ใน app root แล้ว. ตรวจ Application Root `/home/ztcpszw1/repositories/loomlink/production-stage`, Application URL `/marketmate-stage2`, Startup File `app.js` และติดตั้ง/อัปเดต dependencies เฉพาะ staging app ด้วย Node.js environment ของ cPanel. `.cpanel.yml` เป็น task ตรวจ artifact และร้องขอ restart staging ไม่ใช่ no-op; ยังไม่กด Deploy HEAD Commit จนกว่าจะตรวจ config/DB และพร้อมรับผลของ restart.
3. ตรวจใน cPanel อย่างอิสระว่า `DATABASE_URL` ชี้ฐาน staging ที่แยกจาก production จริง. คง `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_API_URL` และ `MANUS_API_KEY` ที่จำเป็นสำหรับ storage/การถอดรหัสสลิปเดิมไว้เหมือนเดิม; ตั้งค่าใน cPanel โดยตรงเท่านั้น ห้ามส่งค่าในแชตหรือ commit ลง repository.
4. สร้าง/เลือก Firebase project สำหรับ staging, เปิด Email/Password provider, เพิ่ม `marketmate.la` ใน Authorized Domains หากมี redirect กลับ domain, เพิ่ม Firebase Web app, และตั้ง Firebase public Web config กับ service-account credential ใน cPanel staging ตามหัวข้อก่อนหน้า. ตั้ง `MARKETMATE_AUTH_PROVIDER=firebase-password`, `MARKETMATE_BASE_PATH=/marketmate-stage2` และ `MARKETMATE_PUBLIC_ORIGIN=https://marketmate.la`. ไม่ต้องตั้งหรือยืนยัน Manus OAuth callback สำหรับ Firebase mode. ไม่ใส่ private key ลง browser bundle.
5. รัน `npm run check:env` จาก Application Root ภายใต้ environment ของแอป staging. เมื่อ config/DB พร้อมและได้รับอนุญาตให้ restart จึงกด Deploy HEAD Commit เพื่อให้ task ขอ restart เฉพาะ `marketmate-stage2`; ไม่ต้องกด Restart ซ้ำเพื่อ deploy รอบเดียวกัน และห้าม restart หรือเปลี่ยน environment ของ production. เปิด `https://marketmate.la/marketmate-stage2/api/health` เพื่อกระตุ้น Passenger แล้วตรวจให้เป็น JSON `status: "ok"` และ `database: "ready"`; ตรวจ `/marketmate-stage2/`, `/marketmate-stage2/admin`, manifest สองชื่อ, service worker, offline page และ icon PNG ให้ตอบ status/MIME ถูกต้อง. Deploy task สำเร็จแต่ health ยัง 503 ไม่ถือว่าพร้อมใช้งานจริง.
6. Firebase auth ไม่ต้องเพิ่ม schema migration. ตรวจให้แน่ใจว่า staging database อยู่ในสถานะ migration ล่าสุดก่อนทดสอบ; หากมี migration ค้างใหม่ ให้ตรวจฐานข้อมูลซ้ำและรันเฉพาะ staging ด้วย `npm run db:migrate:staging -- --confirm-staging=<EXACT_STAGING_DB_NAME>`. Script ตรวจ stage marker/production-like name, ชื่อยืนยันตรงกับ `DATABASE_URL` ทุกตัวอักษร และ `SELECT DATABASE()` ตรงกัน แต่ไม่สามารถพิสูจน์ด้วยตัวเองว่า DB แยกจาก production. ไม่มี seed, product, order หรือ payment report ถูกสร้าง.
7. เจ้าของสร้างบัญชี Firebase Email/Password ด้วยอีเมลตนเอง ตั้งรหัสผ่านเอง และยืนยันอีเมล. จากนั้นรัน `npm run auth:provision-firebase -- --confirm-staging=<EXACT_STAGING_DB_NAME> --email=<OWNER_EMAIL> --role=admin` เฉพาะเมื่อยืนยันว่า DB แยกจาก production และไม่มี identity/email mapping ที่ conflict. ทดสอบ real login/logout, verified-email requirement, unprovisioned-user rejection, MySQL Admin/Staff role guards และ logout/session expiry จริง. หากคอนโซลหรือ DB ยังไม่พร้อม ให้หยุดโดยไม่เดา credentials หรือสร้าง account/role.
8. ทดสอบ storage round-trip แยกต่างหากด้วยไฟล์ทดสอบที่ไม่มีข้อมูลจริง เฉพาะเมื่อมี key/สิทธิ์และวิธีลบ/ทำความสะอาดที่ปลอดภัย; ห้ามใช้ customer photo, slip หรือข้อมูลจริง. หากการทดสอบทิ้งไฟล์ค้างหรือยังไม่มีวิธี cleanup ให้คงเป็น blocker และขออนุมัติขั้นตอนทดสอบ/ทำความสะอาดก่อน. ตรวจ PWA assets หลัง deploy โดยยังไม่เปลี่ยน icon ของ domain หลัก.
9. เก็บ revision, app URL และ config เดิมของ staging ไว้สำหรับ rollback; ทดสอบ rollback บน staging เท่านั้น. หาก staging ไม่ผ่าน ให้คืนเฉพาะ staging artifact/revision และ restart staging. ห้ามเปลี่ยน Application URL ของเว็บหลัก, DNS หรือ document root จนกว่า health, DB, PWA assets, real login/logout, storage round-trip และ staging rollback จะผ่านทุกข้อ.

## References

[1]: https://docs.cpanel.net/knowledge-base/web-services/guide-to-git-deployment/ "cPanel Guide to Git Deployment"
[2]: https://docs.cpanel.net/knowledge-base/web-services/how-to-install-a-node.js-application/ "cPanel How to Install a Node.js Application"
[3]: https://docs.cpanel.net/cpanel/software/application-manager/ "cPanel Application Manager"
[4]: https://www.phusionpassenger.com/library/indepth/nodejs/reverse_port_binding.html "Passenger Reverse port binding in Node.js"
[5]: https://support.google.com/firebase/answer/6400741?hl=en "Firebase Help web app redirect domains"
[6]: https://firebase.google.com/docs/auth/web/password-auth "Firebase Email and password authentication"
[7]: https://firebase.google.com/docs/auth/web/manage-users "Manage Firebase users"
[8]: https://firebase.google.com/docs/admin/setup "Firebase Admin SDK setup"
