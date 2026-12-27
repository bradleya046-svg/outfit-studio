import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = Number(process.env.PORT || 3000);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 7 * 1024 * 1024, files: 2 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    cb(allowed.includes(file.mimetype) ? null : new Error('Use JPG, PNG or WebP images.'), allowed.includes(file.mimetype));
  }
});

app.use(helmet({ contentSecurityPolicy: {
  directives: {
    defaultSrc: ["'self'"],
    imgSrc: ["'self'", "data:", "https:"],
    styleSrc: ["'self'", "'unsafe-inline'"],
    scriptSrc: ["'self'"],
    connectSrc: ["'self'"],
    objectSrc: ["'none'"],
    upgradeInsecureRequests: []
  }
}}));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: 'draft-7', legacyHeaders: false }));

app.get('/api/health', (_req, res) => res.json({ ok: true, configured: Boolean(process.env.FASHN_API_KEY) }));

app.post('/api/try-on', upload.fields([
  { name: 'model', maxCount: 1 }, { name: 'garment', maxCount: 1 }
]), async (req, res) => {
  try {
    if (!process.env.FASHN_API_KEY) return res.status(503).json({ error: 'Server is missing FASHN_API_KEY. Add it to the server environment.' });
    const model = req.files?.model?.[0];
    const garment = req.files?.garment?.[0];
    if (!model || !garment) return res.status(400).json({ error: 'Upload both a base photo and a clothing reference.' });

    const toDataUrl = file => `data:${file.mimetype};base64,${file.buffer.toString('base64')}`;
    const response = await fetch('https://api.fashn.ai/v1/agent/images/run', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.FASHN_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        prompt: 'Put the clothing shown in image 2 onto the person in image 1. Preserve the person’s identity, face, hair, body proportions, pose, and the original background as closely as possible. Transfer the garment faithfully, including its colors, cut, pattern, material, and visible details. Produce one realistic, natural-looking fashion try-on image.',
        images: [toDataUrl(model), toDataUrl(garment)],
        resolution: '1k',
        max_steps: 1
      })
    });
    const data = await response.json();
    if (!response.ok) {
      const message = data?.message || data?.error || 'FASHN request failed.';
      return res.status(response.status >= 500 ? 502 : response.status).json({ error: message });
    }
    res.json(data);
  } catch (error) {
    console.error('Try-on error:', error);
    res.status(500).json({ error: error.message || 'Unexpected server error.' });
  }
});


app.get('/api/status/:id', async (req, res) => {
  try {
    const response = await fetch(`https://api.fashn.ai/v1/agent/status/${encodeURIComponent(req.params.id)}`, {
      headers: { 'Authorization': `Bearer ${process.env.FASHN_API_KEY}` }
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (error) {
    res.status(502).json({ error: error.message || 'Could not check generation status.' });
  }
});

app.use((err, _req, res, _next) => {
  res.status(400).json({ error: err.message || 'Invalid upload.' });
});

app.listen(PORT, '0.0.0.0', () => console.log(`Outfit Studio listening on port ${PORT}`));
