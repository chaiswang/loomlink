# แผนงาน: ออเดอร์ การชำระ และการจัดส่งแบบ Manual

## เป้าหมาย
เพิ่มวงจรออเดอร์ที่ใช้งานผ่านเว็บไซต์และหลังบ้านจริง โดยใช้ Managed MySQL ที่มีอยู่ ให้ลูกค้าสั่งจากตะกร้าและแจ้งการโอนเงินได้ ส่วน Admin/Staff ตรวจการชำระและกดสถานะการจัดส่งเองเป็นขั้น ๆ ระบบไม่สร้าง POS, payment gateway, carrier integration หรือเชื่อมบอทภายนอกในรอบนี้

## ขั้นตอนใช้งาน
1. ลูกค้าส่งคำสั่งซื้อจากตะกร้า พร้อมชื่อ ช่องทางติดต่อ และที่อยู่/หมายเหตุ ระบบตรวจสินค้าและคำนวณราคาฝั่ง server จากสินค้าที่เผยแพร่แล้ว จากนั้นบันทึก snapshot ชื่อสินค้า จำนวน และราคาต่อชิ้น ณ เวลาสั่ง พร้อมสร้างรหัสออเดอร์แบบสุ่มที่เดายาก
2. ลูกค้าใช้รหัสออเดอร์ดูสถานะ และกดแจ้งว่าโอนแล้วได้ การแจ้งดังกล่าวไม่ถือเป็นการชำระสำเร็จจน Staff/Admin ตรวจหลักฐานหรือยอดเงินและกดยืนยันเอง เว็บไซต์ไม่เก็บข้อมูลบัญชีธนาคารหรือรับชำระออนไลน์
3. หลังยืนยันการชำระ Staff/Admin กดสถานะการจัดซื้อและขนส่งตามลำดับ: สั่งกับ Supplier แล้ว → ขนส่งจากเวียดนาม → ถึงครึ่งทาง → ถึงลาว → ถึงคลังสินค้าในลาว → กำลังนำส่งในลาว → ส่งสำเร็จ ทุกการเปลี่ยนสถานะสร้าง audit event พร้อมเวลา ผู้ดำเนินการ และบันทึกหมายเหตุ
4. หน้ารายการออเดอร์แสดงยอดสินค้า LAK ที่ยืนยันรับชำระแล้วแยกจากค่าขนส่ง ค่าขนส่งเป็นยอดที่ Staff/Admin บันทึกแยกตามข้อตกลงกับลูกค้า ไม่คำนวณอัตราแลกเปลี่ยนหรือเรียกเก็บเงินอัตโนมัติ

## บทบาทและความปลอดภัย
- ขยาย role เป็น `user`, `staff`, `admin` โดยยังคงระบบ Manus OAuth
- Admin จัดการสินค้าและมอบ/ถอนสิทธิ์ Staff ให้บัญชีที่เข้าสู่ระบบและซิงก์ในระบบแล้ว ป้องกันการลดสิทธิ์ Admin คนสุดท้าย
- Staff จัดการออเดอร์ ยืนยัน/ปฏิเสธการแจ้งโอน และเปลี่ยนสถานะจัดส่ง แต่จัดการสิทธิ์หรือสินค้าไม่ได้
- ตรวจสิทธิ์ทุก API ฝั่ง server และใช้ CSRF header สำหรับ mutation ตามรูปแบบเดิม
- ลูกค้าไม่ต้องสมัครบัญชี; รหัสออเดอร์แบบสุ่มเป็น capability สำหรับดูสถานะโดยไม่เปิดเผยชื่อ เบอร์โทร หรือที่อยู่ ออเดอร์ทุกตัวค้นคืนได้เฉพาะด้วยรหัสนี้
- Backend คำนวณราคาเอง ตรวจสินค้า published และ quantity ที่อนุญาต; ไม่เชื่อ total หรือสถานะที่ส่งมาจาก browser

