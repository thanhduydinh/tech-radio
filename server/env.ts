import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL không được để trống'),
  ADMIN_PASSWORD: z.string().min(6, 'ADMIN_PASSWORD phải có ít nhất 6 ký tự'),
  IP_SALT: z.string().default('tech-radio'),
  // Khoá Google AI Studio cho 6 giọng Gemini; bỏ trống thì chỉ còn giọng Edge
  GEMINI_API_KEY: z.string().trim().optional(),
  // Giọng đọc lời nhắn: edge = Microsoft Edge TTS (miễn phí, không key) · mock = tiếng bíp (offline / test)
  TTS_PROVIDER: z.enum(['edge', 'mock']).default('edge'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('; ');
  throw new Error(`Thiếu hoặc sai biến môi trường: ${details}`);
}

export const env = parsed.data;
