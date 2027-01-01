'use client';

import Icon from '../../../../components/icon';

// ชื่อไฟล์ตอนบันทึกเป็น PDF มาจาก document.title
export default function PrintButton({ title }) {
  const print = () => {
    const old = document.title;
    document.title = title;
    window.addEventListener('afterprint', () => { document.title = old; }, { once: true });
    window.print();
  };
  return <button type="button" className="btn btn-coffee" onClick={print}><Icon name="ti-printer" /> พิมพ์ / บันทึก PDF</button>;
}
