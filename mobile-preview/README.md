# MarketMate Android Preview — ชุดโปรเจกต์ต้นฉบับ

ชุดนี้เป็น **source code สำหรับสร้างแอป Android ไม่ใช่ไฟล์ APK ที่ติดตั้งได้** และยังไม่ได้ลงทะเบียนเป็นโปรเจกต์ Manus Mobile ในงานนี้ เนื่องจากงานเว็บไซต์ปัจจุบันไม่มีเครื่องมือเปิดโปรเจกต์ Mobile ใหม่ จึงต้องนำชุดนี้เข้าโปรเจกต์ Mobile ก่อนสั่ง Build APK ใน Dashboard

## สิ่งที่เตรียมให้

แอป Expo SDK 58 ใช้ Android WebView แสดงสำเนาเว็บไซต์ MarketMate เวอร์ชันที่ตรวจแล้ว หน้าเว็บ ภาพสินค้า และฟอนต์ถูกฝังไว้ในแอป จึงไม่ต้องพึ่ง URL Preview ชั่วคราวหรือเผยแพร่เว็บไซต์ก่อน เมื่อ build เสร็จแล้วแอปนี้เหมาะสำหรับดูและลองใช้ UI บนมือถือ: เปลี่ยน 4 ภาษา ค้นหาสินค้า เพิ่มตะกร้า ปรับราคาตามจำนวน คำนวณขนส่ง และทดลองติดตาม VNLA-1001, VNLA-1002, VNLA-1003

ข้อมูลสินค้าและพัสดุยังเป็นข้อมูลตัวอย่าง ไม่เชื่อม inventory หรือบริษัทขนส่งจริง และไม่สามารถเข้าสู่ Admin/MySQL สร้างออร์เดอร์ หรือแจ้งสลิปได้ หมายเลข WhatsApp ของร้านยังไม่ได้ตั้งค่า จึงดูและคัดลอกข้อความสั่งซื้อได้ แต่ยังไม่ส่งไปยังร้านจริง บริการรถบัส รถไฟ เที่ยวบิน และโรงแรมยังวางแผนไว้เท่านั้นและยังจองไม่ได้ สำเนาในแอปไม่เปลี่ยนตามเว็บไซต์อัตโนมัติ; หลัง export HTML snapshot เวอร์ชันล่าสุดแล้ว ให้ build APK ใหม่

## นำไปสร้าง APK ใน Manus

เปิดงานใหม่ใน Manus และแนบ ZIP ของโปรเจกต์นี้ พร้อมข้อความต่อไปนี้:

> สร้างโปรเจกต์ Mobile Android ด้วย Manus Mobile จาก source kit MarketMate ที่แนบมา เริ่มด้วยเทมเพลต Mobile/Expo SDK 58 ของ Manus แล้วนำหน้าจอ WebView, HTML snapshot, native branding assets และ Metro asset configuration จาก ZIP ไปใช้ โดยเก็บ appSlug, scheme และ package/bundle identifiers ที่ initializer สร้างไว้ อย่าเปลี่ยนเว็บไซต์ MarketMate เดิม ตรวจ dependency compatibility และ TypeScript แล้วบันทึก checkpoint เพื่อให้สั่ง Build APK สำหรับติดตั้งทดสอบบน Android ใน Dashboard ได้ ไม่ต้องเผยแพร่เว็บไซต์ ไม่ต้องเชื่อม Shopify และยังไม่ต้องเพิ่มระบบใหม่

เมื่อโปรเจกต์ Mobile พร้อมและ checkpoint ถูกบันทึกแล้ว ให้เลือก Android APK ใน Dashboard เชื่อมบัญชี Expo ตามแบบฟอร์มของ Dashboard หากระบบขอ และรอผล build ที่สำเร็จก่อนดาวน์โหลดไฟล์ `.apk` หลังจากนั้นเปิดไฟล์บน Android เพื่อทดสอบ หากมือถือถามสิทธิ์ติดตั้งจากแหล่งนี้ ให้เปิดเฉพาะแอปที่ใช้ดาวน์โหลด/เปิดไฟล์ และปิดสิทธิ์หลังติดตั้ง

## โครงสร้าง

`app/` เป็น entry และหน้าจอเต็มจอที่รับ safe-area ของโทรศัพท์ `components/SnapshotView.tsx` เป็น native WebView พร้อมปุ่มย้อนกลับ การเปิด HTTPS/โทรศัพท์/อีเมลด้วยแอปภายนอก และ native clipboard ที่แจ้งผลหลังคัดลอกสำเร็จจริง `components/SnapshotView.web.tsx` ใช้ iframe สำหรับ Expo Web `assets/site.html` เป็นสำเนาเว็บพร้อมภาพและฟอนต์ในไฟล์เดียว `assets/images/` เป็นไอคอนและ splash ของ MarketMate `eas.json` มี profile `preview` ที่กำหนด `android.buildType: apk` และปิด development client

`https://loomlink.invalid/` ใน WebView เป็น origin เสมือนสำหรับ localStorage ของเนื้อหาที่ฝังไว้ ไม่ใช่ URL ของเว็บไซต์หรือบริการที่ต้องเปิดออนไลน์ ไม่มี URL Preview ชั่วคราวอยู่ในแอป

## สำหรับผู้พัฒนาที่มี Expo/EAS ของตนเอง

ติดตั้งด้วย `pnpm install --frozen-lockfile` แล้วตรวจด้วย `pnpm check` และ `pnpm exec expo install --check` สามารถเปิด preview ด้วย `pnpm start` ได้ source kit นี้ไม่ได้ผูกบัญชี Expo หรือมี EAS project ID; ต้องตั้งค่าผ่านบัญชีที่มีสิทธิ์ก่อน build

การ build release ไม่ได้รันใน Manus Sandbox นี้ สำหรับ EAS ภายนอกที่ตั้งค่าบัญชี/โปรเจกต์เรียบร้อยแล้ว profile ที่ใช้คือ `preview` และคำสั่งคือ `eas build --platform android --profile preview` ไฟล์ production profile เป็น AAB สำหรับ Play Store ไม่ใช่ APK สำหรับติดตั้งตรง

## เอกสารอ้างอิง

รูปแบบ inline HTML ของ Expo WebView: https://docs.expo.dev/versions/latest/sdk/webview/

การตั้งค่า APK build profile ของ Expo: https://docs.expo.dev/build-reference/apk/
