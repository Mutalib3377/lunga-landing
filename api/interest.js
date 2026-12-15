/*
 * Sign-ups from the landing page (a Vercel function).
 *
 * POST: saves one sign-up to Postgres. Needs DATABASE_URL (the Neon connection string) in Vercel's settings.
 *   Bots that fill the hidden field are dropped, the same email isn't saved twice, and floods are slowed:
 *   at most PER_NETWORK sign-ups per network and ALL_LIMIT in total every 10 minutes.
 * GET: downloads every sign-up as a spreadsheet (CSV). The browser asks for a password: any user name,
 *   and ADMIN_KEY (16+ characters) as the password. Without ADMIN_KEY set, the list can't be downloaded.
 */
import postgres from "postgres";
import { createHash, timingSafeEqual } from "node:crypto";

// A venue's Wi-Fi or a mobile network can put a whole room behind one address, so this is generous.
const PER_NETWORK = 60;
const ALL_LIMIT = 600;
const ALLOWED_ORIGINS = [/^https:\/\/(www\.)?lungaagent\.com$/, /^https:\/\/[a-z0-9-]+\.vercel\.app$/, /^http:\/\/localhost(:\d+)?$/];

let sql;
let ready;
function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  sql ??= postgres(url, { max: 1, idle_timeout: 5, connect_timeout: 10, onnotice: () => {}, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require" });
  ready ??= (async () => {
    await sql`create table if not exists interest_signups (
      id bigserial primary key,
      created_at timestamptz not null default now(),
      name text not null,
      email text not null,
      phone text,
      role text,
      source text
    )`;
    await sql`alter table interest_signups add column if not exists network text`;
    await sql`create index if not exists interest_signups_email on interest_signups (email)`;
    await sql`create index if not exists interest_signups_recent on interest_signups (created_at, network)`;
  })().catch((e) => { ready = undefined; throw e; });
  return ready.then(() => sql);
}

const clip = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n) : "");
const csvCell = (v) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stops a spreadsheet running it as a formula
  return '"' + s.replace(/"/g, '""') + '"';
};
// The visitor's network, kept only as a one-way fingerprint for the flood limit.
function network(req) {
  const ip = String(req.headers["x-real-ip"] || req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return createHash("sha256").update("lunga:" + ip).digest("hex").slice(0, 16);
}
function passwordMatches(req) {
  const want = process.env.ADMIN_KEY || "";
  if (want.length < 16) return false;
  const m = /^Basic\s+(.+)$/i.exec(req.headers.authorization || "");
  if (!m) return false;
  const decoded = Buffer.from(m[1], "base64").toString("utf8");
  const given = decoded.slice(decoded.indexOf(":") + 1);
  const a = createHash("sha256").update(given).digest(), b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  res.setHeader("cache-control", "no-store");
  res.setHeader("x-robots-tag", "noindex");
  try {
    if (req.method === "POST") {
      const origin = req.headers.origin;
      if (origin && !ALLOWED_ORIGINS.some((r) => r.test(origin))) return res.status(403).json({ error: "Not allowed." });
      const body = typeof req.body === "string" ? Object.fromEntries(new URLSearchParams(req.body)) : req.body || {};
      if (body.website) return res.status(200).json({ ok: true }); // the hidden field: only bots fill it in
      const name = clip(body.name, 120), email = clip(body.email, 200).toLowerCase();
      if (!name || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email)) return res.status(400).json({ error: "Name and email are needed." });
      const net = network(req);
      const s = await db();
      const [{ mine, total }] = await s`
        select count(*) filter (where network = ${net})::int as mine, count(*)::int as total
        from interest_signups where created_at > now() - interval '10 minutes'`;
      if (mine >= PER_NETWORK || total >= ALL_LIMIT) {
        res.setHeader("retry-after", "60");
        return res.status(429).json({ error: "Too many sign-ups right now. Try again in a minute." });
      }
      const [seen] = await s`select 1 from interest_signups where email = ${email} limit 1`;
      if (!seen) {
        await s`insert into interest_signups (name, email, phone, role, source, network)
                values (${name}, ${email}, ${clip(body.phone, 40) || null}, ${clip(body.role, 160) || null},
                        ${clip(body.source, 40).replace(/[^\w-]/g, "") || null}, ${net})`;
      }
      return res.status(200).json({ ok: true });
    }
    if (req.method === "GET") {
      if (!passwordMatches(req)) {
        res.setHeader("www-authenticate", 'Basic realm="Lunga sign-ups", charset="UTF-8"');
        return res.status(401).send("Enter the admin key as the password.");
      }
      const s = await db();
      const rows = await s`select created_at, name, email, phone, role, source from interest_signups order by created_at`;
      const lines = [["Signed up", "Name", "Email", "Phone", "Role", "Source"], ...rows.map((r) => [new Date(r.created_at).toISOString(), r.name, r.email, r.phone, r.role, r.source])];
      res.setHeader("content-type", "text/csv; charset=utf-8");
      res.setHeader("content-disposition", 'attachment; filename="lunga-signups.csv"');
      return res.status(200).send("﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"));
    }
    res.setHeader("allow", "GET, POST");
    return res.status(405).send("Method not allowed");
  } catch (e) {
    console.error("interest", e?.message);
    return res.status(500).json({ error: "Could not save that. Try again." });
  }
}
