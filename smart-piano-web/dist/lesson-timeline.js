export function setupLessonTimeline(panel) {
  const list = panel.querySelector('ol');
  const viewport = list.parentElement;
  const count = panel.querySelector('#follow-count');
  const bar = panel.querySelector('progress');
  let entries = [];
  let priorStep = -1;

  return {
    load(labels) {
      priorStep = -1;
      entries = labels.map((label, index) => {
        const item = document.createElement('li');
        const number = document.createElement('span');
        number.textContent = index + 1;
        const note = document.createElement('strong');
        note.textContent = label;
        item.append(number, note);
        return item;
      });
      list.replaceChildren(...entries);
      viewport.scrollLeft = 0;
      panel.hidden = !entries.length;
    },
    update(step) {
      if (!entries.length || priorStep === step) return;
      const range = Math.min(step, priorStep < 0 ? 0 : priorStep);
      const end = priorStep < 0 ? entries.length : Math.min(entries.length, Math.max(step, priorStep) + 6);
      for (let index = range; index < end; index++) {
        const item = entries[index];
        item.dataset.state = index < step ? 'done' : index === step ? 'current' : index <= step + 4 ? 'next' : 'upcoming';
        if (index === step) item.setAttribute('aria-current', 'step');
        else item.removeAttribute('aria-current');
      }
      count.textContent = `Step ${Math.min(step + 1, entries.length)} of ${entries.length}`;
      bar.value = step / entries.length * 100;
      const current = entries[Math.min(step, entries.length - 1)];
      if (viewport.scrollWidth > viewport.clientWidth) {
        const margin = step > 0 && viewport.clientWidth >= 390 ? entries[step - 1]?.offsetWidth + 6 : 0;
        viewport.scrollLeft = Math.max(0, current.offsetLeft - 7 - margin);
      }
      priorStep = step;
    }
  };
}
