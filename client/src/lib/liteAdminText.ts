import type { Language } from "@shared/i18n";

const text = {
  en: {
    dataHint:
      "Data saver: product photos load only when you choose to show them.",
    showImages: "Show photos",
    hideImages: "Hide photos",
    uploadSize: "Uploaded file",
  },
  th: {
    dataHint: "ประหยัดข้อมูล: โหลดรูปสินค้าเมื่อกดแสดงรูปเท่านั้น",
    showImages: "แสดงรูป",
    hideImages: "ซ่อนรูป",
    uploadSize: "ขนาดไฟล์ที่อัปโหลด",
  },
  lo: {
    dataHint: "ປະຢັດຂໍ້ມູນ: ໂຫຼດຮູບສິນຄ້າເມື່ອກົດສະແດງຮູບເທົ່ານັ້ນ",
    showImages: "ສະແດງຮູບ",
    hideImages: "ເຊື່ອງຮູບ",
    uploadSize: "ຂະໜາດໄຟລ໌ທີ່ອັບໂຫຼດ",
  },
  vi: {
    dataHint: "Tiết kiệm dữ liệu: chỉ tải ảnh sản phẩm khi bạn chọn hiển thị.",
    showImages: "Hiện ảnh",
    hideImages: "Ẩn ảnh",
    uploadSize: "Kích thước tệp đã tải lên",
  },
} as const;

export function liteAdminText(language: Language, key: keyof typeof text.en) {
  return text[language][key];
}
