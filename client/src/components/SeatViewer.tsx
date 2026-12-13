import { useEffect, useRef } from 'react';
import { renderSeatView } from '../lib/render';
import type { Seat, Section } from '../types';

type Props = {
  sections: Section[];
  seat: Seat | null;
};

export default function SeatViewer({ sections, seat }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => renderSeatView(canvas, { sections, seat });
    draw();

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [sections, seat]);

  return (
    <div className="canvas-frame">
      <canvas
        ref={canvasRef}
        className="canvas-surface seat-view-surface"
        role="img"
        aria-label={
          seat
            ? `Simulated view from section ${seat.sectionId}, row ${seat.row}, seat ${seat.number}`
            : 'Seat view preview — select a seat to see the pitch from that spot'
        }
      />
      <div className="canvas-badge">
        {seat ? `Row ${seat.row} · Seat ${seat.number}` : 'No seat selected'}
      </div>
    </div>
  );
}
