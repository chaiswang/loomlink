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
