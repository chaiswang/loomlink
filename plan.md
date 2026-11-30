
## Application Manager structure follow-up — 30 พฤศจิกายน 2026

ผู้ใช้ระบุให้ใช้ cPanel Application Manager และเลือก Node.js 20 ขึ้นไป พร้อมจัด production folder ให้ไฟล์ `app.js` และ `package.json` อยู่ตำแหน่งที่เลือกเป็น Application Root ได้ จึงปรับ builder ให้สร้าง directory `production/` ที่ repository root และคัดลอกโฟลเดอร์นี้ไปกับ GitHub repository เพื่อให้ cPanel Update from Remote เห็น production build ด้วย. เลือก `production/` เป็น Application Root; `app.js`, `package.json`, `package-lock.json` อยู่ระดับเดียวกัน, backend ES module และ PWA static assets อยู่ใน `dist/`. runtime manifest ใช้ npm lock และเฉพาะ runtime dependencies ที่ import โดย bundle. ใช้ Node 22.12+ ตาม minimum engine/build target ปัจจุบัน (เป็นไปตาม 20 ขึ้นไป); ไม่ลด target ที่ยังไม่ได้ทดสอบกับ Node20.

ยังคง `.cpanel.yml` no-op; การ pull ไม่เปิด/รีสตาร์ท Passenger, ไม่แก้ document root หรือ live domain. ผู้ใช้เป็นผู้เลือก/ตั้ง Application Manager เอง และ Deploy/production activation ต้องรอการอนุญาตที่ชัดเจน.
