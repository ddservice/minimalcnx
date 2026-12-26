// หัวข้อหน้า: ชื่อ + ช่อง action ด้านขวา (เช่น ตัวเลือกเดือน/ปุ่ม export)
export default function PageHeader({ title, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
      <h1 style={{ fontSize: 'var(--fs-3xl)', fontWeight: 600, margin: 0, flex: '1 1 auto' }}>{title}</h1>
      {children}
    </div>
  );
}
