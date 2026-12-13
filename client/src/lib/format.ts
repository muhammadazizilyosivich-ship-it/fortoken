export const formatMoney = (cents: number): string =>
  `$${(Math.round(cents) / 100).toFixed(2)}`;

export const formatDate = (iso: string): string => {
  if (!iso) return 'Date to be announced';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Date to be announced';
  return date.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const formatNumber = (value: number): string => value.toLocaleString();

export const formatDistance = (metres: number): string => `${metres.toFixed(0)} m`;
