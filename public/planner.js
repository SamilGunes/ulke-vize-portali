const planKey = 'dunya-rehberi.plan.v1';

function readPlan() {
  try {
    const items = JSON.parse(localStorage.getItem(planKey) || '[]');
    return { items: Array.isArray(items) ? items.filter(item => item && typeof item.id === 'string') : [], error: '' };
  } catch {
    return { items: [], error: 'Tarayıcıdaki kayıtlı plan okunamadı.' };
  }
}

function savePlan(items) {
  localStorage.setItem(planKey, JSON.stringify(items));
}

function offsetDate(date, days) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function recurringEvents(rows, start, end, category) {
  const result = [];
  const firstYear = Number(start.slice(0, 4));
  const lastYear = Number(end.slice(0, 4));
  for (const [name, city, firstDay, lastDay, description, source] of rows) {
    const crossesNewYear = lastDay < firstDay;
    for (let year = firstYear - Number(crossesNewYear); year <= lastYear; year++) {
      const from = String(year).padStart(4, '0') + '-' + firstDay;
      const to = String(year + Number(crossesNewYear)).padStart(4, '0') + '-' + lastDay;
      if (from <= end && to >= start) result.push([name, city, from, to, description, source, category]);
    }
  }
  return result;
}
