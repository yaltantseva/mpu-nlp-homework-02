import { createServer } from 'node:http';

const port = 5555;
const maxBodyBytes = 1024 * 1024;
const upstreamTimeoutMs = 60_000;

const apiKey = process.env.API_KEY?.trim();
const baseUrl = process.env.BASE_URL?.trim();
const model = process.env.MODEL?.trim();

if (!apiKey || !baseUrl || !model) {
  console.error('Укажите API_KEY, BASE_URL и MODEL в переменных окружения.');
  process.exit(1);
}

const endpoint = URL.parse(baseUrl);
if (!endpoint || !['http:', 'https:'].includes(endpoint.protocol) ||
    endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
  console.error('BASE_URL должен содержать базовый HTTP(S)-адрес API.');
  process.exit(1);
}
endpoint.pathname = endpoint.pathname.replace(/\/+$/, '') + '/chat/completions';

function sendJson(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

async function handleAsk(request, response) {
  if (request.url?.split('?')[0] !== '/ask') {
    sendJson(response, 404, { error: 'Эндпоинт не найден.' });
    return;
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST');
    sendJson(response, 405, { error: 'Используйте POST.' });
    return;
  }

  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) {
      request.resume();
      sendJson(response, 413, { error: 'Тело запроса превышает 1 МиБ.' });
      return;
    }
    chunks.push(chunk);
  }

  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    sendJson(response, 400, { error: 'Тело запроса должно быть корректным JSON.' });
    return;
  }
  if (typeof data?.query !== 'string' || !data.query.trim()) {
    sendJson(response, 400, { error: 'Поле query должно быть непустой строкой.' });
    return;
  }

  const signal = AbortSignal.timeout(upstreamTimeoutMs);
  try {
    const completion = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: data.query }],
      }),
      redirect: 'error',
      signal,
    });

    if (!completion.ok) {
      await completion.body?.cancel();
      sendJson(response, 502, { error: 'API модели вернуло ошибку.' });
      return;
    }

    const result = await completion.json();
    const answer = result?.choices?.[0]?.message?.content;
    if (typeof answer !== 'string') {
      sendJson(response, 502, { error: 'В ответе API модели отсутствует текст.' });
      return;
    }
    sendJson(response, 200, { answer });
  } catch {
    if (signal.aborted) {
      sendJson(response, 504, { error: 'Истекло время ожидания ответа модели.' });
    } else {
      sendJson(response, 502, { error: 'Не удалось получить ответ от API модели.' });
    }
  }
}

const server = createServer((request, response) => {
  handleAsk(request, response).catch(() => {
    if (!response.destroyed && !response.headersSent) {
      sendJson(response, 500, { error: 'Внутренняя ошибка сервиса.' });
    }
  });
});

server.listen(port, '0.0.0.0', () => {
  console.log(`Микросервис слушает порт ${port}.`);
});
