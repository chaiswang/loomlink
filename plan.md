
## Application Manager structure follow-up — 30 พฤศจิกายน 2026

ผู้ใช้ระบุให้ใช้ cPanel Application Manager และเลือก Node.js 20 ขึ้นไป พร้อมจัด production folder ให้ไฟล์ `app.js` และ `package.json` อยู่ตำแหน่งที่เลือกเป็น Application Root ได้ จึงปรับ builder ให้สร้าง directory `production/` ที่ repository root และคัดลอกโฟลเดอร์นี้ไปกับ GitHub repository เพื่อให้ cPanel Update from Remote เห็น production build ด้วย. เลือก `production/` เป็น Application Root; `app.js`, `package.json`, `package-lock.json` อยู่ระดับเดียวกัน, backend ES module และ PWA static assets อยู่ใน `dist/`. runtime manifest ใช้ npm lock และเฉพาะ runtime dependencies ที่ import โดย bundle. ใช้ Node 22.12+ ตาม minimum engine/build target ปัจจุบัน (เป็นไปตาม 20 ขึ้นไป); ไม่ลด target ที่ยังไม่ได้ทดสอบกับ Node20.

ยังคง `.cpanel.yml` no-op; การ pull ไม่เปิด/รีสตาร์ท Passenger, ไม่แก้ document root หรือ live domain. ผู้ใช้เป็นผู้เลือก/ตั้ง Application Manager เอง และ Deploy/production activation ต้องรอการอนุญาตที่ชัดเจน.

## Manifest JSON และ production build ใน Git — 30 พฤศจิกายน 2026

เพิ่ม `client/public/manifest.json` โดยใช้ชื่อ `Marketmate`, display `standalone`, root start/scope และไอคอน PNG 192/512/maskable ที่ทำไว้ ใช้ `/manifest.json` เป็น manifest หลักใน HTML และคง `manifest.webmanifest` เป็น compatibility alias ที่เนื้อหาเหมือนกัน ไม่เปลี่ยน Apple touch icon หรือ launch splash 1.45 วินาที ไม่เพิ่ม manifest ลง service-worker cache เพื่อไม่ค้าง metadata รุ่นเก่า

ตรวจพบว่า ignore rule `dist/` ใช้กับ `production/dist` ด้วย จึงต้องยกเว้นเฉพาะ `production/dist/**` ให้ Git ติดตาม backend bundle และ frontend build ได้จริง ขณะที่ root `dist/` ยังคง ignored. ปรับ builder ให้อ่าน/ตรวจ manifest alias และ output สำคัญ พร้อมจัด Node bootstrap/package.json/lock และ dist ใน `production/`. ทดสอบ source, build, npm isolated startup, JSON/icons/MIME และรายการ staged ว่ามี backend/frontend/manifest ครบก่อน push main. ไม่ Deploy, ไม่แตะ cPanel/DB/DNS/SSL และไม่รวม secrets/node_modules

## ชื่อ PWA และ Deploy ตามคำขอล่าสุด — 30 พฤศจิกายน 2026 เวลา 21:43

คำขอล่าสุดแก้ชื่อเป็น `MarketMate` เฉพาะ `name`, `short_name` และชื่อ iOS Add to Home Screen; คงโลโก้ เส้นทางไฟล์ `/brand/`, display standalone และหน้าเว็บธุรกิจเดิม. อัปเดต manifest หลักและ alias ให้ตรงกัน แล้ว rebuild `production/` และส่ง GitHub. ผู้ใช้ขอ deploy ใหม่แล้ว จึงไม่ใช้เงื่อนไขรออนุญาตจากแผนเก่าเป็นข้อห้าม แต่ต้องทราบ URL/การเข้าถึง cPanel ที่ดูแล marketmate.la และตรวจ app root ที่ตั้งใช้งานจริงก่อน ไม่ใช้ Manus Publish เป็นการ deploy ไป cPanel และไม่เดา filesystem path. รักษา `.cpanel.yml` no-op จนกว่าจะมีข้อมูลปลายทาง; ไม่มีการแก้ DB/roles/DNS/SSL หรือเปลี่ยน auth/storage providers. การตรวจ HTTP ก่อนแก้พบ manifest และไอคอนบนโดเมนจริงตอบ 404 จึงต้องตรวจการเสิร์ฟ static assets หลัง deploy ไม่สรุปว่าแค่ cache.
