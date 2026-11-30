# MarketMate: เตรียม cPanel สำหรับ PWA และ Backend

**สถานะ: ผู้ใช้อนุญาตให้ push ชุดเตรียมนี้ขึ้น GitHub แล้ว แต่ยังไม่ Deploy และยังไม่ยืนยันว่าโฮสติ้งรองรับครบ** ไม่สั่งเปลี่ยน `marketmate.la`, DNS, SSL, ฐานข้อมูล หรือสิทธิ์ผู้ใช้ การ push โค้ดไม่ใช่การเปิดแอปตัวเต็ม; หากมี webhook/CI ภายนอกต้องตรวจพฤติกรรมแยกด้วย

## ทำไม HTML demo ใช้หลังบ้านและไอคอนใหม่ไม่ได้

root `index.html` เป็นตัวอย่าง HTML ไม่ใช่ React/Express แอปตัวเต็ม ไฟล์ PWA อยู่ใน `client/public` และต้องผ่าน frontend build เพื่อให้เป็น URL เช่น `/manifest.json` และ `/brand/marketmate-app-icon-180.png` โดย HTML ใช้ `manifest.json` ชื่อ `MarketMate` และ `display: standalone`; คง `/manifest.webmanifest` เป็น alias เนื้อหาเดียวกันสำหรับความเข้ากันได้ Backend ต้องรัน Express เพื่อใช้ `/admin`, Login, MySQL, สินค้า ออร์เดอร์และสลิป ไม่ใช่แค่คัดลอก source ทั้ง repository ลง public_html

`.cpanel.yml` ในชุดเตรียมนี้เปลี่ยนเป็น **no-op** แสดงข้อความเท่านั้น ไม่ build ไม่คัดลอกไฟล์ ไม่ restart และไม่ Deploy หลัง push ให้ดึงด้วย Git Version Control → Manage → Pull or Deploy → Update from Remote การกด Deploy HEAD Commit ของ commit นี้จะแสดงข้อความเท่านั้น ไม่เปลี่ยนเว็บจริงและไม่ทำให้ไอคอนใหม่ขึ้นเอง การใช้ wildcard เพื่อคัดลอกทุกไฟล์ไม่ใช่วิธีที่ปลอดภัยและเอกสาร cPanel เตือนไว้โดยตรง [1]

## สิ่งที่ต้องทราบจาก cPanel ก่อน

ขอภาพหน้า cPanel ที่เห็นเมนู **Setup Node.js App** หรือ **Application Manager** พร้อมรายการเวอร์ชัน Node และภาพ Git Version Control ส่วน Pull or Deploy โดยปิดบังรหัสผ่าน/token ไว้ ไม่ต้องส่งรหัสผ่านผ่านแชต ถ้าไม่มีเมนู ให้ผู้ให้บริการยืนยันว่ารองรับ Node.js/Passenger หรือ Web Apps แบบใด การมี cPanel ไม่ได้ยืนยันว่ามี runtime นี้ ผู้ให้บริการเปิด/ปิด Application Manager และติดตั้ง Passenger, mod_env และ Node ให้ได้ [2] [3]

แพ็กเกจนี้กำหนดขั้นต่ำ **Node.js 22.12.0** และแนะนำ Node 22 รุ่น patch ที่ผู้ให้บริการดูแล พร้อม **pnpm 10.18.0** ต้องมีวิธีติดตั้ง production dependencies และรองรับ native `sharp` บนระบบจริง หากมีเฉพาะ Node รุ่นเก่าหรือ PHP/HTML โฮสติ้งนี้ยังรันชุดนี้ไม่ได้โดยตรง

ต้องทราบ application root, document root, วิธีเลือก startup และวิธีตั้ง environment variables จริงด้วย UI ของ CloudLinux Setup Node.js App และ Application Manager อาจต่างกัน จึงยังไม่เขียน Passenger directives ลง `.htaccess` หรือแก้ vhost โดยเดา หากเป็น cPanel รุ่นใหม่ที่มี Web Apps ให้ตรวจวิธีเลือก startup/root ตาม UI และผู้ให้บริการอีกครั้ง

