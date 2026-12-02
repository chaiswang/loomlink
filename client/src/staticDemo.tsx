import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import ErrorBoundary from "@/components/ErrorBoundary";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { LanguageProvider, useLanguage } from "@/contexts/LanguageContext";
import { Modal } from "@/components/ShopUI";
import Home from "@/pages/Home";
import { products, packages, trackingRecords } from "@shared/shop";

// The standalone demo uses public sample data only. No API mutation is allowed.
const originalFetch = window.fetch.bind(window);
window.fetch = async (input, init) => {
  const method = (
    init?.method ?? (input instanceof Request ? input.method : "GET")
  ).toUpperCase();
  const url = new URL(
    input instanceof Request
      ? input.url
      : input instanceof URL
        ? input.href
        : String(input),
    window.location.href
  );
  const result = (payload: unknown, status = 200) =>
    Promise.resolve(
      new Response(JSON.stringify(payload), {
        status,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "X-MarketMate-Static-Demo": "1",
          "Cache-Control": "no-store",
        },
      })
    );

  // Reject every write before any demo endpoint can return a success response.
  if (method !== "GET")
    return result({ error: "STATIC_DEMO_NO_BACKEND", demo: true }, 503);
  if (url.pathname === "/api/catalog")
    return result({ products, packages, demo: true });

  const match = url.pathname.match(/^\/api\/tracking\/([^/]+)\/?$/);
  if (match) {
    let id: string;
    try {
      id = decodeURIComponent(match[1]).trim().toUpperCase();
    } catch {
      return result({ error: "INVALID_TRACKING_ID", demo: true }, 400);
    }
    if (!/^VNLA-\d{4}$/.test(id))
      return result({ error: "INVALID_TRACKING_ID", demo: true }, 400);
    const record = trackingRecords.find(item => item.id === id);
    return record
      ? result({ record, demo: true })
      : result({ error: "TRACKING_NOT_FOUND", demo: true }, 404);
  }

  if (url.pathname.startsWith("/api/"))
    return result({ error: "STATIC_DEMO_NO_BACKEND", demo: true }, 503);
  return originalFetch(input, init);
};

const queryClient = new QueryClient();
queryClient.setQueryData(["catalog"], { products, packages, demo: true });

