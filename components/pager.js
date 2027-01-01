import Link from 'next/link';
import { pageNumbers } from '../lib/pagination';
import { fmtMoney } from '../lib/format';

// แถบเลขหน้า — href(n) คืนลิงก์ของหน้าที่ n (คงตัวกรองเดิมไว้)
export default function Pager({ page, size, total, href }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (!total) return null;
  const from = (page - 1) * size + 1;
  return (
    <nav className="pager" aria-label="เลขหน้า">
      <span className="muted">{fmtMoney(from)}-{fmtMoney(Math.min(total, page * size))} จาก {fmtMoney(total)} รายการ</span>
      {pages > 1 && (
        <div>
          {page > 1 && <Link className="link-btn" href={href(page - 1)}>ก่อนหน้า</Link>}
          {pageNumbers(page, pages).map((n, i) => (n === null
            ? <span key={`gap${i}`} className="muted" aria-hidden="true">…</span>
            : <Link key={n} className={`link-btn${n === page ? ' on' : ''}`} aria-current={n === page ? 'page' : undefined} aria-label={`หน้า ${n}`} href={href(n)}>{n}</Link>))}
          {page < pages && <Link className="link-btn" href={href(page + 1)}>ถัดไป</Link>}
        </div>
      )}
    </nav>
  );
}
