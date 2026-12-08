# Chatlive

แอปแสดงแชทไลฟ์สด **YouTube + Twitch** เป็นกล่องลอยบนจอ Windows — เห็นได้แค่คุณคนเดียว ไม่ติดไปกับการอัดจอหรือ OBS

## ดาวน์โหลด
ไปที่ [Releases](https://github.com/Toppt349/chatlive/releases/latest) แล้วโหลด `Chatlive_x.x.x_x64-setup.exe` → ดับเบิลคลิกติดตั้ง (ไม่ต้องใช้สิทธิ์แอดมิน)

> Windows อาจขึ้น "Windows protected your PC" เพราะแอปยังไม่ได้เซ็นดิจิทัล — กด **More info → Run anyway**

## ความสามารถ
- วางลิงก์ไลฟ์ แชทเด้งแบบเรียลไทม์ รวมหลายช่อง/หลายแพลตฟอร์มในกล่องเดียว
- กล่องแชทโปร่งใส อยู่บนสุดเสมอ ลากย้าย/ปรับขนาดได้ โหมดล็อกให้เมาส์คลิกทะลุ
- ซ่อนจากการอัดจอ (`WDA_EXCLUDEFROMCAPTURE`) — OBS, Discord, Snipping Tool มองไม่เห็น
- ปรับได้ทุกอย่าง: ขนาด สี ฟอนต์ ความโปร่งใส แอนิเมชัน ความเร็ว/หน่วงเวลาแชท
- แสดงชื่อ รูปโปรไฟล์ ป้าย เจ้าของช่อง/MOD/สมาชิก, Super Chat, Bits, อีโมจิ/อีโมต
- ปิดหน้าตั้งค่าแล้วแอปไปอยู่ที่ System Tray แชทยังอยู่
- เบา: Tauri v2 + WebView2, ไฟล์ .exe เดียว ~4 MB ไม่ต้องใช้ API key หรือล็อกอิน

## ลิงก์ที่รองรับ
- `youtube.com/watch?v=…`, `youtu.be/…`, `youtube.com/live/…`, `youtube.com/@ช่อง/live`
- `twitch.tv/ช่อง`

## Build
ต้องมี Rust, Node.js และ WebView2 (มีใน Windows 11 อยู่แล้ว)

```powershell
npm install
npm run build      # → src-tauri\target\release\chatlive.exe
npm run installer  # → src-tauri\target\release\bundle\nsis\Chatlive_x.x.x_x64-setup.exe
npm run dev        # โหมดพัฒนา
```

## Test
```powershell
node test/yt.test.mjs [ลิงก์ไลฟ์ YouTube]
node test/twitch.test.mjs [ชื่อช่อง Twitch]
```
ใส่ลิงก์/ชื่อช่องเพื่อทดสอบกับไลฟ์จริง 12–15 วินาที

## โครงสร้าง
| ไฟล์ | หน้าที่ |
|---|---|
| `src/yt.js` | อ่านแชท YouTube (ไม่ใช้ API key) |
| `src/twitch.js` | อ่านแชท Twitch ผ่าน IRC แบบไม่ล็อกอิน |
| `src/sources.js` | เลือกตัวอ่านตามลิงก์ |
| `src/overlay.*` | กล่องแชทบนจอ |
| `src/index.html`, `main.*` | หน้าตั้งค่า |
| `src-tauri/src/main.rs` | Tray, หน้าต่าง, ตัวกลางดึงข้อมูล YouTube |

> อ่านแชทจากหน้าเว็บสาธารณะของ YouTube/Twitch — ถ้าแพลตฟอร์มเปลี่ยนโครงสร้าง อาจต้องอัปเดต `src/yt.js` / `src/twitch.js`
