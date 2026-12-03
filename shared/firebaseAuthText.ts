import type { Language } from "./i18n";

const en = {
  title: "Sign in with your MarketMate email",
  hint: "This password is separate from your Gmail or other Google password.",
  email: "Email address",
  password: "MarketMate password",
  signIn: "Sign in",
  signingIn: "Signing in…",
  setupPending:
    "Email/password sign-in is not ready on this staging site yet. Please try again later.",
  invalidCredentials:
    "Email or password is incorrect. Check both and try again.",
  tooManyRequests:
    "Too many attempts. Please wait a little before trying again.",
  unavailable: "Sign-in is temporarily unavailable. Please try again later.",
  notProvisioned:
    "This account is not enabled for MarketMate admin access. Contact the store owner.",
  verificationRequired:
    "Verify your email address before signing in to MarketMate admin.",
  sendVerification: "Send verification email",
  sendingVerification: "Sending verification email…",
  verificationSent:
    "If this account can receive email, a verification message was sent.",
  resetPassword: "Forgot your password? Send a reset email",
  sendingReset: "Sending reset email…",
  resetEmailSent:
    "If an account can receive a password-reset email, instructions have been sent.",
  emailRequired: "Enter your email address first.",
  signedIn: "Sign-in completed.",
} as const;

type FirebaseAuthTextKey = keyof typeof en;

const th: Record<FirebaseAuthTextKey, string> = {
  title: "เข้าสู่ระบบด้วยอีเมล MarketMate",
  hint: "รหัสผ่านนี้แยกจากรหัสผ่าน Gmail หรือบัญชี Google อื่นของคุณ",
  email: "อีเมล",
  password: "รหัสผ่าน MarketMate",
  signIn: "เข้าสู่ระบบ",
  signingIn: "กำลังเข้าสู่ระบบ…",
  setupPending:
    "การเข้าสู่ระบบด้วยอีเมล/รหัสผ่านยังไม่พร้อมใช้งานบน staging นี้ โปรดลองอีกครั้งภายหลัง",
  invalidCredentials: "อีเมลหรือรหัสผ่านไม่ถูกต้อง โปรดตรวจสอบแล้วลองอีกครั้ง",
  tooManyRequests: "มีการลองเข้าสู่ระบบมากเกินไป โปรดรอสักครู่แล้วลองใหม่",
  unavailable: "การเข้าสู่ระบบไม่พร้อมใช้งานชั่วคราว โปรดลองอีกครั้งภายหลัง",
  notProvisioned:
    "บัญชีนี้ยังไม่ได้รับสิทธิ์เข้าใช้ MarketMate admin โปรดติดต่อเจ้าของร้าน",
  verificationRequired: "โปรดยืนยันอีเมลก่อนเข้าสู่ระบบ MarketMate admin",
  sendVerification: "ส่งอีเมลยืนยัน",
  sendingVerification: "กำลังส่งอีเมลยืนยัน…",
  verificationSent: "หากบัญชีนี้รับอีเมลได้ ระบบได้ส่งข้อความยืนยันแล้ว",
  resetPassword: "ลืมรหัสผ่าน? ส่งอีเมลรีเซ็ต",
  sendingReset: "กำลังส่งอีเมลรีเซ็ต…",
  resetEmailSent: "หากบัญชีรับอีเมลรีเซ็ตรหัสผ่านได้ ระบบได้ส่งคำแนะนำแล้ว",
  emailRequired: "กรุณากรอกอีเมลก่อน",
  signedIn: "เข้าสู่ระบบสำเร็จแล้ว",
};

