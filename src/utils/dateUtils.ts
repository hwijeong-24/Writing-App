export function getTodayDateString(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateString(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function formatDiaryDateLong(dateStr: string): string {
  return parseDateString(dateStr).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function formatDiaryDateShort(dateStr: string): string {
  return parseDateString(dateStr).toLocaleDateString('en-US', {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatMonthTitle(year: number, monthZeroIndexed: number): string {
  return new Date(year, monthZeroIndexed, 1).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
  });
}

export function toDateString(year: number, monthZeroIndexed: number, day: number): string {
  return `${year}-${String(monthZeroIndexed + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export interface CalendarCell {
  dateStr: string | null;
  dayNumber: number | null;
}

export function buildMonthCells(year: number, monthZeroIndexed: number): CalendarCell[] {
  const firstDayOfWeek = new Date(year, monthZeroIndexed, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(year, monthZeroIndexed + 1, 0).getDate();
  const cells: CalendarCell[] = [];

  for (let i = 0; i < firstDayOfWeek; i++) {
    cells.push({ dateStr: null, dayNumber: null });
  }
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push({
      dateStr: toDateString(year, monthZeroIndexed, day),
      dayNumber: day,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateStr: null, dayNumber: null });
  }
  return cells;
}
