// #98 — Kiosk ekranında soyadın tamamı gösterilmez
const { shortName } = require('../src/services/kioskService');

describe('kioskService.shortName', () => {
  test.each([
    ['Ayşe Demir', 'Ayşe D.'],
    ['Mehmet Ali İnce', 'Mehmet Ali İ.'],
    ['ali ışık', 'ali I.'],
    ['Cher', 'Cher'],
    ['  ', ''],
  ])('%s -> %s', (input, expected) => {
    expect(shortName(input)).toBe(expected);
  });
});
