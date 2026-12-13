import { useMemo } from 'react';
import { formatMoney } from '../lib/format';
import type { Seat, Section } from '../types';

type Props = {
  sections: Section[];
  seats: Seat[];
  activeSectionId: string | null;
  cartIds: Set<string>;
  previewSeatId: string | null;
  onSelectSection: (sectionId: string) => void;
  onToggleSeat: (seat: Seat) => void;
  onPreviewSeat: (seat: Seat) => void;
};

export default function SeatMap({
  sections,
  seats,
  activeSectionId,
  cartIds,
  previewSeatId,
  onSelectSection,
  onToggleSeat,
  onPreviewSeat,
}: Props) {
  const activeSection =
    sections.find((section) => section.id === activeSectionId) ?? sections[0] ?? null;

  const availability = useMemo(() => {
    const map = new Map<string, { available: number; total: number }>();
    for (const section of sections) map.set(section.id, { available: 0, total: 0 });
    for (const seat of seats) {
      const entry = map.get(seat.sectionId);
      if (!entry) continue;
      entry.total += 1;
      if (seat.status === 'available') entry.available += 1;
    }
    return map;
  }, [sections, seats]);

  const rows = useMemo(() => {
    if (!activeSection) return [] as { row: number; seats: Seat[] }[];
    const grouped = new Map<number, Seat[]>();
    for (const seat of seats) {
      if (seat.sectionId !== activeSection.id) continue;
      const list = grouped.get(seat.row) ?? [];
      list.push(seat);
      grouped.set(seat.row, list);
    }
    return [...grouped.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([row, rowSeats]) => ({
        row,
        seats: rowSeats.sort((a, b) => a.number - b.number),
      }));
  }, [seats, activeSection]);

  return (
    <div className="seatmap">
      <div className="section-chips" role="tablist" aria-label="Stadium sections">
        {sections.map((section) => {
          const info = availability.get(section.id) ?? { available: 0, total: 0 };
          const isActive = section.id === activeSection?.id;
          return (
            <button
              key={section.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`section-chip${isActive ? ' is-active' : ''}`}
              style={{ ['--chip-color' as string]: section.color }}
              onClick={() => onSelectSection(section.id)}
            >
              <span className="chip-dot" />
              <span className="chip-name">{section.name}</span>
              <span className="chip-meta">
                {formatMoney(section.priceCents)} · {info.available}/{info.total}
              </span>
            </button>
          );
        })}
      </div>

      {activeSection ? (
        <>
          <div className="pitch-strip" aria-hidden="true">
            <span>Pitch side</span>
          </div>
          <div className="seat-grid-wrap">
            {rows.map(({ row, seats: rowSeats }) => (
              <div className="seat-row" key={row}>
                <span className="row-label">R{row}</span>
                <div className="row-seats">
                  {rowSeats.map((seat) => {
                    const inCart = cartIds.has(seat.id);
                    const isPreview = seat.id === previewSeatId;
                    const sold = seat.status === 'sold';
                    return (
                      <button
                        key={seat.id}
                        type="button"
                        disabled={sold}
                        className={[
                          'seat',
                          sold ? 'is-sold' : '',
                          inCart ? 'is-selected' : '',
                          isPreview ? 'is-preview' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        style={{ ['--seat-color' as string]: activeSection.color }}
                        aria-label={`Section ${activeSection.name}, row ${row}, seat ${seat.number}, ${
                          sold ? 'sold' : formatMoney(seat.priceCents)
                        }`}
                        aria-pressed={inCart}
                        title={`Row ${row} · Seat ${seat.number} · ${formatMoney(seat.priceCents)}`}
                        onMouseEnter={() => !sold && onPreviewSeat(seat)}
                        onFocus={() => !sold && onPreviewSeat(seat)}
                        onClick={() => onToggleSeat(seat)}
                      >
                        {seat.number}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
          <div className="seat-legend">
            <span className="legend-item">
              <i className="legend-swatch legend-available" style={{ ['--seat-color' as string]: activeSection.color }} />
              Available
            </span>
            <span className="legend-item">
              <i className="legend-swatch legend-selected" />
              In your basket
            </span>
            <span className="legend-item">
              <i className="legend-swatch legend-sold" />
              Sold
            </span>
            <span className="legend-hint">Hover a seat to preview the view · click to add</span>
          </div>
        </>
      ) : (
        <p className="muted">This stadium has no sections yet.</p>
      )}
    </div>
  );
}