## โครงสร้าง
- `drizzle/schema.ts` และ migration แบบ forward-only: orders, order items (price/title snapshots), status/audit events และ enum role
- `server/orderValidation.ts`, `server/orderRepository.ts`, `server/orderRoutes.ts`: validation, transaction-safe order creation, status transitions, protected Staff/Admin operations และ sanitized customer lookup
- `server/_core/index.ts`: mount REST routes
- `client/src/pages/Home.tsx`: checkout form, order receipt และ report-payment action
- `client/src/components/OrderTracking.tsx` (หรือส่วน tracking เดิม): ค้นออเดอร์ด้วยรหัสและแสดง timeline จริง
- `client/src/pages/Admin.tsx` + `client/src/lib/adminApi.ts` + `client/src/lib/adminText.ts`: tabs สำหรับสินค้า/ออเดอร์/Staff, manual controls และสี่ภาษา
- tests: validation/repricing, public-code privacy, auth/CSRF, payment and fulfillment transition rules, event log, Staff scope, duplicate submission

## ข้อจำกัดการปล่อย
การเปลี่ยนแปลงใช้กับแอปตัวเต็มที่มี server และฐานข้อมูล เช่น Manus Preview/การเผยแพร่แอป Manus เท่านั้น หน้า root `index.html` ที่ GitHub Pages ใช้ยังเป็น standalone demo และไม่สามารถเชื่อม MySQL/API ได้ การทดสอบจะไม่สร้างออเดอร์จริงในฐานข้อมูลร่วมและจะไม่เผยแพร่เว็บไซต์ในงานนี้

## เพิ่มเติม: ใบสรุปแบบ Pop-up และสลิปโอนเงิน — 30 พฤศจิกายน 2026
หลังระบบบันทึกออร์เดอร์สำเร็จ แสดง pop-up ใบสรุปที่มีเลขออร์เดอร์ รายการสินค้า/จำนวน/ราคาที่ server ยืนยัน ยอดสินค้า ค่าขนส่งแยก สถานะ และเวลาพร้อมคำเตือนให้แคปหน้าจอหรือคัดลอกเลขไว้ หลังแจ้งโอนสำเร็จแสดงใบสรุปอีกครั้งพร้อมข้อความได้รับแจ้งโอน รอตรวจสอบ ไม่ถือว่า paid ก่อนพนักงานยืนยัน

ขั้นแจ้งโอนใช้เลขออร์เดอร์และข้อมูลจัดส่งเดิม ไม่ขอชื่อ/ที่อยู่ซ้ำ ให้แสดงรายละเอียดที่มีใน session ของการสั่งซื้อแบบอ่านอย่างเดียวโดยไม่เผยแพร่ PII ใน public lookup เติมยอดสินค้าและวันเวลาเริ่มต้นให้แต่แก้ให้ตรงกับการโอนจริงได้ เลขธุรกรรมธนาคารเป็นข้อมูลทางเลือก ไม่ใช้เลขออร์เดอร์ปลอมเป็นเลขธนาคาร แนบรูป JPEG/PNG/WebP สูงสุด 5 MiB พร้อม preview รูปจะตรวจชนิด/ขนาด/การถอดรหัสและเก็บใน `private/` object storage metadata อยู่ใน paymentReport JSON เดิม ไม่จำเป็นต้องแก้ schema ของตารางหรือ migration ส่วนลูกค้าไม่ต้องล็อกอินหรือกรอกอีเมล

`server/paymentSlips.ts` รับผิดชอบ image validation/private uploads/download; `orderRoutes`/`orderRepository` ผูกสลิปกับออร์เดอร์และตรวจสิทธิ์ดาวน์โหลด Admin/Staff; frontend receipt/report components และ `orderApi` ดูแล pop-up/autofill/preview; shared contracts/translations ครบสี่ภาษา การอัปโหลด/แจ้งโอนที่ผลลัพธ์ไม่แน่นอนตรวจสถานะด้วย GET ก่อน ไม่ส่ง mutation ซ้ำอัตโนมัติ รูปหรือข้อมูลธนาคารต้องไม่เปิดผ่าน public lookup หรือ stable private storage URL

