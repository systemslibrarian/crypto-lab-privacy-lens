import { expect, test } from '@playwright/test';
import { boot } from './gate';

const dois = ['10.1007/978-3-540-40061-5_27', '10.1109/TIT.1985.1057074', '10.1007/978-3-642-31585-5_48', '10.1007/978-3-319-24858-5_11', '10.1145/2810103.2813605'];

test('Further reading is initially visible outside main with pinned links in order', async ({ page }) => {
  await boot(page, 'dark');
  const section = page.locator('#further-reading');
  await expect(section).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Further reading' })).toBeVisible();
  expect(await section.evaluate((node) => node.closest('main'))).toBeNull();
  await expect(section.locator('li')).toHaveCount(6);
  // The NDSS paper has no DOI: its official copy is linked instead, first, as the reading order puts it.
  await expect(section.locator('li').first().locator('a')).toHaveAttribute('href', 'https://www.ndss-symposium.org/wp-content/uploads/2017/09/nara.pdf');
  const links = section.locator('a[href^="https://doi.org/"]');
  await expect(links).toHaveCount(dois.length);
  expect(await links.evaluateAll((nodes) => nodes.map((node) => ({ text: node.textContent, href: (node as HTMLAnchorElement).href })))).toEqual(
    dois.map((doi) => ({ text: `doi:${doi}`, href: `https://doi.org/${doi}` })),
  );

  await page.getByRole('tab', { name: 'Challenge', exact: true }).click();
  await expect(page.locator('#challenge')).toBeVisible();
  await expect(section).toBeVisible();
});
