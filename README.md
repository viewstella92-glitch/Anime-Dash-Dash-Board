# โรงฉายของฉัน — แดชบอร์ดอนิเมะ

โปรเจกต์ React (Vite) แดชบอร์ดสำหรับติดตามอนิเมะที่ดูอยู่ ดูเทรนด์ล่าสุด และสรุปสถิติส่วนตัว

- **ข้อมูลเทรนด์/ค้นหา** ดึงสดจาก [AniList GraphQL API](https://anilist.co/graphiql) (ไม่ต้องใช้ API key)
- **รายการที่ติดตาม + สถิติ** เก็บไว้ใน `localStorage` ของเบราว์เซอร์ (ใช้คนเดียว ไม่มีฐานข้อมูลกลาง)

## รันในเครื่องตัวเอง

```bash
npm install
npm run dev
```

## Deploy ขึ้น Vercel

### ผ่านเว็บไซต์ (แนะนำ)
1. อัปโหลดโฟลเดอร์นี้ขึ้น GitHub repo ใหม่
2. เข้า https://vercel.com → "Add New Project" → เลือก repo นี้
3. Vercel จะตรวจจับว่าเป็น Vite project อัตโนมัติ กด "Deploy" ได้เลย
4. รอสักครู่ ก็จะได้ลิงก์เว็บของตัวเอง

### ผ่าน Vercel CLI
```bash
npm install -g vercel
cd anime-dashboard
vercel
```

## หมายเหตุ

- ข้อมูลรายการที่ติดตามเก็บใน localStorage ของเบราว์เซอร์เครื่องที่ใช้งาน ถ้าเปลี่ยนเครื่อง/เบราว์เซอร์จะไม่เห็นข้อมูลเดิม
- ถ้าอยากซิงก์กับบัญชี AniList จริง (ดึง/อัปเดต watchlist บน AniList โดยตรง) ต้องเพิ่ม OAuth login ทีหลังได้