เพิ่มเติมด้าน private storage: การตรวจ gateway ของโปรเจกต์ด้วย key ที่ไม่มีไฟล์พบ redirect ที่ลงนามแทน 404 จึงไม่พึ่งชื่อ `private/` เพียงอย่างเดียว สลิปใหม่เข้ารหัส AES-256-GCM ก่อน upload โดยใช้ key ที่ derive แยก domain/project จาก server signing secret; backend ตรวจ role/order แล้วโหลด ciphertext ผ่าน signed URL อายุสั้น ถอดรหัสและ stream เฉพาะรูปให้ Admin/Staff ไม่ส่ง signed URL ไป frontend ไม่เปลี่ยน gateway mode เพื่อไม่กระทบรูปสินค้ารุ่นเดิม หากเปลี่ยน signing secret ในอนาคตต้องมีขั้นตอนย้าย key/เข้ารหัสสลิปเดิมก่อน URL ดูรูปใน Admin เป็น blob URL ใน memory และ revoke เมื่อปิดหรือเปลี่ยนออร์เดอร์

## ปรับเพิ่มเติม: ปุ่มแจ้งโอนตรงและสลิปที่ถูกปฏิเสธ — 30 พฤศจิกายน 2026
ป๊อปอัปหลังสั่งสำเร็จมีปุ่มหลัก «แจ้งการโอนเงิน» โดยตรง เปิดฟอร์มเดิมของเลขออร์เดอร์นั้นและนำไปช่องแนบภาพ ไม่ส่งรายงานทันทีโดยไม่มีรูป ลูกค้ายังตรวจ/แก้ยอดและเวลาโอนตามเงินจริงได้ หลังส่งสำเร็จพนักงานเปิดรูปผ่าน endpoint ที่ตรวจสิทธิ์เดิม ตรวจเงินเข้าจริงและคุณภาพ/ความน่าเชื่อถือของสลิปเอง จากนั้นยืนยันรับชำระก่อนกดสถานะจัดส่ง หรือปฏิเสธรายงาน (ไม่ใช่ยกเลิกออร์เดอร์) พร้อมเหตุผลภายใน

เมื่อลูกค้าเปิดหน้าติดตามรอผลตรวจ ให้ GET สถานะใหม่ทุก 15 วินาทีเฉพาะรายงานที่ยังรอตรวจและหน้าเปิดอยู่ หยุดหลังยืนยัน/ปฏิเสธ ไม่ส่ง mutation ซ้ำอัตโนมัติ เมื่อถูกปฏิเสธให้แสดงข้อความให้อัปโหลดสลิปใหม่และปุ่มเปิดฟอร์มเดิม โดยเติมยอด/เวลาเริ่มต้นใหม่และไม่ขอข้อมูลจัดส่งซ้ำ ไม่เผย staff notes/เหตุผลภายในผ่าน public API ไม่ส่งอีเมล/ข้อความภายนอก ไม่เพิ่มการตรวจสลิปปลอมอัตโนมัติ และยังคง technical file validation, encryption, roles และลำดับ fulfillment เดิม ใช้ `OrderReceipt`, `OrderCheckout`, `OrderTracking`, existing payment-review API และ dictionaries เดิม ไม่มี migration/storage write ระหว่างทดสอบ

## รีแบรนด์เป็น MarketMate — 30 พฤศจิกายน 2026

ผู้ใช้อนุมัติให้เปลี่ยนชื่อและโค้ดจาก LoomLink เป็น MarketMate พร้อมออกแบบฟอนต์และโลโก้ใหม่ โดยคงเอเจนซี่จัดหาสินค้า การขายปลีก/ส่ง และระบบออร์เดอร์–สลิป–Admin/MySQL เดิม เป้าหมายอนาคตคือจองรถบัส รถไฟ เครื่องบิน และโรงแรม รอบนี้ออกแบบหมวดบริการในอนาคต ไม่สร้างการจองหรือรับชำระบริการเดินทางที่ยังไม่มีผู้ให้บริการเชื่อมต่อ อัปเดต GitHub เดิมและ HTML demo โดยไม่เปลี่ยน repo URL โดเมน SSL หรือสั่ง Publish

