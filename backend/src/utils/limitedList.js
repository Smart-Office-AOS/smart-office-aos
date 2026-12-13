// Sayfalaması olmayan, sabit sınırlı listeler (H9-8, #172). Sorgu sınırdan bir fazla kayıt ister
// (take: limit + 1); fazlası geldiyse liste sınırda kesilir ve yanıtta truncated: true döner.
// Arayüz bu durumda listenin eksik olduğunu gösterir. Yanıt: { data, truncated, limit }.
function limitedList(rows, limit, map = (row) => row) {
  const truncated = rows.length > limit;
  const kept = truncated ? rows.slice(0, limit) : rows;
  return { data: kept.map(map), truncated, limit };
}

module.exports = { limitedList };
