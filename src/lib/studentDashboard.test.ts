// studentDashboard.ts
interface Subject {
  id: string;
  name: string;
  lastAccessedAt: string | null;
}

interface TimelineItem {
  id: string;
  title: string;
  start_date: string;
  subjects: { name: string };
  type: string;
  description?: string;
}

export function sortSubjectsByLastAccess(subjects: Subject[]): Subject[] {
  return [...subjects].sort((a, b) => {
    if (!a.lastAccessedAt && !b.lastAccessedAt) return 0;
    if (!a.lastAccessedAt) return 1;
    if (!b.lastAccessedAt) return -1;
    return new Date(b.lastAccessedAt).getTime() - new Date(a.lastAccessedAt).getTime();
  });
}

export function getUpcomingTimelineItems(items: TimelineItem[]): any[] {
  const now = new Date();
  const sevenDaysFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  return items
    .filter(item => {
      const date = new Date(item.start_date);
      return !isNaN(date.getTime()) && date >= now && date <= sevenDaysFromNow;
    })
    .sort((a, b) => new Date(a.start_date).getTime() - new Date(b.start_date).getTime())
    .map(item => ({
      ...item,
      subject: item.subjects.name,
      daysUntil: Math.ceil((new Date(item.start_date).getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
    }));
}