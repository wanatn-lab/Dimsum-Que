import { useState, useEffect, useRef } from 'react';
import { useQuery, useMutation, useConvexConnectionState } from 'convex/react';
import { api } from '../convex/_generated/api';

// ทำงานแบบ "บันทึกในเครื่องก่อน": ทุกการกดเข้าคิวค้างส่ง (เก็บใน localStorage)
// หน้าจอแสดงผลทันที แล้วส่งขึ้น Convex ตามลำดับเมื่อมีเน็ต
const KEY = `dimsum:${import.meta.env.VITE_CONVEX_URL}`;

function load(name) {
  try {
    return JSON.parse(localStorage.getItem(`${KEY}:${name}`)) || [];
  } catch {
    return [];
  }
}

function save(name, value) {
  try {
    localStorage.setItem(`${KEY}:${name}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// จำลองผลของคำสั่งที่ยังไม่ได้ส่ง บนข้อมูลล่าสุดจากเซิร์ฟเวอร์ (กติกาตรงกับ convex/sync.ts)
function replay(serverPots, serverHistory, ops) {
  let pots = serverPots;
  let history = serverHistory;
  for (const op of ops) {
    const pot = pots.find((p) => p.potId === op.potId);
    const update = (changes) => {
      pots = pots.map((p) => (p === pot ? { ...p, ...changes } : p));
    };
    if (op.type === 'create') {
      if (!pot) {
        pots = [...pots, {
          potId: op.potId, status: 'reserved', table: op.table, baskets: op.baskets ?? 1, duration: op.duration,
          reservedAt: op.at, isFix: op.isFix, isTakeaway: op.isTakeaway, wasMoved: false,
        }];
      }
    } else if (!pot) {
      continue;
    } else if (op.type === 'baskets') {
      if (pot.status === 'reserved') update({ baskets: clamp(pot.baskets + op.delta, 1, 50) });
    } else if (op.type === 'duration') {
      if (pot.status === 'reserved') update({ duration: clamp(pot.duration + op.delta, 60, 1800) });
    } else if (op.type === 'start') {
      if (pot.status === 'reserved') update({ status: 'active', startedAt: op.at });
    } else if (op.type === 'table') {
      if (op.table !== pot.table) update({ table: op.table, wasMoved: true });
    } else if (op.type === 'remove') {
      pots = pots.filter((p) => p !== pot);
    } else if (pot.status === 'active') {
      const cookSeconds = Math.max(0, Math.floor((op.at - pot.startedAt) / 1000));
      const autoClose = op.type === 'autoClose';
      pots = pots.filter((p) => p !== pot);
      history = [...history, {
        ...pot, servedAt: op.at, cookSeconds, autoClose,
        wasOverdue: autoClose || cookSeconds - pot.duration > 60,
      }];
    }
  }
  return { pots, history };
}

const strip = ({ _id, _creationTime, ...rest }) => rest;

const CLOCK_TOLERANCE = 5 * 60 * 1000;

export function useOfflinePots(rawNow, dayBounds) {
  // นาฬิกาเครื่องช้าผิดปกติ (เช่น ทีวีรีเซ็ตวันที่) จะรู้ได้จากข้อมูลที่ "มาจากอนาคต"
  const clockRef = useRef({ latest: 0, skew: 0 });
  const bounds = dayBounds(rawNow + clockRef.current.skew);
  const cloudPots = useQuery(api.pots.getPots);
  const cloudHistory = useQuery(api.pots.getHistory, bounds);
  const applyMutation = useMutation(api.sync.apply);
  const { isWebSocketConnected } = useConvexConnectionState();

  const [cachedPots, setCachedPots] = useState(() => load('pots'));
  const [cachedHistory, setCachedHistory] = useState(() => load('history'));
  const [outbox, setOutbox] = useState(() => load('outbox'));
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const outboxRef = useRef(outbox);
  const sendingRef = useRef(false);

  const writeOutbox = (next) => {
    outboxRef.current = next;
    if (!save('outbox', next)) setError('เครื่องนี้บันทึกข้อมูลสำรองไม่ได้ อย่าปิดหน้าจอจนกว่าจะซิงก์เสร็จ');
    setOutbox(next);
  };

  useEffect(() => {
    if (cloudPots === undefined) return;
    const next = cloudPots.map(strip);
    save('pots', next);
    setCachedPots(next);
  }, [cloudPots]);

  useEffect(() => {
    if (cloudHistory === undefined) return;
    const next = cloudHistory.map(strip);
    save('history', next);
    setCachedHistory(next);
  }, [cloudHistory]);

  // ส่งทีละคำสั่งตามลำดับ ถ้าเน็ตหลุด Convex จะรอจนต่อได้ ถ้าปิดแอปไปก่อน จะส่งใหม่ตอนเปิดครั้งหน้า
  useEffect(() => {
    const op = outboxRef.current[0];
    if (!op || sendingRef.current) return;
    sendingRef.current = true;
    applyMutation(op)
      .then(() => {
        sendingRef.current = false;
        setError('');
        writeOutbox(outboxRef.current.filter((o) => o.opId !== op.opId));
      })
      .catch((e) => {
        console.error(e);
        setError('ส่งข้อมูลขึ้นระบบไม่สำเร็จ กำลังลองใหม่');
        setTimeout(() => {
          sendingRef.current = false;
          setRetry((n) => n + 1);
        }, 10000);
      });
  }, [outbox, retry, applyMutation]);

  const push = (op) => {
    const opId = op.opId || `o-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    if (outboxRef.current.some((o) => o.opId === opId)) return;
    writeOutbox([...outboxRef.current, { ...op, opId, at: Date.now() + clockRef.current.skew }]);
  };

  const serverPots = cloudPots === undefined ? cachedPots : cloudPots.map(strip);
  const serverHistory = cloudHistory === undefined ? cachedHistory : cloudHistory.map(strip);
  const view = replay(serverPots, serverHistory, outbox);

  const latest = Math.max(
    0,
    ...view.pots.map((p) => p.startedAt || p.reservedAt),
    ...view.history.map((x) => x.servedAt),
  );
  const clock = clockRef.current;
  if (latest !== clock.latest) {
    clock.latest = latest;
    clock.skew = latest - Date.now() > CLOCK_TOLERANCE ? latest - Date.now() : 0;
  } else if (Date.now() >= latest - CLOCK_TOLERANCE) {
    clock.skew = 0;
  }

  return {
    now: rawNow + clock.skew,
    clockWrong: clock.skew > 0,
    pots: view.pots.map((p) => ({ ...p, id: p.potId })),
    history: view.history
      .filter((h) => h.servedAt >= bounds.dayStart && h.servedAt < bounds.dayEnd)
      .map((h) => ({ ...h, id: h.potId })),
    push,
    online: isWebSocketConnected,
    pending: outbox.length,
    error,
  };
}