## โครงสร้างแพ็กเกจและตำแหน่งที่ควรใช้

รันจาก source workspace ด้วย `pnpm build:cpanel` จะได้โฟลเดอร์ `production/` ที่มี `app.js` และ `package.json` อยู่ที่รากของ Application Root พร้อมไฟล์ build สำหรับ cPanel คำสั่งนี้ build frontend/backend, ตัด Vite/build plugins ออกจาก runtime และรวมเฉพาะ allowlist ไม่มี `.git`, `.env`, source tree, `node_modules` หรือ root HTML demo โฟลเดอร์นี้ถูกเตรียมให้ commit/push ขึ้น GitHub แล้ว cPanel จึงดึง source และ production build พร้อมกันได้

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

ใช้ domain `marketmate.la`, Base URL `/`, Environment Production, Node 22.12+ และ startup `app.js` **เมื่อตั้งค่าจริง** เท่านั้น Node 22 เป็นเวอร์ชันที่แนะนำในกลุ่ม “Node 20 ขึ้นไป” เพราะ package build กำหนดขั้นต่ำ 22.12 CommonJS wrapper มีไว้โหลด backend ESM โดยไม่ให้ Passenger `require` backend ESM โดยตรง แต่ยังต้องทดสอบกับ Passenger รุ่นจริงของโฮสต์ [2] [3]

แพ็กเกจไม่บรรจุ `node_modules` และมีเฉพาะ runtime dependencies ที่ backend ใช้จริง พร้อม `package-lock.json` สำหรับ npm ตามรูปแบบ Application Manager ใช้ปุ่ม **Enable Dependencies** หลัง register แอป หรือให้ผู้ให้บริการติดตั้ง dependencies จาก Application Root ตาม lockfile (เช่น `npm ci --omit=dev`) ต้องติดตั้งบน OS จริงเพื่อให้ `sharp` เลือก native binary ที่ตรงกับเซิร์ฟเวอร์ ไม่ต้อง build frontend ซ้ำบน cPanel หากใช้โฟลเดอร์ `production/` ที่ build แล้ว

Passenger ควบคุม socket เอง ตัวเลข `PORT` ของแอปไม่ใช่พอร์ตที่ต้องเปิดให้ลูกค้าเข้าและไม่ควรแก้ firewall เพื่อเหตุนี้ ปกติปล่อย `PORT` ว่าง แอปใช้ค่าเริ่มต้น 3000 ภายใน และ `http.Server.listen()` เพียงตัวเดียวเข้ากับ reverse port binding ของ Passenger [4]

## Environment, Login และไฟล์เดิม

ตั้ง `NODE_ENV=production` และ `DATABASE_URL` สำหรับ MySQL ที่เลือก URL ต้อง encode อักขระพิเศษใน username/password ให้ถูกต้อง ต้องตรวจ network/TLS/สิทธิ์จาก cPanel ไปฐานข้อมูลก่อน ไม่สมมติว่า Managed MySQL ของ Manus เปิดให้ external host เชื่อมได้ ไม่ควรนำ DSN ที่มีค่าจริงใส่ GitHub หรือเอกสาร หากจะใช้ MySQL ใหม่ใน cPanel ต้องวางแผน backup/export/import ทั้ง schema และข้อมูล รวม users/roles, products, productImages, orders, orderItems, orderEvents และ migration journal ไม่ใช่สร้างตารางว่างแล้วถือว่าย้ายสำเร็จ

