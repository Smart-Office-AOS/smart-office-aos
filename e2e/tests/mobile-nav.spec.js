// #176: telefonda alt sekme çubuğundaki adlar kesilmeden görünür. Her rol kendi ana
// sayfasıyla açılır; sekme adlarının hiçbiri ayrıldığı genişliğe sığmazsa test başarısız olur.
const { test, expect, ACCOUNTS } = require('../support/fixtures');

test.beforeEach(() => {
  test.skip(test.info().project.name !== 'telefon', 'Alt sekme çubuğu yalnızca telefonda görünür.');
});

for (const role of Object.keys(ACCOUNTS)) {
  test(`${role}: alt sekme adları kesilmiyor`, async ({ page, loginAs }) => {
    await loginAs(role);
    const tabs = page.getByRole('navigation', { name: 'Hızlı erişim' });
    await expect(tabs).toBeVisible();
    const clipped = await tabs.locator('.bottom-tabs__item span').evaluateAll((spans) =>
      spans.filter((span) => span.scrollWidth > span.clientWidth).map((span) => span.textContent),
    );
    expect(clipped).toEqual([]);
  });
}
