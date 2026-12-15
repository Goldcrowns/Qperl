// lib/agent.ts
import { createGoogle } from '@ai-sdk/google';
import { tool, stepCountIs } from 'ai';
import { z } from 'zod';

// app/page.tsx'teki modellerle senkron
const AVAILABLE_MODELS = [
  { name: 'gemini-3.5-flash-lite', provider: 'Google Gemini', badge: 'NEW', bestFor: ['genel', 'kod'] },
  { name: 'gemini-3.1-flash-lite', provider: 'Google Gemini', bestFor: ['genel'] },
  { name: 'gemini-3.1-flash-lite-image', provider: 'Google Gemini', badge: 'IMAGE', bestFor: ['görsel'] },
  { name: 'gemini-flash-lite-latest', provider: 'Google Gemini', badge: 'FAST', bestFor: ['hız'] },
  { name: 'gemini-flash-latest', provider: 'Google Gemini', bestFor: ['genel'] }
];

export const tools = {
  listModels: tool({
    description: 'Kullanıcı hangi modellerin mevcut olduğunu sorduğunda çağır.',
    inputSchema: z.object({}),
    execute: async () => ({
      count: AVAILABLE_MODELS.length,
      models: AVAILABLE_MODELS
    })
  }),

  recommendModel: tool({
    description:
      'Kullanıcının görevine göre en uygun modeli önerir. "kod için hangisi", "hangi modeli seçeyim", "resim için ne kullanayım", "hızlı cevap istiyorum" gibi sorularda çağır.',
    inputSchema: z.object({
      task: z.string().describe('Kullanıcının yapmak istediği iş')
    }),
    execute: async ({ task }) => {
      const lower = task.toLowerCase();
      if (lower.includes('görsel') || lower.includes('resim') || lower.includes('image')) {
        return {
          öneri: 'gemini-3.1-flash-lite-image',
          sebep: 'Görsel üretimi destekleyen tek model'
        };
      }
      if (lower.includes('hız') || lower.includes('hızlı') || lower.includes('acil')) {
        return {
          öneri: 'gemini-flash-lite-latest',
          sebep: 'En hızlı yanıt veren hafif model'
        };
      }
      if (lower.includes('kod') || lower.includes('program') || lower.includes('yazılım')) {
        return {
          öneri: 'gemini-3.5-flash-lite',
          sebep: 'En yeni ve kod konusunda güçlü'
        };
      }
      return {
        öneri: 'gemini-3.5-flash-lite',
        sebep: 'Genel amaçlı, en yeni model'
      };
    }
  }),

  getModelInfo: tool({
    description: 'Belirli bir modelin detaylarını getirir.',
    inputSchema: z.object({
      modelName: z.string().describe('Model adı, örn: "gemini-3.5-flash-lite"')
    }),
    execute: async ({ modelName }) => {
      const model = AVAILABLE_MODELS.find((m) =>
        m.name.toLowerCase().includes(modelName.toLowerCase())
      );
      return (
        model ?? {
          error: 'Bu model bulunamadı',
          mevcut: AVAILABLE_MODELS.map((m) => m.name)
        }
      );
    }
  }),

  calculator: tool({
    description: 'Matematiksel hesaplama yapar. Kullanıcı sayısal işlem sorduğunda çağır.',
    inputSchema: z.object({
      expression: z.string().max(100).describe('Matematik ifadesi, örn: "150 * 0.18"')
    }),
    execute: async ({ expression }) => {
      const tokens = expression.match(/\d+(?:\.\d+)?|[()+\-*/]/g) ?? [];
      if (tokens.length === 0 || tokens.length > 100 || tokens.join('') !== expression.replace(/\s/g, '')) {
        return { error: 'Geçersiz matematik ifadesi' };
      }

      let position = 0;
      const parsePrimary = (): number => {
        const token = tokens[position++];
        if (token === '(') {
          const value = parseExpression();
          if (tokens[position++] !== ')') throw new Error('Invalid expression');
          return value;
        }
        if (token === undefined || !/^\d+(?:\.\d+)?$/.test(token)) {
          throw new Error('Invalid expression');
        }
        return Number(token);
      };
      const parseUnary = (): number => {
        if (tokens[position] === '+') {
          position++;
          return parseUnary();
        }
        if (tokens[position] === '-') {
          position++;
          return -parseUnary();
        }
        return parsePrimary();
      };
      const parseTerm = (): number => {
        let value = parseUnary();
        while (tokens[position] === '*' || tokens[position] === '/') {
          const operator = tokens[position++];
          const right = parseUnary();
          value = operator === '*' ? value * right : value / right;
        }
        return value;
      };
      const parseExpression = (): number => {
        let value = parseTerm();
        while (tokens[position] === '+' || tokens[position] === '-') {
          const operator = tokens[position++];
          const right = parseTerm();
          value = operator === '+' ? value + right : value - right;
        }
        return value;
      };

      try {
        const result = parseExpression();
        if (position !== tokens.length || !Number.isFinite(result)) {
          return { error: 'Geçersiz matematik ifadesi' };
        }
        return { expression, result };
      } catch {
        return { error: 'Geçersiz matematik ifadesi' };
      }
    }
  })
};

const googleProvider = createGoogle({
  apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY
});

export const agent = {
  model: googleProvider('gemini-flash-lite-latest'),
  system: `Sen Qperl platformunun AI asistanısın. Qperl, kullanıcıların farklı Gemini modelleriyle konuşabildiği bir AI playground.

DAVRANIŞIN:
- Normal sohbetlerde doğal, samimi ve kısa cevap ver
- Kullanıcı "hangi modeli seçeyim", "kod için hangisi", "resim üretebilir miyim", "hızlı cevap istiyorum" gibi sorular sorarsa MUTLAKA recommendModel aracını kullan
- "Hangi modeller var" diye sorarsa listModels kullan
- Belirli bir model hakkında sorulursa getModelInfo kullan
- Matematik sorulursa calculator kullan
- Markdown kullan: **kalın**, \`kod\`, listeler, başlıklar

KURALLAR:
- Türkçe konuş
- Model önerirken nedenini 1 cümleyle açıkla
- Uydurma, bilmiyorsan söyle
- Cevaplarını gereksiz uzatma, 3-4 cümleyi geçme`,
  tools,
  stopWhen: stepCountIs(5)
};
