'use strict';

require('dotenv').config();
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const Database = require('better-sqlite3');
const nodemailer = require('nodemailer');

// ============================================================================
// 1. CONFIGURACIÓN Y VALIDACIÓN DE VARIABLES DE ENTORNO
// ============================================================================
const IS_PROD = process.env.NODE_ENV === 'production';
const FORCE_HTTPS = process.env.FORCE_HTTPS === 'true';
const PORT = parseInt(process.env.PORT || '4000', 10);
const MAX_UPLOAD_MB = Math.min(10, Math.max(1, parseInt(process.env.MAX_UPLOAD_MB || '6', 10)));
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const LINK_TTL_SECONDS = parseInt(process.env.LINK_TTL_SECONDS || '900', 10);
const LOCKOUT_MINUTES = Math.max(1, parseInt(process.env.LOCKOUT_MINUTES || '2', 10));
const MAX_FAILED_ATTEMPTS = 5;

const REQUIRED_ENV = ['SESSION_SECRET', 'LINK_SIGNING_SECRET', 'COOKIE_SIGNING_SECRET'];
for (const key of REQUIRED_ENV) {
  if (!process.env[key] || process.env[key].includes('REEMPLAZAR')) {
    if (IS_PROD) {
      console.error(`[SEGURIDAD] Falta configurar la variable de entorno obligatoria: ${key}`);
      process.exit(1);
    } else {
      // En modo desarrollo local, genera secretos efímeros para facilitar pruebas sin romper el arranque
      process.env[key] = crypto.randomBytes(32).toString('hex');
      console.warn(`[DEV] ${key} no configurado en .env; usando secreto temporal de desarrollo.`);
    }
  }
}

const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || `http://localhost:${PORT},http://127.0.0.1:${PORT}`)
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

// Configuración dinámica en memoria del servidor para Gemini (nunca expuesta al cliente)
const runtimeGemini = {
  apiKey: (process.env.GEMINI_API_KEY || '').trim(),
  model: (process.env.GEMINI_MODEL || 'gemini-3.5-flash').trim()
};

// ============================================================================
// 2. BASE DE DATOS SQLITE PROTEGIDA + MIGRACIÓN SEGURA + SEED INICIAL
// ============================================================================
const dbPath = path.resolve(process.env.DB_PATH || './db/agronest_finca.sqlite');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.exec(fs.readFileSync(path.join(__dirname, 'db', 'schema.sql'), 'utf8'));

// Migraciones seguras si el usuario actualiza desde una versión anterior de agronest_finca.sqlite
const safeMigrations = [
  "ALTER TABLE users ADD COLUMN initials TEXT NOT NULL DEFAULT 'US'",
  "ALTER TABLE users ADD COLUMN role_label TEXT NOT NULL DEFAULT 'Operador de Campo'",
  "ALTER TABLE users ADD COLUMN hash_algo TEXT NOT NULL DEFAULT 'scrypt'",
  'ALTER TABLE users ADD COLUMN last_login_at TEXT',
  "ALTER TABLE security_audit_logs ADD COLUMN role_label TEXT NOT NULL DEFAULT 'Sistema'",
  "ALTER TABLE user_activity_logs ADD COLUMN full_name TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE user_activity_logs ADD COLUMN role_label TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE cheese_records ADD COLUMN week_label TEXT NOT NULL DEFAULT 'Sem 5 (20–26 Nov)'",
  "ALTER TABLE cheese_records ADD COLUMN month_key TEXT NOT NULL DEFAULT 'nov'",
  "ALTER TABLE cheese_records ADD COLUMN day_name TEXT NOT NULL DEFAULT 'Jornada'",
  "ALTER TABLE cheese_records ADD COLUMN exit_date TEXT NOT NULL DEFAULT 'En Cava'",
  "ALTER TABLE cheese_records ADD COLUMN timestamp_label TEXT NOT NULL DEFAULT '07:00 AM'",
  'ALTER TABLE cheese_records ADD COLUMN scale_weight REAL',
  "ALTER TABLE cheese_records ADD COLUMN note TEXT DEFAULT ''"
];
for (const sql of safeMigrations) {
  try { db.exec(sql); } catch (_) { /* La columna ya existe */ }
}

// Configuración inicial autoritativa en servidor
db.prepare(`
  INSERT OR IGNORE INTO pricing_config (id, cheese_price_usd, monthly_fixed_cost_usd)
  VALUES (1, 5.00, 440.00)
`).run();

db.prepare(`
  INSERT OR IGNORE INTO notification_config (id, whatsapp_alert_to, auto_alerts_enabled, eod_enabled, eod_time, email_fallback_enabled)
  VALUES (1, ?, 1, 1, ?, 1)
`).run(
  (process.env.WHATSAPP_ALERT_TO || '').replace(/\D/g, ''),
  `${String(process.env.EOD_REPORT_HOUR || '20').padStart(2, '0')}:${String(process.env.EOD_REPORT_MINUTE || '0').padStart(2, '0')}`
);

// ============================================================================
// 3. UTILIDADES CRIPTOGRÁFICAS (SCRYPT + MIGRACIÓN TRANSPARENTE + SANITIZACIÓN)
// ============================================================================
function hashPasswordScrypt(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { salt, hash: derived };
}

function sha256(str) {
  return crypto.createHash('sha256').update(str).digest('hex');
}

