import assert from 'node:assert/strict';

const widths = [320, 360, 375, 390, 393, 414, 430, 480, 767, 768, 820, 900, 1024, 1440];
const screenshotWidths = new Set([320, 390, 430, 768, 1440]);
const epsilon = 1;

function contains(outer, inner) {
  return inner.left >= outer.left - epsilon && inner.right <= outer.right + epsilon &&
    inner.top >= outer.top - epsilon && inner.bottom <= outer.bottom + epsilon;
}

function intersects(first, second) {
  return Math.min(first.right, second.right) - Math.max(first.left, second.left) > epsilon &&
    Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > epsilon;
}

// This uses the real Angular page and browser geometry rather than jsdom CSS.
export async function verifyDateFilterLayout({ page, evaluate, viewport, screenshot }) {
  const selector = JSON.stringify('#' + page + '-start-date');
  const read = async () => evaluate(`(() => {
    const form = document.querySelector(${selector}).form;
    const rect = element => {
      const { left, right, top, bottom, width, height } = element.getBoundingClientRect();
      return { left, right, top, bottom, width, height };
    };
    return {
      form: rect(form),
      labels: Array.from(form.querySelectorAll('label'), rect),
      inputs: Array.from(form.querySelectorAll('input[type=date]'), input => ({
        ...rect(input), value: input.value, fontSize: parseFloat(getComputedStyle(input).fontSize)
      })),
      buttons: Array.from(form.querySelectorAll('button'), rect),
      document: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth
    };
  })()`);

  const setDates = values => evaluate(`(() => {
    document.querySelector(${selector}).form.querySelectorAll('input[type=date]').forEach((input, index) => {
      input.value = ${JSON.stringify(values)}[index];
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  })()`);

  const check = (layout, width, state) => {
    const label = `${page}/${width}/${state}`;
    const { form, labels: [startLabel, endLabel], inputs: [start, end], buttons } = layout;
    assert.ok(layout.document <= layout.client + epsilon, label + ': document overflow');
    assert.ok([startLabel, endLabel, start, end, ...buttons].every(r =>
      r.width > 0 && contains(form, r) && r.left >= -epsilon && r.right <= layout.client + epsilon
    ), label + ': nested control overflow');
    assert.ok(contains(startLabel, start) && contains(endLabel, end), label + ': input outside label');
    assert.ok(!intersects(start, end) && !intersects(startLabel, endLabel), label + ': date controls overlap');
    assert.equal(start.value, state === 'empty' ? '' : '2024-01-02');
    assert.equal(end.value, state === 'empty' ? '' : '2024-12-31');
    if (width < 768) {
      assert.ok(startLabel.bottom <= endLabel.top + epsilon, label + ': mobile date sequence');
      assert.ok([start, end].every(r =>
        Math.abs(r.width - form.width) <= epsilon && r.height >= 44 && r.fontSize >= 16
      ), label + ': mobile date size');
      assert.ok(Math.abs(start.height - end.height) <= epsilon, label + ': inconsistent height');
      assert.ok(buttons.every(r => r.top >= endLabel.bottom - epsilon && r.height >= 44) &&
        Math.abs(buttons[0].top - buttons[1].top) <= epsilon &&
        buttons[0].right <= buttons[1].left + epsilon, label + ': mobile button row');
    } else {
      assert.ok(Math.abs(start.top - end.top) <= epsilon && start.right <= end.left + epsilon,
        label + ': wide date layout');
    }
    console.log('DATE_LAYOUT', label, JSON.stringify(layout));
  };

  const sizes = [...widths.map(width => [width, width < 768 ? 844 : 1000]), [844, 390]];
  for (const [width, height] of sizes) {
    await viewport(width, height);
    for (const state of ['empty', 'filled']) {
      await setDates(state === 'empty' ? ['', ''] : ['2024-01-02', '2024-12-31']);
      await evaluate(`document.querySelector(${selector}).form.scrollIntoView({block: 'center'})`);
      check(await read(), width, state);
      if (screenshotWidths.has(width)) {
        await screenshot(`${page}-dates-${width}-${state}`);
      }
    }
  }

  await viewport(390, 844);
  await evaluate(`document.querySelector(${selector}).focus()`);
  check(await read(), 390, 'focused');
}