### อัตลักษณ์และการใช้งาน
ใช้แนว contemporary wayfinding / friendly commerce ต่อจากเลย์เอาต์เดิม: สีเขียว petrol #0B5D57 สื่อความมั่นคง สีส้ม #F47735 เป็นจุดหมาย/CTA และ ivory #F8F5EE เป็นพื้นที่พักสายตา แนวคิดโลโก้คือเส้น M ที่เชื่อมเป็นสะพานสองช่วงกับจุดหมายสีส้ม ไม่ผูกแบรนด์กับเสื้อผ้าหรือเครื่องบินเพียงอย่างเดียว ไม่ใส่เครื่องหมาย ® เพราะไม่มีหลักฐานจดทะเบียน ฟอนต์ชื่อแบรนด์ใช้ Plus Jakarta Sans น้ำหนัก 800 พร้อมปรับ tracking และสีคำ Mate; เนื้อหาใช้ Noto Sans Lao / Noto Sans Thai ให้เหมาะกับภาษาปัจจุบัน

Brand essence: MarketMate เป็นคู่คิดของลูกค้าลาวด้านซื้อขายและจัดหา ที่เติบโตสู่การดูแลการเดินทางได้ บุคลิกไว้ใจได้ คล่องตัว และเข้าถึงง่าย เสียงแบรนด์ตรงไปตรงมา ไม่สัญญาบริการที่ยังไม่มี เช่น “คู่คิดเรื่องซื้อขาย ไปต่อได้ทุกเส้นทาง” และ “บริการเดินทางอยู่ระหว่างเตรียมพัฒนา ยังไม่เปิดรับจอง”

คงโครงสร้าง hero แบบสองฝั่งและรูปเดิมที่เหมาะกับร้านค้าปัจจุบัน เพิ่ม entry points MarketMate Shop / MarketMate Agency และส่วน MarketMate Travel ที่มีสถานะวางแผนพัฒนา ชื่อหมวดเดินทาง 4 ประเภทและคำอธิบายไม่เปิดรับเงิน ทุกส่วน responsive และใช้สี่ภาษาเหมือนเดิม การเคลื่อนไหวยังเป็น hover ที่สั้นและไม่รบกวน พร้อมรองรับ prefers-reduced-motion

### ไฟล์ที่เกี่ยวข้อง
`shared/i18n*.ts` ดูแลข้อความหลายภาษา; `shared/brand.ts` รวมชื่อ/asset แบรนด์; `ShopUI.tsx` รวม Brand/BrandMark; `Home.tsx` และ component หมวดบริการดูแลหน้าแรก; `index.css` และ CSS หมวดบริการดูแลภาพลักษณ์; `client/index.html`/routes metadata และ `app.config.ts` ระบุแบรนด์; เอกสารและ exporter ทำให้ root `index.html` เป็น demo แบรนด์เดียวกัน ระบบ backend schema, roles, รหัสออร์เดอร์และ storage เดิมไม่เปลี่ยนระหว่างรีแบรนด์


## เพิ่มเติม: MarketMate Web App / PWA — 30 พฤศจิกายน 2026

ผู้ใช้ยืนยันให้ทำเว็บเป็นแอปที่เพิ่มไอคอนลงหน้าจอหลักได้ โดยไม่ต้องเผยแพร่ผ่าน Play Store/App Store. ทำ PWA สำหรับแอปตัวเต็มโดยเพิ่ม Web App Manifest (ชื่อ/ไอคอน/theme/start URL/display standalone) และ metadata สำหรับ Apple Home Screen พร้อม service worker ที่ลงทะเบียนเฉพาะ production build. สร้างไอคอน 192×192, 512×512 และ maskable จากโลโก้ MarketMate ที่มีอยู่ ไม่เพิ่ม dependency ใหม่.

