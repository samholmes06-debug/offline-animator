import React, { useRef } from 'react';
import { bezier, EASES } from '../model/animate';
import { Ease } from '../model/types';

/** Drag the two handles to shape the curve. X is time, Y is progress. */
export function EasingEditor({ value, onChange, onCommit }: { value: Ease; onChange: (e: Ease) => void; onCommit: () => void }) {
  const W = 290, H = 200, PAD = 30;
  const ref = useRef<SVGSVGElement>(null);
  const dragging = useRef<0 | 1 | 2>(0);
  const e = value ?? [0, 0, 1, 1];
  const toX = (v: number) => PAD + v * (W - PAD * 2);
  const toY = (v: number) => H - PAD - v * (H - PAD * 2);
  const fromPt = (cx: number, cy: number) => {
    const r = ref.current!.getBoundingClientRect();
    const x = (cx - r.left - PAD) / (W - PAD * 2);
    const y = (H - PAD - (cy - r.top)) / (H - PAD * 2);
    return [Math.min(1, Math.max(0, x)), Math.min(2, Math.max(-1, y))];
  };
  const pts: string[] = [];
  for (let i = 0; i <= 60; i++) { const x = i / 60; pts.push(`${toX(x)},${toY(bezier(value, x))}`); }
  const presetName = Object.entries(EASES).find(([, v]) => JSON.stringify(v) === JSON.stringify(value))?.[0] ?? 'Custom';

  return (
    <div className="ease-box">
      <div className="row" style={{ padding: 6 }}>
        <select className="grow" value={presetName} onChange={(ev) => { if (ev.target.value !== 'Custom') { onChange(EASES[ev.target.value]); onCommit(); } }}>
          {Object.keys(EASES).map((n) => <option key={n}>{n}</option>)}
          <option>Custom</option>
        </select>
      </div>
      <svg ref={ref} width={W} height={H} style={{ display: 'block', cursor: 'default' }}
        onMouseMove={(ev) => {
          if (!dragging.current || value === null) return;
          const [x, y] = fromPt(ev.clientX, ev.clientY);
          const n: [number, number, number, number] = [...e] as any;
          if (dragging.current === 1) { n[0] = round(x); n[1] = round(y); } else { n[2] = round(x); n[3] = round(y); }
          onChange(n);
        }}
        onMouseUp={() => { if (dragging.current) onCommit(); dragging.current = 0; }}
        onMouseLeave={() => { if (dragging.current) onCommit(); dragging.current = 0; }}>
        <rect x={toX(0)} y={toY(1)} width={W - PAD * 2} height={H - PAD * 2} fill="none" stroke="#2f353e" />
        <polyline points={pts.join(' ')} fill="none" stroke="#c9ef2a" strokeWidth={2} />
        {value && <>
          <line x1={toX(0)} y1={toY(0)} x2={toX(e[0])} y2={toY(e[1])} stroke="#8b939e" />
          <line x1={toX(1)} y1={toY(1)} x2={toX(e[2])} y2={toY(e[3])} stroke="#8b939e" />
          <circle cx={toX(e[0])} cy={toY(e[1])} r={7} fill="#1cb5c4" style={{ cursor: 'grab' }} onMouseDown={() => (dragging.current = 1)} />
          <circle cx={toX(e[2])} cy={toY(e[3])} r={7} fill="#1cb5c4" style={{ cursor: 'grab' }} onMouseDown={() => (dragging.current = 2)} />
        </>}
        <text x={PAD} y={H - 8} fill="#8b939e" fontSize={10}>time →</text>
        <text x={4} y={PAD - 8} fill="#8b939e" fontSize={10}>value</text>
      </svg>
      <div className="row small muted" style={{ padding: '0 6px 6px' }}>
        {value ? `cubic-bezier(${e.join(', ')})` : 'Hold: jumps at the next keyframe'}
      </div>
    </div>
  );
}
const round = (v: number) => Math.round(v * 100) / 100;
