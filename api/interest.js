/*
 * Sign-ups from the landing page (a Vercel function).
 * POST: saves one sign-up to Postgres. Needs DATABASE_URL (the Neon connection string) in Vercel's settings.
 * GET ?key=ADMIN_KEY: downloads every sign-up as a spreadsheet (CSV). Off unless ADMIN_KEY is set (16+ characters).
 */
import postgres from "postgres";
import { timingSafeEqual } from "node:crypto";

let sql;
let ready;
function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  sql ??= postgres(url, { max: 1, idle_timeout: 5, connect_timeout: 10, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : "require" });
  ready ??= sql`create table if not exists interest_signups (
    id bigserial primary key,
    created_at timestamptz not null default now(),
    name text not null,
    email text not null,
    phone text,
    role text,
    source text
  )`.catch((e) => { ready = undefined; throw e; });
  return ready.then(() => sql);
}

const clip = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const csvCell = (v) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stops a spreadsheet running it as a formula
  return '"' + s.replace(/"/g, '""') + '"';
};
function keyMatches(given) {
  const want = process.env.ADMIN_KEY || "";
  if (want.length < 16 || typeof given !== "string") return false;
  const a = Buffer.from(given), b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  try {
    if (req.method === "POST") {
      const body = typeof req.body === "string" ? Object.fromEntries(new URLSearchParams(req.body)) : req.body || {};
      if (body.website) return res.status(200).json({ ok: true }); // the hidden field: only bots fill it in
      const name = clip(body.name, 120), email = clip(body.email, 200).toLowerCase();
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "Name and email are needed." });
      const s = await db();
      await s`insert into interest_signups (name, email, phone, role, source)
              values (${name}, ${email}, ${clip(body.phone, 60) || null}, ${clip(body.role, 160) || null}, ${clip(body.source, 60) || null})`;
      return res.status(200).json({ ok: true });
    }
    if (req.method === "GET") {
      if (!keyMatches(req.query?.key)) return res.status(404).send("Not found");
      const s = await db();
      const rows = await s`select created_at, name, email, phone, role, source from interest_signups order by created_at`;
      const lines = [["Signed up", "Name", "Email", "Phone", "Role", "Source"], ...rows.map((r) => [new Date(r.created_at).toISOString(), r.name, r.email, r.phone, r.role, r.source])];
      res.setHeader("content-type", "text/csv; charset=utf-8");
      res.setHeader("content-disposition", 'attachment; filename="lunga-signups.csv"');
      res.setHeader("cache-control", "no-store");
      return res.status(200).send("﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"));
    }
    res.setHeader("allow", "GET, POST");
    return res.status(405).send("Method not allowed");
  } catch (e) {
    console.error("interest", e);
    return res.status(500).json({ error: "Could not save that. Try again." });
  }
}