Service worker cache เฉพาะ shell asset และหน้าอธิบายขณะ offline; ห้าม cache `/api/`, `/manus-storage/`, `/admin`, HTML ที่อาจมี session, account/PII, order/payment/slip data หรือ mutation responses. แอปยังต้องออนไลน์เพื่อสั่งซื้อ ดู Admin และแจ้ง/ตรวจสลิป; offline page อธิบายว่าต้องเชื่อมต่ออินเทอร์เน็ต. Manifest path ของแอปประกาศชัดใน HTML เพื่อชนะ manifest link อัตโนมัติของแพลตฟอร์ม; ไม่เปลี่ยน PWA config live ระหว่างที่ยังไม่ publish.

การติดตั้งจากเบราว์เซอร์ต้องใช้ origin HTTPS ที่ใบรับรองเชื่อถือได้. รอบนี้แก้เฉพาะ source ใน GitHub เดิมและตรวจ Preview โดยไม่ publish, เปลี่ยน DNS/SSL, สร้าง APK, เขียนฐานข้อมูลหรือเก็บไฟล์ส่วนตัวออฟไลน์. Root `index.html` ยังคงเป็น static sample demo ที่ไม่มี Backend; PWA แอปจริงต้องใช้ full-stack build/deployment.

## ปรับไอคอน PWA ตาม feedback — 30 พฤศจิกายน 2026

ผู้ใช้ชอบโลโก้ MarketMate เดิม แต่ต้องการไอคอนที่เต็มพื้นที่และมีสีสันขึ้น พร้อมคำว่า “MarketMate” ภายในรูปไอคอนสำหรับการเพิ่มหน้าจอหลัก Android/iOS. คงสัญลักษณ์ m และจุดสีส้มเดิมโดยไม่วาดทับ/เปลี่ยนแบบ; วางสัญลักษณ์บนแผ่นสีงาช้างภายในพื้นไล่เฉดเขียวอมฟ้า เติม glow สีส้ม และจัด wordmark `MarketMate.` สีงาช้างพร้อมจุดสีส้มด้านล่าง ใช้ SVG source-controlled เพื่อสะกดชื่อแบรนด์ได้ถูกต้อง จากนั้น render PNG app icon 180/192/512 และ maskable 512 โดยวางโลโก้ใน safe zone. เปลี่ยน Apple touch icon, Manifest paths และ explicit Service Worker whitelist/cache version ให้ใช้ไฟล์ชุดใหม่. Favicon ขนาดเล็กคง monogram เดิมเพื่อให้ยังอ่านชัด.

ผู้ที่ติดตั้งไอคอนเดิมไว้แล้วอาจต้องลบทางลัดเก่าและเพิ่มใหม่หลังเว็บไซต์ full-stack เผยแพร่บน HTTPS ที่เชื่อถือได้. รอบนี้เปลี่ยน source/Assets และ push GitHub เท่านั้น ไม่ Publish หรือเปลี่ยน DNS/SSL; root `index.html` ยังเป็น static demo.

## PWA launch splash — 30 พฤศจิกายน 2026

เมื่อเปิดแอปจากไอคอน ให้แสดงหน้าจอเปิดแอปเต็มจออย่างสง่างามในโทน ivory/teal/orange พร้อมโลโก้ MarketMate เดิมและ wordmark. จำกัดให้แสดงเฉพาะ PWA standalone (Android `display-mode: standalone`, iOS `navigator.standalone`) ไม่แสดงเมื่อเปิดเว็บไซต์ตามปกติ. ใช้ splash static ใน `client/index.html` และ preload โลโก้; ซ่อน root/ปิดการโต้ตอบระหว่าง overlay และส่ง app-ready event หลัง React render ครั้งแรก. แสดงอย่างน้อยประมาณ 1.45 วินาทีพร้อม fade สั้น มี fallback ป้องกัน overlay ค้าง และเคารพ `prefers-reduced-motion`. ไม่เปลี่ยน backend, database, worker cache scope, root static `index.html`, publication หรือ DNS/SSL.

