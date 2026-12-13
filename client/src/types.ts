export type Section = {
  id: string;
  name: string;
  side: string;
  angleStart: number;
  angleEnd: number;
  rows: number;
  seatsPerRow: number;
  rowDepth: number;
  rowRise: number;
  baseHeight: number;
  priceCents: number;
  color: string;
};

export type EventInfo = {
  id: string;
  name: string;
  date: string;
  priceMultiplier: number;
};

export type Seat = {
  id: string;
  sectionId: string;
  row: number;
  number: number;
  x: number;
  y: number;
  z: number;
  priceCents: number;
  status: 'available' | 'sold';
};

export type StadiumSummary = {
  id: string;
  name: string;
  city: string;
  description: string;
  capacity: number;
  sectionCount: number;
  eventCount: number;
  nextEvent: EventInfo | null;
  colors: string[];
  soldSeats: number;
  revenueCents: number;
};

export type StadiumDetail = {
  stadium: {
    id: string;
    name: string;
    city: string;
    description: string;
    capacity: number;
  };
  sections: Section[];
  events: EventInfo[];
  eventId: string | null;
  seats: Seat[];
  stats: {
    capacity: number;
    sold: number;
    available: number;
    revenueCents: number;
  };
};

export type OrderSeat = {
  seatId: string;
  sectionId: string;
  sectionName: string;
  row: number;
  number: number;
  priceCents: number;
};

export type Order = {
  id: string;
  code: string;
  stadiumId: string;
  eventId: string;
  seats: OrderSeat[];
  totalCents: number;
  buyer: { name: string; email: string };
  createdAt: string;
};

export type OrderResponse = {
  order: Order;
  stadium: { id: string; name: string; city: string } | null;
  event: EventInfo | null;
};

export type AdminStadium = StadiumSummary & {
  sections: Section[];
  events: EventInfo[];
};

export type AdminSession = {
  authenticated: boolean;
  needsSetup: boolean;
  usingEnvPassword: boolean;
};
