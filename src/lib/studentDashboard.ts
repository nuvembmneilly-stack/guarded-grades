export function sortSubjectsByLastAccess(subjects: Array<{ lastAccessedAt?: string | null }>) {
  return [...subjects].sort((a, b) => {
    const aDate = a.lastAccessedAt ? new Date(a.lastAccessedAt).getTime() : 0;
    const bDate = b.lastAccessedAt ? new Date(b.lastAccessedAt).getTime() : 0;
    return bDate - aDate;
  });
}

export function getUpcomingTimelineItems(items: Array<{ start_date?: string | null; end_date?: string | null; title?: string; type?: string; subjects?: { name?: string } }>) {
  const now = new Date();
  const nextWeek = new Date(now);
  nextWeek.setDate(nextWeek.getDate() + 7);
  const earliestAllowed = new Date(now);
  earliestAllowed.setSeconds(earliestAllowed.getSeconds() - 1);

  return (items || [])
    .filter((item) => {
      const start = item.start_date ? new Date(item.start_date) : null;
      if (!start || Number.isNaN(start.getTime())) return false;
      return start >= earliestAllowed && start <= nextWeek;
    })
    .map((item) => ({
      ...item,
      subjectName: item.subjects?.name || "Sem disciplina",
      dateLabel: item.start_date ? new Date(item.start_date).toLocaleDateString("pt-PT") : "—",
      kind: item.type === "assessment" ? "Avaliação" : "Atividade",
    }))
    .sort((a, b) => new Date(a.start_date || 0).getTime() - new Date(b.start_date || 0).getTime());
}