Login เดิมใช้ Manus OAuth ต้องมี `MANUS_PROJECT_ID`, `MANUS_JWT_SECRET`, `MANUS_OAUTH_PORTAL_URL`, `MANUS_OAUTH_API_URL` และยืนยันว่า callback `https://marketmate.la/api/oauth/callback` ได้รับอนุญาตจากผู้ให้บริการ OAuth ค่าจาก Manus ไม่ได้ถูก provision อัตโนมัติให้ cPanel การมี env ครบไม่ได้ยืนยัน redirect policy หรือ Login สำเร็จ ชุดนี้ไม่เปลี่ยนผู้ให้บริการ Login ไม่สร้างบัญชีจำลอง ไม่ตั้งรหัสผ่านใหม่และไม่มอบสิทธิ์ Admin อัตโนมัติ

ไฟล์สินค้าและสลิปยังใช้ Manus Storage ต้องมี `MANUS_API_URL`, `MANUS_API_KEY` ที่ใช้ได้จากโฮสต์จริงและสิทธิ์ project เดิม ส่วน `MANUS_API_BROWSER_KEY` เป็นทางเลือกสำหรับฟังก์ชัน browser ที่ใช้จริงเท่านั้น ห้ามเอา server API key มาใส่แทน browser key หรือใช้ตัวแปร `VITE_*` เก็บ secrets หาก platform ไม่รองรับการใช้บริการเหล่านี้จาก third-party hosting ต้องแก้ provider/storage strategy แยกหลังตกลงกับผู้ใช้ ไม่ให้ถือว่าการคัดลอก env ทำให้พร้อมแล้ว

เมื่อใช้ cPanel bootstrap จะเปิด public-image resolver ของแอปแทน Manus gateway รองรับ public image keys และ legacy `products/`/`async-images/` ตามรูปแบบที่กำหนดเท่านั้น บล็อก `private/`, traversal และ keys อื่นทุกกรณี หากฐานข้อมูลมี asset namespace อื่นต้องตรวจ mapping แยกก่อน ไม่เปิด proxy แบบอ่านได้ทุก key สลิปให้ผ่าน endpoint เดิมที่ตรวจ Admin/Staff และผูกกับออร์เดอร์เท่านั้น

**ห้ามสุ่มเปลี่ยน `MANUS_PROJECT_ID` หรือ `MANUS_JWT_SECRET` ระหว่างย้าย** สลิปเดิมเข้ารหัสด้วย key ที่ derive จากสองค่านี้ การเปลี่ยนอาจทำให้เปิดสลิปเดิมไม่ได้ ต้องมีแผน migrate/re-encrypt และเก็บ credentials เดิมอย่างปลอดภัย รวมทั้งรักษา user openId/roles และ order IDs ที่ใช้ผูกสลิปไว้ ไม่ควรตั้ง `OWNER_OPEN_ID` ใหม่เพื่อข้ามการจัดการสิทธิ์เดิม

ตัวตรวจ `node check-env.cjs` ตรวจเพียงว่าค่าจำเป็นมีและรูปแบบพื้นฐานถูกต้อง ไม่แสดงค่า ไม่เชื่อม network ไม่ตรวจสิทธิ์ ไม่ยืนยัน schema/data และไม่เขียน DB หากจะใช้ไฟล์ `.env` แทน UI ของ host ให้สร้างเฉพาะใน private app root หลังได้รับอนุญาต ตั้งสิทธิ์จำกัด เช่น 0600 และห้ามอัปโหลดลง public_html

WhatsApp ยังรอเบอร์ธุรกิจจริง `VITE_WHATSAPP_NUMBER` เป็นค่าระดับ **build** ที่เห็นได้สาธารณะ ต้องใส่ก่อน `pnpm build:cpanel` การเพิ่มเป็น runtime env หลัง build จะไม่เปิดปุ่มที่ถูกปิดไว้ขึ้นมาเอง ไม่มีการเดาเบอร์ในแพ็กเกจนี้

## ขั้นตอนที่จะทำได้หลังอนุญาตเท่านั้น

ยืนยัน Node/Passenger/paths และปิด auto-deploy ที่ไม่ต้องการก่อน สำรองไฟล์เว็บเดิมรวม `.htaccess` และข้อมูลที่เกี่ยวข้องให้กู้คืนได้ จากนั้นจึงอัปโหลดแพ็กเกจไป private root ตั้ง production dependencies และ env ที่ได้รับอนุญาต แล้วทดสอบบน staging ที่เหมาะสม ต้องยืนยัน callback ของ staging ด้วย ไม่ใช้บัญชี/ฐานข้อมูลจริงทำรายการทดสอบโดยไม่บอกผู้ใช้