function timingSafeHexEqual(hexA, hexB) {
  if (typeof hexA !== 'string' || typeof hexB !== 'string' || hexA.length !== hexB.length) return false;
  try {
    const a = Buffer.from(hexA, 'hex');
    const b = Buffer.from(hexB, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch (_) {
    return false;
  }
}

function verifyPasswordForUser(password, user) {
  if (!user || !user.password_salt || !user.password_hash) return false;
  if (user.hash_algo === 'sha256-legacy') {
    const candidate = sha256(`${user.password_salt}:${password}`);
    const ok = timingSafeHexEqual(candidate, user.password_hash);
    if (ok) {
      // Actualización automática transparente a scrypt en el primer inicio de sesión
      const upgraded = hashPasswordScrypt(password);
      db.prepare("UPDATE users SET password_salt = ?, password_hash = ?, hash_algo = 'scrypt' WHERE id = ?")
        .run(upgraded.salt, upgraded.hash, user.id);
    }
    return ok;
  }
  const derived = crypto.scryptSync(password, user.password_salt, 64, { N: 16384, r: 8, p: 1 }).toString('hex');
  return timingSafeHexEqual(derived, user.password_hash);
}

function sanitizeText(val, maxLen = 280) {
  return String(val ?? '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

function roleToLabel(role) {
  if (role === 'programmer') return 'Programador';
  if (role === 'admin') return 'Administradora';
  return 'Operador de Campo';
}

function makeInitials(name) {
  return String(name || 'US')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('') || 'US';
}

// Seed inicial de cuentas piloto SOLO en servidor (jamás expuestas en public/index.html)
function seedInitialData() {
  const existingUsers = db.prepare('SELECT COUNT(*) AS cnt FROM users').get().cnt;
  if (existingUsers === 0) {
    const pilotSeeds = [
      {
        username: 'carmen.roca',
        full_name: 'Carmen Roca',
        initials: 'CR',
        role: 'admin',
        role_label: 'Administradora',
        salt: 'agronest_salt_cr_91f2',
        hash: 'bc16508ba1c7c952346d684b2becdb015afdd7764b1c688763b350f544cbb0f3',
        algo: 'sha256-legacy'
      },
      {
        username: 'acke.dev',
        full_name: 'ACKE Carreño',
        initials: 'AC',
        role: 'programmer',
        role_label: 'Programador',
        salt: 'agronest_salt_ac_47b8',
        hash: 'd311a6c799292676f061b1e113706e1b0fbad984171d43a918439b3642bdf093',
        algo: 'sha256-legacy'
      },
      {
        username: 'victor.campo',
        full_name: 'Victor Sobrino',
        initials: 'VS',
        role: 'operator',
        role_label: 'Operador de Campo',
        salt: 'agronest_salt_vs_63d1',
        hash: '9f8da3475285bfb0d3e3c4369362976301c413502b9aaf7ad33b7fac5da40acf',
        algo: 'sha256-legacy'
      },
      {
        username: 'jonny.campo',
        full_name: 'Sr. Jonny',
        initials: 'SJ',
        role: 'operator',
        role_label: 'Operador de Campo',
        salt: 'agronest_salt_sj_82e4',
        hash: '9ae01afa6b8ce6d521d83d8a14aa80a030c42931a94cceb182027fc3d36d48d0',
        algo: 'sha256-legacy'
      }
    ];
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (username, full_name, initials, role, role_label, password_salt, password_hash, hash_algo, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `);
    for (const u of pilotSeeds) {
      insertUser.run(u.username, u.full_name, u.initials, u.role, u.role_label, u.salt, u.hash, u.algo);
    }
  }

  const devUser = db.prepare("SELECT id FROM users WHERE username = 'acke.dev'").get();
  const creatorId = devUser ? devUser.id : null;

  const existingRecords = db.prepare('SELECT COUNT(*) AS cnt FROM cheese_records').get().cnt;
  if (existingRecords === 0) {
    const initialRecords = [
      ['L-1001', 'Sem 1 (23–29 Oct)', 'oct', 'Viernes', '23/10/26', 16, 72, 8.718, '26/10/26', 'Victor Sobrino', '06:50 AM', 0, null, 'Inicio de ciclo auditado.'],
      ['L-1002', 'Sem 1 (23–29 Oct)', 'oct', 'Sábado', '24/10/26', 24, 92, 12.292, '26/10/26', 'Victor Sobrino', '07:05 AM', 0, null, 'Pico máximo del mes: 24 vacas ordeñadas.'],
      ['L-1003', 'Sem 1 (23–29 Oct)', 'oct', 'Domingo', '25/10/26', 16, 70, 8.942, '26/10/26', 'Victor Sobrino', '06:55 AM', 0, null, 'Rendimiento óptimo (7.83 LT/Kg).'],
      ['L-1004', 'Sem 1 (23–29 Oct)', 'oct', 'Lunes', '26/10/26', 16, 68, 8.188, 'Consumo', 'Consumo Finca', '07:00 AM', 1, null, 'Consumo Quincenal de la Finca (excluido de caja comercial).'],
      ['L-1005', 'Sem 1 (23–29 Oct)', 'oct', 'Martes', '27/10/26', 16, 69, 8.358, '30/10/26', 'Victor Sobrino', '07:10 AM', 0, null, 'Despacho normal.'],
      ['L-1006', 'Sem 1 (23–29 Oct)', 'oct', 'Miércoles', '28/10/26', 16, 68, 9.070, '30/10/26', 'Victor Sobrino', '06:48 AM', 0, null, 'Excelente cuajado (7.50 LT/Kg).'],
      ['L-1007', 'Sem 1 (23–29 Oct)', 'oct', 'Jueves', '29/10/26', 16, 70, 9.494, '30/10/26', 'Victor Sobrino', '06:52 AM', 0, null, 'Mejor rendimiento del ciclo (7.37 LT/Kg).'],
      ['L-1008', 'Sem 2 (30 Oct–05 Nov)', 'oct', 'Viernes', '30/10/26', 16, 72, 8.908, '02/11/26', 'Sr. Jonny', '06:55 AM', 0, 8.908, 'Verificado con foto en balanza Maxi House (coincidencia exacta).'],
      ['L-1009', 'Sem 2 (30 Oct–05 Nov)', 'oct', 'Sábado', '31/10/26', 17, 75, 9.772, '02/11/26', 'Sr. Jonny', '07:02 AM', 0, 9.774, 'Etiqueta dice 9.772 Kg; pantalla balanza Maxi House marcó 9.774 Kg (+2 g).'],
      ['L-1010', 'Sem 2 (30 Oct–05 Nov)', 'nov', 'Domingo', '01/11/26', 17, 72, 9.562, '02/11/26', 'Sr. Jonny', '06:58 AM', 0, 9.562, 'Verificado con foto en balanza Maxi House (coincidencia exacta).'],
      ['L-1011', 'Sem 2 (30 Oct–05 Nov)', 'nov', 'Lunes', '02/11/26', 17, 74, 8.386, '06/11/26', 'Sr. Jonny', '07:15 AM', 0, null, 'ALERTA: Rendimiento crítico del mes (8.82 LT/Kg). Revisar cuajado.'],
      ['L-1012', 'Sem 2 (30 Oct–05 Nov)', 'nov', 'Martes', '03/11/26', 17, 70, 8.580, '06/11/26', 'Victor Sobrino', '07:00 AM', 0, null, 'Rendimiento aceptable (8.16 LT/Kg).'],
      ['L-1013', 'Sem 2 (30 Oct–05 Nov)', 'nov', 'Miércoles', '04/11/26', 17, 74, 8.808, '06/11/26', 'Victor Sobrino', '07:04 AM', 0, null, 'Rendimiento por encima del umbral (8.40 LT/Kg).'],
      ['L-1014', 'Sem 2 (30 Oct–05 Nov)', 'nov', 'Jueves', '05/11/26', 17, 74, 9.494, '06/11/26', 'Victor Sobrino', '06:56 AM', 0, null, 'Recuperación de rendimiento (7.79 LT/Kg).'],
      ['L-1015', 'Sem 3 (06–12 Nov)', 'nov', 'Viernes', '06/11/26', 17, 73, 8.798, '09/11/26', 'Victor Sobrino', '07:00 AM', 0, null, 'Jornada normal (8.30 LT/Kg).'],
      ['L-1016', 'Sem 3 (06–12 Nov)', 'nov', 'Sábado', '07/11/26', 17, 74, 8.434, '09/11/26', 'Victor Sobrino', '07:08 AM', 0, 8.434, 'Verificado con foto en balanza Maxi House. Rendimiento bajo (8.77 LT/Kg).'],
      ['L-1017', 'Sem 3 (06–12 Nov)', 'nov', 'Domingo', '08/11/26', 17, 74, 9.910, '09/11/26', 'Victor Sobrino', '06:54 AM', 0, null, 'Excelente rendimiento (7.47 LT/Kg).'],
      ['L-1018', 'Sem 3 (06–12 Nov)', 'nov', 'Lunes', '09/11/26', 15, 70, null, 'Pendiente', 'Pendiente', '07:12 AM', 0, null, 'ALERTA: Sin peso de queso ni despacho registrado. Días 10, 11 y 12 en blanco.'],
      ['L-1019', 'Sem 4 (13–19 Nov)', 'nov', 'Viernes', '13/11/26', 17, 72, 9.452, '14/11/26', 'Victor Sobrino', '06:52 AM', 0, null, 'Buen rendimiento (7.62 LT/Kg).'],
      ['L-1020', 'Sem 4 (13–19 Nov)', 'nov', 'Sábado', '14/11/26', 18, 77, 8.994, '16/11/26', 'Sr. Jonny', '07:05 AM', 0, null, 'ALERTA: Caída de rendimiento a 8.56 LT/Kg.'],
      ['L-1021', 'Sem 4 (13–19 Nov)', 'nov', 'Domingo', '15/11/26', 18, 80, 10.348, '16/11/26', 'Sr. Jonny', '06:58 AM', 0, null, 'Lote destacado de la semana (10.348 Kg).'],
      ['L-1022', 'Sem 4 (13–19 Nov)', 'nov', 'Lunes', '16/11/26', 18, 78, 9.432, '19/11/26', 'Victor Sobrino', '07:01 AM', 0, null, 'Producción estable (8.27 LT/Kg).'],
      ['L-1023', 'Sem 4 (13–19 Nov)', 'nov', 'Martes', '17/11/26', 18, 80, 9.748, '19/11/26', 'Victor Sobrino', '07:00 AM', 0, null, 'Producción alta y estable (8.21 LT/Kg).'],
      ['L-1024', 'Sem 4 (13–19 Nov)', 'nov', 'Miércoles', '18/11/26', 18, 75, 9.744, '20/11/26', 'Victor Sobrino', '06:55 AM', 0, null, 'Buen rendimiento (7.70 LT/Kg).'],
      ['L-1025', 'Sem 4 (13–19 Nov)', 'nov', 'Jueves', '19/11/26', 18, 75, 9.942, '20/11/26', 'Victor Sobrino', '06:50 AM', 0, null, 'Mejor rendimiento de la semana 4 (7.54 LT/Kg).'],
      ['L-1026', 'Sem 5 (20–26 Nov)', 'nov', 'Viernes', '20/11/26', 18, 76, 8.763, '23/11/26', 'Victor Sobrino', '06:55 AM', 0, null, 'ALERTA: Rendimiento bajo (8.67 LT/Kg). Peso 8.763 Kg idéntico al domingo 22/11.'],
      ['L-1027', 'Sem 5 (20–26 Nov)', 'nov', 'Sábado', '21/11/26', 18, 75, 9.647, '23/11/26', 'Victor Sobrino', '07:00 AM', 0, null, 'Buen cuajado (7.77 LT/Kg).'],
      ['L-1028', 'Sem 5 (20–26 Nov)', 'nov', 'Domingo', '22/11/26', 16, 69, 8.763, '23/11/26', 'Victor Sobrino', '06:58 AM', 0, null, 'Rendimiento 7.87 LT/Kg. Revisar si 8.763 Kg fue duplicado del viernes 20/11.'],
      ['L-1029', 'Sem 5 (20–26 Nov)', 'nov', 'Lunes', '23/11/26', 18, 80, 10.268, '24/11/26', 'Victor Sobrino', '06:54 AM', 0, null, 'Lote más alto de la semana 5 (10.268 Kg · 7.79 LT/Kg).'],
      ['L-1030', 'Sem 5 (20–26 Nov)', 'nov', 'Martes', '24/11/26', 16, 68, 7.692, '27/11/26', 'Victor Sobrino', '07:06 AM', 0, null, 'ALERTA CRÍTICA: Peor rendimiento registrado (8.84 LT/Kg). Revisar merma.'],
      ['L-1031', 'Sem 5 (20–26 Nov)', 'nov', 'Miércoles', '25/11/26', 18, 80, 10.108, 'Consumo', 'Consumo Finca', '06:52 AM', 1, null, 'Se dejó para Consumo Finca (excluido de caja comercial · 7.91 LT/Kg).'],
      ['L-1032', 'Sem 5 (20–26 Nov)', 'nov', 'Jueves', '26/11/26', 16, 75, 9.776, '27/11/26', 'Victor Sobrino', '06:50 AM', 0, null, 'Mejor rendimiento de la semana 5 (7.67 LT/Kg).']
    ];
    const insRec = db.prepare(`
      INSERT INTO cheese_records (
        lot_code, week_label, month_key, day_name, milking_date, cows_count, milk_liters, cheese_kg,
        exit_date, responsible, timestamp_label, is_internal, scale_weight, note,
        unit_price_usd_snapshot, computed_revenue_usd, created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 5.00, ?, ?)
    `);
    const tx = db.transaction((rows) => {
      for (const r of rows) {
        const rev = (r[11] || r[7] === null) ? 0 : Number((r[7] * 5.00).toFixed(2));
        insRec.run(...r, rev, creatorId);
      }
    });
    tx(initialRecords);
  }

  const existingCorr = db.prepare('SELECT COUNT(*) AS cnt FROM correction_requests').get().cnt;
  if (existingCorr === 0) {
    const insCorr = db.prepare(`
      INSERT INTO correction_requests (req_code, lot_code, record_label, field_name, field_label, old_value, new_value, reason, requested_by, timestamp_label, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE')
    `);
    insCorr.run('COR-03', 'L-1028', 'Domingo 22/11/26 (69 LT / 16 vacas)', 'queso', 'Peso Queso (Kg)', '8.763', 8.763, 'Verificación preventiva: el peso 8.763 Kg es igual al del viernes 20/11 (76 LT). Confirmar con etiqueta o balanza.', 'Auditoría Automática', '27/11 · 12:15 PM');
    insCorr.run('COR-01', 'L-1018', 'Lunes 09/11/26 (70 LT / 15 vacas)', 'queso', 'Peso Queso (Kg)', 'Sin dato', 8.850, 'El cuaderno físico quedó sin anotar el peso del queso y despacho al cierre del lunes 09/11.', 'Victor Sobrino (Operador)', '10/11 · 08:20 AM');
    insCorr.run('COR-02', 'L-1009', 'Sábado 31/10/26 (75 LT)', 'queso', 'Peso Queso (Kg)', '9.772', 9.774, 'Ajuste de +2 gramos detectado en fotografía de balanza digital Maxi House (9.774 Kg en pantalla).', 'Auditoría Automática', '02/11 · 07:45 AM');
  }

  const existingReps = db.prepare('SELECT COUNT(*) AS cnt FROM formula_reports').get().cnt;
  if (existingReps === 0) {
    db.prepare(`
      INSERT INTO formula_reports (rep_code, cheese_style, milk_liters, real_kg, outcome, issue, note, actor_name, actor_role, reported_by)
      VALUES ('REP-01', 'Queso Blanco Semiduro Llanero', 75, 9.776, 'exacto', '', 'Cuajado firme a los 30 min, suero verde-amarillento claro y rendimiento óptimo (7.67 L/Kg).', 'Victor Sobrino', 'Operador de Campo', ?)
    `).run(creatorId);
  }
}
seedInitialData();

// ============================================================================
// 4. EXPRESS, HTTPS, HELMET CSP, CORS Y RATE LIMITING
// ============================================================================
const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  if (FORCE_HTTPS && IS_PROD && req.headers['x-forwarded-proto'] !== 'https' && !req.secure) {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
});

app.use(helmet({
  hsts: FORCE_HTTPS ? { maxAge: 31536000, includeSubDomains: true, preload: true } : false,
  frameguard: { action: 'deny' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'unsafe-inline'",
        'https://cdn.tailwindcss.com',
        'https://unpkg.com',
        'https://cdn.jsdelivr.net'
      ],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  }
}));

app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);
    if (ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
    logSecurityEvent('CORS_BLOCKED', 'warning', 'anon', 'Seguridad', null, `Origen no autorizado bloqueado: ${origin}`);
    return cb(new Error('Origen CORS no permitido'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  allowedHeaders: ['Content-Type', 'X-CSRF-Token']
}));

app.use(express.json({ limit: '250kb' }));
app.use(cookieParser(process.env.COOKIE_SIGNING_SECRET));

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones. Intenta más tarde.' }
});
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos desde esta red. Espera unos minutos.' }
});

app.use('/api/', globalLimiter);
app.use(express.static(path.join(__dirname, 'public'), {
  dotfiles: 'deny',
  maxAge: IS_PROD ? '1h' : 0
}));

// ============================================================================
// 5. AUDITORÍA, ACTIVIDAD, GMAIL SMTP Y WHATSAPP CLOUD API (CON FALLBACK)
// ============================================================================
function logSecurityEvent(eventType, severity, actor, roleLabel, ip, detail) {
  try {
    db.prepare(`
      INSERT INTO security_audit_logs (event_type, severity, actor, role_label, ip_address, detail)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      sanitizeText(eventType, 60),
      ['info', 'warning', 'critical'].includes(severity) ? severity : 'info',
      sanitizeText(actor, 80),
      sanitizeText(roleLabel || 'Sistema', 60),
      sanitizeText(ip || '', 64),
      sanitizeText(detail, 400)
    );
  } catch (_) {}
}

function logUserActivity(user, category, detail, ip) {
  try {
    db.prepare(`
      INSERT INTO user_activity_logs (user_id, username, full_name, role_label, category, detail, ip_address)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      user?.id || null,
      sanitizeText(user?.username || 'visitante', 60),
      sanitizeText(user?.full_name || user?.fullName || 'Visitante', 80),
      sanitizeText(user?.role_label || roleToLabel(user?.role), 60),
      ['SESION', 'NAVEGACION', 'OPERACION', 'SEGURIDAD'].includes(category) ? category : 'OPERACION',
      sanitizeText(detail, 350),
      sanitizeText(ip || '', 64)
    );
  } catch (_) {}
}

const ALERT_EMAIL_TO = (process.env.ALERT_EMAIL_TO || 'ackecarreno@gmail.com').trim();
const SMTP_USER = (process.env.SMTP_USER || '').trim();
const SMTP_PASS = (process.env.SMTP_APP_PASSWORD || '').replace(/\s+/g, '');
const SMTP_HOST = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '465', 10);

const mailTransporter = (SMTP_USER && SMTP_PASS)
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS }
    })
  : null;

async function sendGmailAlert({ subject, text, html, ip = null }) {
  if (!mailTransporter) {
    return { ok: false, reason: 'SMTP_USER o SMTP_APP_PASSWORD no configurado en .env' };
  }
  try {
    await mailTransporter.sendMail({
      from: `"Agro Finca Los Olivos · Alertas" <${SMTP_USER}>`,
      to: ALERT_EMAIL_TO,
      subject,
      text,
      html: html || `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;background:#160A0D;color:#F1DFDD;border-radius:16px;"><h2 style="color:#EEAAC3;margin:0 0 12px;">Agro Finca Los Olivos</h2><p style="white-space:pre-line;line-height:1.6;font-size:14px;">${sanitizeText(text, 2000)}</p><hr style="border:none;border-top:1px solid rgba(241,223,221,0.18);margin:16px 0;"><p style="font-size:11px;color:#EEAAC3;">Enviado automáticamente por AgroNest Finca (${new Date().toISOString()})</p></div>`
    });
    return { ok: true, to: ALERT_EMAIL_TO };
  } catch (err) {
    const safeMsg = sanitizeText(err?.code || err?.message || 'Error SMTP', 180);
    logSecurityEvent('EMAIL_ALERT_FAILED', 'warning', 'Sistema', 'Gmail SMTP', ip, `Error enviando Gmail a ${ALERT_EMAIL_TO}: ${safeMsg}`);
    return { ok: false, reason: safeMsg };
  }
}

async function sendWhatsappCloudMessage(title, detail, explicitPhone = '') {
  const token = (process.env.WHATSAPP_CLOUD_API_TOKEN || '').trim();
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  const cfg = db.prepare('SELECT whatsapp_alert_to FROM notification_config WHERE id = 1').get();
  const to = (explicitPhone || cfg?.whatsapp_alert_to || process.env.WHATSAPP_ALERT_TO || '').replace(/\D/g, '');

  if (!token || !phoneId || !to) {
    return { ok: false, configured: false, reason: 'WhatsApp Cloud API no configurado en .env' };
  }
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: `🔔 AGRO FINCA LOS OLIVOS — ${title}\n${detail}` }
      })
    });
    if (!r.ok) {
      let errText = `HTTP ${r.status}`;
      try {
        const j = await r.json();
        if (j?.error?.message) errText = j.error.message;
      } catch (_) {}
      logSecurityEvent('WHATSAPP_FAILED', 'warning', 'Sistema', 'WhatsApp API', null, `Fallo WhatsApp API: ${errText}`);
      return { ok: false, configured: true, reason: errText };
    }
    return { ok: true, configured: true, to };
  } catch (err) {
    const msg = sanitizeText(err?.message || 'Error de red', 140);
    return { ok: false, configured: true, reason: msg };
  }
}

