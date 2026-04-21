require("dotenv").config();
const TelegramBot = require("node-telegram-bot-api");
const { google } = require("googleapis");

const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });

const auth = new google.auth.GoogleAuth({
  keyFile: "credentials.json",
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const spreadsheetId = "1Mn5A6PWaUbZnCOUuAJv2h7lb90s6_bDJhhT9Fu-dndQ";

async function appendData(values) {
  const client = await auth.getClient();
  const googleSheets = google.sheets({ version: "v4", auth: client });
  await googleSheets.spreadsheets.values.append({
    spreadsheetId,
    range: "Sheet1!A:G",
    valueInputOption: "USER_ENTERED",
    resource: { values: [values] },
  });
}

async function getRows() {
  const client = await auth.getClient();
  const googleSheets = google.sheets({ version: "v4", auth: client });
  const response = await googleSheets.spreadsheets.values.get({
    spreadsheetId,
    range: "Sheet1!A:G",
  });
  return response.data.values || [];
}

const userState = {};

bot.on("message", async (msg) => {
  const chatId = msg.chat.id;
  const text = msg.text;
  if (!text) return;

  const parts = text.split(" ");
  const command = parts[0];
  const date = new Date().toISOString().split("T")[0];

  if (text === "/start") {
    bot.sendMessage(chatId,
      "Halo! Bot keuangan siap digunakan 💰\n\n" +
      "💳 Dompet: BCA | SeaBank | Cash\n\n" +
      "📌 Command:\n" +
      "/income — catat pemasukan\n" +
      "/expense — catat pengeluaran\n" +
      "/saldo — cek saldo per dompet\n" +
      "/history — 5 transaksi terakhir\n" +
      "/bulanan — rekap bulan ini\n" +
      "/pendapatan — rincian income bulan ini"
    );
    return;
  }

  if (command === "/income") {
    const amount = parts[1];
    const category = parts[2] || "-";
    const note = parts.slice(3).join(" ") || "-";

    if (!amount || isNaN(amount)) {
      return bot.sendMessage(chatId, "⚠️ Format: /income [jumlah] [kategori] [catatan]\nContoh: /income 100000 gaji kerja");
    }

    userState[chatId] = { type: "income", amount, category, note, date };

    bot.sendMessage(chatId, `Masuk ke dompet mana? 💳`, {
      reply_markup: {
        inline_keyboard: [[
          { text: "🏦 BCA", callback_data: "wallet_income_bca" },
          { text: "🌊 SeaBank", callback_data: "wallet_income_seabank" },
          { text: "💵 Cash", callback_data: "wallet_income_cash" }
        ]]
      }
    });
    return;
  }

  if (command === "/expense") {
    const amount = parts[1];
    const category = parts[2] || "-";
    const note = parts.slice(3).join(" ") || "-";

    if (!amount || isNaN(amount)) {
      return bot.sendMessage(chatId, "⚠️ Format: /expense [jumlah] [kategori] [catatan]\nContoh: /expense 50000 makan siang");
    }

    userState[chatId] = { type: "expense", amount, category, note, date };

    bot.sendMessage(chatId, `Bayar pakai dompet mana? 💳`, {
      reply_markup: {
        inline_keyboard: [[
          { text: "🏦 BCA", callback_data: "wallet_expense_bca" },
          { text: "🌊 SeaBank", callback_data: "wallet_expense_seabank" },
          { text: "💵 Cash", callback_data: "wallet_expense_cash" }
        ]]
      }
    });
    return;
  }

  if (command === "/saldo") {
    const rows = await getRows();
    const wallets = { bca: 0, seabank: 0, cash: 0 };

    rows.forEach((row) => {
      const type = row[1];
      const amount = parseInt(row[2]) || 0;
      const wallet = (row[5] || "").toLowerCase();
      if (!wallets.hasOwnProperty(wallet)) return;
      if (type === "income") wallets[wallet] += amount;
      if (type === "expense") wallets[wallet] -= amount;
    });

    const total = wallets.bca + wallets.seabank + wallets.cash;

    bot.sendMessage(chatId,
      `💰 *Saldo per Dompet*\n\n` +
      `🏦 BCA: Rp ${wallets.bca.toLocaleString()}\n` +
      `🌊 SeaBank: Rp ${wallets.seabank.toLocaleString()}\n` +
      `💵 Cash: Rp ${wallets.cash.toLocaleString()}\n` +
      `━━━━━━━━━━━━━━\n` +
      `💎 Total Semua: Rp ${total.toLocaleString()}`,
      { parse_mode: "Markdown" }
    );
    return;
  }

  if (command === "/history") {
    const rows = await getRows();
    const data = rows.filter(row => row[1] === "income" || row[1] === "expense");
    const last5 = data.slice(-5).reverse();

    if (last5.length === 0) {
      return bot.sendMessage(chatId, "📋 Belum ada transaksi.");
    }

    let message = `📋 *5 Transaksi Terakhir*\n\n`;
    last5.forEach((row, i) => {
      const emoji = row[1] === "income" ? "💰" : "💸";
      const wallet = row[5] || "-";
      message += `${i + 1}. ${emoji} ${row[1].toUpperCase()} — ${wallet.toUpperCase()}\n`;
      message += `   📅 ${row[0]} | Rp ${parseInt(row[2]).toLocaleString()}\n`;
      message += `   🏷️ ${row[3]} — ${row[4]}\n\n`;
    });

    bot.sendMessage(chatId, message, { parse_mode: "Markdown" });
    return;
  }

  if (command === "/bulanan") {
    const rows = await getRows();
    const now = new Date();
    const bulanIni = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const data = rows.filter(row => row[0] && row[0].startsWith(bulanIni));

    let totalIncome = 0;
    let totalExpense = 0;
    const wallets = { bca: 0, seabank: 0, cash: 0 };
    const kategoriExpense = {};

    data.forEach((row) => {
      const amount = parseInt(row[2]) || 0;
      const wallet = (row[5] || "").toLowerCase();

      if (row[1] === "income") {
        totalIncome += amount;
        if (wallets.hasOwnProperty(wallet)) wallets[wallet] += amount;
      }
      if (row[1] === "expense") {
        totalExpense += amount;
        if (wallets.hasOwnProperty(wallet)) wallets[wallet] -= amount;
        const kat = row[3] || "-";
        kategoriExpense[kat] = (kategoriExpense[kat] || 0) + amount;
      }
    });

    let message = `📊 *Rekap Bulan ${bulanIni}*\n\n`;
    message += `✅ Income: Rp ${totalIncome.toLocaleString()}\n`;
    message += `💸 Expense: Rp ${totalExpense.toLocaleString()}\n`;
    message += `━━━━━━━━━━━━━━\n`;
    message += `💵 Saldo: Rp ${(totalIncome - totalExpense).toLocaleString()}\n\n`;
    message += `💳 *Saldo per Dompet bulan ini:*\n`;
    message += `   🏦 BCA: Rp ${wallets.bca.toLocaleString()}\n`;
    message += `   🌊 SeaBank: Rp ${wallets.seabank.toLocaleString()}\n`;
    message += `   💵 Cash: Rp ${wallets.cash.toLocaleString()}\n`;

    if (Object.keys(kategoriExpense).length > 0) {
      message += `\n📂 *Pengeluaran per Kategori:*\n`;
      Object.entries(kategoriExpense).forEach(([kat, total]) => {
        message += `   • ${kat}: Rp ${total.toLocaleString()}\n`;
      });
    }

    bot.sendMessage(chatId, message, { parse_mode: "Markdown" });
    return;
  }

  if (command === "/pendapatan") {
    const rows = await getRows();
    const now = new Date();
    const bulanIni = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const data = rows.filter(row => row[0] && row[0].startsWith(bulanIni) && row[1] === "income");

    if (data.length === 0) {
      return bot.sendMessage(chatId, "📥 Belum ada pendapatan bulan ini.");
    }

    let totalIncome = 0;
    const kategoriIncome = {};
    const walletIncome = { bca: 0, seabank: 0, cash: 0 };

    data.forEach((row) => {
      const amount = parseInt(row[2]) || 0;
      const kat = row[3] || "-";
      const wallet = (row[5] || "").toLowerCase();

      totalIncome += amount;
      kategoriIncome[kat] = (kategoriIncome[kat] || 0) + amount;
      if (walletIncome.hasOwnProperty(wallet)) walletIncome[wallet] += amount;
    });

    let message = `📥 *Pendapatan Bulan ${bulanIni}*\n\n`;
    message += `💰 Total: Rp ${totalIncome.toLocaleString()}\n`;
    message += `📊 Jumlah transaksi: ${data.length}x\n\n`;

    message += `📂 *Per Kategori:*\n`;
    Object.entries(kategoriIncome).forEach(([kat, total]) => {
      const persen = ((total / totalIncome) * 100).toFixed(1);
      message += `   • ${kat}: Rp ${total.toLocaleString()} (${persen}%)\n`;
    });

    message += `\n💳 *Per Dompet:*\n`;
    message += `   🏦 BCA: Rp ${walletIncome.bca.toLocaleString()}\n`;
    message += `   🌊 SeaBank: Rp ${walletIncome.seabank.toLocaleString()}\n`;
    message += `   💵 Cash: Rp ${walletIncome.cash.toLocaleString()}\n`;

    message += `\n📋 *Detail Transaksi:*\n`;
    data.forEach((row, i) => {
      message += `${i + 1}. ${row[0]} | Rp ${parseInt(row[2]).toLocaleString()} | ${row[3]} | ${(row[5] || "-").toUpperCase()}\n`;
    });

    bot.sendMessage(chatId, message, { parse_mode: "Markdown" });
    return;
  }
});

bot.on("callback_query", async (query) => {
  const chatId = query.message.chat.id;
  const data = query.data;
  const state = userState[chatId];

  if (!state) {
    bot.answerCallbackQuery(query.id);
    return;
  }

  if (data.startsWith("wallet_")) {
    const parts = data.split("_");
    const wallet = parts[2];
    const walletLabel = wallet === "bca" ? "🏦 BCA" : wallet === "seabank" ? "🌊 SeaBank" : "💵 Cash";

    await appendData([state.date, state.type, state.amount, state.category, state.note, wallet]);

    const emoji = state.type === "income" ? "✅" : "💸";
    const typeLabel = state.type === "income" ? "Income" : "Expense";

    bot.editMessageText(
      `${emoji} ${typeLabel} tersimpan!\n` +
      `📅 ${state.date}\n` +
      `💰 Rp ${parseInt(state.amount).toLocaleString()}\n` +
      `🏷️ ${state.category}\n` +
      `💳 ${walletLabel}`,
      { chat_id: chatId, message_id: query.message.message_id }
    );

    delete userState[chatId];
    bot.answerCallbackQuery(query.id);
  }
});