ก่อนเปลี่ยน domain mapping ให้ตรวจข้อมูลเดิมและแผนฐานข้อมูลเรียบร้อย แพ็กเกจนี้ **ไม่มีคำสั่ง migration/seed/admin grant** และ startup ไม่รันคำสั่งเหล่านี้อัตโนมัติ การสร้างหรือย้าย schema/data ต้องเป็นงานแยกที่ระบุฐานข้อมูลปลายทางและได้รับอนุญาต ห้ามทดสอบสร้างออร์เดอร์/สลิปในฐานข้อมูลร่วมโดยไม่ได้รับอนุญาต

หลังได้รับอนุญาตให้เปิดจริงแล้วค่อย register/activate แอปและเปลี่ยนการเสิร์ฟโดเมน ตรวจว่า `/`, `/admin`, `/manifest.json`, `/manifest.webmanifest`, `/service-worker.js` และไอคอนตอบชนิดไฟล์ถูกต้อง, `/api/health` เป็น JSON พร้อม `database: ready`, API ที่ไม่มีสิทธิ์ยังปฏิเสธ, private storage ไม่เปิดสาธารณะ และ Login/รูปสินค้า/สลิปทำงานด้วยบัญชีจริงตามขอบเขตที่อนุญาต หาก health ตอบ 200 แต่ database เป็น `not_configured` ยังไม่ถือว่า Backend พร้อมสำหรับงานจริง

ต้องตรวจว่าไฟล์จากการคัดลอก source tree รอบเก่าไม่ถูก Apache เสิร์ฟต่อ โดยเฉพาะ `.git`, `.env`, source/server/config และไฟล์ demo ที่บังแอป ห้ามลบไฟล์บนเว็บจริงแบบเหมารวม ให้ backup และย้ายเฉพาะรายการที่ตรวจแล้วตามแผนที่อนุมัติ หากแอปมีปัญหาให้คืน domain mapping/ไฟล์เดิมจาก backup ไม่ใช้การ rollback code แทนการกู้ฐานข้อมูลที่ถูกแก้ไขไปแล้ว

การ restart ด้วย `tmp/restart.txt` หรือปุ่มใน cPanel เป็นการเปลี่ยนแอปที่รันอยู่จึงยังไม่ทำในรอบเตรียมนี้ [2] ส่วน Git cPanel แบบ direct-push มี post-receive deploy; แบบ pull ปกติต้อง Update from Remote และ Deploy HEAD Commit แต่ webhook/Actions ของบัญชีนี้ยังไม่ทราบแน่ชัด ผู้ใช้อนุญาตให้ push ชุดเตรียมนี้แล้ว แต่ยังไม่เปิดแอปบนเว็บจริง [1]

เมื่อ full app เผยแพร่ผ่าน HTTPS ที่ใช้งานได้แล้วจึงทดสอบ Add to Home Screen บน Android/iOS ไอคอนเก่าอาจต้องลบแล้วเพิ่มใหม่ การเตรียมแพ็กเกจยังไม่แก้ไอคอนที่ผู้ใช้เห็นบนโดเมนปัจจุบันในทันที

## References

[1]: https://docs.cpanel.net/knowledge-base/web-services/guide-to-git-deployment/ "cPanel Guide to Git Deployment"
[2]: https://docs.cpanel.net/knowledge-base/web-services/how-to-install-a-node.js-application/ "cPanel How to Install a Node.js Application"
[3]: https://docs.cpanel.net/cpanel/software/application-manager/ "cPanel Application Manager"
[4]: https://www.phusionpassenger.com/library/indepth/nodejs/reverse_port_binding.html "Passenger Reverse port binding in Node.js"
