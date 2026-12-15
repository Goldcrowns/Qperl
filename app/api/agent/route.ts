// app/api/agent/route.ts
import { convertToModelMessages, stepCountIs, streamText, validateUIMessages, type LanguageModel } from 'ai';
import { z } from 'zod';
import { agent } from '@/lib/agent';

export const maxDuration = 30;

const requestSchema = z.object({
  messages: z.array(z.unknown()).min(1).max(40)
});

export async function POST(req: Request) {
  try {
    const contentLength = Number(req.headers.get('content-length') ?? 0);
    if (contentLength > 96_000) {
      return Response.json({ error: 'İstek çok büyük.' }, { status: 413 });
    }

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return Response.json({ error: 'Geçersiz istek gövdesi.' }, { status: 400 });
    }

    if (new TextEncoder().encode(JSON.stringify(body)).byteLength > 96_000) {
      return Response.json({ error: 'İstek çok büyük.' }, { status: 413 });
    }

    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: 'Mesaj biçimi geçersiz.' }, { status: 400 });
    }

    let messages;
    try {
      messages = await validateUIMessages({
        messages: parsed.data.messages,
        tools: agent.tools
      });
    } catch {
      return Response.json({ error: 'Mesajlar doğrulanamadı.' }, { status: 400 });
    }

    const hasUserMessage = messages.some((message) => message.role === 'user');
    const textLength = messages.reduce((total, message) => {
      if (message.role !== 'user') return total;
      return total + message.parts.reduce((length, part) => {
        return part.type === 'text' ? length + part.text.length : length;
      }, 0);
    }, 0);

    if (!hasUserMessage || textLength > 16_000) {
      return Response.json({ error: 'Mesaj içeriği geçersiz veya sınırı aşıyor.' }, { status: 400 });
    }

    const result = streamText({
      // The Google provider and AI SDK pin different provider type versions in the current lockfile.
      model: agent.model as unknown as LanguageModel,
      system: agent.system,
      messages: await convertToModelMessages(messages),
      tools: agent.tools,
      stopWhen: stepCountIs(5),
      abortSignal: req.signal,
      onError: (error) => {
        console.error('[agent] stream failed:', error);
      }
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    console.error('[agent] request failed:', error);
    return Response.json(
      { error: 'Asistan şu anda yanıt veremiyor.' },
      { status: 500 }
    );
  }
}
