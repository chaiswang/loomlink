# LoomLink Android Preview — TODO

- [x] เตรียม source Android แยก โดยไม่แก้พฤติกรรมหรือเผยแพร่เว็บไซต์ LoomLink เดิม
- [x] ใช้ Expo SDK 58 และ Android WebView พร้อมไอคอน LoomLink แบบ square ไม่ฝังมุมโค้ง
- [x] รองรับ safe-area, Android back button, เปิดลิงก์ HTTPS/โทรศัพท์/อีเมลด้วยแอปภายนอก และ clipboard bridge ที่รอ native acknowledgement
- [x] ฝังสำเนาเว็บไซต์ รูปภาพ และฟอนต์ โดยไม่เก็บลิงก์ Preview ชั่วคราวใน source หรือ artifact
- [x] มีพัสดุตัวอย่างและ API demo ภายในสำเนา ให้ภาษา การค้นหา ตะกร้า ราคาเป็นขั้น และ estimator ทำงานในโหมด review
- [x] ตรวจ TypeScript และ dependency compatibility พร้อม finite Expo Web export โดยไม่รัน Android release build ใน Sandbox
- [x] เตรียม profile `preview` สำหรับ APK (internal distribution, developmentClient false)
- [x] เก็บ source kit เป็น ZIP และบันทึกใน checkpoint ของเว็บเดิมเพื่อไม่สูญหาย
- [ ] เปิดโปรเจกต์ Manus Mobile และเชื่อม build account ตาม Dashboard — ยังทำไม่ได้จากเซสชันเว็บนี้
- [ ] Build ไฟล์ APK จริงและทดสอบบน Android device — ยังไม่ดำเนินการ และจะไม่อ้างว่าสำเร็จ

## ผลตรวจ source kit

TypeScript ผ่าน, Expo dependency compatibility ผ่าน, Expo Doctor ผ่าน 20/20 รายการ และ Expo Web export ผ่าน โดยไม่ได้ทำ native release build. Snapshot ฝังภาพ 8 ภาพและฟอนต์ 3 families (10 font files) ไม่มี Preview URL ชั่วคราว และ origin guard ถูกจำกัดเฉพาะ local snapshot. เว็บเดิมยังผ่าน tests ทั้ง 17 รายการ

ZIP ที่ส่งมอบคือ LoomLink-Android-Source.zip; เป็น source kit ไม่ใช่ APK. ยังต้องเปิดโปรเจกต์ Mobile และสั่ง Build APK ใน Dashboard แล้วทดสอบบน Android จริงก่อนถือว่าพร้อมติดตั้ง
