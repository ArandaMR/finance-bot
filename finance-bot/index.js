require("dotenv").config();
const TelegramBot = require("node-telegram-bot-api");

const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });

bot.on("message", (msg) => {
  const chatId = msg.chat.id;

  if (msg.text === "/start") {
    bot.sendMessage(chatId, "Bot keuangan kamu sudah aktif 💰");
  }

  if (msg.text?.startsWith("/income")) {
    bot.sendMessage(chatId, "Income diterima ✅");
  }

  if (msg.text?.startsWith("/expense")) {
    bot.sendMessage(chatId, "Expense diterima ✅");
  }
});