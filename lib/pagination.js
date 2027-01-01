// เลขหน้าที่จะแสดง: หน้าแรก หน้าสุดท้าย และหน้าใกล้เคียง — null = ช่องที่ข้าม (…)
export function pageNumbers(page, pages) {
  const near = new Set([1, pages, page - 1, page, page + 1]);
  // ช่องที่ข้ามหน้าเดียว แสดงเลขนั้นไปเลย
  if (page - 1 === 3) near.add(2);
  if (pages - page === 3) near.add(pages - 1);
  const shown = [...near].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return shown.flatMap((n, i) => (i && n - shown[i - 1] > 1 ? [null, n] : [n]));
}
