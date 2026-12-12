# Домашнее задание № 2. Микросервис для запросов к LLM

Микросервис на Node.js принимает `POST /ask` на порту `5555`, передаёт поле `query` в OpenAI-совместимый API Chat Completions и возвращает текст модели в поле `answer`. Сторонние пакеты не требуются.

## Настройка

Скопируйте `.env.example` в `.env` и заполните параметры своего провайдера.

| Переменная | Значение |
|---|---|
| `API_KEY` | Ключ доступа к API |
| `BASE_URL` | Базовый URL API, например `https://api.openai.com/v1`. Сервис добавляет к нему `/chat/completions`. |
| `MODEL` | Идентификатор модели, доступной по этому ключу |

Файл `.env` исключён из Git и контекста сборки Docker.

## Сборка и запуск

Выполните из папки с `Dockerfile`.

```bash
docker build -t nlp-homework-02 .
docker run --rm --name nlp-homework-02 -p 5555:5555 --env-file .env nlp-homework-02
```

Для локального запуска без Docker используйте Node.js 24.

```bash
node --env-file=.env server.mjs
```

## Проверка

```bash
curl -X POST http://localhost:5555/ask \
  -H 'Content-Type: application/json' \
  -d '{"query":"почему трава зелёная"}'
```

В PowerShell отправьте тот же запрос так.

```powershell
$body = [Text.Encoding]::UTF8.GetBytes('{"query":"почему трава зелёная"}')
Invoke-RestMethod -Uri http://localhost:5555/ask -Method Post `
  -ContentType 'application/json; charset=utf-8' -Body $body
```

При успехе сервис возвращает HTTP `200 OK` и JSON вида `{"answer":"Трава зелёная из-за хлорофилла."}`. Точный текст зависит от модели.

| Статус | Причина |
|---|---|
| `400` | Некорректный JSON или отсутствует непустая строка `query` |
| `404` | Неизвестный путь |
| `405` | Для `/ask` использован метод, отличный от POST |
| `413` | Тело запроса больше 1 МиБ |
| `502` | Ошибка API модели или в его ответе отсутствует текст |
| `504` | Модель не ответила за 60 секунд |
