// Mailpit'e düşen e-postalardan bağlantı okur (https://mailpit.axllent.org/docs/api-v1/).
const env = require('./env');

async function api(request, pathAndQuery) {
  const res = await request.get(`${env.MAILPIT_URL}/api/v1${pathAndQuery}`);
  if (!res.ok()) throw new Error(`Mailpit isteği başarısız: ${res.status()} ${pathAndQuery}`);
  return res.json();
}

// Alıcıya gelen en yeni e-postadaki, verilen yolu (ör. /verify-email) içeren bağlantıyı döndürür.
// E-posta gönderimi isteğe göre gecikebildiği için kısa aralıklarla bekler.
async function waitForLink(request, { to, pathPart, after = 0, timeoutMs = 10_000 }) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const list = await api(request, `/search?query=${encodeURIComponent(`to:"${to}"`)}&limit=10`);
    for (const summary of list.messages || []) {
      if (new Date(summary.Created).getTime() < after) continue;
      const message = await api(request, `/message/${summary.ID}`);
      const match = (message.Text || '').match(new RegExp(`https?://\\S*${pathPart}\\?token=[^\\s]+`));
      if (match) return match[0];
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`${to} adresine ${pathPart} bağlantısı içeren e-posta gelmedi.`);
}

function tokenOf(link) {
  return new URL(link).searchParams.get('token');
}

module.exports = { waitForLink, tokenOf };