const text = {
  th: {
    notice: "HTML demo · สินค้าและข้อมูลติดตามเป็นตัวอย่าง · ไม่มีระบบหลังบ้าน",
    admin: "จัดการร้านค้า / Admin",
    title: "Admin ต้องใช้เว็บไซต์ที่เชื่อมต่อ Backend",
    detail:
      "ไฟล์ index.html นี้ใช้ข้อมูลตัวอย่างเท่านั้น ไม่ได้เชื่อมต่อ MySQL หรือพื้นที่เก็บรูปของ MarketMate และไม่สามารถเข้าสู่ระบบ Admin สร้างคำสั่งซื้อ แจ้งการโอนเงิน/สลิป หรือบันทึกการเปลี่ยนแปลงจริงได้",
    instructions:
      "หากต้องการจัดการสินค้า คำสั่งซื้อ หรือการตรวจการโอน ให้เปิด Preview ของโปรเจกต์ MarketMate ใน Manus และเข้าสู่ระบบด้วยบัญชีที่ได้รับสิทธิ์ Admin",
    hosting:
      "อัปโหลดไฟล์นี้ไปยัง GitHub Pages เพื่อแสดงหน้าร้านตัวอย่างได้ แต่ฟังก์ชัน Backend จริงต้องใช้เว็บไซต์ที่เชื่อมต่อเซิร์ฟเวอร์",
    close: "เข้าใจแล้ว",
  },
  lo: {
    notice: "HTML demo · ສິນຄ້າແລະຂໍ້ມູນຕິດຕາມເປັນຕົວຢ່າງ · ບໍ່ມີລະບົບຫຼັງບ້ານ",
    admin: "ຈັດການຮ້ານ / Admin",
    title: "Admin ຕ້ອງໃຊ້ເວັບໄຊທີ່ເຊື່ອມຕໍ່ Backend",
    detail:
      "ໄຟລ໌ index.html ນີ້ໃຊ້ຂໍ້ມູນຕົວຢ່າງເທົ່ານັ້ນ ບໍ່ໄດ້ເຊື່ອມຕໍ່ MySQL ຫຼືບ່ອນເກັບຮູບຂອງ MarketMate ແລະບໍ່ສາມາດເຂົ້າ Admin, ສ້າງອໍເດີ, ແຈ້ງໂອນ/ສະລິບ ຫຼືບັນທຶກການປ່ຽນແປງຈິງໄດ້",
    instructions:
      "ຫາກຕ້ອງການຈັດການສິນຄ້າ ອໍເດີ ຫຼືກວດກາການໂອນ ໃຫ້ເປີດ Preview ຂອງໂປຣເຈັກ MarketMate ໃນ Manus ແລະເຂົ້າລະບົບດ້ວຍບັນຊີ Admin ທີ່ໄດ້ຮັບສິດ",
    hosting:
      "ສາມາດອັບໂຫຼດໄຟລ໌ນີ້ໄປ GitHub Pages ເພື່ອເບິ່ງຮ້ານຕົວຢ່າງໄດ້ ແຕ່ຟັງຊັນ Backend ຕ້ອງໃຊ້ເວັບໄຊທີ່ເຊື່ອມເຊີບເວີ",
    close: "ເຂົ້າໃຈແລ້ວ",
  },
  en: {
    notice: "HTML demo · Sample catalog and tracking data · No live backend",
    admin: "Store Admin",
    title: "Admin requires the connected backend",
    detail:
      "This index.html uses sample data only. It is not connected to MarketMate MySQL or image storage, cannot sign in to Admin, and cannot create orders, report transfers/slips, or save real changes.",
    instructions:
      "For product, order, or transfer review, open the connected MarketMate project Preview in Manus and sign in with an account granted the admin role.",
    hosting:
      "You can upload this file to GitHub Pages as a storefront demo. Live Admin, MySQL, order, and transfer-slip functions require the connected application.",
    close: "Understood",
  },
  vi: {
    notice:
      "Bản HTML mẫu · Danh mục và dữ liệu theo dõi là dữ liệu mẫu · Không có backend trực tiếp",
    admin: "Quản lý cửa hàng / Admin",
    title: "Admin cần website kết nối backend",
    detail:
      "Tệp index.html này chỉ dùng dữ liệu mẫu. Tệp không kết nối MySQL hoặc kho ảnh MarketMate, không thể đăng nhập Admin, tạo đơn hàng, báo chuyển khoản/biên lai hoặc lưu thay đổi thật.",
    instructions:
      "Để quản lý sản phẩm, đơn hàng hoặc kiểm tra chuyển khoản, hãy mở Preview dự án MarketMate đã kết nối trong Manus và đăng nhập bằng tài khoản được cấp quyền admin.",
    hosting:
      "Bạn có thể tải tệp này lên GitHub Pages để xem mẫu cửa hàng. Các chức năng Admin, MySQL, đơn hàng và biên lai chuyển khoản trực tiếp cần ứng dụng đã kết nối.",
    close: "Đã hiểu",
  },
};

function StaticStore() {
  const { language } = useLanguage();
  const t = text[language];
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const intercept = (event: MouseEvent) => {
      const anchor =
        event.target instanceof Element
          ? event.target.closest('a[href="/admin"]')
          : null;
      if (anchor) {
        event.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("click", intercept, true);
    return () => document.removeEventListener("click", intercept, true);
  }, []);

  return (
    <>
      <div className="static-demo-banner">
        <span>{t.notice}</span>
        <button onClick={() => setOpen(true)}>{t.admin} →</button>
      </div>
      <Home onUnavailableAction={() => setOpen(true)} />
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={t.title}
        description={t.detail}
      >
        <div className="static-admin-help">
          <p>{t.instructions}</p>
          <p>{t.hosting}</p>
          <button
            className="button button-orange"
            onClick={() => setOpen(false)}
          >
            {t.close}
          </button>
        </div>
      </Modal>
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <ErrorBoundary>
      <ThemeProvider defaultTheme="light" switchable>
        <TooltipProvider>
          <Toaster />
          <LanguageProvider>
            <StaticStore />
          </LanguageProvider>
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </QueryClientProvider>
);
