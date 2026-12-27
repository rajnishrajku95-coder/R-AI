import 'dotenv/config';
console.log("GEMINI KEY LOADED:", Boolean(process.env.GEMINI_API_KEY));
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ai,
  audioAi,
  detectLanguage,
  formatGeminiError,
  isGeminiConfigured,
  RAI_SYSTEM_INSTRUCTION,
  stripMarkdownForSpeech,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/3gpp',
  'audio/amr',
  'audio/flac',
]);
const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);

interface ChatTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

function normalizeAudioMime(raw: string): string {
  const base = raw.split(';')[0].trim().toLowerCase();
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a') return 'audio/mp4';
  if (base === 'audio/x-aac') return 'audio/aac';
  if (base === 'video/webm') return 'audio/webm';
  if (base === 'video/mp4') return 'audio/mp4';
  return base;
}

async function startServer() {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '20mb' }));
  app.use(
    (
      err: unknown,
      _req: Request,
      res: Response,
      next: (err?: unknown) => void,
    ) => {
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      next(err);
    },
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, configured: isGeminiConfigured() });
  });

  app.post('/api/chat', async (req: Request, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(403).json({
        error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      messages?: any[];
      imageBase64?: string;
      mimeType?: string;
    };
    if (!body || !Array.isArray(body.messages) || body.messages.length === 0) {
      res.status(400).json({ error: 'Messages array is required.' });
      return;
    }

    if (body.messages.length > 50) {
      res.status(400).json({ error: 'Conversation context limit exceeded. Please start a new chat.' });
      return;
    }

    const sanitizedMessages: ChatTurnInput[] = [];
    for (const item of body.messages) {
      if (
        !item ||
        typeof item !== 'object' ||
        !('role' in item) ||
        !('content' in item) ||
        (item.role !== 'user' && item.role !== 'assistant') ||
        typeof item.content !== 'string'
      ) {
        res.status(400).json({ error: 'Invalid message format.' });
        return;
      }
      const trimmed = item.content.trim();
      if (!trimmed) {
        continue;
      }

      const cleanedContent =
        item.role === 'assistant' && trimmed.includes('data:image/')
          ? trimmed.replace(/!\[Generated Image\]\(data:image\/[^)]+\)/g, '[Generated Image]')
          : trimmed;

      if (cleanedContent.length > 20000) {
        res.status(400).json({ error: 'Message exceeds maximum allowed length.' });
        return;
      }
      sanitizedMessages.push({ role: item.role, content: cleanedContent });
    }

    if (sanitizedMessages.length === 0 || sanitizedMessages[sanitizedMessages.length - 1].role !== 'user') {
      res.status(400).json({ error: 'The latest message must be from the user.' });
      return;
    }

    const latestUserMessage = sanitizedMessages[sanitizedMessages.length - 1].content;
    const userLang = detectLanguage(latestUserMessage);

    // Check karein ki user ne photo banane ko kaha hai ya nahi
    const isImageRequest = (text: string) => {
      const lower = text.toLowerCase();
      return (
        lower.includes('photo banao') ||
        lower.includes('image banao') ||
        lower.includes('picture banao') ||
        lower.includes('tasveer banao') ||
        lower.includes('create an image') ||
        lower.includes('create image') ||
        lower.includes('generate image') ||
        lower.includes('generate an image') ||
        lower.includes('draw ')
      );
    };

    if (isImageRequest(latestUserMessage)) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const sendEvent = (payload: Record<string, unknown>) => {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      };

      try {
        const cleanPrompt =
          latestUserMessage
            .replace(
              /photo banao|image banao|picture banao|tasveer banao|create an image of|create image|generate image|generate an image of|ek /gi,
              '',
            )
            .trim() || latestUserMessage;

        const cfAccountId = process.env.CF_ACCOUNT_ID;
        const cfApiToken = process.env.CF_API_TOKEN;
        if (!cfAccountId || !cfApiToken) {
          throw new Error('CF_ACCOUNT_ID ya CF_API_TOKEN Render mein set nahi hai.');
        }

        const cfResponse = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${cfAccountId}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${cfApiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ prompt: cleanPrompt }),
          },
        );

        if (!cfResponse.ok) {
          const errText = await cfResponse.text();
          throw new Error(`Cloudflare Error (${cfResponse.status}): ${errText}`);
        }

        const data = (await cfResponse.json()) as {
          result?: { image?: string };
        };
        const base64Image = data?.result?.image;
        if (!base64Image) {
          throw new Error('Image generate nahi hui, kripya dubara try karein.');
        }

        const dataUrl = `data:image/jpeg;base64,${base64Image}`;

        sendEvent({
          type: 'delta',
          text: `![Generated Image](${dataUrl})\n\nYeh lijiye aapki HD photo!`,
        });
        sendEvent({
          type: 'done',
          detectedLanguage: userLang,
          userLanguage: userLang,
        });
        res.end();
        return;
      } catch (err: any) {
        console.error('Image Generation Error:', err);
        sendEvent({
          type: 'error',
          error: `Photo Error: ${err?.message || 'Kripya dubara koshish karein.'}`,
        });
        res.end();
        return;
      }
    }

    // Agar image upload hui hai toh uska base64 prefix saaf karein
    const rawImage = typeof body.imageBase64 === 'string' ? body.imageBase64 : '';
    const imagePart = rawImage.includes(',') ? rawImage.split(',').pop() ?? '' : rawImage;
    const cleanImageBase64 = imagePart.replace(/\s+/g, '');
    const imageMime =
      typeof body.mimeType === 'string' && body.mimeType.startsWith('image/')
        ? body.mimeType.split(';')[0].trim().toLowerCase()
        : '';

    const hasImage = Boolean(cleanImageBase64 && imageMime);

    const latestContentParts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; data: string; mime_type: string }
    > = [];

    if (hasImage) {
      latestContentParts.push({
        type: 'image',
        data: cleanImageBase64,
        mime_type: imageMime,
      });
    }
    latestContentParts.push({ type: 'text', text: latestUserMessage });

    const interactionInput =
      sanitizedMessages.length === 1 && !hasImage
        ? latestUserMessage
        : sanitizedMessages.map((msg, idx) => {
            const isLastUserMessage = idx === sanitizedMessages.length - 1 && msg.role === 'user';
            return {
              type: msg.role === 'user' ? ('user_input' as const) : ('model_output' as const),
              content: isLastUserMessage ? latestContentParts : [{ type: 'text' as const, text: msg.content }],
            };
          });

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const runChatStream = async (modelName: 'gemini-4-hydrogen' | 'gemini-3.5-flash-lite') => {
      const stream = await ai.interactions.create(
        {
          model: modelName,
          input: interactionInput,
          system_instruction: RAI_SYSTEM_INSTRUCTION,
          ...(modelName === 'gemini-4-hydrogen'
            ? { generation_config: { thinking_level: 'low' as const } }
            : {}),
          stream: true,
          store: false,
        },
        modelName === 'gemini-4-hydrogen'
          ? { retries: { strategy: 'none' }, timeout_ms: 15000 }
          : { timeout_ms: 25000 },
      );

      let fullReply = '';
      for await (const event of stream) {
        if (clientClosed) {
          break;
        }
        if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
          fullReply += event.delta.text;
          sendEvent({ type: 'delta', text: event.delta.text });
        }
      }
      return fullReply;
    };

    try {
      let fullReply = '';
      try {
        fullReply = await runChatStream('gemini-4-hydrogen');
      } catch (primaryErr) {
        console.warn('Primary model failed, falling back to gemini-3.5-flash-lite:', primaryErr);
        if (!clientClosed) {
          fullReply = await runChatStream('gemini-3.5-flash-lite');
        }
      }

      if (!clientClosed) {
        const detectedLanguage = fullReply ? detectLanguage(fullReply) : userLang;
        sendEvent({
          type: 'done',
          detectedLanguage,
          userLanguage: userLang,
        });
      }
      res.end();
    } catch (err) {
      console.error('Chat error:', err);
      const formatted = formatGeminiError(err);
      sendEvent({ type: 'error', error: formatted.message });
      res.end();
    }
  });

  app.post('/api/transcribe', async (req: Request, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(403).json({
        error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as { audioBase64?: unknown; mimeType?: unknown };
    if (!body || typeof body.audioBase64 !== 'string' || typeof body.mimeType !== 'string') {
      res.status(400).json({ error: 'Audio data and MIME type are required.' });
      return;
    }

    const rawBase64 = body.audioBase64;
    const base64Part = rawBase64.includes(',') ? rawBase64.split(',').pop() ?? '' : rawBase64;
    const cleanBase64 = base64Part.replace(/\s+/g, '');
    if (!cleanBase64 || cleanBase64.length > 14_000_000) {
      res.status(400).json({ error: 'Audio recording is empty or too large.' });
      return;
    }

    const normalizedMime = normalizeAudioMime(body.mimeType);
    if (!ALLOWED_AUDIO_MIMES.has(normalizedMime)) {
      res.status(400).json({ error: `Unsupported audio format: ${normalizedMime}` });
      return;
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: [
          {
            type: 'audio',
            data: cleanBase64,
            mime_type: normalizedMime,
          },
          {
            type: 'text',
            text: 'Transcribe the spoken audio accurately. The speaker may use English, Hindi, or Hinglish. Return only the exact spoken words in their natural script (Devanagari for Hindi, Latin for English), with no labels or extra commentary. If the audio is silent or unintelligible, return an empty string.',
          },
        ],
        store: false,
      });

      const transcript = (interaction.output_text ?? '').trim();
      const detectedLanguage = transcript ? detectLanguage(transcript) : 'en';
      res.json({ text: transcript, detectedLanguage });
    } catch (err) {
      console.error('Transcribe error:', err);
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/tts', async (req: Request, res: Response) => {
    if (!isGeminiConfigured()) {
      res.status(403).json({
        error: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body as { text?: unknown; voice?: unknown; language?: unknown };
    if (!body || typeof body.text !== 'string' || !body.text.trim()) {
      res.status(400).json({ error: 'Text is required for speech generation.' });
      return;
    }

    const speechText = stripMarkdownForSpeech(body.text);
    if (!speechText) {
      res.status(400).json({ error: 'No speakable text found in message.' });
      return;
    }

    const voice =
      typeof body.voice === 'string' && ALLOWED_VOICES.has(body.voice) ? body.voice : 'Kore';

    const detected = detectLanguage(speechText);
    const isHindi =
      body.language === 'hi' ||
      body.language === 'hinglish' ||
      detected === 'hi' ||
      detected === 'hinglish';
    const bcp47Lang = isHindi ? 'hi-IN' : 'en-US';

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: speechText,
            annotations: [
              {
                type: 'speech_metadata',
                style: isHindi
                  ? 'Warm, friendly, natural Hindi conversational assistant'
                  : 'Warm, friendly, articulate conversational assistant',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: bcp47Lang,
              voice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        res.status(502).json({ error: 'Voice synthesis returned empty audio.' });
        return;
      }

      res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || 'audio/wav',
        language: isHindi ? 'hi' : 'en',
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`R-AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();