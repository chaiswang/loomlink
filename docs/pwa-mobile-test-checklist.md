# Checklist ทดสอบ PWA บนมือถือหลัง Deploy ขึ้น cPanel

ใช้รายการนี้หลัง cPanel ดึงและเปิดแอปจาก `production/` แล้ว โดยต้องทดสอบผ่าน HTTPS บน `https://marketmate.la/` ไม่ใช่หน้า Preview หรือ URL ของ repository

ใน cPanel ต้องให้ Application Manager รัน `production/` ด้วย `app.js` และ Restart หลังอัปเดตไฟล์; การดึง GitHub อย่างเดียวไม่ยืนยันว่าโดเมนเสิร์ฟ build นี้ และ `.cpanel.yml` ใน repository เป็น no-op ไม่ได้ทำหน้าที่ deploy ให้เอง

> **สถานะก่อนทดสอบ:** ตรวจเว็บจริงวันที่ 30 พฤศจิกายน 2026 เวลา 21:58 แล้วหน้าแรกยังเป็น HTML demo ส่วน `/manifest.json`, `/service-worker.js` และไอคอนใน `/brand/` ตอบ 404 ทั้งหมด หยุดที่ขั้นตรวจเซิร์ฟเวอร์ก่อน อย่าเพิ่งติดตั้งลงมือถือจนกว่ารายการ URL จะผ่าน

## 1. ตรวจเว็บและไฟล์จากเซิร์ฟเวอร์ก่อน

เปิด URL ต่อไปนี้ในเบราว์เซอร์มือถือหรือคอมพิวเตอร์ ตรวจว่าตอบ `200` และเป็นไฟล์ชนิดที่ถูกต้อง ไม่ใช่หน้า HTML demo หรือหน้า 404:

- [ ] `https://marketmate.la/` แสดงแอป MarketMate ตัวเต็ม ไม่ใช่หน้า HTML demo
- [ ] หน้า HTML มี `<link rel="manifest" href="/manifest.json">`; ไฟล์ manifest ต้องถูก link จากหน้าเว็บ ไม่ใช่แค่มีไฟล์อยู่บนเซิร์ฟเวอร์ [4]
- [ ] `https://marketmate.la/manifest.json` เปิดได้เป็น JSON โดย `name` และ `short_name` เป็น `MarketMate`, `display` เป็น `standalone`, `start_url` เป็น `/` และมีรายการ `icons`
- [ ] ไอคอนมาตรฐาน `https://marketmate.la/brand/marketmate-app-icon-192.png` ตอบ `200` เป็น PNG ขนาด 192×192
- [ ] ไอคอนขนาดใหญ่ `https://marketmate.la/brand/marketmate-app-icon-512.png` ตอบ `200` เป็น PNG ขนาด 512×512
- [ ] ไอคอนแบบ adaptive/maskable `https://marketmate.la/brand/marketmate-app-icon-maskable-512.png` ตอบ `200` เป็น PNG ขนาด 512×512
- [ ] ไอคอนสำหรับ iPhone `https://marketmate.la/brand/marketmate-app-icon-180.png` ตอบ `200` เป็น PNG และหน้า HTML มี `apple-touch-icon` ชี้มายังไฟล์นี้
- [ ] `https://marketmate.la/service-worker.js` ตอบ `200` เป็น JavaScript ไม่ใช่ HTML และหลังเปิดหน้าแอปแล้ว service worker มีสถานะ activated/controlled
- [ ] `https://marketmate.la/offline.html` เปิดได้
- [ ] `manifest.json`, `service-worker.js` และหน้า HTML ไม่ถูก cache ค้าง; ควรตรวจ `Cache-Control: no-cache` หลัง Deploy
- [ ] ถ้าจะรับรอง Backend ด้วย ให้ `https://marketmate.la/api/health` ตอบ JSON พร้อม `status: "ok"` และ `database: "ready"` ด้วย การติดตั้ง PWA ผ่านไม่ได้แปลว่า Backend/ฐานข้อมูลพร้อมใช้งานจริง

