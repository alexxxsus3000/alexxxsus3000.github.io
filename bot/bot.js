// bot/bot.js
// Простой Telegram-бот для запуска Mini App (BubbleQuiz) без сторонних зависимостей

const BOT_TOKEN = process.env.BOT_TOKEN?.trim();
const WEBAPP_URL = process.env.WEBAPP_URL?.trim();

if (!BOT_TOKEN) {
  console.error("[Bot] Не задан BOT_TOKEN в .env");
  process.exit(1);
}

const API_BASE = `https://api.telegram.org/bot${BOT_TOKEN}`;

async function tgRequest(method, payload = {}) {
  const res = await fetch(`${API_BASE}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const data = await res.json();
  if (!data.ok) {
    throw new Error(`Telegram API ${method} failed: ${data.description || res.status}`);
  }
  return data.result;
}

function isValidHttpsUrl(url) {
  return typeof url === "string" && /^https:\/\/.+/i.test(url);
}

async function setupMenuButton() {
  if (!isValidHttpsUrl(WEBAPP_URL)) {
    console.warn(
      "[Bot] WEBAPP_URL не задан или не HTTPS. Кнопка запуска Mini App не активна, пока не укажете https://... в .env"
    );
    return;
  }

  await tgRequest("setChatMenuButton", {
    menu_button: {
      type: "web_app",
      text: "BubbleQuiz",
      web_app: { url: WEBAPP_URL }
    }
  });
  console.log(`[Bot] Кнопка меню настроена -> ${WEBAPP_URL}`);
}

async function handleUpdate(update) {
  const msg = update.message;
  if (!msg?.chat?.id) return;

  const chatId = msg.chat.id;
  const text = String(msg.text || "").trim();

  if (text === "/start" || text.startsWith("/start ")) {
    const welcomeText = [
      "🫧 *BubbleQuiz* — мини-игра, в которой вы собираете свой личный ТОП персонажей и влияете на общий рейтинг!",
      "",
      "*Как играть:*",
      "1️⃣ *Лопайте любимчиков:* нажимайте только на тех героев, которые вам действительно нравятся.",
      "2️⃣ *Золотые дуэли:* когда всплывают два пузыря в золотой рамке, выберите того, кто нравится больше — так строится точный рейтинг.",
      "3️⃣ *3 пропуска:* если одиночный пузырь улетает вверх 3 раза подряд, персонаж выбывает из пула.",
      "4️⃣ *Финиш:* нажмите «Завершить игру», чтобы посмотреть свой ТОП и отправить его в общий рейтинг.",
      "",
      "Жмите кнопку ниже, чтобы начать 👇"
    ].join("\n");

    if (isValidHttpsUrl(WEBAPP_URL)) {
      await tgRequest("sendMessage", {
        chat_id: chatId,
        text: welcomeText,
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: "▶ Начать",
                web_app: { url: WEBAPP_URL }
              }
            ]
          ]
        }
      });
    } else {
      await tgRequest("sendMessage", {
        chat_id: chatId,
        text: `${welcomeText}\n\n⚠️ Мини-приложение ещё не привязано к HTTPS-адресу (WEBAPP_URL в .env).`,
        parse_mode: "Markdown"
      });
    }
  }
}

async function poll() {
  let offset = 0;
  console.log("[Bot] Запущен long-polling...");

  while (true) {
    try {
      const updates = await tgRequest("getUpdates", {
        offset,
        timeout: 30,
        allowed_updates: ["message"]
      });

      for (const upd of updates) {
        offset = upd.update_id + 1;
        await handleUpdate(upd).catch((err) => {
          console.error("[Bot] Ошибка обработки сообщения:", err.message);
        });
      }
    } catch (err) {
      console.error("[Bot] Ошибка polling:", err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

async function main() {
  const me = await tgRequest("getMe");
  console.log(`[Bot] Авторизован как @${me.username}`);
  await setupMenuButton();
  await poll();
}

main().catch((err) => {
  console.error("[Bot] Фатальная ошибка:", err.message);
  process.exit(1);
});