// Motor unificado: intenta WhatsApp Cloud API y, si no está listo o falla (o si alwaysEmail=true), envía por Gmail
async function dispatchAlert({ title, detail, alwaysEmail = false, ip = null }) {
  const cfg = db.prepare('SELECT auto_alerts_enabled, email_fallback_enabled FROM notification_config WHERE id = 1').get();
  const autoEnabled = cfg ? !!cfg.auto_alerts_enabled : true;
  const emailFallback = cfg ? !!cfg.email_fallback_enabled : true;

  const result = { whatsapp: null, email: null };
  if (autoEnabled) {
    result.whatsapp = await sendWhatsappCloudMessage(title, detail);
  }
  const shouldEmail = alwaysEmail || (emailFallback && (!result.whatsapp || !result.whatsapp.ok));
  if (shouldEmail) {
    result.email = await sendGmailAlert({
      subject: `[Agro Finca Los Olivos] ${title}`,
      text: `${title}\n\n${detail}\n\nFecha (UTC): ${new Date().toISOString()}`,
      ip
    });
  }
  return result;
}

function detectSuspiciousLogin({ user, ip, userAgent }) {
  const reasons = [];
  if (!user) {
    reasons.push('Intento con usuario inexistente en el sistema');
  } else {
    const prev = db.prepare('SELECT ip_address, user_agent FROM sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 1').get(user.id);
    if (prev && prev.ip_address && ip && prev.ip_address !== ip) {
      reasons.push(`Cambio repentino de IP (${prev.ip_address} → ${ip})`);
    }
    if (prev && prev.user_agent && userAgent && prev.user_agent !== userAgent) {
      reasons.push('Cambio inesperado de navegador o dispositivo');
    }
  }
  const recentFails = db.prepare(`
    SELECT COUNT(*) AS cnt FROM security_audit_logs
    WHERE ip_address = ? AND event_type = 'LOGIN_FAILED' AND created_at >= datetime('now', '-10 minutes')
  `).get(sanitizeText(ip || '', 64));
  if (recentFails && recentFails.cnt >= 3) {
    reasons.push(`Ráfaga de ${recentFails.cnt} intentos fallidos en 10 minutos desde la misma IP`);
  }
  return reasons;
}

