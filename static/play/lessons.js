// The guided tour (tour/*.html, made from lessons/ by gen/site.nox): which
// lessons are done and what was written in them, kept in this browser, and
// what a lesson does with its program besides running it (play.js does
// that).
{
  const $ = id => document.getElementById(id);
  // { done: { hello: true }, code: { hello: { from: "...", text: "..." } } }: what was
  // written, and the program it began as (a lesson that changed begins anew)
  let kept = { done: {}, code: {} };
  try {
    const was = JSON.parse(localStorage.getItem('nox-tour'));
    if (was) kept = { done: was.done || {}, code: was.code || {} };
  } catch {}
  const keep = () => { try { localStorage.setItem('nox-tour', JSON.stringify(kept)); } catch {} };

  const items = [...document.querySelectorAll('.lesson-list li')];
  function tick() {
    for (const li of items) {
      const done = !!kept.done[li.dataset.lesson];
      li.classList.toggle('done', done);
      li.firstElementChild.title = done ? 'Done' : '';
    }
  }
  tick();

  // the page of the tour: its button goes on where the reader was
  const start = $('tour-start');
  if (start && items.some(li => li.classList.contains('done'))) {
    const next = items.find(li => !li.classList.contains('done'));
    if (next) {
      const link = next.firstElementChild;
      start.href = link.href;
      start.textContent = `Go on with lesson ${items.indexOf(next) + 1}: ${link.textContent}`;
    } else start.textContent = 'Start again from the first lesson';
  }

  const main = document.querySelector('main.lesson');
  if (main) {
    const name = main.dataset.lesson, src = $('play-src'), said = $('lesson-said'), show = $('lesson-show');
    const begin = src.defaultValue, solution = show && $('lesson-solution').defaultValue;
    const output = $('lesson-output'), next = main.querySelector('.next');
    // `main` and the tests by name, comments and spaces aside: where the
    // exercise leaves them alone, so must the reader, or it could be passed
    // by changing what is asked
    const code = text => text.replace(/\/\/.*$/gm, '');
    const fixed = text => new Map([...code(text).matchAll(/^(main|test\w*) :=[^]*?^\};/gm)].map(m => [m[1], m[0].replace(/\s+/g, '')]));
    const before = fixed(begin), after = fixed(solution || '');
    const keeps = [...before.keys()].filter(k => before.get(k) === after.get(k));
    const uses = main.dataset.uses;
    // what is still wrong with a program that printed the right thing
    const good = output ? "That's the output" : 'The tests pass';
    const missing = (text, warnings) => {
      const now = fixed(text), changed = keeps.find(k => now.get(k) !== before.get(k));
      if (changed) return `${good}, but leave ${changed} as it was: the exercise is in the rest of the program.`;
      if (uses && !code(text).includes(uses)) return `${good}. Now do it with ${uses}.`;
      if (warnings) return `${good}, but the compiler still warns about something. Its message is above the output.`;
      return '';
    };
    let own = null;                        // the reader's program, while the solution shows
    let replace = () => {};
    const done = () => { kept.done[name] = true; keep(); tick(); if (next) next.classList.add('ready'); };
    if (kept.done[name] && next) next.classList.add('ready');
    // nothing to do here: opening it is enough
    if (!show) done();

    const say = (text, right) => {
      said.hidden = false;
      said.classList.toggle('right', right);
      said.textContent = text;
      if (right && next) {
        const link = next.cloneNode(true);
        link.className = '';
        said.append(' ', link);
      }
    };
    if (show) show.addEventListener('click', () => {
      const back = own;
      if (back === null) { own = src.value; replace(solution); show.textContent = 'My answer'; }
      else { own = null; replace(back); show.textContent = 'Solution'; }
      said.hidden = true;
    });
    $('lesson-reset').addEventListener('click', () => {
      own = null;
      if (show) show.textContent = 'Solution';
      replace(begin);
      said.hidden = true;
    });
    window.noxLesson = {
      first: () => kept.code[name]?.from === begin ? kept.code[name].text : begin,
      editor(put) { replace = put; },
      changed(text) {
        if (own !== null) return;          // the solution isn't the reader's
        if (text === begin) delete kept.code[name]; else kept.code[name] = { from: begin, text };
        keep();
      },
      running() { said.hidden = true; },
      // whether what ran is what the lesson asks for
      ran(well, printed, warnings) {
        if (!show) return true;
        const same = well && (!output || printed.trimEnd() === output.textContent.trimEnd());
        const wrong = same ? missing(src.value, warnings) : '';
        const right = same && !wrong;
        if (wrong) say(wrong, false);
        else if (right) { done(); say(output ? "Right, that's it." : 'Right, every test passes.', true); }
        else if (well) say('Not yet: compare it with what the lesson says it should print.', false);
        return right;
      },
    };
  }
}
