import { ApiError, type Language } from '../api';
import { pick } from '../i18n';

export type AccountField = 'email' | 'username' | 'password' | 'login' | 'code';

/** What went wrong, and the field it belongs to if there is one. */
export interface Problem {
  text: string;
  field?: AccountField;
}

export function problemOf(error: unknown, lang: Language): Problem {
  switch (error instanceof ApiError ? error.message : '') {
    case 'invalid_email':
      return { field: 'email', text: pick(lang, 'Enter a Gmail address, such as name@gmail.com.', 'กรอกที่อยู่ Gmail เช่น name@gmail.com') };
    case 'invalid_username':
      return { field: 'username', text: pick(lang, 'Use 3 to 16 letters (a–z), numbers or _.', 'ใช้ตัวอักษร a–z ตัวเลข หรือ _ จำนวน 3 ถึง 16 ตัว') };
    case 'username_taken':
      return { field: 'username', text: pick(lang, 'Someone already has that username.', 'มีคนใช้ชื่อผู้ใช้นี้แล้ว') };
    case 'weak_password':
      return { field: 'password', text: pick(lang, 'Use at least 8 characters.', 'ใช้อย่างน้อย 8 ตัวอักษร') };
    case 'wrong_login':
      return { field: 'password', text: pick(lang, 'That does not match any account.', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง') };
    case 'wrong_code':
      return { field: 'code', text: pick(lang, 'That code is wrong or too old. Check it, or ask for a new one.', 'รหัสไม่ถูกต้องหรือหมดอายุ ตรวจสอบอีกครั้งหรือขอรหัสใหม่') };
    case 'wait_for_mail':
      return { text: pick(lang, 'We just sent a code. Wait a minute before asking for another.', 'เพิ่งส่งรหัสไป รอหนึ่งนาทีก่อนขอใหม่') };
    case 'too_many_mails':
      return { text: pick(lang, 'Too many emails for now. Try again in an hour.', 'ส่งอีเมลมากเกินไป ลองใหม่ในอีกหนึ่งชั่วโมง') };
    case 'too_many_tries':
      return { text: pick(lang, 'Too many tries. Wait 15 minutes, or choose a new password.', 'ลองหลายครั้งเกินไป รอ 15 นาที หรือตั้งรหัสผ่านใหม่') };
    case 'mail_failed':
      return { text: pick(lang, 'The email could not be sent. Try again in a moment.', 'ส่งอีเมลไม่สำเร็จ ลองอีกครั้งในอีกสักครู่') };
    case 'network':
      return { text: pick(lang, 'No connection. Check your internet and try again.', 'ไม่มีการเชื่อมต่อ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง') };
    default:
      return { text: pick(lang, 'Something went wrong. Try again.', 'เกิดข้อผิดพลาด ลองอีกครั้ง') };
  }
}
