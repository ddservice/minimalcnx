import Icon from './icon';

// แถบเตือนข้อมูลไม่ครบ/ผิดปกติ — ใช้ได้ทั้ง server และ client component
export default function DataAlert({ title, children, role = 'status' }) {
  return (
    <div className="data-alert" role={role}>
      <Icon name="ti-alert-triangle" />
      <div>
        <strong>{title}</strong>
        {children}
      </div>
    </div>
  );
}
