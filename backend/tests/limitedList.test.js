const { limitedList } = require('../src/utils/limitedList');

describe('limitedList (H9-8, #172)', () => {
  test('sınırın altında ve sınırda liste kesilmez', () => {
    expect(limitedList([1, 2], 3)).toEqual({ data: [1, 2], truncated: false, limit: 3 });
    expect(limitedList([1, 2, 3], 3)).toEqual({ data: [1, 2, 3], truncated: false, limit: 3 });
  });

  test('sınırdan bir fazla kayıt gelince liste sınırda kesilir ve truncated: true döner', () => {
    expect(limitedList([1, 2, 3, 4], 3)).toEqual({ data: [1, 2, 3], truncated: true, limit: 3 });
  });

  test('dönüştürme yalnızca kalan kayıtlara uygulanır', () => {
    const map = jest.fn((value) => value * 10);
    expect(limitedList([1, 2, 3], 2, map).data).toEqual([10, 20]);
    expect(map).toHaveBeenCalledTimes(2);
  });
});
