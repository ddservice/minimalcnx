import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireSession } from '../../../../lib/session';
import AppShell from '../../../../components/app-shell';
import PageHeader from '../../../../components/page-header';
import Icon from '../../../../components/icon';
import MonthPicker from '../../../reports/month-picker';
import { readBusinessConfig } from '../../../../lib/config-store';
import { bangkokToday } from '../../../../lib/sales-policy';
import { monthGaps } from '../../../../lib/data-quality';
import { fmtMoney, thaiDate, thaiDateTime, thaiMonth, thaiMonthShort } from '../../../../lib/format';
import { splitByShare } from '../../../../lib/partner-fund';
import { channelSales, monthColumns, fundMonth } from '../../../../lib/partner-report';
import { APP_NAME } from '../../../../lib/brand';
import { loadFund, FundProblem } from '../load';
import PrintButton from './print-button';

const PATH = '/admin/fund/report';
const money = (n) => Number(n || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default async function PartnerReportPage({ searchParams }) {
  const { supabase, role, name, isAdmin, allowed } = await requireSession();
  if (!isAdmin) redirect('/dashboard');

  const today = bangkokToday();
  const shell = (body, actions = null) => (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <div className="no-print">
        <PageHeader title="สรุปรายเดือนสำหรับหุ้นส่วน">{actions}</PageHeader>
        <p style={{ fontSize: 'var(--fs-sm)', marginTop: -6, marginBottom: 14 }}>
          <Link href="/admin/fund" style={{ color: 'inherit' }}><Icon name="ti-arrow-left" /> กำไรและเงินกองกลาง</Link>
        </p>
      </div>
      {body}
    </AppShell>
  );

  const fund = await loadFund(supabase, today);
  if (fund.problem) return shell(<FundProblem kind={fund.problem} />);
  const { months, entries } = fund;
  if (!months.length) return shell(<p className="muted">ยังไม่มีเดือนที่จบแล้วให้สรุป</p>);

  const asked = String((await searchParams)?.month || '');
  const input = months.some((m) => m.input === asked) ? asked : months.at(-1).input;
  const label = `${input.slice(5)}/${input.slice(0, 4)}`;
  const picker = <MonthPicker value={input} basePath={PATH} max={months.at(-1).input} />;
  const [{ data: summary, error }, biz] = await Promise.all([
    supabase.rpc('get_monthly_summary', { p_month_label: label }),
    readBusinessConfig(supabase, 'biz_info', {}),
  ]);
  if (error) return shell(<FundProblem kind="load" />, picker);

  const sales = summary?.sales || [];
  const gaps = monthGaps(input, today, sales, summary?.expenses || []);
  const { cur, prev, ytd } = monthColumns(months, input);
  const ch = channelSales(sales);
  const f = fundMonth(months, entries, input);
  const shares = splitByShare(fund.shares, 0);
  const by = Number(input.slice(0, 4)) + 543;
  const shop = biz?.name || APP_NAME;

  const lines = [
    { k: 'income', label: 'รายรับหลังหัก GP', strong: true },
    { k: 'materials', label: 'วัตถุดิบ' },
    { k: 'other', label: 'ขนมและจิปาถะ' },
    { k: 'running', label: 'ค่าแรง ค่าเช่า น้ำไฟ และอื่นๆ' },
    { k: 'vat', label: 'VAT' },
    { k: 'partnerPay', label: 'เงินเดือนหุ้นส่วน' },
    { k: 'cost', label: 'รวมรายจ่าย', strong: true },
    { k: 'profit', label: 'กำไรสุทธิ', strong: true, tone: true },
  ];
  const tone = (r, v) => (r.tone ? (v < 0 ? 'money-loss' : 'money-profit') : undefined);

  return shell(
    <article className="sheet">
      <header className="sheet-head">
        <div>
          <strong className="sheet-shop">{shop}</strong>
          {biz?.tax_id && <div className="muted">เลขประจำตัวผู้เสียภาษี {biz.tax_id}</div>}
        </div>
        <div>
          <h2>สรุปรายเดือนสำหรับหุ้นส่วน</h2>
          <div>{thaiMonth(input)}</div>
        </div>
      </header>

      {asked && asked !== input && <p className="sheet-note no-print">เดือนที่เลือกยังไม่จบหรือไม่มียอดขาย จึงแสดง {thaiMonth(input)} แทน</p>}
      {gaps.length > 0 && <p className="sheet-note"><strong>ตัวเลขเบื้องต้น</strong> {gaps.map((g) => g.text).join(', ')}</p>}

      <section>
        <h3>กำไรขาดทุน</h3>
        <table className="pnl">
          <thead><tr>
            <th scope="col">บาท</th><th scope="col">{thaiMonthShort(input)}</th>
            <th scope="col">{prev ? thaiMonthShort(prev.input) : 'เดือนก่อน'}</th>
            <th scope="col">สะสมปี {by}<small>{ytd.count} เดือน</small></th>
          </tr></thead>
          <tbody>
            {lines.map((r) => (
              <tr key={r.k} className={r.strong ? 'total' : undefined}>
                <th scope="row">{r.label}</th>
                <td className={tone(r, cur[r.k])}>{money(cur[r.k])}</td>
                <td className={prev ? tone(r, prev[r.k]) : undefined}>{prev ? money(prev[r.k]) : '—'}</td>
                <td className={tone(r, ytd[r.k])}>{money(ytd[r.k])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h3>ยอดขายตามช่องทาง</h3>
        <table className="pnl">
          <thead><tr><th scope="col">บาท</th><th scope="col">ยอดขาย</th><th scope="col">หัก GP</th><th scope="col">ร้านได้รับ</th></tr></thead>
          <tbody>
            {ch.rows.map((r) => (
              <tr key={r.key}><th scope="row">{r.label}</th><td>{money(r.gross)}</td><td>{r.fee ? money(r.fee) : '—'}</td><td>{money(r.net)}</td></tr>
            ))}
            {ch.diff !== 0 && <tr><th scope="row">ส่วนต่างจากยอดที่บันทึก</th><td>—</td><td>—</td><td>{money(ch.diff)}</td></tr>}
            <tr className="total"><th scope="row">รวม</th><td>{money(ch.gross)}</td><td>{money(ch.fee)}</td><td>{money(ch.net)}</td></tr>
          </tbody>
        </table>
        <p className="muted sheet-foot">
          เปิดขาย {ch.days} วัน เฉลี่ยวันละ {money(ch.perDay)} บาท ขาย {fmtMoney(ch.cups)} แก้ว แก้วฟรี {fmtMoney(ch.freeCups)} แก้ว ขนม {fmtMoney(ch.pastry)} ชิ้น
        </p>
      </section>

      <div className="sheet-cols">
        <section>
          <h3>เงินกองกลาง</h3>
          {!f ? <p className="muted sheet-foot">ยังไม่ได้กรอกยอดเงินจริงถึงเดือนนี้ จึงยังไม่แสดงเงินกองกลาง</p> : (
            <table className="pnl"><tbody>
              <tr><th scope="row">ยกมา</th><td>{money(f.opening)}</td></tr>
              <tr><th scope="row">กำไรเดือนนี้</th><td>{money(f.profit)}</td></tr>
              {f.topup > 0 && <tr><th scope="row">หุ้นส่วนเติมเงิน</th><td>{money(f.topup)}</td></tr>}
              <tr><th scope="row">แบ่งกำไร</th><td>{money(-f.payout || 0)}</td></tr>
              {f.returned > 0 && <tr><th scope="row">คืนค่าเปิดร้าน</th><td>{money(-f.returned)}</td></tr>}
              <tr className="total"><th scope="row">ควรมีสิ้นเดือน</th><td>{money(f.expected)}</td></tr>
              {f.balance && <tr><th scope="row">เงินจริง {thaiDate(f.balance.date)}</th><td>{money(f.balance.amount)}</td></tr>}
              {f.diff != null && f.diff !== 0 && <tr className="total"><th scope="row">{f.diff < 0 ? 'เงินจริงน้อยกว่า' : 'เงินจริงมากกว่า'}</th><td className={f.diff < 0 ? 'money-loss' : 'money-profit'}>{money(Math.abs(f.diff))}</td></tr>}
            </tbody></table>
          )}
        </section>

        <section>
          <h3>หุ้นส่วนรับทราบ</h3>
          {!shares.length ? <p className="muted sheet-foot">ยังไม่ได้ตั้งหุ้นส่วน</p> : (
            <table className="pnl sheet-sign">
              <thead><tr><th scope="col">ชื่อ</th><th scope="col">สัดส่วน</th><th scope="col">ลงชื่อ / วันที่</th></tr></thead>
              <tbody>
                {shares.map((s) => (
                  <tr key={s.id}><th scope="row">{s.name}</th><td>{s.percent.toFixed(2).replace(/\.?0+$/, '')}%</td><td aria-label="ช่องลงชื่อ" /></tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <footer className="sheet-foot muted">
        ยังไม่หักค่าเสื่อมและภาษีเงินได้ VAT บางเดือนเป็นยอดประมาณ สัดส่วนหุ้นเป็นข้อมูล ณ วันที่ออกเอกสาร {thaiDateTime()}
      </footer>
    </article>,
    <>
      {picker}
      <PrintButton title={`สรุปหุ้นส่วน ${thaiMonth(input)} ${shop}`} />
    </>,
  );
}