## เตรียม cPanel สำหรับแอปตัวเต็ม — 30 พฤศจิกายน 2026

ผู้ใช้เลือกให้เตรียม cPanel เพื่อเสิร์ฟ PWA ที่มี Express/tRPC/MySQL Backend ไม่ใช่ root HTML demo โดยการ Deploy จริงต้องรออนุญาต แก้เฉพาะ workspace และสร้างแพ็กเกจติดตั้ง; ไม่ push GitHub ในรอบนี้เพราะยังไม่ยืนยันว่า integration ไป cPanel ทำ Deploy อัตโนมัติหรือไม่ ไม่เปลี่ยน DNS/SSL, document root, hosting config, ฐานข้อมูล, roles หรือไฟล์บนเว็บจริง

แทน `.cpanel.yml` เดิมที่ใช้ `cp -R *` ด้วย preparation-only no-op ป้องกันการคัดลอก source สู่ public_html; เตรียม build script สร้างแพ็กเกจจาก allowlist ใน `build/` ที่ไม่มี .git, source tree, node_modules หรือ secrets. แอปอยู่ใน private application root นอก public_html, static output อยู่ใน `dist/public`, startup `app.js` เป็น CommonJS wrapper ที่ import backend ESM; production bundle ต้องไม่ import Vite/build plugins จึงแยก static serving ออกจาก dev middleware และกำจัด dev import เฉพาะ cPanel build. คง frontend/PWA, permissions และ business flows เดิม

`deploy/cpanel/` เก็บ startup/check-env และ environment template ที่ไม่มีค่าจริง; `scripts/build-cpanel.mjs` build frontend/backend และคัดลอก lockfile/workspace policy/patches สำหรับติดตั้ง production dependencies บน target OS; `docs/cpanel-deployment.md` อธิบาย Node.js/Application Manager/Passenger requirements, private root/static root, OAuth callback, DB/schema/data/admin preservation, encrypted slip key preservation, และขั้นตอนที่ห้ามรันก่อนอนุญาต. ตัวตรวจ env เป็น local-only ตรวจชื่อ/รูปแบบโดยไม่เชื่อมเครือข่ายหรือเขียนฐานข้อมูล. การเข้าถึง public storage บน external host ใช้ resolver แบบ opt-in ที่บล็อก private/ และ key ผิดรูปแบบ; ถ้า credentials หรือ OAuth redirect policy ไม่พร้อมต้องรายงานเป็น blocker ไม่สร้าง login จำลองหรือยืนยันว่าพร้อมใช้งานแล้ว

ต้องตรวจ frozen-lockfile production install/startup ใน local isolated artifact โดยล้าง platform credentials และใช้ค่าทดสอบเฉพาะที่ไม่ติดต่อบริการจริง; tests ใช้ mocks ไม่มี migration/seed/admin grant/order/slip write. ให้ผู้ใช้ตรวจเมนู Setup Node.js App / Application Manager และเวอร์ชัน Node ก่อนเลือกวิธี activate จริง เอกสาร/แพ็กเกจนี้ไม่ตั้งค่า Passenger หรือปรับโดเมนให้อัตโนมัติ

## อนุญาต push ชุดเตรียม cPanel — 30 พฤศจิกายน 2026 เวลา 20:42

ผู้ใช้สั่งให้ push โค้ดล่าสุดขึ้น GitHub และขอวิธีดึงใน cPanel แบบสั้นที่สุด จึงอนุญาตให้ commit/push ชุดเตรียมที่ตรวจแล้วไป main แทนข้อจำกัดไม่ push ในรอบก่อน ยังคงไม่สั่ง Deploy/Publish, ไม่แตะโฮสต์จริง, DNS/SSL หรือฐานข้อมูล. `.cpanel.yml` ของชุดนี้เป็น no-op; การดึง source และกด Deploy HEAD Commit จึงไม่ทำให้เว็บจริงเปลี่ยน ต้องอธิบายแยกจากขั้นเปิด Node.js แอปตัวเต็มอย่างชัดเจน