**หยุดทดสอบมือถือและกลับไปตรวจ cPanel** หากหน้าแรกยังเป็น demo, manifest/ไอคอนตอบ 404, หรือ URL ของ asset ส่ง `text/html` แทน JSON/PNG/JavaScript ให้ตรวจ Application Root ว่าชี้ไป `production/`, domain/base URL, startup `app.js`, dependencies และสถานะ Restart ของแอป อย่าลองแก้ด้วยการล้างข้อมูลโทรศัพท์ก่อนยืนยันว่าเซิร์ฟเวอร์ส่งไฟล์ถูกต้อง

## 2. ทดสอบบน iPhone ด้วย Safari

Apple แนะนำให้เพิ่มเว็บไซต์จาก Safari ผ่าน Share → Add to Home Screen และเปิดตัวเลือก **Open as Web App** ก่อนกด Add [1].

- [ ] ใช้ iPhone จริงและเปิด `https://marketmate.la/` ใน Safari ด้วยแท็บปกติ ไม่ใช่ Private Browsing
- [ ] หากเคยเพิ่มไอคอนเวอร์ชันเก่าไว้ ให้ลบ shortcut/app เดิมออกก่อน แล้วกลับมาโหลดหน้าเว็บใหม่หลังตรวจ server checks ผ่าน
- [ ] แตะปุ่ม Share → **Add to Home Screen**; ถ้าไม่เห็นรายการ ให้เลื่อนลงหรือเพิ่ม action นี้จาก **Edit Actions**
- [ ] เปิด **Open as Web App** แล้วแตะ **Add**
- [ ] ตรวจบน Home Screen ว่าเห็นโลโก้ MarketMate ไม่ใช่ไอคอนตัวอักษรทั่วไป และชื่อใต้ไอคอนเป็น `MarketMate`
- [ ] แตะไอคอนแล้วตรวจว่าเปิดเป็นหน้าต่างแอป ไม่มีแถบที่อยู่/แถบควบคุม Safari
- [ ] ตรวจหน้าเปิดแอปว่ามีโลโก้และชื่อ MarketMate บน launch splash ประมาณ 1–2 วินาที แล้วเข้าสู่หน้าแอป
- [ ] ปิดแอปแล้วเปิดจากไอคอนซ้ำอีกครั้ง ตรวจว่าชื่อและไอคอนยังถูกต้อง

ชื่อ iOS กำหนดไว้ทั้งใน manifest และ `apple-mobile-web-app-title` ใน HTML; ถ้าชื่อหรือไอคอนยังเก่าหลังติดตั้ง ให้ตรวจ URL icon/meta บนเซิร์ฟเวอร์ก่อน แล้วลบไอคอนเก่าและเพิ่มใหม่อีกครั้ง

`short_name` ใช้เป็นป้ายชื่อเมื่อพื้นที่ใต้ไอคอนมีจำกัด; `MarketMate` ยาว 10 ตัวอักษร จึงอยู่ในคำแนะนำไม่เกิน 12 ตัวอักษรของ web.dev [4].

## 3. ทดสอบบน Android ด้วย Chrome

คู่มือ Chrome ระบุขั้นตอนติดตั้งเว็บแอปบน Android จากเมนู More → **Install and create shortcut** → **Install** [2].

