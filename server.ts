import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';
import {
  analyzeEvidenceImageWithGemini,
  classifyIncidentWithGemini,
  DeviceLocationContext,
  GeminiConfigError,
  generateRangerBriefingWithGemini,
  isGeminiConfigured,
  runVoiceIntakeWithGemini,
  SupportedAudioMimeType,
  transcribeAudioWithGemini,
} from './server/geminiService';
import {
  reverseGeocodeCoordinates,
  ReverseGeocodeError,
} from './server/geocodingService';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const RANGER_PROVISION_SECRET = (process.env.RANGER_PROVISION_SECRET || '').trim();

function isValidSupabaseUrl(url: string): boolean {
  return Boolean(url && url.startsWith('https://') && !url.includes('YOUR_PROJECT_REF'));
}

function getAdminClient() {
  if (!isValidSupabaseUrl(SUPABASE_URL) || !SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));

  // Minimal health check (never returns credentials, secrets, or privileged config state)
  app.get('/api/health', (_req, res) => {
    const supabaseUrlConfigured = isValidSupabaseUrl(SUPABASE_URL);
    const anonKeyConfigured = Boolean(
      SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
    );

    res.json({
      ok: true,
      configured: supabaseUrlConfigured && anonKeyConfigured,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  app.get('/api/health/ai', (_req, res) => {
    const configured = isGeminiConfigured();
    res.status(configured ? 200 : 503).json({
      ok: configured,
      geminiConfigured: configured,
    });
  });

  // Safe live Supabase connectivity & schema status check (never returns credentials or sensitive config details)
  app.get('/api/health/db', async (_req, res) => {
    const urlOk = isValidSupabaseUrl(SUPABASE_URL);
    const anonOk = Boolean(
      SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY')
    );
    const adminClient = getAdminClient();

    if (!urlOk || !anonOk || !adminClient) {
      res.status(503).json({
        ok: false,
        connected: false,
        schemaReady: false,
        storageReady: false,
        status: 'missing_configuration',
      });
      return;
    }

    try {
      // 1. Verify publishable/anon key against Supabase Auth settings & PostgREST via supabase-js
      const authSettingsRes = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
        headers: {
          apikey: SUPABASE_ANON_KEY,
        },
      });
      const anonClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { status: anonRestStatus, error: anonRestErr } = await anonClient
        .from('profiles')
        .select('id', { count: 'exact', head: true });

      const supabaseReachable = authSettingsRes.status > 0 || anonRestStatus > 0;
      const isInvalidApiKey =
        authSettingsRes.status === 401 ||
        Boolean(anonRestErr?.message?.toLowerCase().includes('invalid api key'));
      const publishableKeyValid = authSettingsRes.ok && !isInvalidApiKey;

      // 2. Verify service-role key against Supabase Admin Auth & Storage APIs
      const [{ error: authListErr }, { data: buckets, error: bucketErr }] = await Promise.all([
        adminClient.auth.admin.listUsers({ page: 1, perPage: 1 }),
        adminClient.storage.listBuckets(),
      ]);

      const serviceRoleValid = !authListErr && !bucketErr;
      const storageReady = Boolean(buckets?.some((b) => b.id === 'incident-evidence'));

      // 3. Check whether VanVaani schema tables exist yet (read-only head query)
      const expectedTables = [
        'profiles',
        'incidents',
        'evidence',
        'incident_updates',
        'incident_assignments',
      ];
      const tableChecks = await Promise.all(
        expectedTables.map(async (table) => {
          const { error } = await adminClient
            .from(table)
            .select('id', { count: 'exact', head: true });
          return !error;
        })
      );

      const schemaReady = tableChecks.every(Boolean);
      const connected = supabaseReachable && publishableKeyValid && serviceRoleValid;

      res.status(connected ? 200 : 502).json({
        ok: connected,
        connected,
        schemaReady,
        storageReady,
        status: !connected
          ? 'connection_failed'
          : schemaReady && storageReady
            ? 'ready'
            : 'connected_pending_migrations',
      });
    } catch {
      res.status(502).json({
        ok: false,
        connected: false,
        schemaReady: false,
        storageReady: false,
        status: 'network_error',
      });
    }
  });

  // Privileged server-side endpoint to provision/promote a Ranger account safely.
  // Protected by RANGER_PROVISION_SECRET (never exposed in browser bundle).
  app.post('/api/admin/provision-ranger', async (req, res) => {
    const adminClient = getAdminClient();
    if (!adminClient || !RANGER_PROVISION_SECRET) {
      res.status(503).json({
        error: 'Server-side Ranger provisioning is not configured.',
      });
      return;
    }

    const secretHeader = req.headers['x-ranger-provision-secret'];
    const providedSecret = typeof secretHeader === 'string' ? secretHeader : '';
    if (!providedSecret || !timingSafeEquals(providedSecret, RANGER_PROVISION_SECRET)) {
      res.status(403).json({ error: 'Invalid or missing ranger provisioning secret.' });
      return;
    }

    const body = (req.body ?? {}) as {
      email?: unknown;
      password?: unknown;
      full_name?: unknown;
      phone?: unknown;
    };

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
    const phone = typeof body.phone === 'string' && body.phone.trim() ? body.phone.trim() : null;

    if (!email || !password || !fullName) {
      res.status(400).json({ error: 'email, password, and full_name are required.' });
      return;
    }

    if (password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    try {
      const { data: userData, error: createErr } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          phone,
        },
      });

      if (createErr || !userData.user) {
        res.status(400).json({ error: createErr?.message || 'Unable to create ranger user.' });
        return;
      }

      const { error: profileErr } = await adminClient.from('profiles').upsert({
        id: userData.user.id,
        full_name: fullName,
        phone,
        role: 'ranger',
        preferred_language: 'en',
      });

      if (profileErr) {
        // Roll back created auth user so no half-provisioned citizen-role account remains
        await adminClient.auth.admin.deleteUser(userData.user.id).catch(() => undefined);
        res.status(500).json({ error: 'Failed to assign ranger profile role. Provisioning rolled back.' });
        return;
      }

      res.status(201).json({
        id: userData.user.id,
        email: userData.user.email,
        full_name: fullName,
        role: 'ranger',
      });
    } catch {
      res.status(500).json({ error: 'Unexpected server error while provisioning ranger.' });
    }
  });

  // Authenticated Ranger roster endpoint (requires valid Ranger Supabase JWT)
  app.get('/api/rangers', async (req, res) => {
    const adminClient = getAdminClient();
    if (!adminClient) {
      res.status(503).json({ error: 'Supabase admin client is not configured on the server.' });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication token required.' });
      return;
    }

    try {
      const { data: authData, error: authErr } = await adminClient.auth.getUser(token);
      if (authErr || !authData.user) {
        res.status(401).json({ error: 'Invalid or expired authentication session.' });
        return;
      }

      const { data: callerProfile, error: callerErr } = await adminClient
        .from('profiles')
        .select('role')
        .eq('id', authData.user.id)
        .single();

      if (callerErr || callerProfile?.role !== 'ranger') {
        res.status(403).json({ error: 'Ranger authorization required.' });
        return;
      }

      const { data: rangers, error: listErr } = await adminClient
        .from('profiles')
        .select('id, full_name, phone, role')
        .eq('role', 'ranger')
        .order('full_name', { ascending: true });

      if (listErr) {
        res.status(500).json({ error: 'Failed to load ranger roster.' });
        return;
      }

      res.json({ rangers: rangers || [] });
    } catch {
      res.status(500).json({ error: 'Failed to verify ranger session.' });
    }
  });

  // =========================================================================
  // Server-Side Google Gemini AI Endpoints (GEMINI_API_KEY stays on server)
  // =========================================================================
  function isPlainObject(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function validateOptionalString(
    value: unknown,
    fieldName: string,
    maxLength: number
  ): { ok: true; value: string | undefined } | { ok: false; error: string } {
    if (value === undefined || value === null) {
      return { ok: true, value: undefined };
    }
    if (typeof value !== 'string') {
      return { ok: false, error: `${fieldName} must be a string.` };
    }
    const trimmed = value.trim();
    if (trimmed.length > maxLength) {
      return { ok: false, error: `${fieldName} must be at most ${maxLength} characters.` };
    }
    return { ok: true, value: trimmed || undefined };
  }

  function hasValidImageMagicBytes(
    buffer: Buffer,
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  ): boolean {
    if (mimeType === 'image/jpeg') {
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (mimeType === 'image/png') {
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    }
    if (mimeType === 'image/webp') {
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    return false;
  }

  function createAiRateLimiter(options: { windowMs: number; maxRequests: number; scope: string }) {
    const buckets = new Map<string, { count: number; resetAt: number }>();

    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const now = Date.now();
      if (buckets.size > 5000) {
        for (const [k, entry] of buckets.entries()) {
          if (entry.resetAt <= now) buckets.delete(k);
        }
        if (buckets.size > 5000) buckets.clear();
      }

      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const key = `${options.scope}:${clientIp}`;
      const existing = buckets.get(key);

      if (!existing || existing.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + options.windowMs });
        next();
        return;
      }

      if (existing.count >= options.maxRequests) {
        const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
        res.setHeader('Retry-After', String(retryAfterSec));
        res.status(429).json({
          error: 'Too many AI requests. Please wait a moment before trying again.',
          code: 'RATE_LIMIT_EXCEEDED',
        });
        return;
      }

      existing.count += 1;
      next();
    };
  }

  const ALLOWED_AUDIO_MIME_TYPES = new Set<SupportedAudioMimeType>([
    'audio/webm',
    'audio/mp4',
    'audio/ogg',
    'audio/wav',
    'audio/mpeg',
    'audio/mp3',
    'audio/aac',
    'audio/flac',
  ]);

  function normalizeAudioMime(raw: unknown): SupportedAudioMimeType | null {
    if (typeof raw !== 'string') return null;
    const base = raw.split(';')[0].trim().toLowerCase();
    if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
    if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'video/mp4') return 'audio/mp4';
    if (base === 'video/webm') return 'audio/webm';
    return ALLOWED_AUDIO_MIME_TYPES.has(base as SupportedAudioMimeType)
      ? (base as SupportedAudioMimeType)
      : null;
  }

  function hasValidAudioMagicBytes(buffer: Buffer, mimeType: SupportedAudioMimeType): boolean {
    if (buffer.length < 4) return false;
    if (mimeType === 'audio/webm') {
      // EBML header
      return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
    }
    if (mimeType === 'audio/ogg') {
      return buffer.subarray(0, 4).toString('ascii') === 'OggS';
    }
    if (mimeType === 'audio/wav') {
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WAVE'
      );
    }
    if (mimeType === 'audio/mp4') {
      return buffer.length >= 8 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
    }
    if (mimeType === 'audio/flac') {
      return buffer.subarray(0, 4).toString('ascii') === 'fLaC';
    }
    if (mimeType === 'audio/mpeg' || mimeType === 'audio/mp3') {
      const hasId3 = buffer.subarray(0, 3).toString('ascii') === 'ID3';
      const hasFrameSync = buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0;
      return hasId3 || hasFrameSync;
    }
    if (mimeType === 'audio/aac') {
      const hasAdif = buffer.subarray(0, 4).toString('ascii') === 'ADIF';
      const hasAdts = buffer[0] === 0xff && (buffer[1] & 0xf0) === 0xf0;
      return hasAdif || hasAdts;
    }
    return false;
  }

  const voiceRateLimit = createAiRateLimiter({ windowMs: 60_000, maxRequests: 30, scope: 'voice' });
  const transcribeRateLimit = createAiRateLimiter({
    windowMs: 60_000,
    maxRequests: 15,
    scope: 'transcribe',
  });
  const geocodeRateLimit = createAiRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    scope: 'geocode',
  });
  const classifyRateLimit = createAiRateLimiter({
    windowMs: 60_000,
    maxRequests: 30,
    scope: 'classify',
  });
  const evidenceRateLimit = createAiRateLimiter({
    windowMs: 60_000,
    maxRequests: 10,
    scope: 'evidence',
  });
  const briefingRateLimit = createAiRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
    scope: 'briefing',
  });

  function handleGeminiRouteError(res: express.Response, err: unknown, fallbackMsg: string) {
    if (err instanceof GeminiConfigError) {
      res.status(503).json({ error: err.message, code: 'GEMINI_NOT_CONFIGURED' });
      return;
    }
    const rawMsg = err instanceof Error ? err.message : fallbackMsg;
    const lower = rawMsg.toLowerCase();
    if (lower.includes('api_key_invalid') || lower.includes('permission_denied')) {
      res.status(502).json({
        error: 'Gemini API authentication failed. Verify GEMINI_API_KEY in Settings > Secrets.',
        code: 'GEMINI_AUTH_ERROR',
      });
      return;
    }
    if (lower.includes('resource_exhausted') || lower.includes('429')) {
      res.status(429).json({
        error: 'Gemini API rate limit reached. Please retry in a few seconds.',
        code: 'GEMINI_RATE_LIMIT',
      });
      return;
    }
    console.error('[Gemini Route Error]', fallbackMsg);
    res.status(502).json({ error: fallbackMsg, code: 'GEMINI_UPSTREAM_ERROR' });
  }

  app.post('/api/ai/transcribe-audio', transcribeRateLimit, async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'JSON object request body is required.' });
      return;
    }

    const body = req.body as {
      audioBase64?: unknown;
      mimeType?: unknown;
      language?: unknown;
    };

    const mimeType = normalizeAudioMime(body.mimeType);
    if (!mimeType) {
      res.status(400).json({
        error: 'Unsupported audio format. Supported types: webm, mp4, ogg, wav, mp3, aac, flac.',
      });
      return;
    }

    if (
      body.language !== undefined &&
      body.language !== 'en' &&
      body.language !== 'hi' &&
      body.language !== 'mwr'
    ) {
      res.status(400).json({ error: 'language must be en, hi, or mwr.' });
      return;
    }
    const language = body.language ?? 'hi';

    const rawBase64 =
      typeof body.audioBase64 === 'string' ? body.audioBase64.replace(/\s+/g, '') : '';
    if (!rawBase64 || rawBase64.length > 8_800_000 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      res.status(400).json({ error: 'Valid base64 audio recording under 6 MB is required.' });
      return;
    }

    const decodedBuffer = Buffer.from(rawBase64, 'base64');
    if (
      decodedBuffer.length === 0 ||
      decodedBuffer.length > 6 * 1024 * 1024 ||
      !hasValidAudioMagicBytes(decodedBuffer, mimeType)
    ) {
      res.status(400).json({
        error: 'Audio recording appears invalid or unsupported. Please record again or type your report.',
      });
      return;
    }

    try {
      const result = await transcribeAudioWithGemini({
        audioBase64: rawBase64,
        mimeType,
        language,
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err, 'Gemini audio transcription failed.');
    }
  });

  app.get('/api/location/reverse-geocode', geocodeRateLimit, async (req, res) => {
    const rawLat = typeof req.query.lat === 'string' ? req.query.lat.trim() : '';
    const rawLng = typeof req.query.lng === 'string' ? req.query.lng.trim() : '';
    if (!rawLat || !rawLng) {
      res.status(400).json({ ok: false, error: 'Both lat and lng query parameters are required.', code: 'INVALID_COORDINATES' });
      return;
    }

    const lat = Number(rawLat);
    const lng = Number(rawLng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      res.status(400).json({ ok: false, error: 'lat must be between -90 and 90, and lng between -180 and 180.', code: 'INVALID_COORDINATES' });
      return;
    }

    try {
      const location = await reverseGeocodeCoordinates(lat, lng);
      res.json({ ok: true, location });
    } catch (err) {
      if (err instanceof ReverseGeocodeError) {
        res.status(err.statusCode).json({ ok: false, error: err.message, code: err.code });
        return;
      }
      res.status(502).json({
        ok: false,
        error: 'Address lookup failed. Your GPS coordinates are preserved — please enter village and landmark manually.',
        code: 'GEOCODE_UNAVAILABLE',
      });
    }
  });

  app.post('/api/ai/voice-intake', voiceRateLimit, async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'JSON object request body is required.' });
      return;
    }

    const body = req.body as {
      transcriptHistory?: unknown;
      userMessage?: unknown;
      language?: unknown;
      reportMode?: unknown;
      deviceLocation?: unknown;
    };

    const userMessage = typeof body.userMessage === 'string' ? body.userMessage.trim() : '';
    if (!userMessage || userMessage.length > 2000) {
      res.status(400).json({ error: 'userMessage is required (1-2000 characters).' });
      return;
    }

    if (
      body.language !== undefined &&
      body.language !== 'en' &&
      body.language !== 'hi' &&
      body.language !== 'mwr'
    ) {
      res.status(400).json({ error: 'language must be en, hi, or mwr.' });
      return;
    }
    const language = body.language ?? 'en';

    if (
      body.reportMode !== undefined &&
      body.reportMode !== 'sos' &&
      body.reportMode !== 'sighting'
    ) {
      res.status(400).json({ error: 'reportMode must be sos or sighting.' });
      return;
    }
    const reportMode = body.reportMode ?? 'sos';

    let deviceLocation: DeviceLocationContext | undefined;
    if (body.deviceLocation !== undefined && body.deviceLocation !== null) {
      if (!isPlainObject(body.deviceLocation)) {
        res.status(400).json({ error: 'deviceLocation must be an object.' });
        return;
      }
      const dl = body.deviceLocation;
      const vCheck = validateOptionalString(dl.village, 'deviceLocation.village', 120);
      const cCheck = validateOptionalString(dl.cityOrTown, 'deviceLocation.cityOrTown', 120);
      const dCheck = validateOptionalString(dl.district, 'deviceLocation.district', 120);
      const sCheck = validateOptionalString(dl.state, 'deviceLocation.state', 120);
      const rCheck = validateOptionalString(dl.roadOrLandmark, 'deviceLocation.roadOrLandmark', 200);
      for (const check of [vCheck, cCheck, dCheck, sCheck, rCheck]) {
        if (!check.ok) {
          res.status(400).json({ error: check.error });
          return;
        }
      }
      if (vCheck.ok && cCheck.ok && dCheck.ok && sCheck.ok && rCheck.ok) {
        deviceLocation = {
          village: vCheck.value,
          cityOrTown: cCheck.value,
          district: dCheck.value,
          state: sCheck.value,
          roadOrLandmark: rCheck.value,
        };
      }
    }

    if (body.transcriptHistory !== undefined && !Array.isArray(body.transcriptHistory)) {
      res.status(400).json({ error: 'transcriptHistory must be an array.' });
      return;
    }
    const rawHistory = Array.isArray(body.transcriptHistory) ? body.transcriptHistory : [];
    const transcriptHistory = rawHistory
      .filter(
        (item): item is { speaker: 'caller' | 'assistant'; text: string } =>
          isPlainObject(item) &&
          (item.speaker === 'caller' || item.speaker === 'assistant') &&
          typeof item.text === 'string' &&
          item.text.trim().length > 0
      )
      .slice(-10)
      .map((item) => ({ speaker: item.speaker, text: item.text.trim().slice(0, 1000) }));

    try {
      const result = await runVoiceIntakeWithGemini({
        transcriptHistory,
        userMessage,
        language,
        reportMode,
        deviceLocation,
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err, 'Gemini voice intake processing failed.');
    }
  });

  app.post('/api/ai/classify-incident', classifyRateLimit, async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'JSON object request body is required.' });
      return;
    }

    const body = req.body as {
      description?: unknown;
      village?: unknown;
      locationDetail?: unknown;
      speciesSuspected?: unknown;
      reportMode?: unknown;
    };

    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!description || description.length > 3000) {
      res.status(400).json({ error: 'description is required (1-3000 characters).' });
      return;
    }

    const villageCheck = validateOptionalString(body.village, 'village', 100);
    if (!villageCheck.ok) {
      res.status(400).json({ error: villageCheck.error });
      return;
    }
    const locationCheck = validateOptionalString(body.locationDetail, 'locationDetail', 300);
    if (!locationCheck.ok) {
      res.status(400).json({ error: locationCheck.error });
      return;
    }
    const speciesCheck = validateOptionalString(body.speciesSuspected, 'speciesSuspected', 120);
    if (!speciesCheck.ok) {
      res.status(400).json({ error: speciesCheck.error });
      return;
    }
    if (
      body.reportMode !== undefined &&
      body.reportMode !== 'sos' &&
      body.reportMode !== 'sighting'
    ) {
      res.status(400).json({ error: 'reportMode must be sos or sighting.' });
      return;
    }

    try {
      const result = await classifyIncidentWithGemini({
        description,
        village: villageCheck.value,
        locationDetail: locationCheck.value,
        speciesSuspected: speciesCheck.value,
        reportMode: body.reportMode ?? 'sos',
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err, 'Gemini incident classification failed.');
    }
  });

  app.post('/api/ai/analyze-evidence', evidenceRateLimit, async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'JSON object request body is required.' });
      return;
    }

    const body = req.body as {
      imageBase64?: unknown;
      mimeType?: unknown;
      village?: unknown;
      category?: unknown;
      notes?: unknown;
    };

    const mimeType = body.mimeType;
    if (
      mimeType !== 'image/jpeg' &&
      mimeType !== 'image/png' &&
      mimeType !== 'image/webp'
    ) {
      res.status(400).json({ error: 'mimeType must be image/jpeg, image/png, or image/webp.' });
      return;
    }

    const rawBase64 = typeof body.imageBase64 === 'string' ? body.imageBase64.replace(/\s+/g, '') : '';
    if (!rawBase64 || rawBase64.length > 7_200_000 || !/^[A-Za-z0-9+/=]+$/.test(rawBase64)) {
      res.status(400).json({ error: 'Valid base64 image payload under 5 MB is required.' });
      return;
    }

    const decodedBuffer = Buffer.from(rawBase64, 'base64');
    if (
      decodedBuffer.length === 0 ||
      decodedBuffer.length > 5 * 1024 * 1024 ||
      !hasValidImageMagicBytes(decodedBuffer, mimeType)
    ) {
      res.status(400).json({
        error: 'Image must be a valid JPG, PNG, or WEBP file under 5 MB.',
      });
      return;
    }

    const villageCheck = validateOptionalString(body.village, 'village', 100);
    if (!villageCheck.ok) {
      res.status(400).json({ error: villageCheck.error });
      return;
    }
    const categoryCheck = validateOptionalString(body.category, 'category', 100);
    if (!categoryCheck.ok) {
      res.status(400).json({ error: categoryCheck.error });
      return;
    }
    const notesCheck = validateOptionalString(body.notes, 'notes', 1000);
    if (!notesCheck.ok) {
      res.status(400).json({ error: notesCheck.error });
      return;
    }

    try {
      const result = await analyzeEvidenceImageWithGemini({
        imageBase64: rawBase64,
        mimeType,
        village: villageCheck.value,
        category: categoryCheck.value,
        notes: notesCheck.value,
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err, 'Gemini evidence image analysis failed.');
    }
  });

  app.post('/api/ai/ranger-briefing', briefingRateLimit, async (req, res) => {
    if (!isPlainObject(req.body)) {
      res.status(400).json({ error: 'JSON object request body is required.' });
      return;
    }

    const body = req.body as {
      incidentNumber?: unknown;
      village?: unknown;
      locationDetail?: unknown;
      category?: unknown;
      urgency?: unknown;
      speciesSuspected?: unknown;
      description?: unknown;
      evidenceNotes?: unknown;
      mode?: unknown;
    };

    if (body.mode !== undefined && body.mode !== 'live' && body.mode !== 'demo') {
      res.status(400).json({ error: 'mode must be live or demo.' });
      return;
    }
    const requestMode: 'live' | 'demo' = body.mode === 'demo' ? 'demo' : 'live';

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const adminClient = getAdminClient();

    // Live Mode (and default when mode is omitted) strictly requires a valid Ranger Bearer token.
    // If a Bearer token is supplied in Demo Mode, validate it as well rather than ignoring bad tokens.
    if (requestMode === 'live' || token) {
      if (!token) {
        res.status(401).json({ error: 'Authentication token required for live incident briefings.' });
        return;
      }
      if (!adminClient) {
        res.status(503).json({ error: 'Supabase authentication service is not configured on the server.' });
        return;
      }

      const { data: authData, error: authErr } = await adminClient.auth.getUser(token);
      if (authErr || !authData.user) {
        res.status(401).json({ error: 'Invalid or expired authentication session.' });
        return;
      }

      const { data: callerProfile, error: profileErr } = await adminClient
        .from('profiles')
        .select('role')
        .eq('id', authData.user.id)
        .single();

      if (profileErr || callerProfile?.role !== 'ranger') {
        res.status(403).json({ error: 'Ranger authorization required for live incident briefings.' });
        return;
      }
    }

    const description = typeof body.description === 'string' ? body.description.trim() : '';
    const village = typeof body.village === 'string' ? body.village.trim() : '';
    if (!description || description.length > 3000 || !village || village.length > 100) {
      res.status(400).json({
        error: 'village (1-100 chars) and description (1-3000 chars) are required.',
      });
      return;
    }

    const incidentNumberCheck = validateOptionalString(body.incidentNumber, 'incidentNumber', 64);
    if (!incidentNumberCheck.ok) {
      res.status(400).json({ error: incidentNumberCheck.error });
      return;
    }
    const locationCheck = validateOptionalString(body.locationDetail, 'locationDetail', 300);
    if (!locationCheck.ok) {
      res.status(400).json({ error: locationCheck.error });
      return;
    }
    const categoryCheck = validateOptionalString(body.category, 'category', 100);
    if (!categoryCheck.ok) {
      res.status(400).json({ error: categoryCheck.error });
      return;
    }
    const urgencyCheck = validateOptionalString(body.urgency, 'urgency', 50);
    if (!urgencyCheck.ok) {
      res.status(400).json({ error: urgencyCheck.error });
      return;
    }
    const speciesCheck = validateOptionalString(body.speciesSuspected, 'speciesSuspected', 120);
    if (!speciesCheck.ok) {
      res.status(400).json({ error: speciesCheck.error });
      return;
    }

    if (body.evidenceNotes !== undefined && !Array.isArray(body.evidenceNotes)) {
      res.status(400).json({ error: 'evidenceNotes must be an array.' });
      return;
    }
    const evidenceNotes = Array.isArray(body.evidenceNotes)
      ? body.evidenceNotes
          .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
          .slice(0, 6)
          .map((n) => n.trim().slice(0, 500))
      : [];

    try {
      const result = await generateRangerBriefingWithGemini({
        incidentNumber: incidentNumberCheck.value ?? 'VV-INCIDENT',
        village,
        locationDetail: locationCheck.value ?? village,
        category: categoryCheck.value ?? 'Leopard Sighting',
        urgency: urgencyCheck.value ?? 'High',
        speciesSuspected: speciesCheck.value,
        description,
        evidenceNotes,
      });
      res.json(result);
    } catch (err) {
      handleGeminiRouteError(res, err, 'Gemini ranger briefing generation failed.');
    }
  });

  // Mount Vite dev middleware in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const appUrl = (process.env.APP_URL || '').trim();
    const isHttpsPreview = appUrl.startsWith('https://');

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
        allowedHosts: true,
        hmr: true,
        ws: {
          server: httpServer,
          ...(isHttpsPreview
            ? {
                protocol: 'wss',
                clientPort: 443,
              }
            : {}),
        },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.on('error', (err) => {
    console.error('HTTP server error:', err);
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VanVaani server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