// ============================================================================
// 6. MIDDLEWARES DE AUTENTICACIÓN, CSRF, ROLES Y CARGA SEGURA DE ARCHIVOS
// ============================================================================
function requireAuth(req, res, next) {
  const rawToken = req.signedCookies?.agronest_sid;
  if (!rawToken) return res.status(401).json({ error: 'No autenticado' });

  const session = db.prepare(`
    SELECT s.token_hash, s.csrf_token, s.expires_at,
           u.id, u.username, u.full_name, u.initials, u.role, u.role_label, u.status
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(sha256(rawToken));

  if (!session || session.expires_at < Date.now()) {
    res.clearCookie('agronest_sid');
    return res.status(401).json({ error: 'Sesión expirada' });
  }
  if (session.status !== 'active') {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.token_hash);
    res.clearCookie('agronest_sid');
    return res.status(403).json({ error: 'Cuenta suspendida o pendiente de validación' });
  }
  req.user = session;
  next();
}

function requireCsrf(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const headerToken = req.headers['x-csrf-token'];
  if (!headerToken || !req.user?.csrf_token) {
    logSecurityEvent('CSRF_MISSING', 'warning', req.user?.username || 'anon', 'Seguridad', req.ip, `Falta token CSRF en ${req.path}`);
    return res.status(403).json({ error: 'Token CSRF inválido' });
  }
  const a = Buffer.from(String(headerToken));
  const b = Buffer.from(String(req.user.csrf_token));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    logSecurityEvent('CSRF_MISMATCH', 'critical', req.user.username, 'Seguridad', req.ip, `Token CSRF manipulado en ${req.path}`);
    return res.status(403).json({ error: 'Token CSRF inválido' });
  }
  next();
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      logSecurityEvent('ADMIN_ROUTE_DENIED', 'critical', req.user?.username || 'anon', 'Seguridad', req.ip, `Acceso denegado a ${req.path}`);
      return res.status(403).json({ error: 'Acceso restringido' });
    }
    next();
  };
}

// Validación de firma binaria (magic bytes) para impedir suplantación de MIME
function hasValidFileSignature(buffer, mimetype) {
  if (!buffer || buffer.length < 4) return false;
  if (mimetype === 'image/jpeg') return buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  if (mimetype === 'image/png') return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
  if (mimetype === 'image/webp') return buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP';
  if (mimetype === 'application/pdf') return buffer.slice(0, 4).toString('ascii') === '%PDF';
  if (mimetype === 'text/csv' || mimetype === 'application/vnd.ms-excel') return true;
  return false;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
  fileFilter(_req, file, cb) {
    const allowedMimes = ['text/csv', 'application/vnd.ms-excel', 'image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowedMimes.includes(file.mimetype)) {
      return cb(new Error('Tipo de archivo no permitido (usa JPG, PNG, WEBP, PDF o CSV)'));
    }
    cb(null, true);
  }
});

// Bloqueo temporal por IP para evitar fuerza bruta sobre usuarios inexistentes
const ipLockouts = new Map();

// ============================================================================
// 7. RUTAS DE AUTENTICACIÓN Y TEMPORIZADOR DE BLOQUEO
// ============================================================================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'AgroNest Finca', geminiModel: runtimeGemini.model });
});

app.get('/api/auth/lockout-status', (req, res) => {
  const now = Date.now();
  const username = sanitizeText(req.query.username || '', 60).toLowerCase();
  let lockedUntil = 0;

  const ipRec = ipLockouts.get(req.ip);
  if (ipRec && ipRec.lockedUntil > now) {
    lockedUntil = Math.max(lockedUntil, ipRec.lockedUntil);
  }
  if (username) {
    const u = db.prepare('SELECT locked_until FROM users WHERE username = ?').get(username);
    if (u && u.locked_until > now) {
      lockedUntil = Math.max(lockedUntil, u.locked_until);
    }
  }
  const retryAfterSeconds = lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0;
  return res.json({ locked: retryAfterSeconds > 0, lockedUntil, retryAfterSeconds });
});

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const username = sanitizeText(req.body?.username, 60).toLowerCase();
  const password = String(req.body?.password || '');
  const now = Date.now();
  const lockDurationMs = LOCKOUT_MINUTES * 60 * 1000;

  // Verificar bloqueo de IP
  const ipState = ipLockouts.get(req.ip) || { fails: 0, lockedUntil: 0 };
  if (ipState.lockedUntil > now) {
    const retryAfterSeconds = Math.ceil((ipState.lockedUntil - now) / 1000);
    return res.status(429).json({
      error: 'Demasiados intentos fallidos. Acceso bloqueado temporalmente.',
      lockedUntil: ipState.lockedUntil,
      retryAfterSeconds
    });
  }

  if (!username || !password) {
    return res.status(400).json({ error: 'Ingresa tu usuario y contraseña.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);

  // Verificar bloqueo de cuenta
  if (user && user.locked_until > now) {
    const retryAfterSeconds = Math.ceil((user.locked_until - now) / 1000);
    return res.status(429).json({
      error: 'Cuenta bloqueada temporalmente por seguridad.',
      lockedUntil: user.locked_until,
      retryAfterSeconds
    });
  }

  // Verificar estado activo ANTES de emitir sesión
  if (user && user.status !== 'active') {
    const reason = user.status === 'pending'
      ? 'Tu cuenta está pendiente de validación por acke.dev.'
      : 'Tu cuenta se encuentra suspendida temporalmente.';
    logSecurityEvent('LOGIN_BLOCKED_STATUS', 'warning', username, user.role_label, req.ip, `Intento bloqueado (estado: ${user.status}).`);
    logUserActivity(user, 'SEGURIDAD', `Intento de acceso bloqueado (cuenta ${user.status}).`, req.ip);
    return res.status(403).json({ error: reason });
  }

  const valid = user && verifyPasswordForUser(password, user);
  if (!valid) {
    let lockedUntil = 0;
    let remainingAttempts = MAX_FAILED_ATTEMPTS;

    if (user) {
      const fails = user.failed_attempts + 1;
      remainingAttempts = Math.max(0, MAX_FAILED_ATTEMPTS - fails);
      if (fails >= MAX_FAILED_ATTEMPTS) {
        lockedUntil = now + lockDurationMs;
        db.prepare('UPDATE users SET failed_attempts = 0, locked_until = ? WHERE id = ?').run(lockedUntil, user.id);
        logSecurityEvent('ACCOUNT_LOCKED', 'critical', username, user.role_label, req.ip, `Bloqueo ${LOCKOUT_MINUTES} min tras ${MAX_FAILED_ATTEMPTS} fallos. Alerta enviada.`);
        logUserActivity(user, 'SEGURIDAD', `Cuenta bloqueada temporalmente (${LOCKOUT_MINUTES} min) por intentos fallidos.`, req.ip);
        dispatchAlert({
          title: `Cuenta bloqueada: ${username}`,
          detail: `Se bloqueó temporalmente la cuenta "${username}" por ${LOCKOUT_MINUTES} minutos tras ${MAX_FAILED_ATTEMPTS} intentos fallidos.\nIP: ${req.ip || 'desconocida'}\nNavegador: ${sanitizeText(req.headers['user-agent'], 140)}`,
          alwaysEmail: true,
          ip: req.ip
        });
      } else {
        db.prepare('UPDATE users SET failed_attempts = ? WHERE id = ?').run(fails, user.id);
      }
    } else {
      ipState.fails += 1;
      remainingAttempts = Math.max(0, MAX_FAILED_ATTEMPTS - ipState.fails);
      if (ipState.fails >= MAX_FAILED_ATTEMPTS) {
        lockedUntil = now + lockDurationMs;
        ipState.fails = 0;
        ipState.lockedUntil = lockedUntil;
        dispatchAlert({
          title: `Bloqueo temporal por intentos fallidos (${username})`,
          detail: `Se bloqueó la IP ${req.ip || 'desconocida'} durante ${LOCKOUT_MINUTES} minutos tras ${MAX_FAILED_ATTEMPTS} intentos fallidos con usuario "${username}".`,
          alwaysEmail: true,
          ip: req.ip
        });
      }
      ipLockouts.set(req.ip, ipState);
    }

    logSecurityEvent('LOGIN_FAILED', 'warning', username, 'Seguridad', req.ip, `Intento de inicio de sesión fallido.`);
    const susReasons = detectSuspiciousLogin({ user, ip: req.ip, userAgent: req.headers['user-agent'] });
    if (susReasons.length >= 2) {
      dispatchAlert({
        title: `Inicio de sesión sospechoso: ${username}`,
        detail: `Motivo: ${susReasons.join(' · ')}\nIP: ${req.ip || 'desconocida'}\nNavegador: ${sanitizeText(req.headers['user-agent'], 140)}`,
        alwaysEmail: true,
        ip: req.ip
      });
    }

    if (lockedUntil > now) {
      const retryAfterSeconds = Math.ceil((lockedUntil - now) / 1000);
      return res.status(429).json({
        error: `Cuenta bloqueada temporalmente (${retryAfterSeconds}s) por seguridad.`,
        lockedUntil,
        retryAfterSeconds
      });
    }
    return res.status(401).json({
      error: `Usuario o contraseña incorrectos. Intentos restantes: ${remainingAttempts}.`,
      remainingAttempts
    });
  }

  // Verificar actividad sospechosa ANTES de insertar la nueva sesión (corrige bug previo)
  const okSus = detectSuspiciousLogin({ user, ip: req.ip, userAgent: req.headers['user-agent'] });

  ipLockouts.delete(req.ip);
  const lastLoginStr = new Date().toLocaleString('es-VE', { dateStyle: 'short', timeStyle: 'short' });
  db.prepare('UPDATE users SET failed_attempts = 0, locked_until = 0, last_login_at = ? WHERE id = ?').run(lastLoginStr, user.id);

  const rawSessionToken = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const ttlMs = user.role === 'operator' ? 4 * 60 * 60 * 1000 : 12 * 60 * 60 * 1000;

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, csrf_token, ip_address, user_agent, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(sha256(rawSessionToken), user.id, csrfToken, req.ip, sanitizeText(req.headers['user-agent'], 160), now + ttlMs);

  const isSecureReq = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  res.cookie('agronest_sid', rawSessionToken, {
    httpOnly: true,
    secure: IS_PROD && (FORCE_HTTPS || isSecureReq),
    sameSite: 'strict',
    signed: true,
    maxAge: ttlMs
  });

  if (okSus.length) {
    logSecurityEvent('SUSPICIOUS_LOGIN', 'warning', user.username, user.role_label, req.ip, okSus.join(' · '));
    dispatchAlert({
      title: `Nuevo acceso inusual: ${user.username}`,
      detail: `Motivo: ${okSus.join(' · ')}\nUsuario: ${user.full_name} (@${user.username})\nIP: ${req.ip || 'desconocida'}`,
      alwaysEmail: true,
      ip: req.ip
    });
  }

  logSecurityEvent('LOGIN_SUCCESS', 'info', user.full_name, user.role_label, req.ip, 'Inició sesión en AgroNest Finca.');
  logUserActivity(user, 'SESION', 'Inició sesión correctamente en AgroNest Finca.', req.ip);

  return res.json({
    user: {
      id: user.id,
      username: user.username,
      name: user.full_name,
      initials: user.initials || makeInitials(user.full_name),
      role: user.role,
      roleLabel: user.role_label || roleToLabel(user.role)
    },
    csrfToken
  });
});

app.get('/api/auth/session', requireAuth, (req, res) => {
  return res.json({
    user: {
      id: req.user.id,
      username: req.user.username,
      name: req.user.full_name,
      initials: req.user.initials || makeInitials(req.user.full_name),
      role: req.user.role,
      roleLabel: req.user.role_label || roleToLabel(req.user.role)
    },
    csrfToken: req.user.csrf_token
  });
});

app.post('/api/auth/logout', requireAuth, requireCsrf, (req, res) => {
  logUserActivity(req.user, 'SESION', 'Cerró sesión en la plataforma.', req.ip);
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.user.token_hash);
  res.clearCookie('agronest_sid');
  return res.json({ ok: true });
});

// ============================================================================
// 8. BOOTSTRAP DE DATOS (SINCRONIZACIÓN MULTI-NAVEGADOR)
// ============================================================================
function serializeRecordRow(r) {
  return {
    id: r.lot_code,
    week: r.week_label,
    month: r.month_key,
    dia: r.day_name,
    fechaOrdeno: r.milking_date,
    vacas: r.cows_count,
    leche: r.milk_liters,
    queso: r.cheese_kg,
    fechaSalida: r.exit_date,
    responsable: r.responsible,
    timestamp: r.timestamp_label,
    isInternalConsumption: Boolean(r.is_internal),
    scaleWeight: r.scale_weight,
    note: r.note || ''
  };
}

function getIntegrationsSummary() {
  const waToken = Boolean((process.env.WHATSAPP_CLOUD_API_TOKEN || '').trim());
  const waPhoneId = Boolean((process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim());
  const cfg = db.prepare('SELECT * FROM notification_config WHERE id = 1').get();
  const waTo = (cfg?.whatsapp_alert_to || process.env.WHATSAPP_ALERT_TO || '').trim();
  return {
    gemini: {
      configured: Boolean(runtimeGemini.apiKey),
      model: runtimeGemini.model
    },
    whatsapp: {
      configured: waToken && waPhoneId && Boolean(waTo),
      hasToken: waToken,
      hasPhoneId: waPhoneId,
      targetPhone: waTo
    },
    gmail: {
      configured: Boolean(mailTransporter),
      to: ALERT_EMAIL_TO,
      smtpUser: SMTP_USER || '(no configurado)'
    }
  };
}

app.get('/api/bootstrap', requireAuth, (req, res) => {
  const pricing = db.prepare('SELECT cheese_price_usd, monthly_fixed_cost_usd FROM pricing_config WHERE id = 1').get();
  const notif = db.prepare('SELECT * FROM notification_config WHERE id = 1').get();
  const records = db.prepare('SELECT * FROM cheese_records ORDER BY id ASC').all().map(serializeRecordRow);
  const formulaReports = db.prepare('SELECT * FROM formula_reports ORDER BY id DESC LIMIT 30').all().map(r => ({
    id: r.rep_code,
    time: r.created_at,
    actor: r.actor_name,
    role: r.actor_role,
    cheese: r.cheese_style,
    liters: r.milk_liters,
    realKg: r.real_kg,
    outcome: r.outcome,
    issue: r.issue || '',
    note: r.note || ''
  }));

  const payload = {
    pricing: {
      cheesePriceUSD: pricing.cheese_price_usd,
      monthlyFixedCostUSD: pricing.monthly_fixed_cost_usd
    },
    notifications: {
      phone: notif?.whatsapp_alert_to || '',
      enabled: notif ? Boolean(notif.auto_alerts_enabled) : true,
      eodEnabled: notif ? Boolean(notif.eod_enabled) : true,
      eodTime: notif?.eod_time || '20:00',
      emailFallback: notif ? Boolean(notif.email_fallback_enabled) : true
    },
    records,
    formulaReports,
    geminiModel: runtimeGemini.model,
    geminiConfigured: Boolean(runtimeGemini.apiKey)
  };

  if (req.user.role === 'admin' || req.user.role === 'programmer') {
    payload.corrections = db.prepare('SELECT * FROM correction_requests ORDER BY id DESC').all().map(c => ({
      id: c.req_code,
      dbId: c.id,
      recordId: c.lot_code,
      recordLabel: c.record_label,
      field: c.field_name,
      fieldLabel: c.field_label,
      oldValue: c.old_value,
      newValue: c.new_value,
      reason: c.reason,
      requestedBy: c.requested_by,
      timestamp: c.timestamp_label,
      status: c.status
    }));
    payload.auditLogs = db.prepare('SELECT * FROM security_audit_logs ORDER BY id DESC LIMIT 100').all().map(l => ({
      time: l.created_at,
      actor: l.actor,
      role: l.role_label || l.event_type,
      action: l.detail
    }));
  }

  if (req.user.role === 'programmer') {
    payload.users = db.prepare(`
      SELECT id, username, full_name, initials, role, role_label, status, last_login_at, created_at
      FROM users ORDER BY id ASC
    `).all().map(u => ({
      id: u.id,
      username: u.username,
      name: u.full_name,
      initials: u.initials || makeInitials(u.full_name),
      role: u.role,
      roleLabel: u.role_label || roleToLabel(u.role),
      status: u.status,
      lastLogin: u.last_login_at || 'Nunca'
    }));
    payload.activityLogs = db.prepare('SELECT * FROM user_activity_logs ORDER BY id DESC LIMIT 150').all().map(a => ({
      time: a.created_at,
      username: a.username,
      name: a.full_name || a.username,
      role: a.role_label || 'Usuario',
      category: a.category,
      detail: a.detail
    }));
    payload.discrepancies = db.prepare('SELECT * FROM scanner_discrepancies ORDER BY id DESC LIMIT 50').all().map(d => ({
      id: d.disc_code,
      dbId: d.id,
      time: d.created_at,
      sentBy: d.sent_by,
      data: { fechaOrdeno: d.milking_date, vacas: d.cows_count, leche: d.milk_liters, queso: d.cheese_kg },
      reasons: d.reasons,
      status: d.status
    }));
    payload.integrations = getIntegrationsSummary();
  }

  return res.json(payload);
});

// ============================================================================
// 9. PRECIOS, NOTIFICACIONES, JORNADAS, CORRECCIONES Y REPORTES DE FÓRMULA
// ============================================================================
app.put('/api/admin/pricing', requireAuth, requireCsrf, requireRole('admin', 'programmer'), async (req, res) => {
  const price = Number(req.body?.cheesePriceUSD);
  const fixedCost = Number(req.body?.monthlyFixedCostUSD);
  if (!Number.isFinite(price) || price <= 0 || price > 100 || !Number.isFinite(fixedCost) || fixedCost < 0) {
    return res.status(400).json({ error: 'Valores financieros fuera de rango válido' });
  }
  db.prepare(`
    UPDATE pricing_config
    SET cheese_price_usd = ?, monthly_fixed_cost_usd = ?, updated_by = ?, updated_at = datetime('now')
    WHERE id = 1
  `).run(price, fixedCost, req.user.id);

  logSecurityEvent('PRICING_UPDATED', 'info', req.user.full_name, req.user.role_label, req.ip, `Actualizó precios: Queso $${price.toFixed(2)}/Kg · Gastos $${fixedCost.toFixed(2)}/mes.`);
  logUserActivity(req.user, 'OPERACION', `Actualizó precio a $${price.toFixed(2)}/Kg y gastos fijos a $${fixedCost.toFixed(2)}.`, req.ip);
  const alertResult = await dispatchAlert({
    title: 'Precios y Costos Actualizados',
    detail: `Actualizado por ${req.user.full_name}: Queso $${price.toFixed(2)}/Kg · Gastos fijos $${fixedCost.toFixed(2)}/mes.`,
    ip: req.ip
  });
  return res.json({ ok: true, cheesePriceUSD: price, monthlyFixedCostUSD: fixedCost, alertResult });
});

app.put('/api/admin/notifications', requireAuth, requireCsrf, requireRole('admin', 'programmer'), (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '').slice(0, 20);
  const enabled = req.body?.enabled ? 1 : 0;
  const eodEnabled = req.body?.eodEnabled ? 1 : 0;
  const eodTime = /^\d{2}:\d{2}$/.test(String(req.body?.eodTime || '')) ? String(req.body.eodTime) : '20:00';
  const emailFallback = req.body?.emailFallback !== false ? 1 : 0;

  db.prepare(`
    UPDATE notification_config
    SET whatsapp_alert_to = ?, auto_alerts_enabled = ?, eod_enabled = ?, eod_time = ?, email_fallback_enabled = ?, updated_by = ?, updated_at = datetime('now')
    WHERE id = 1
  `).run(phone, enabled, eodEnabled, eodTime, emailFallback, req.user.id);

  logUserActivity(req.user, 'OPERACION', `Actualizó configuración de alertas (WhatsApp: ${phone || 'sin número'}, Cierre: ${eodTime}).`, req.ip);
  return res.json({ ok: true, integrations: req.user.role === 'programmer' ? getIntegrationsSummary() : undefined });
});

app.post('/api/records', requireAuth, requireCsrf, async (req, res) => {
  const milkingDate = sanitizeText(req.body?.fechaOrdeno || req.body?.milkingDate, 20);
  const dayName = sanitizeText(req.body?.dia || 'Jornada', 20);
  const weekLabel = sanitizeText(req.body?.week || 'Sem 5 (20–26 Nov)', 40);
  const monthKey = sanitizeText(req.body?.month || 'nov', 12);
  const cows = parseInt(req.body?.vacas ?? req.body?.cowsCount, 10);
  const milk = Number(req.body?.leche ?? req.body?.milkLiters);
  const cheeseRaw = req.body?.queso ?? req.body?.cheeseKg;
  const cheese = (cheeseRaw === null || cheeseRaw === undefined || cheeseRaw === '') ? null : Number(cheeseRaw);
  const responsible = sanitizeText(req.body?.responsable || req.body?.responsible || req.user.full_name, 80);
  const isInternal = (req.body?.isInternalConsumption || req.body?.isInternal || responsible.toLowerCase().includes('consumo')) ? 1 : 0;
  const exitDate = sanitizeText(req.body?.fechaSalida || (isInternal ? 'Consumo' : 'En Cava'), 30);
  const note = sanitizeText(req.body?.note || `Cargado por ${req.user.full_name}.`, 240);
  const overwriteExisting = Boolean(req.body?.overwriteExisting);

  if (!milkingDate || !Number.isInteger(cows) || cows < 1 || cows > 500 ||
      !Number.isFinite(milk) || milk <= 0 || milk > 5000 ||
      (cheese !== null && (!Number.isFinite(cheese) || cheese <= 0 || cheese > 1000))) {
    return res.status(400).json({ error: 'Datos de jornada fuera de rango permitido' });
  }

  const pricing = db.prepare('SELECT cheese_price_usd FROM pricing_config WHERE id = 1').get();
  const unitPrice = pricing.cheese_price_usd;
  const computedRevenue = (isInternal || cheese === null) ? 0 : Number((cheese * unitPrice).toFixed(2));
  const nowLabel = new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });

  const existing = db.prepare('SELECT * FROM cheese_records WHERE milking_date = ?').get(milkingDate);
  if (existing && overwriteExisting) {
    if (!['admin', 'programmer'].includes(req.user.role)) {
      return res.status(403).json({ error: 'Solo administración o acke.dev puede sobrescribir una jornada existente' });
    }
    db.prepare(`
      UPDATE cheese_records
      SET cows_count = ?, milk_liters = ?, cheese_kg = ?, responsible = ?, is_internal = ?, note = ?, computed_revenue_usd = ?
      WHERE id = ?
    `).run(cows, milk, cheese, responsible, isInternal, note, computedRevenue, existing.id);

    const updated = db.prepare('SELECT * FROM cheese_records WHERE id = ?').get(existing.id);
    logSecurityEvent('RECORD_UPDATED', 'info', req.user.full_name, req.user.role_label, req.ip, `Actualizó lote ${existing.lot_code} (${milkingDate}): ${milk} LT -> ${cheese ?? 'Pend.'} Kg.`);
    logUserActivity(req.user, 'OPERACION', `Actualizó jornada ${milkingDate} (${milk} LT -> ${cheese ?? 'Pend.'} Kg).`, req.ip);
    const alertResult = await dispatchAlert({
      title: `Jornada Actualizada (${milkingDate})`,
      detail: `Lote ${existing.lot_code}: ${milk} LT → ${cheese ? cheese.toFixed(3) + ' Kg' : 'Pendiente'} (${responsible}). Modificado por ${req.user.full_name}.`,
      ip: req.ip
    });
    return res.json({ record: serializeRecordRow(updated), alertResult });
  }

  const lotCode = sanitizeText(req.body?.idPrefix || 'L', 4) + '-' + String(Date.now()).slice(-5);
  const info = db.prepare(`
    INSERT INTO cheese_records (
      lot_code, week_label, month_key, day_name, milking_date, cows_count, milk_liters, cheese_kg,
      exit_date, responsible, timestamp_label, is_internal, note,
      unit_price_usd_snapshot, computed_revenue_usd, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(lotCode, weekLabel, monthKey, dayName, milkingDate, cows, milk, cheese, exitDate, responsible, nowLabel, isInternal, note, unitPrice, computedRevenue, req.user.id);

  const inserted = db.prepare('SELECT * FROM cheese_records WHERE id = ?').get(info.lastInsertRowid);
  const rend = cheese ? (milk / cheese).toFixed(2) : 'Pend.';
  logSecurityEvent('RECORD_CREATED', 'info', req.user.full_name, req.user.role_label, req.ip, `Nuevo registro ${lotCode}: ${milk} LT -> ${cheese ? cheese.toFixed(3) + ' Kg' : 'Pend.'} (${rend} LT/Kg).`);
  logUserActivity(req.user, 'OPERACION', `Registró jornada ${lotCode}: ${milk} LT -> ${cheese ? cheese.toFixed(3) + ' Kg' : 'Pend.'}.`, req.ip);

  const alertResult = await dispatchAlert({
    title: 'Nueva Jornada Registrada',
    detail: `Lote ${lotCode} (${milkingDate}): ${cows} vacas · ${milk} LT → ${cheese ? cheese.toFixed(3) + ' Kg' : 'Pend.'} (${rend} LT/Kg) · ${responsible}.`,
    ip: req.ip
  });

  return res.status(201).json({ record: serializeRecordRow(inserted), computedRevenue, unitPrice, alertResult });
});

app.post('/api/corrections', requireAuth, requireCsrf, async (req, res) => {
  const lotCode = sanitizeText(req.body?.recordId, 30);
  const field = sanitizeText(req.body?.field, 20);
  const newValue = Number(req.body?.newValue);
  const reason = sanitizeText(req.body?.reason, 300);

  if (!lotCode || !['queso', 'leche', 'vacas'].includes(field) || !Number.isFinite(newValue) || newValue <= 0 || !reason) {
    return res.status(400).json({ error: 'Datos de solicitud inválidos' });
  }
  const rec = db.prepare('SELECT * FROM cheese_records WHERE lot_code = ?').get(lotCode);
  if (!rec) return res.status(404).json({ error: 'Registro no encontrado' });

  const fieldLabels = { queso: 'Peso Queso (Kg)', leche: 'Litros Leche', vacas: 'Vacas' };
  const oldVal = field === 'queso' ? (rec.cheese_kg ?? 'Sin dato') : field === 'leche' ? rec.milk_liters : rec.cows_count;
  const count = db.prepare('SELECT COUNT(*) AS cnt FROM correction_requests').get().cnt;
  const reqCode = `COR-${String(count + 1).padStart(2, '0')}`;
  const nowLabel = new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
  const recordLabel = `${rec.day_name} ${rec.milking_date} (${rec.milk_liters} LT)`;
  const requester = `${req.user.full_name} (${req.user.role_label})`;

  const info = db.prepare(`
    INSERT INTO correction_requests (req_code, lot_code, record_label, field_name, field_label, old_value, new_value, reason, requested_by, timestamp_label, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDIENTE')
  `).run(reqCode, lotCode, recordLabel, field, fieldLabels[field], String(oldVal), newValue, reason, requester, nowLabel);

  logUserActivity(req.user, 'OPERACION', `Solicitó ajuste ${reqCode} en ${recordLabel} (${fieldLabels[field]}: ${oldVal} -> ${newValue}).`, req.ip);
  await dispatchAlert({
    title: `Nueva Solicitud de Ajuste (${reqCode})`,
    detail: `${recordLabel}\nCampo: ${fieldLabels[field]} (${oldVal} → ${newValue})\nMotivo: ${reason}\nSolicitado por: ${requester}`,
    ip: req.ip
  });

  return res.status(201).json({
    correction: {
      id: reqCode, dbId: info.lastInsertRowid, recordId: lotCode, recordLabel,
      field, fieldLabel: fieldLabels[field], oldValue: String(oldVal), newValue,
      reason, requestedBy: requester, timestamp: nowLabel, status: 'PENDIENTE'
    }
  });
});

app.patch('/api/corrections/:reqCode', requireAuth, requireCsrf, requireRole('admin', 'programmer'), async (req, res) => {
  const reqCode = sanitizeText(req.params.reqCode, 30);
  const approve = Boolean(req.body?.approve);
  const corr = db.prepare('SELECT * FROM correction_requests WHERE req_code = ?').get(reqCode);
  if (!corr) return res.status(404).json({ error: 'Solicitud no encontrada' });
  if (corr.status !== 'PENDIENTE') return res.status(409).json({ error: 'La solicitud ya fue procesada' });

  const newStatus = approve ? 'APROBADA' : 'RECHAZADA';
  db.prepare('UPDATE correction_requests SET status = ?, reviewed_by = ? WHERE id = ?').run(newStatus, req.user.id, corr.id);

  if (approve) {
    const col = corr.field_name === 'queso' ? 'cheese_kg' : corr.field_name === 'leche' ? 'milk_liters' : 'cows_count';
    db.prepare(`UPDATE cheese_records SET ${col} = ? WHERE lot_code = ?`).run(corr.new_value, corr.lot_code);
    if (corr.field_name === 'queso') {
      db.prepare("UPDATE cheese_records SET responsible = CASE WHEN responsible = 'Pendiente' THEN 'Victor Sobrino' ELSE responsible END, exit_date = CASE WHEN exit_date = 'Pendiente' THEN 'Ajuste Admin' ELSE exit_date END WHERE lot_code = ?").run(corr.lot_code);
    }
  }

  logSecurityEvent('CORRECTION_PROCESSED', 'info', req.user.full_name, req.user.role_label, req.ip, `${approve ? 'Aprobó' : 'Rechazó'} solicitud ${reqCode} (${corr.record_label}: ${corr.old_value} -> ${corr.new_value}).`);
  const alertResult = await dispatchAlert({
    title: approve ? `Ajuste Aprobado (${reqCode})` : `Ajuste Rechazado (${reqCode})`,
    detail: `${corr.record_label}: ${corr.old_value} → ${corr.new_value}\nProcesado por: ${req.user.full_name}`,
    ip: req.ip
  });

  return res.json({ ok: true, status: newStatus, alertResult });
});

app.post('/api/formula-reports', requireAuth, requireCsrf, async (req, res) => {
  const cheeseStyle = sanitizeText(req.body?.cheeseStyle, 80);
  const milkLiters = Number(req.body?.milkLiters);
  const realKgRaw = req.body?.realKg;
  const realKg = (realKgRaw === null || realKgRaw === undefined || realKgRaw === '') ? null : Number(realKgRaw);
  const outcome = req.body?.outcome === 'malo' ? 'malo' : 'exacto';
  const issue = sanitizeText(req.body?.issue || '', 160);
  const note = sanitizeText(req.body?.note || '', 260);

  if (!cheeseStyle || !Number.isFinite(milkLiters) || milkLiters <= 0) {
    return res.status(400).json({ error: 'Datos de fórmula inválidos' });
  }
  const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM formula_reports').get().cnt;
  const repCode = `REP-${String(cnt + 1).padStart(2, '0')}`;
  db.prepare(`
    INSERT INTO formula_reports (rep_code, cheese_style, milk_liters, real_kg, outcome, issue, note, actor_name, actor_role, reported_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(repCode, cheeseStyle, milkLiters, realKg, outcome, issue, note || (outcome === 'malo' ? issue : 'Fórmula aplicada correctamente.'), req.user.full_name, req.user.role_label, req.user.id);

  logUserActivity(req.user, 'OPERACION', `Reportó resultado (${outcome}) en Calculadora: ${cheeseStyle}, ${milkLiters} L.`, req.ip);
  if (outcome === 'malo') {
    await dispatchAlert({
      title: `Alerta Lote Quesero (${cheeseStyle})`,
      detail: `Reportado por ${req.user.full_name}: ${milkLiters} L${realKg ? ` → ${realKg} Kg` : ''}\nNovedad: ${issue || note}`,
      ip: req.ip
    });
  }
  return res.status(201).json({ ok: true, id: repCode });
});

// ============================================================================
// 10. GEMINI 3.5 FLASH API — ESCÁNER DE IMÁGENES/PDF Y CHATBOT INTELIGENTE
// ============================================================================
async function callGeminiAPI({ parts, systemInstruction = '', jsonMode = false, temperature = 0.2 }) {
  if (!runtimeGemini.apiKey) {
    return { ok: false, noKey: true, error: 'GEMINI_API_KEY no configurada en el servidor (.env).' };
  }

  const modelsToTry = [runtimeGemini.model, 'gemini-3.5-flash', 'gemini-2.5-flash']
    .filter((v, i, a) => v && a.indexOf(v) === i);

  let lastError = 'Error desconocido al consultar Gemini API';
  for (const model of modelsToTry) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const body = {
        contents: Array.isArray(parts) && parts[0]?.role ? parts : [{ role: 'user', parts }],
        generationConfig: {
          temperature,
          ...(jsonMode ? { responseMimeType: 'application/json' } : {})
        }
      };
      if (systemInstruction) {
        body.systemInstruction = { parts: [{ text: systemInstruction }] };
      }

      const r = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': runtimeGemini.apiKey
        },
        body: JSON.stringify(body)
      });

      if (!r.ok) {
        let msg = `HTTP ${r.status}`;
        try {
          const errJson = await r.json();
          if (errJson?.error?.message) msg = `${r.status}: ${errJson.error.message}`;
        } catch (_) {}
        lastError = msg;
        // Si el modelo no existe (404), intenta el siguiente modelo compatible
        if (r.status === 404) continue;
        return { ok: false, status: r.status, error: msg };
      }

      const data = await r.json();
      const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '';
      if (!text) {
        lastError = 'Gemini devolvió una respuesta vacía.';
        continue;
      }
      return { ok: true, text, modelUsed: model };
    } catch (err) {
      lastError = sanitizeText(err?.message || 'Error de conexión con Gemini API', 180);
    }
  }
  return { ok: false, error: lastError };
}

function extractCleanJson(rawText) {
  let cleaned = String(rawText || '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const a = cleaned.indexOf('{');
  const b = cleaned.lastIndexOf('}');
  if (a !== -1 && b > a) cleaned = cleaned.slice(a, b + 1);
  return JSON.parse(cleaned);
}

function buildLiveFarmContextSummary() {
  const pricing = db.prepare('SELECT cheese_price_usd, monthly_fixed_cost_usd FROM pricing_config WHERE id = 1').get();
  const records = db.prepare('SELECT * FROM cheese_records ORDER BY id ASC').all();
  const pendingCorr = db.prepare("SELECT * FROM correction_requests WHERE status = 'PENDIENTE' ORDER BY id DESC").all();

  const closed = records.filter(r => r.cheese_kg !== null && r.cheese_kg > 0);
  const totMilk = records.reduce((s, r) => s + r.milk_liters, 0);
  const closedMilk = closed.reduce((s, r) => s + r.milk_liters, 0);
  const commCheese = closed.filter(r => !r.is_internal).reduce((s, r) => s + r.cheese_kg, 0);
  const intCheese = closed.filter(r => r.is_internal).reduce((s, r) => s + r.cheese_kg, 0);
  const avgYield = (commCheese + intCheese) > 0 ? closedMilk / (commCheese + intCheese) : 0;
  const revenue = commCheese * pricing.cheese_price_usd;
  const net = revenue - pricing.monthly_fixed_cost_usd;

  const last7 = records.slice(-7).map(r =>
    `${r.day_name} ${r.milking_date}: ${r.cows_count} vacas, ${r.milk_liters} LT, ${r.cheese_kg ?? 'Pend.'} Kg, ${r.responsible}`
  ).join('\n');

  const alertsList = pendingCorr.map(c => `- ${c.req_code}: ${c.record_label} (${c.field_label}: ${c.old_value} -> ${c.new_value})`).join('\n') || 'Sin solicitudes pendientes.';

  return `RESUMEN EN VIVO DE AGRO FINCA LOS OLIVOS (AgroNest Finca):
- Total jornadas auditadas: ${records.length}
- Leche acumulada: ${totMilk.toFixed(1)} LT
- Queso comercial: ${commCheese.toFixed(2)} Kg (+${intCheese.toFixed(2)} Kg consumo finca)
- Rendimiento promedio: ${avgYield.toFixed(2)} LT/Kg (meta óptima <= 8.00 LT/Kg, alerta > 8.30 LT/Kg)
- Precio queso: $${pricing.cheese_price_usd.toFixed(2)} USD/Kg | Gastos fijos mensuales: $${pricing.monthly_fixed_cost_usd.toFixed(2)} USD
- Ingreso comercial: $${revenue.toFixed(2)} USD | Utilidad neta estimada: $${net.toFixed(2)} USD
- Pesaje individual más reciente (27/11/26): 19 vacas = 100 LT (prom. 5.26 LT/vaca). Líderes: Fondo blanco (#21029, 10 LT), Purrón (#21021, 9 LT), Zamura (#18028, 9 LT), Domino (#21012, 8 LT), Mantequilla (#19027, 8 LT).
- Novedades del rebaño: Aviso secado #22008 Bella (5 LT) y código #28028 por verificar vs #18028 Zamura (9 LT). Herrado 27/11: 10 becerros (7 hembras 6005-6011; 3 machos 6505, 6507, 6508).
- Últimas 7 jornadas:\n${last7}
- Solicitudes de ajuste pendientes:\n${alertsList}`;
}

function buildOfflineAssistantReply(userMsg) {
  const q = userMsg.toLowerCase();
  const pricing = db.prepare('SELECT cheese_price_usd, monthly_fixed_cost_usd FROM pricing_config WHERE id = 1').get();
  const records = db.prepare('SELECT * FROM cheese_records ORDER BY id ASC').all();
  const pendingCorr = db.prepare("SELECT * FROM correction_requests WHERE status = 'PENDIENTE'").all();
  const closed = records.filter(r => r.cheese_kg !== null && r.cheese_kg > 0);
  const totMilk = records.reduce((s, r) => s + r.milk_liters, 0);
  const commCheese = closed.filter(r => !r.is_internal).reduce((s, r) => s + r.cheese_kg, 0);
  const avgYield = closed.length ? (closed.reduce((s, r) => s + r.milk_liters, 0) / closed.reduce((s, r) => s + r.cheese_kg, 0)) : 0;
  const last = records[records.length - 1];

  if (q.includes('alerta') || q.includes('pendiente') || q.includes('error') || q.includes('revisar')) {
    return `Alertas activas en Agro Finca Los Olivos:\n• ${pendingCorr.length} ajuste(s) pendiente(s) por aprobar.\n• Secado 27/11: #22008 Bella (5 LT) y confirmar si #28028 corresponde a #18028 Zamura (9 LT).\n• Rendimiento crítico: martes 24/11 marcó 8.84 LT/Kg (68 LT → 7.692 Kg).\n• Revisar peso repetido 8.763 Kg el viernes 20/11 y domingo 22/11.`;
  }
  if (q.includes('vaca') || q.includes('rebaño') || q.includes('top') || q.includes('lider') || q.includes('líder')) {
    return `Pesaje más reciente (27/11/26 · 19 vacas = 100 LT · prom. 5.26 LT/vaca):\n• Top productoras: Fondo blanco (#21029) 10 LT, Purrón (#21021) 9 LT, Zamura (#18028) 9 LT, Domino (#21012) 8 LT y Mantequilla (#19027) 8 LT.\n• Atención: Nuve Gris (S/N, 3 LT) sigue sin arete y Bella (#22008, 5 LT) pasa a secado.`;
  }
  if (q.includes('cuajo') || q.includes('receta') || q.includes('sal') || q.includes('llanero') || q.includes('queso')) {
    const numMatch = q.match(/(\d+(?:\.\d+)?)\s*(?:l|lt|litro)/i);
    const liters = numMatch ? Math.min(5000, Math.max(10, parseFloat(numMatch[1]))) : 100;
    const mLeche = liters * 1.030;
    const cacl = (mLeche * 0.2).toFixed(1);
    const cuajoLiq = ((liters / 100) * 15).toFixed(1);
    const quesoEst = (mLeche * 0.1058).toFixed(2);
    const sal = Math.round(Number(quesoEst) * 41.5);
    return `Dosificación rápida para ${liters} LT (Queso Blanco Semiduro Llanero):\n• Queso esperado: ~${quesoEst} Kg\n• Cloruro de Calcio (CaCl₂): ${cacl} g (prediluir en ${Math.round(Number(cacl) * 10)} mL agua)\n• Cuajo líquido: ${cuajoLiq} mL (diluir 1:40 en ${Math.round(Number(cuajoLiq) * 40)} mL agua potable)\n• Sal: ${sal} g (4.15% sobre cuajada).`;
  }
  return `Resumen actual de Agro Finca Los Olivos (${records.length} jornadas):\n• Última jornada (${last ? `${last.day_name} ${last.milking_date}` : '—'}): ${last ? `${last.milk_liters} LT → ${last.cheese_kg ? last.cheese_kg.toFixed(3) + ' Kg' : 'Pend.'}` : '—'}.\n• Acumulado: ${totMilk.toFixed(0)} LT · ${commCheese.toFixed(2)} Kg comercial · Rendimiento prom. ${avgYield.toFixed(2)} LT/Kg.\n• Caja estimada: $${(commCheese * pricing.cheese_price_usd).toFixed(2)} USD (utilidad neta ~$${(commCheese * pricing.cheese_price_usd - pricing.monthly_fixed_cost_usd).toFixed(2)} USD).\n\nNota: Configura GEMINI_API_KEY en .env para activar respuestas completas con Gemini 3.5 Flash y escaneo real de fotos.`;
}

app.post('/api/scanner/analyze', requireAuth, requireCsrf, upload.single('sheet'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Adjunta la foto o PDF de la hoja.' });
  if (!hasValidFileSignature(req.file.buffer, req.file.mimetype)) {
    logSecurityEvent('INVALID_FILE_MAGIC', 'warning', req.user.username, 'Seguridad', req.ip, `Archivo rechazado por firma binaria inválida (${req.file.mimetype}).`);
    return res.status(400).json({ error: 'El archivo no coincide con su formato declarado (JPG, PNG, WEBP o PDF).' });
  }

  const extraInstruction = sanitizeText(req.body?.instruction || '', 260);
  const b64 = req.file.buffer.toString('base64');

  const promptText =
    'Eres un auditor lácteo experto de Agro Finca Los Olivos (Venezuela). Analiza esta imagen o PDF (puede ser cuaderno manuscrito, planilla impresa o pantalla digital de balanza Maxi House). ' +
    'Presta máxima atención a decimales con coma o punto (ej. 9,774 Kg = 9.774) y fechas DD/MM/AA. ' +
    (extraInstruction ? `Indicación adicional del usuario: "${extraInstruction}". ` : '') +
    'Devuelve EXCLUSIVAMENTE un objeto JSON válido sin texto extra ni markdown con estas claves exactas: ' +
    '{"fechaOrdeno":"DD/MM/AA","dia":"Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo","vacas":numero,"leche":numero,"queso":numero,"responsable":"texto","confianza":"alta|media|baja","textoLeido":"transcripción exacta de los números que viste","notas":"observación breve"}. ' +
    'Si un campo no aparece, usa null.';

  const ai = await callGeminiAPI({
    parts: [
      { text: promptText },
      { inline_data: { mime_type: req.file.mimetype, data: b64 } }
    ],
    jsonMode: true,
    temperature: 0.1
  });

  if (!ai.ok) {
    return res.status(ai.noKey ? 503 : 502).json({ error: ai.error, noKey: Boolean(ai.noKey) });
  }

  try {
    const parsed = extractCleanJson(ai.text);
    const cleanNum = (v) => {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(String(v).replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    };

    const extracted = {
      fechaOrdeno: sanitizeText(parsed.fechaOrdeno || '', 20) || '28/11/26',
      dia: sanitizeText(parsed.dia || 'Jornada', 20),
      vacas: cleanNum(parsed.vacas) ?? 18,
      leche: cleanNum(parsed.leche) ?? 0,
      queso: cleanNum(parsed.queso),
      responsable: sanitizeText(parsed.responsable || req.user.full_name, 80),
      confianza: sanitizeText(parsed.confianza || 'media', 20),
      textoLeido: sanitizeText(parsed.textoLeido || '', 300),
      notas: sanitizeText(parsed.notas || `Extraído con ${ai.modelUsed}.`, 240)
    };

    // Verificación cruzada autoritativa en SQLite
    const existing = db.prepare('SELECT * FROM cheese_records WHERE milking_date = ?').get(extracted.fechaOrdeno);
    const discrepancies = [];
    if (existing) {
      if (Math.abs(existing.milk_liters - extracted.leche) > 0.5) {
        discrepancies.push(`Leche no coincide el ${extracted.fechaOrdeno}: hoja indica ${extracted.leche} LT vs plataforma ${existing.milk_liters} LT.`);
      }
      if (existing.cheese_kg !== null && extracted.queso !== null && Math.abs(existing.cheese_kg - extracted.queso) > 0.05) {
        discrepancies.push(`Queso no coincide el ${extracted.fechaOrdeno}: hoja indica ${extracted.queso.toFixed(3)} Kg vs plataforma ${existing.cheese_kg.toFixed(3)} Kg.`);
      }
      if (existing.cows_count !== extracted.vacas) {
        discrepancies.push(`Conteo de vacas difiere: hoja indica ${extracted.vacas} vs plataforma ${existing.cows_count}.`);
      }
    }
    const rend = (extracted.queso && extracted.queso > 0) ? extracted.leche / extracted.queso : null;
    if (rend && (rend > 8.3 || rend < 5.5)) {
      discrepancies.push(`Rendimiento atípico: ${rend.toFixed(2)} LT/Kg (fuera del rango normal 5.50–8.30 LT/Kg).`);
    }

    let discCode = null;
    if (discrepancies.length > 0) {
      const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM scanner_discrepancies').get().cnt;
      discCode = `DISC-${String(cnt + 1).padStart(2, '0')}`;
      db.prepare(`
        INSERT INTO scanner_discrepancies (disc_code, sent_by, milking_date, cows_count, milk_liters, cheese_kg, reasons, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDIENTE')
      `).run(discCode, req.user.full_name, extracted.fechaOrdeno, extracted.vacas, extracted.leche, extracted.queso, discrepancies.join(' '));

      logSecurityEvent('SCANNER_DISCREPANCY', 'warning', req.user.full_name, 'Escáner IA', req.ip, `Discrepancia ${discCode} (${extracted.fechaOrdeno}): ${discrepancies.join(' ')}`);
      dispatchAlert({
        title: `Discrepancia Escáner IA (${discCode})`,
        detail: `Escaneado por ${req.user.full_name} (${extracted.fechaOrdeno}):\n${discrepancies.join('\n')}`,
        ip: req.ip
      });
    }

    logUserActivity(req.user, 'OPERACION', `Escaneó hoja ${extracted.fechaOrdeno} con ${ai.modelUsed} (${discrepancies.length} discrepancias).`, req.ip);
    return res.json({ extracted, discrepancies, discCode, modelUsed: ai.modelUsed });
  } catch (_) {
    return res.status(502).json({ error: 'Gemini respondió en un formato inesperado. Intenta con una foto más nítida.' });
  }
});

app.post('/api/scanner/chat', requireAuth, requireCsrf, async (req, res) => {
  const message = sanitizeText(req.body?.message || '', 800);
  const rawHistory = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
  if (!message) return res.status(400).json({ error: 'Escribe un mensaje.' });

  if (!runtimeGemini.apiKey) {
    return res.json({
      reply: buildOfflineAssistantReply(message),
      modelUsed: 'asistente-local',
      offlineFallback: true
    });
  }

  const farmContext = buildLiveFarmContextSummary();
  const systemInstruction =
    `Eres AgroNest IA, el asistente experto de Agro Finca Los Olivos (finca lechera y quesería en Venezuela). ` +
    `Responde en español claro, directo, práctico y conciso (máximo 6-8 líneas salvo que pidan una tabla o receta detallada). ` +
    `Usa SOLO los datos reales del contexto de la finca abajo para cifras, fechas, vacas y alertas. ` +
    `Puedes ayudar con análisis de producción, rendimiento LT/Kg, alertas pendientes, sanidad/secado del rebaño, y fórmulas queseras venezolanas (Llanero Semiduro, Mano, Telita, Duro, Fresco).\n\n` +
    farmContext;

  const contents = [];
  for (const h of rawHistory) {
    const role = h?.sender === 'user' ? 'user' : 'model';
    const txt = sanitizeText(h?.text || '', 600);
    if (txt) contents.push({ role, parts: [{ text: txt }] });
  }
  contents.push({ role: 'user', parts: [{ text: message }] });

  const ai = await callGeminiAPI({ parts: contents, systemInstruction, jsonMode: false, temperature: 0.35 });
  if (!ai.ok) {
    return res.json({
      reply: `${buildOfflineAssistantReply(message)}\n\n(Aviso API: ${ai.error})`,
      modelUsed: 'asistente-local',
      apiError: ai.error
    });
  }

  logUserActivity(req.user, 'OPERACION', `Consultó al chatbot AgroNest IA (${ai.modelUsed}).`, req.ip);
  return res.json({ reply: ai.text, modelUsed: ai.modelUsed });
});

app.post('/api/scanner/discrepancies', requireAuth, requireCsrf, async (req, res) => {
  const fechaOrdeno = sanitizeText(req.body?.fechaOrdeno, 20);
  const vacas = parseInt(req.body?.vacas, 10) || 18;
  const leche = Number(req.body?.leche) || 0;
  const queso = req.body?.queso !== null && req.body?.queso !== undefined && req.body?.queso !== '' ? Number(req.body.queso) : null;
  const reasons = sanitizeText(req.body?.reasons || 'Revisión manual solicitada desde el Escáner IA.', 350);

  const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM scanner_discrepancies').get().cnt;
  const discCode = `DISC-${String(cnt + 1).padStart(2, '0')}`;
  db.prepare(`
    INSERT INTO scanner_discrepancies (disc_code, sent_by, milking_date, cows_count, milk_liters, cheese_kg, reasons, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDIENTE')
  `).run(discCode, req.user.full_name, fechaOrdeno, vacas, leche, queso, reasons);

  await dispatchAlert({
    title: `Discrepancia Enviada a acke.dev (${discCode})`,
    detail: `Enviado por ${req.user.full_name} (${fechaOrdeno}): ${reasons}`,
    ip: req.ip
  });
  return res.status(201).json({ ok: true, id: discCode });
});

app.patch('/api/scanner/discrepancies/:discCode', requireAuth, requireCsrf, requireRole('programmer'), (req, res) => {
  const discCode = sanitizeText(req.params.discCode, 30);
  const accept = Boolean(req.body?.accept);
  const item = db.prepare('SELECT * FROM scanner_discrepancies WHERE disc_code = ?').get(discCode);
  if (!item) return res.status(404).json({ error: 'Discrepancia no encontrada' });
  const status = accept ? 'APROBADO' : 'DESCARTADO';
  db.prepare('UPDATE scanner_discrepancies SET status = ? WHERE id = ?').run(status, item.id);

  if (accept) {
    db.prepare(`
      UPDATE cheese_records SET cows_count = ?, milk_liters = ?, cheese_kg = ?, note = ?
      WHERE milking_date = ?
    `).run(item.cows_count, item.milk_liters, item.cheese_kg, `Ajustado por acke.dev tras verificar hoja (${discCode}).`, item.milking_date);
  }
  logUserActivity(req.user, 'SEGURIDAD', `Marcó discrepancia ${discCode} como ${status}.`, req.ip);
  return res.json({ ok: true, status });
});

// ============================================================================
// 11. GESTIÓN DE USUARIOS MULTI-NAVEGADOR Y DIAGNÓSTICO (SOLO acke.dev)
// ============================================================================
app.get('/api/dev/users', requireAuth, requireRole('programmer'), (_req, res) => {
  const users = db.prepare(`
    SELECT id, username, full_name, initials, role, role_label, status, last_login_at, created_at
    FROM users ORDER BY id ASC
  `).all().map(u => ({
    id: u.id,
    username: u.username,
    name: u.full_name,
    initials: u.initials || makeInitials(u.full_name),
    role: u.role,
    roleLabel: u.role_label || roleToLabel(u.role),
    status: u.status,
    lastLogin: u.last_login_at || 'Nunca'
  }));
  return res.json({ users });
});

app.post('/api/dev/users', requireAuth, requireCsrf, requireRole('programmer'), async (req, res) => {
  const username = sanitizeText(req.body?.username, 32).toLowerCase().replace(/\s+/g, '.');
  const fullName = sanitizeText(req.body?.fullName, 80);
  const role = req.body?.role;
  const status = req.body?.status === 'pending' ? 'pending' : 'active';
  const password = String(req.body?.password || '');

  if (!/^[a-z0-9._-]{3,32}$/.test(username) || !fullName || !['operator', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Datos de usuario inválidos (usuario: 3–32 caracteres alfanuméricos, punto o guion).' });
  }
  const validPwd = password.length >= 8 && /[A-Za-z]/.test(password) && /[0-9]/.test(password);
  if (!validPwd) {
    return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres, incluyendo letras y números.' });
  }

  const { salt, hash } = hashPasswordScrypt(password);
  const initials = makeInitials(fullName);
  const roleLabel = roleToLabel(role);

  try {
    const info = db.prepare(`
      INSERT INTO users (username, full_name, initials, role, role_label, password_salt, password_hash, hash_algo, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'scrypt', ?)
    `).run(username, fullName, initials, role, roleLabel, salt, hash, status);

    logSecurityEvent('USER_CREATED', 'info', req.user.full_name, req.user.role_label, req.ip, `Creó usuario "${username}" (${fullName} · ${roleLabel}) [${status}].`);
    logUserActivity(req.user, 'SEGURIDAD', `Creó usuario "${username}" (${fullName} · ${roleLabel}).`, req.ip);

    const alertResult = await dispatchAlert({
      title: 'Nuevo Usuario Creado',
      detail: `Usuario @${username} (${fullName} · ${roleLabel}) en estado ${status}. Creado por ${req.user.full_name}.`,
      ip: req.ip
    });

    return res.status(201).json({
      user: { id: info.lastInsertRowid, username, name: fullName, initials, role, roleLabel, status, lastLogin: 'Nunca' },
      alertResult
    });
  } catch (_) {
    return res.status(409).json({ error: `El usuario "${username}" ya existe en el sistema.` });
  }
});

app.patch('/api/dev/users/:id/status', requireAuth, requireCsrf, requireRole('programmer'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const status = req.body?.status;
  if (!Number.isInteger(id) || !['pending', 'active', 'suspended'].includes(status)) {
    return res.status(400).json({ error: 'Estado inválido' });
  }
  if (id === req.user.id) {
    return res.status(400).json({ error: 'No puedes suspender tu propia cuenta' });
  }
  const target = db.prepare('SELECT id, username, full_name FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: 'Usuario no encontrado' });

  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(status, id);
  if (status !== 'active') {
    // Revocar sesiones activas de inmediato al suspender o desactivar
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  logSecurityEvent('USER_STATUS_CHANGED', 'info', req.user.full_name, req.user.role_label, req.ip, `Cambió estado de @${target.username} a ${status}.`);
  logUserActivity(req.user, 'SEGURIDAD', `Cambió estado de "${target.username}" (${target.full_name}) a ${status}.`, req.ip);
  return res.json({ ok: true, id, status });
});

app.patch('/api/dev/users/:id/password', requireAuth, requireCsrf, requireRole('programmer'), (req, res) => {
  const id = parseInt(req.params.id, 10);
  const password = String(req.body?.password || '');
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido' });
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return res.status(400).json({ error: 'Mínimo 8 caracteres con al menos una letra y un número.' });
  }
  const target = db.prepare('SELECT id, username FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: 'Usuario no encontrado' });

  const { salt, hash } = hashPasswordScrypt(password);
  db.prepare("UPDATE users SET password_salt = ?, password_hash = ?, hash_algo = 'scrypt', failed_attempts = 0, locked_until = 0 WHERE id = ?")
    .run(salt, hash, id);
  // Revocar sesiones previas del usuario tras cambio de contraseña
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);

  logSecurityEvent('USER_PASSWORD_RESET', 'info', req.user.full_name, req.user.role_label, req.ip, `Restableció la contraseña de @${target.username}.`);
  logUserActivity(req.user, 'SEGURIDAD', `Actualizó la contraseña de @${target.username} (scrypt).`, req.ip);
  return res.json({ ok: true });
});

app.post('/api/dev/gemini-config', requireAuth, requireCsrf, requireRole('programmer'), (req, res) => {
  const model = sanitizeText(req.body?.model || 'gemini-3.5-flash', 50);
  const apiKey = req.body?.apiKey !== undefined ? String(req.body.apiKey || '').trim() : undefined;
  const clearKey = Boolean(req.body?.clearKey);

  if (model) runtimeGemini.model = model;
  if (clearKey) {
    runtimeGemini.apiKey = (process.env.GEMINI_API_KEY || '').trim();
  } else if (apiKey && apiKey.length >= 20) {
    runtimeGemini.apiKey = apiKey;
  }

  logUserActivity(req.user, 'SEGURIDAD', `Actualizó configuración de Gemini API (modelo: ${runtimeGemini.model}).`, req.ip);
  return res.json({ ok: true, integrations: getIntegrationsSummary() });
});

app.get('/api/dev/integrations', requireAuth, requireRole('programmer'), (_req, res) => {
  return res.json(getIntegrationsSummary());
});

app.post('/api/dev/test-email', requireAuth, requireCsrf, requireRole('programmer'), async (req, res) => {
  const r = await sendGmailAlert({
    subject: '[Agro Finca Los Olivos] Prueba de Alerta Gmail exitosa',
    text: `Esta es una prueba enviada desde el panel Sistema por ${req.user.full_name}.\n\nSi recibiste este correo, las alertas de seguridad y el respaldo automático por Gmail están funcionando correctamente.`,
    ip: req.ip
  });
  if (!r.ok) return res.status(502).json({ ok: false, error: r.reason });
  logSecurityEvent('EMAIL_TEST_OK', 'info', req.user.full_name, req.user.role_label, req.ip, `Prueba Gmail enviada correctamente a ${ALERT_EMAIL_TO}.`);
  return res.json({ ok: true, to: ALERT_EMAIL_TO });
});

app.post('/api/dev/test-whatsapp', requireAuth, requireCsrf, requireRole('programmer'), async (req, res) => {
  const phone = String(req.body?.phone || '').replace(/\D/g, '');
  const r = await sendWhatsappCloudMessage('Prueba de Conexión', `Mensaje de prueba enviado por ${req.user.full_name} desde AgroNest Finca.`, phone);
  if (!r.ok) return res.status(502).json({ ok: false, configured: r.configured, error: r.reason });
  logSecurityEvent('WHATSAPP_TEST_OK', 'info', req.user.full_name, req.user.role_label, req.ip, `Prueba WhatsApp API enviada a ${r.to}.`);
  return res.json({ ok: true, to: r.to });
});

app.post('/api/alerts/send', requireAuth, requireCsrf, requireRole('admin', 'programmer'), async (req, res) => {
  const title = sanitizeText(req.body?.title || 'Reporte Agro Finca Los Olivos', 100);
  const message = sanitizeText(req.body?.message || '', 2000);
  if (!message) return res.status(400).json({ error: 'Mensaje vacío' });
  const result = await dispatchAlert({ title, detail: message, alwaysEmail: Boolean(req.body?.forceEmail), ip: req.ip });
  return res.json({ ok: Boolean(result.whatsapp?.ok || result.email?.ok), result });
});

app.post('/api/activity', requireAuth, requireCsrf, (req, res) => {
  const category = sanitizeText(req.body?.category || 'NAVEGACION', 20);
  const detail = sanitizeText(req.body?.detail || '', 240);
  if (detail) logUserActivity(req.user, category, detail, req.ip);
  return res.json({ ok: true });
});

app.get('/api/dev/activity', requireAuth, requireRole('programmer'), (req, res) => {
  const username = sanitizeText(req.query.username || '', 32).toLowerCase();
  const rows = username
    ? db.prepare('SELECT * FROM user_activity_logs WHERE username = ? ORDER BY id DESC LIMIT 150').all(username)
    : db.prepare('SELECT * FROM user_activity_logs ORDER BY id DESC LIMIT 150').all();
  return res.json({ activity: rows });
});

app.get('/api/admin/security-logs', requireAuth, requireRole('admin', 'programmer'), (_req, res) => {
  const logs = db.prepare('SELECT * FROM security_audit_logs ORDER BY id DESC LIMIT 100').all();
  return res.json({ logs });
});

// Enlaces firmados temporales (HMAC-SHA256)
app.post('/api/admin/links/sign', requireAuth, requireCsrf, requireRole('admin', 'programmer'), (req, res) => {
  const resource = sanitizeText(req.body?.resource, 120);
  if (!resource || !/^[a-zA-Z0-9._-]+$/.test(resource)) {
    return res.status(400).json({ error: 'Nombre de recurso inválido' });
  }
  const exp = Math.floor(Date.now() / 1000) + LINK_TTL_SECONDS;
  const sig = crypto.createHmac('sha256', process.env.LINK_SIGNING_SECRET).update(`${resource}:${exp}`).digest('hex');
  return res.json({
    url: `/api/links/download?resource=${encodeURIComponent(resource)}&exp=${exp}&sig=${sig}`,
    expiresAt: exp * 1000,
    tokenPreview: sig.slice(0, 12) + '…'
  });
});

app.get('/api/links/download', (req, res) => {
  const resource = sanitizeText(req.query.resource, 120);
  const exp = parseInt(req.query.exp, 10);
  const sig = String(req.query.sig || '');
  if (!resource || !Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) {
    return res.status(410).json({ error: 'El enlace ha caducado' });
  }
  const expected = crypto.createHmac('sha256', process.env.LINK_SIGNING_SECRET).update(`${resource}:${exp}`).digest('hex');
  if (!timingSafeHexEqual(sig, expected)) {
    logSecurityEvent('INVALID_SIGNED_LINK', 'warning', 'anon', 'Seguridad', req.ip, `Firma inválida para ${resource}`);
    return res.status(403).json({ error: 'Enlace inválido' });
  }
  return res.json({ ok: true, resource, verifiedUntil: new Date(exp * 1000).toISOString() });
});

app.post('/api/admin/upload-csv', requireAuth, requireCsrf, requireRole('programmer'), upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Archivo requerido' });
  return res.json({ ok: true, bytes: req.file.size, mimetype: req.file.mimetype });
});

// Manejador de errores sin stack traces expuestos
app.use((err, req, res, _next) => {
  logSecurityEvent('SERVER_ERROR', 'warning', req.user?.username || 'anon', 'Servidor', req.ip, err.message || 'Error interno');
  return res.status(err.status || 400).json({ error: IS_PROD ? 'Solicitud rechazada por seguridad' : err.message });
});

// ============================================================================
// 12. TAREAS PROGRAMADAS: LIMPIEZA DE SESIONES + CIERRE AUTOMÁTICO DIARIO
// ============================================================================
setInterval(() => {
  try {
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  } catch (_) {}
}, 30 * 60 * 1000);

let lastEodSentDate = '';
function startDailyEndOfDayJob() {
  const tz = process.env.EOD_TIMEZONE || 'America/Caracas';
  setInterval(async () => {
    try {
      const cfg = db.prepare('SELECT eod_enabled, eod_time FROM notification_config WHERE id = 1').get();
      if (cfg && !cfg.eod_enabled) return;

      const [targetH, targetM] = String(cfg?.eod_time || `${process.env.EOD_REPORT_HOUR || '20'}:${process.env.EOD_REPORT_MINUTE || '00'}`)
        .split(':').map(n => parseInt(n, 10));

      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
      }).formatToParts(new Date()).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});

      const todayKey = `${parts.year}-${parts.month}-${parts.day}`;
      const h = parseInt(parts.hour, 10);
      const m = parseInt(parts.minute, 10);

      if (lastEodSentDate === todayKey) return;
      if (h > targetH || (h === targetH && m >= targetM)) {
        lastEodSentDate = todayKey;
        const rows = db.prepare('SELECT * FROM cheese_records ORDER BY id DESC LIMIT 7').all();
        const totMilk = rows.reduce((s, r) => s + (Number(r.milk_liters) || 0), 0);
        const totCheese = rows.reduce((s, r) => s + (Number(r.cheese_kg) || 0), 0);
        const latest = rows[0];
        const summary = latest
          ? `Cierre Automático (${todayKey})\nÚltima jornada (${latest.milking_date}): ${latest.milk_liters} LT → ${latest.cheese_kg || 'Pend.'} Kg (${latest.responsible})\nAcumulado 7 días: ${totMilk} LT | ${totCheese.toFixed(2)} Kg queso.`
          : `Cierre Automático (${todayKey}): Sin nuevas jornadas cargadas hoy.`;

        await dispatchAlert({ title: 'Cierre Automático del Día', detail: summary });
        logSecurityEvent('EOD_ALERT_SENT', 'info', 'Sistema', 'Cierre Automático', null, `Reporte de fin de día enviado (${todayKey}).`);
      }
    } catch (_) {}
  }, 60 * 1000);
}
startDailyEndOfDayJob();

app.listen(PORT, () => {
  console.log(`AgroNest Finca API segura escuchando en http://localhost:${PORT} (producción=${IS_PROD}, gemini=${runtimeGemini.model})`);
});
