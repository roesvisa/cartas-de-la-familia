import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const site = "https://roesvisa.github.io";
const headers = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": site,
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, data: object) => Response.json(data, { status, headers });
const invalid = () => reply(400, { error: "Solicitud inválida." });
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return reply(405, { error: "Método inválido." });

  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) return reply(401, { error: "Inicia sesión." });

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = { persistSession: false, autoRefreshToken: false };
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth });
    const { data: { user }, error } = await client.auth.getUser(token);
    if (error || !user) return reply(401, { error: "Vuelve a iniciar sesión." });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return invalid();

    if (body.action === "reset") {
      if (typeof body.userId !== "string" || !uuid.test(body.userId) ||
          typeof body.collectionId !== "string" || body.collectionId.length > 100) return invalid();
      const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
        auth, global: { headers: { Authorization: "Bearer " + token } },
      });
      const { data: allowed, error: permissionError } = await caller.rpc("can_reset_family_password", {
        target: body.userId, collection_key: body.collectionId,
      });
      if (permissionError) return reply(503, { error: "No se pudo comprobar el permiso." });
      if (allowed !== true) return reply(403, { error: "No tienes permiso para restablecer esta cuenta." });

      const temporary = "Aa7!" + Array.from(crypto.getRandomValues(new Uint8Array(16)),
        byte => byte.toString(16).padStart(2, "0")).join("");
      const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth });
      const { error: resetError } = await admin.auth.admin.updateUserById(body.userId, {
        password: temporary,
        app_metadata: { family_password_pending: true },
      });
      if (resetError) return reply(503, { error: "No se pudo generar la clave temporal." });
      return reply(200, { temporaryPassword: temporary });
    }

    if (body.action === "complete") {
      if (!user.app_metadata.family_password_pending || !user.email) return invalid();
      const { temporaryPassword, password } = body;
      if (typeof temporaryPassword !== "string" || !/^Aa7![0-9a-f]{32}$/.test(temporaryPassword) ||
          typeof password !== "string" || password.length < 8 ||
          new TextEncoder().encode(password).length > 72 || password === temporaryPassword) return invalid();

      const { data: verified, error: verifyError } = await client.auth.signInWithPassword({
        email: user.email, password: temporaryPassword,
      });
      if (verifyError || verified.user?.id !== user.id || !verified.user.app_metadata.family_password_pending) {
        return reply(403, { error: "La clave temporal no es válida. Pide una nueva al administrador." });
      }
      const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth });
      const { error: changeError } = await admin.auth.admin.updateUserById(user.id, {
        password, app_metadata: { family_password_pending: false },
      });
      if (changeError) return reply(400, { error: "Supabase no aceptó la nueva clave. Prueba con otra." });
      return reply(200, { changed: true });
    }

    return invalid();
  } catch {
    return reply(503, { error: "El servicio de recuperación no está disponible." });
  }
});
