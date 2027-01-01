'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

/** เรียก server action ทีละครั้ง เก็บข้อความผล และโหลดหน้าใหม่เมื่อสำเร็จ */
export function useSave() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function run(action, onOk) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setMsg(null);
    try {
      const res = await action();
      setMsg({ text: res.message, ok: res.status === 'ok' });
      if (res.status === 'ok') {
        onOk?.();
        startTransition(() => router.refresh());
      }
    } catch {
      setMsg({ text: 'เชื่อมต่อไม่สำเร็จ กรุณาลองใหม่ ข้อมูลที่กรอกยังอยู่', ok: false });
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  return { run, busy: busy || isPending, msg, setMsg };
}
