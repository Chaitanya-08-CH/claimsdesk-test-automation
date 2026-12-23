import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../../src/fixtures/test.ts';
import { buildSummary } from '../../src/report/summary.ts';
import { bugOf, goodInput, result } from '../unit/samples.ts';

// The page this project makes itself, with every state on it.
test.describe('the summary page', { tag: '@a11y' }, () => {
  const html = buildSummary(
    goodInput(
      [result({ status: 'failed' }), result({ status: 'flaky' }), result({ status: 'known' })],
      [
        bugOf(),
        bugOf({ status: 'missed', caughtBy: [] }),
        bugOf({ status: 'invalid', caughtBy: [] }),
      ],
    ),
  );

  test('has no accessibility problem', async ({ page }) => {
    await page.setContent(html);

    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  });

  test('does not scroll sideways on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.setContent(html);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );

    expect(overflow).toBeLessThanOrEqual(0);
  });
});