- [ ] เปิด Chrome บน Android แล้วเข้าที่ `https://marketmate.la/`
- [ ] เปิดเมนู ⋮ → **Install and create shortcut** → **Install**; ถ้าหน้าตาเมนูต่างตามเวอร์ชัน ให้เลือกคำสั่ง Install ที่ Chrome แสดง
- [ ] ตรวจหน้าต่างยืนยันก่อนติดตั้งว่าชื่อเป็น `MarketMate` และใช้ไอคอนโลโก้ ไม่ใช่ตัว M ทั่วไปหรือภาพหน้าเว็บ
- [ ] แตะ **Install** แล้วตรวจว่ามีไอคอน MarketMate ในหน้า Home/รายการแอป
- [ ] เปิดจากไอคอน ตรวจว่าเปิดแบบ standalone ไม่มีแถบที่อยู่ของ Chrome และ launch splash แสดงตามคาด
- [ ] ปิดและเปิดจากไอคอนอีกครั้งเพื่อยืนยันว่าเปิดแอปได้ต่อเนื่อง

หาก Chrome ไม่มีคำสั่ง Install หลัง server checks ผ่าน ให้ตรวจ manifest ที่เบราว์เซอร์อ่านจริงใน Chrome DevTools → **Application → Manifest** และ **Service Workers**. ตรวจ `name`/`short_name`, icons, `start_url`, `display` และ error ของ service worker; Chrome ระบุว่า manifest ต้องมีชื่อ, icons 192/512, `start_url` และ `display` ที่เหมาะสมจึงจะผ่านส่วนสำคัญของ installability [3].

## 4. ตรวจการใช้งานและกรณีออฟไลน์

- [ ] เปิดหน้าแรกและหน้าอื่นจากไอคอนติดตั้ง แล้วตรวจว่าเนื้อหาและ navigation ทำงาน
- [ ] หากต้องทดสอบ offline ให้เปิดแอปออนไลน์อย่างน้อยหนึ่งครั้งและรอ service worker activate ก่อน จากนั้นเปิด Airplane Mode แล้วลองเปิดแอปอีกครั้ง
- [ ] คาดหวังหน้า offline/fallback เมื่อไม่มีเครือข่าย; สินค้าแบบสด, Login, API, การสั่งซื้อและการอัปโหลดสลิปอาจใช้ไม่ได้โดยไม่มีอินเทอร์เน็ต
- [ ] อย่าส่งออร์เดอร์จริงหรืออัปโหลดสลิปในระหว่างทดสอบ offline/PWA เว้นแต่มี staging และอนุญาตให้สร้างรายการทดสอบโดยเฉพาะ
- [ ] เมื่อเปลี่ยน manifest, ชื่อ หรือไอคอนในอนาคต ให้ตรวจไฟล์จาก server ก่อน แล้วลบไอคอนเก่าและติดตั้งใหม่หากโทรศัพท์ยังเก็บ metadata เก่าไว้

## บันทึกผลทดสอบ

บันทึกวันที่และเวลา, รุ่น iOS/Android, เบราว์เซอร์และรุ่น, commit/build ที่ Deploy, ผล URL server checks, ผลติดตั้งบนแต่ละเครื่อง และภาพหน้าจอของไอคอน/หน้า standalone โดยบังข้อมูลส่วนบุคคลก่อนส่งต่อ

**ถือว่าผ่านเมื่อ:** URL manifest และ assets ตอบ 200 ด้วยชนิดไฟล์ถูกต้อง, โทรศัพท์แสดงโลโก้และชื่อ `MarketMate`, เปิดจากไอคอนในโหมด standalone ได้ และไม่มีหน้า demo/404. ทดสอบ iPhone กับ Android แยกกัน เพราะขั้นตอนเพิ่ม Home Screen และแหล่งที่ใช้ชื่อ/ไอคอนต่างกันตามแพลตฟอร์ม [1] [2] [3].

## แหล่งอ้างอิง

[1]: https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios "Turn a website into an app in Safari on iPhone"
[2]: https://support.google.com/chrome/answer/9658361?hl=en&co=GENIE.Platform%3DAndroid "Use web apps on Android"
[3]: https://developer.chrome.com/docs/lighthouse/pwa/installable-manifest "Chrome installable web app manifest criteria"
[4]: https://web.dev/learn/pwa/web-app-manifest "Web app manifest"
