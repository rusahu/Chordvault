/* global window */
const assert = require('node:assert/strict');

async function checkActionBar(bar, expectedCount) {
  const { controls, touch } = await bar.evaluate(root => ({
    touch: window.matchMedia('(pointer: coarse)').matches,
    controls: Array.from(root.querySelectorAll('button, a, input[type=search]'))
      .filter(el => el.offsetHeight && !el.matches('.card-primary-action, .mantine-Input-section button'))
      .map(el => {
        const label = el.querySelector('.mantine-Button-label');
        const { left, right } = el.getBoundingClientRect();
        return {
          name: el.getAttribute('aria-label') || el.textContent.trim(),
          width: el.offsetWidth, height: el.offsetHeight,
          clipped: left < -1 || right > window.innerWidth + 1 ||
            (label && (label.scrollWidth > label.clientWidth + 1 || label.scrollHeight > label.clientHeight + 1)),
        };
      }),
  }));
  const details = JSON.stringify(controls);
  if (expectedCount) assert.equal(controls.length, expectedCount, details);
  assert.ok(controls.length && controls.every(c => c.height === controls[0].height), 'Uneven actions: ' + details);
  for (const c of controls) {
    assert.ok(!c.clipped, 'Clipped action: ' + details);
    if (touch) assert.ok(Math.min(c.width, c.height) >= 44, 'Small touch target: ' + details);
  }
}

module.exports = { checkActionBar };
