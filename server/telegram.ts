import type { PaymentRecord } from './types.ts';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function getTelegramEnv() {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() || '';
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() || '';
  const webhookSecret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() || '';
  const autoPaymentSecret = process.env.PAYMENT_WEBHOOK_SECRET?.trim() || '';
  return {
    token,
    adminChatId,
    webhookSecret,
    autoPaymentSecret,
  };
}

export function getTelegramStatus() {
  const env = getTelegramEnv();
  return {
    tokenConfigured: Boolean(env.token),
    adminChatConfigured: Boolean(env.adminChatId),
    webhookSecretConfigured: Boolean(env.webhookSecret),
    autoPaymentSecretConfigured: Boolean(env.autoPaymentSecret),
    ready: Boolean(env.token && env.adminChatId),
  };
}

async function callTelegramApi(
  method: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; description?: string; result?: unknown }> {
  const { token } = getTelegramEnv();
  if (!token) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN serverda sozlanmagan.' };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: unknown;
    };
    return {
      ok: Boolean(data.ok),
      description: data.description,
      result: data.result,
    };
  } catch (err) {
    return {
      ok: false,
      description: err instanceof Error ? err.message : 'Telegram API bilan bog‘lanib bo‘lmadi.',
    };
  }
}

export async function notifyAdminPaymentViaTelegram(
  payment: PaymentRecord,
  planName: string
): Promise<boolean> {
  const { token, adminChatId } = getTelegramEnv();
  if (!token || !adminChatId) return false;

  const amountFormatted = `${new Intl.NumberFormat('uz-UZ').format(payment.amountUzs).replace(/,/g, ' ')} so‘m`;
  const text = [
    `<b>💳 Yangi to‘lov so‘rovi — Hujjat AI</b>`,
    ``,
    `<b>Kod:</b> <code>${escapeHtml(payment.referenceCode)}</code>`,
    `<b>Foydalanuvchi:</b> ${escapeHtml(payment.userName)}`,
    `<b>Email:</b> ${escapeHtml(payment.userEmail)}`,
    `<b>Tarif:</b> ${escapeHtml(planName)}`,
    `<b>Summa:</b> <b>${escapeHtml(amountFormatted)}</b>`,
    `<b>Usul:</b> ${escapeHtml(payment.method.toUpperCase())}`,
    payment.note ? `<b>Izoh:</b> ${escapeHtml(payment.note)}` : '',
    ``,
    `Pul kartaga tushgan bo‘lsa, pastdagi tugma orqali tasdiqlang — tarif darhol avtomatik faollashadi:`,
  ]
    .filter(Boolean)
    .join('\n');

  const res = await callTelegramApi('sendMessage', {
    chat_id: adminChatId,
    text,
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ Tasdiqlash', callback_data: `approve:${payment.id}` },
          { text: '❌ Rad etish', callback_data: `reject:${payment.id}` },
        ],
      ],
    },
  });
  return res.ok;
}

export async function sendTelegramMessage(chatId: string | number, text: string): Promise<boolean> {
  const res = await callTelegramApi('sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
  });
  return res.ok;
}

export async function answerTelegramCallback(callbackQueryId: string, text: string): Promise<void> {
  await callTelegramApi('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
    show_alert: false,
  });
}

export async function editTelegramMessageText(
  chatId: string | number,
  messageId: number,
  text: string
): Promise<void> {
  await callTelegramApi('editMessageText', {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: 'HTML',
  });
}

export async function sendTelegramTestMessage(): Promise<{ ok: boolean; description?: string }> {
  const { adminChatId } = getTelegramEnv();
  if (!adminChatId) {
    return { ok: false, description: 'TELEGRAM_ADMIN_CHAT_ID serverda kiritilmagan.' };
  }
  const res = await callTelegramApi('sendMessage', {
    chat_id: adminChatId,
    text: '<b>✅ Hujjat AI Telegram bot ulandi!</b>\n\nYangi to‘lov so‘rovlari shu yerga tasdiqlash tugmalari bilan keladi.',
    parse_mode: 'HTML',
  });
  return { ok: res.ok, description: res.description };
}

export async function registerTelegramWebhook(
  webhookUrl: string
): Promise<{ ok: boolean; description?: string }> {
  const { webhookSecret } = getTelegramEnv();
  const payload: Record<string, unknown> = {
    url: webhookUrl,
    allowed_updates: ['message', 'callback_query'],
  };
  if (webhookSecret) {
    payload.secret_token = webhookSecret;
  }
  const res = await callTelegramApi('setWebhook', payload);
  return { ok: res.ok, description: res.description };
}
