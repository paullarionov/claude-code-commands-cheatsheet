// The "Retake plan" form on the exam pages (/exams/<code>/), built by scripts/build-exams.mjs.
// Everything runs in the browser: nothing is sent and nothing is stored.
// Each domain loses weight x (100 - percent correct) / 100 points of the exam; the plan starts with the domain that lost the most.
(function () {
  const form = document.getElementById('retake-form');
  const result = document.getElementById('retake-result');
  if (!form || !result) return;
  form.hidden = false;

  const inputs = [...form.querySelectorAll('input[type="number"]')];
  const practice = '/practice/#/' + form.dataset.exam;
  const code = form.dataset.code;

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    for (const c of children) if (c != null) node.append(c);
    return node;
  }
  const list = names => names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  const about = n => n === 0 ? 'none' : n < 1 ? 'less than 1%' : 'about ' + Math.round(n) + '%';

  // Empty or outside 0 to 100: the message under the field, or '' when the value is fine.
  function problem(input) {
    if (input.value.trim() === '' && !input.validity.badInput) return 'Enter the percentage you got right in this domain, from 0 to 100.';
    const n = Number(input.value);
    if (input.validity.badInput || !Number.isFinite(n) || n < 0 || n > 100) return 'Enter a number from 0 to 100.';
    return '';
  }
  function show(input, message) {
    document.getElementById(input.getAttribute('aria-describedby')).textContent = message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  // A field that had an error clears it as soon as its value is fine.
  form.addEventListener('input', event => {
    const input = event.target;
    if (input.getAttribute('aria-invalid') === 'true' && !problem(input)) show(input, '');
  });

  form.addEventListener('submit', event => {
    event.preventDefault();
    const bad = inputs.filter(input => { const m = problem(input); show(input, m); return m; });
    if (bad.length) {
      result.replaceChildren();
      bad[0].focus();
      return;
    }

    const rows = inputs.map((input, i) => {
      const percent = Number(input.value), weight = Number(input.dataset.weight);
      return { i, name: input.dataset.name, percent, weight, lost: weight * (100 - percent) / 100 };
    }).sort((a, b) => b.lost - a.lost || b.weight - a.weight || a.i - b.i);

    // Week 1 takes the top domain, and the second one too unless it lost less than half as much.
    const losing = rows.filter(r => r.lost > 0);
    const first = losing.slice(0, losing.length > 1 && losing[1].lost * 2 >= losing[0].lost ? 2 : 1);

    const items = rows.map((r, k) => {
      const text = r.lost === 0
        ? 'You lost no points here. A quick review before the retake is enough.'
        : (k === 0 ? 'Start here: ' : first.includes(r) ? 'Then this one: ' : 'Review later: ') + about(r.lost) + " of the exam's points were lost in this domain.";
      return el('li', null,
        el('strong', null, r.name),
        el('p', { class: 'meta' }, `Your score ${r.percent}%, weight ${r.weight}% of the exam`),
        el('p', null, text),
        first.includes(r) ? el('p', null, el('a', { href: practice }, `Practise ${code} in the trainer`), ': pick this domain in practice mode.') : null);
    });

    const rest = rows.filter(r => !first.includes(r));
    const schedule = losing.length
      ? el('ol', { class: 'schedule' },
        el('li', null, `Week 1: ${list(first.map(r => r.name))}. Take the course for ${first.length > 1 ? 'them' : 'it'} again and practise only ${first.length > 1 ? 'these domains' : 'this domain'} in the trainer, reading the explanation of every question you miss.`),
        rest.length ? el('li', null, 'Week 2: the other domains, in the order of the list above.') : null,
        el('li', null, 'Then take a timed run in the ', el('a', { href: practice }, "trainer's exam mode"), ' before you book the retake.'))
      : el('p', null, 'You lost no points in any domain. Take a timed run in the ', el('a', { href: practice }, "trainer's exam mode"), ' before you book the retake.');

    result.replaceChildren(
      el('h3', null, 'Your retake plan'),
      el('ol', { class: 'plan' }, ...items),
      el('h3', null, 'Schedule'),
      schedule,
      el('p', { class: 'note' }, 'Before you book, check how long you have to wait between attempts in ',
        el('a', { href: '/blog/claude-certification-retake-renewal-passing-score.html' }, 'Claude certification retakes, renewal and passing score'), '.'));
  });
})();
