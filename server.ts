import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runTechnicalAudit } from './server/auditEngine.ts';
import { generateGeminiStrategy } from './server/geminiAudit.ts';
import { UrlValidationError } from './server/urlGuard.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.post('/api/audit', async (req, res) => {
    const rawUrl = req.body?.url;
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
      res.status(400).json({
        error: 'Please enter a valid website URL (for example, https://example.com).',
        code: 'MISSING_URL',
      });
      return;
    }

    try {
      const { report, pageExcerpt } = await runTechnicalAudit(rawUrl);

      try {
        const aiReport = await generateGeminiStrategy(report, pageExcerpt);
        report.aiReport = aiReport;
        report.aiError = null;
      } catch (aiErr) {
        // Keep the real measured technical audit and surface the exact AI error clearly.
        report.aiReport = null;
        report.aiError =
          aiErr instanceof Error
            ? aiErr.message
            : 'Unable to generate AI strategy recommendations right now.';
      }

      res.json(report);
    } catch (err) {
      if (err instanceof UrlValidationError) {
        res.status(err.statusCode).json({
          error: err.message,
          code: err.code,
        });
        return;
      }
      console.error('Audit error:', err);
      res.status(500).json({
        error:
          'An unexpected error occurred while auditing that website. Please try again in a moment.',
        code: 'INTERNAL_ERROR',
      });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SiteScore server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