const lo: Record<FirebaseAuthTextKey, string> = {
  title: "ເຂົ້າລະບົບດ້ວຍອີເມວ MarketMate",
  hint: "ລະຫັດຜ່ານນີ້ແຍກຈາກລະຫັດຜ່ານ Gmail ຫຼືບັນຊີ Google ອື່ນຂອງທ່ານ.",
  email: "ອີເມວ",
  password: "ລະຫັດຜ່ານ MarketMate",
  signIn: "ເຂົ້າລະບົບ",
  signingIn: "ກຳລັງເຂົ້າລະບົບ…",
  setupPending:
    "ການເຂົ້າລະບົບດ້ວຍອີເມວ/ລະຫັດຜ່ານຍັງບໍ່ພ້ອມໃຊ້ໃນ staging ນີ້ ກະລຸນາລອງໃໝ່ພາຍຫຼັງ.",
  invalidCredentials: "ອີເມວ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກ ກະລຸນາກວດແລ້ວລອງໃໝ່.",
  tooManyRequests: "ມີການລອງເຂົ້າຫຼາຍເກີນໄປ ກະລຸນາລໍຖ້າຈັກໜ້ອຍແລ້ວລອງໃໝ່.",
  unavailable: "ການເຂົ້າລະບົບບໍ່ພ້ອມຊົ່ວຄາວ ກະລຸນາລອງໃໝ່ພາຍຫຼັງ.",
  notProvisioned:
    "ບັນຊີນີ້ຍັງບໍ່ໄດ້ຮັບສິດເຂົ້າໃຊ້ MarketMate admin ກະລຸນາຕິດຕໍ່ເຈົ້າຂອງຮ້ານ.",
  verificationRequired: "ກະລຸນາຢືນຢັນອີເມວກ່ອນເຂົ້າ MarketMate admin.",
  sendVerification: "ສົ່ງອີເມວຢືນຢັນ",
  sendingVerification: "ກຳລັງສົ່ງອີເມວຢືນຢັນ…",
  verificationSent: "ຖ້າບັນຊີນີ້ຮັບອີເມວໄດ້ ລະບົບໄດ້ສົ່ງຂໍ້ຄວາມຢືນຢັນແລ້ວ.",
  resetPassword: "ລືມລະຫັດຜ່ານບໍ? ສົ່ງອີເມວຣີເຊັດ",
  sendingReset: "ກຳລັງສົ່ງອີເມວຣີເຊັດ…",
  resetEmailSent: "ຖ້າບັນຊີຮັບອີເມວຣີເຊັດໄດ້ ລະບົບໄດ້ສົ່ງຄຳແນະນຳແລ້ວ.",
  emailRequired: "ກະລຸນາປ້ອນອີເມວກ່ອນ.",
  signedIn: "ເຂົ້າລະບົບສຳເລັດແລ້ວ.",
};

const vi: Record<FirebaseAuthTextKey, string> = {
  title: "Đăng nhập bằng email MarketMate",
  hint: "Mật khẩu này riêng biệt, không phải mật khẩu Gmail hay tài khoản Google của bạn.",
  email: "Địa chỉ email",
  password: "Mật khẩu MarketMate",
  signIn: "Đăng nhập",
  signingIn: "Đang đăng nhập…",
  setupPending:
    "Đăng nhập bằng email/mật khẩu chưa sẵn sàng trên trang staging này. Vui lòng thử lại sau.",
  invalidCredentials:
    "Email hoặc mật khẩu không đúng. Hãy kiểm tra và thử lại.",
  tooManyRequests:
    "Bạn đã thử quá nhiều lần. Vui lòng đợi một chút rồi thử lại.",
  unavailable: "Đăng nhập tạm thời không khả dụng. Vui lòng thử lại sau.",
  notProvisioned:
    "Tài khoản này chưa được cấp quyền MarketMate admin. Hãy liên hệ chủ cửa hàng.",
  verificationRequired:
    "Hãy xác minh email trước khi đăng nhập MarketMate admin.",
  sendVerification: "Gửi email xác minh",
  sendingVerification: "Đang gửi email xác minh…",
  verificationSent:
    "Nếu tài khoản này nhận được email, thư xác minh đã được gửi.",
  resetPassword: "Quên mật khẩu? Gửi email đặt lại",
  sendingReset: "Đang gửi email đặt lại…",
  resetEmailSent:
    "Nếu tài khoản có thể nhận email đặt lại mật khẩu, hướng dẫn đã được gửi.",
  emailRequired: "Vui lòng nhập địa chỉ email trước.",
  signedIn: "Đăng nhập hoàn tất.",
};

export const firebaseAuthTextDictionaries: Record<
  Language,
  Record<FirebaseAuthTextKey, string>
> = { lo, th, en, vi };

export function firebaseAuthText(
  language: Language | undefined,
  key: FirebaseAuthTextKey
): string {
  return firebaseAuthTextDictionaries[language ?? "lo"][key];
}

export type { FirebaseAuthTextKey };
