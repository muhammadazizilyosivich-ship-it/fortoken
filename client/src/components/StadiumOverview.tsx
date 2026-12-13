import { useEffect, useRef } from 'react';
import { pickSection, renderOverview } from '../lib/render';
import type { Seat, Section } from '../types';

type Props = {
  sections: Section[];
  seat: Seat | null;
  onPickSection?: (sectionId: string) => void;
};

export default function StadiumOverview({ sections, seat, onPickSection }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => renderOverview(canvas, { sections, selectedSeat: seat });
    draw();

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [sections, seat]);

  return (
    <div className="canvas-frame overview-frame">
      <canvas
        ref={canvasRef}
        className="canvas-surface overview-surface"
        role="img"
        aria-label="Aerial view of the stadium bowl with the selected seat highlighted"
        onClick={(event) => {
          const canvas = canvasRef.current;
          if (!canvas || !onPickSection) return;
          const sectionId = pickSection(
            canvas,
            sections,
            event.clientX,
            event.clientY,
          );
          if (sectionId) onPickSection(sectionId);
        }}
      />
      <div className="canvas-badge">Click a stand to jump to its seats</div>
    </div>
  );
}
