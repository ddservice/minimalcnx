import Link from 'next/link';
import { requirePage } from '../../lib/session';
import AppShell from '../../components/app-shell';
import Kpi from '../../components/kpi';
import { fmtMoney, thaiDate, thaiMonth } from '../../lib/format';
import PageHeader from '../../components/page-header';
import MonthPicker from '../reports/month-picker';
import { currentMonthInput, monthInputToLabel } from '../../lib/opex';
import { prevMonthInput, cutoffDay, missingSalesDays, summarizeMonth, pctChange } from '../../lib/dashboard';
import { readBusinessConfig } from '../../lib/config-store';
import { monthGaps, recentMissingDays, needsTodayReminder, overdueCosts, profitView, BAKERY_CATEGORY } from '../../lib/data-quality';
import RevenueChart from '../reports/revenue-chart';

const ACTIONS = [
  { href: '/sales', label: 'บันทึกยอดขาย' },
  { href: '/expenses', label: 'บันทึกรายจ่าย' },
  { href: '/opex', label: 'ค่าดำเนินการ' },
  { href: '/reports', label: 'สรุปรายเดือน' },
];

function todayISO() {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// ▲/▼ เทียบเดือนก่อน — good: ทิศทางที่ถือว่าดี ('up' รายรับ, 'down' รายจ่าย, null = ไม่ตัดสิน)
function pctDelta(cur, prev, good) {
  const pct = pctChange(cur, prev);
  if (pct === null) return null;
  const up = pct >= 0;
  const tone = !good || Math.abs(pct) < 0.05 ? 'flat' : (up ? 'up' : 'down') === good ? 'good' : 'bad';
  return { text: `${up ? '▲' : '▼'} ${Math.abs(pct).toFixed(1)}%`, tone };
}

// กำไรเทียบเป็นบาท ไม่ใช่ % — ฐานที่ติดลบหรือใกล้ศูนย์ทำให้ % ไม่มีความหมาย
function bahtDelta(cur, prev) {
  const diff = cur - prev;
  const up = diff >= 0;
  return { text: `${up ? '▲' : '▼'} ${fmtMoney(Math.abs(diff))} ฿`, tone: Math.abs(diff) < 0.5 ? 'flat' : up ? 'good' : 'bad' };
}

export default async function DashboardPage({ searchParams }) {
  const { supabase, role, name, isAdmin, allowed } = await requirePage('/dashboard');

  const sp = await searchParams;
  const thisMonth = currentMonthInput();
  // เดือนในอนาคตยังไม่มีข้อมูล — ถ้า ?month= เกินเดือนนี้ (แก้ URL เอง) ให้ถอยกลับมาเดือนปัจจุบัน
  const monthInput = /^\d{4}-\d{2}$/.test(sp?.month || '') && sp.month <= thisMonth ? sp.month : thisMonth;
  const isThisMonth = monthInput === thisMonth;
  const ml = monthInputToLabel(monthInput);

  const prevInput = prevMonthInput(monthInput);
  const prevLabel = monthInputToLabel(prevInput);

  const [{ data: summary }, { data: prevSummary }, opexDefaults, overdue] = await Promise.all([
    supabase.rpc('get_monthly_summary', { p_month_label: ml }),
    supabase.rpc('get_monthly_summary', { p_month_label: prevLabel }),
    readBusinessConfig(supabase, 'opex_defaults', {}),
    isThisMonth ? overdueCosts(supabase, todayISO()) : {},
  ]);

  const salesDates = (summary?.sales || []).map((s) => String(s.date).slice(0, 10));
  const upto = cutoffDay(monthInput, todayISO(), salesDates);
  // เดือนย้อนหลังที่ไม่มียอดขายเลยสักวัน = เดือนที่ยังไม่ได้ใช้ระบบ ไม่ใช่ "ลืมกรอก 30 วัน"
  const inMonth = !isThisMonth && !salesDates.length ? [] : missingSalesDays(monthInput, salesDates, upto);
  // เดือนปัจจุบัน: รวมวันที่ค้างจากปลายเดือนก่อนด้วย ไม่งั้นพอขึ้นเดือนใหม่คำเตือนจะหายไปเอง
  const prevDates = (prevSummary?.sales || []).map((s) => String(s.date).slice(0, 10));
  const missing = isThisMonth
    ? [...new Set([...recentMissingDays(todayISO(), [...prevDates, ...salesDates]), ...inMonth])].sort()
    : inMonth;
  const remindToday = isThisMonth && needsTodayReminder(salesDates.includes(todayISO()));
  const gaps = monthGaps(monthInput, todayISO(), summary?.sales, summary?.expenses);
  const incomplete = gaps.length > 0;

  const cur = summarizeMonth(summary, opexDefaults);
  const { income, totalExp, profit, totalCups, pastryPieces, freeCups } = cur;

  const view = profitView({ profit, gaps, hasSales: salesDates.length > 0, monthInput, todayISO: todayISO() });

  // เดือนนี้ยังไม่จบ → เทียบกับช่วงวันเดียวกันของเดือนก่อน (1..upto) ไม่งั้นครึ่งเดือนจะแพ้เดือนเต็มเสมอ
  // เดือนที่จบแล้ว → เทียบเต็มเดือนต่อเต็มเดือน
  const prevHasData = (prevSummary?.sales || []).length > 0;
  const canCompare = prevHasData && upto > 0;
  const prev = canCompare ? summarizeMonth(prevSummary, opexDefaults, isThisMonth ? upto : undefined) : null;
  const compareNote = !canCompare
    ? null
    : isThisMonth
      ? `เทียบกับวันที่ 1–${upto} ${thaiMonth(prevInput)} · ค่าดำเนินการนับเต็มเดือนทั้งสองฝั่ง`
      : `เทียบกับ${thaiMonth(prevInput)}ทั้งเดือน`;
  // เทียบกำไร/รายจ่ายเฉพาะเมื่อทั้งสองเดือนลงข้อมูลครบ — ไม่งั้น "รายจ่ายลด 47%" คือแค่ยังไม่ได้ลง
  const canCompareCost = !!prev && !incomplete
    && !monthGaps(prevInput, todayISO(), prevSummary?.sales, prevSummary?.expenses).length;
  const canOpenSales = !allowed || allowed.includes('/sales');

  const canOpen = (href) => !allowed || allowed.includes(href);
  const needBakery = !!overdue.bakery || gaps.some((g) => g.key === 'bakery');
  const needMaterials = !!overdue.materials || gaps.some((g) => g.key === 'materials');
  const needOpex = gaps.some((g) => g.key === 'staff' || g.key === 'operating');
  const gapText = (keys) => gaps.filter((g) => keys.includes(g.key)).map((g) => g.text).join(' และ');
  const nothingPending = !remindToday && !missing.length && !needMaterials && !needBakery && !needOpex;

  return (
    <AppShell role={role} name={name} isAdmin={isAdmin} allowed={allowed}>
      <PageHeader title="ภาพรวม">
        {!isThisMonth && <Link className="link-btn" href="/dashboard">กลับเดือนนี้</Link>}
        <MonthPicker value={monthInput} basePath="/dashboard" max={thisMonth} />
      </PageHeader>

      <section className="fin" aria-label={`ผลประกอบการ ${thaiMonth(monthInput)}`}>
        <Kpi
          className="fin-main"
          label={`${view.label} (บาท)`}
          value={view.state === 'none' ? '—' : fmtMoney(profit)}
          tone={view.tone}
          sub={view.note}
          delta={canCompareCost && bahtDelta(profit, prev.profit)}
        />
        <Kpi tone="income" label="รายรับ หลังหัก GP (บาท)" value={fmtMoney(income)} delta={prev && pctDelta(income, prev.income, 'up')} />
        <Kpi tone="expense" label="รายจ่าย (บาท)" value={fmtMoney(totalExp)} sub={view.state === 'none' ? 'ค่าใช้จ่ายประจำทั้งเดือน' : undefined} delta={canCompareCost && pctDelta(totalExp, prev.totalExp, 'down')} />
        <dl className="fin-sub">
          <SubFigure label="แก้ว" value={totalCups} delta={prev && pctDelta(totalCups, prev.totalCups, 'up')} />
          <SubFigure label="ขนม" value={pastryPieces} delta={prev && pctDelta(pastryPieces, prev.pastryPieces, 'up')} />
          <SubFigure label="แก้วฟรี" value={freeCups} delta={prev && pctDelta(freeCups, prev.freeCups, null)} />
        </dl>
        {compareNote && <p className="fin-note">{compareNote}</p>}
      </section>

      <div className="dash-cols">
        {salesDates.length
          ? <RevenueChart sales={summary.sales} />
          : <div className="card"><div className="card-head"><h2>ยอดขายสุทธิรายวัน</h2></div><div className="card-body muted">ยังไม่มียอดขายในเดือนนี้</div></div>}

        <section className="card" aria-labelledby="pending-heading">
          <div className="card-head"><h2 id="pending-heading">งานค้าง</h2></div>
          <ul className="rows">
            {remindToday && (
              <li>วันนี้ยังไม่ได้กรอกยอดขาย
                {canOpenSales && <div className="row-actions"><Link className="link-btn" href="/sales">กรอกยอดวันนี้</Link></div>}
              </li>
            )}
            {missing.length > 0 && (
              <li>ยังไม่ได้กรอกยอดขาย {missing.length} วัน
                <div className="row-actions">
                  {missing.map((d) => (canOpenSales
                    ? <Link key={d} className="link-btn" href={`/sales?date=${d}`}>{thaiDate(d, false)}</Link>
                    : <span key={d}>{thaiDate(d, false)}</span>))}
                </div>
                <div className="muted" style={{ fontSize: 'var(--fs-sm)', marginTop: 6 }}>ถ้าร้านหยุดวันนั้น ให้บันทึกยอดเป็น 0</div>
              </li>
            )}
            {needMaterials && (
              <li>{overdue.materials ? `ยังไม่ได้ลงค่าวัตถุดิบ ${overdue.materials.days} วัน ลงไว้ถึงวันที่ ${thaiDate(overdue.materials.last)}` : gapText(['materials'])}
                {canOpen('/expenses') && <div className="row-actions"><Link className="link-btn" href="/expenses">ลงรายจ่าย</Link></div>}
              </li>
            )}
            {needBakery && (
              <li>{overdue.bakery ? `ยังไม่ได้ลงต้นทุนขนม ${overdue.bakery.days} วัน ลงไว้ถึงวันที่ ${thaiDate(overdue.bakery.last)}` : gapText(['bakery'])}
                {canOpen('/expenses') && <div className="row-actions"><Link className="link-btn" href={`/expenses?category=${encodeURIComponent(BAKERY_CATEGORY)}`}>ลงต้นทุนขนม</Link></div>}
              </li>
            )}
            {needOpex && (
              <li>{gapText(['staff', 'operating'])}
                {canOpen('/opex') && <div className="row-actions"><Link className="link-btn" href={`/opex?month=${monthInput}`}>ลงค่าดำเนินการ</Link></div>}
              </li>
            )}
            {nothingPending && <li className="muted">ไม่มีงานค้าง</li>}
          </ul>
        </section>
      </div>

      <nav className="card quick-links" aria-label="ไปที่หน้าอื่น">
        <ul className="rows">
          {ACTIONS.filter((a) => canOpen(a.href)).map((a) => (
            <li key={a.href}>
              <Link className="row-link" href={a.href === '/reports' && !isThisMonth ? `/reports?month=${monthInput}` : a.href}>
                {a.label}<span aria-hidden="true">›</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </AppShell>
  );
}

function SubFigure({ label, value, delta }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{fmtMoney(value)}{delta ? <small>{delta.text}</small> : null}</dd>
    </div>
  );
}
