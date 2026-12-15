import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { BACKEND_ROOT, type AppConfig } from "../config/env.js";
import { type DbClient, createDbClient } from "../db/client.js";
import { runMigrations } from "../db/schema.js";
import { seedCatalog } from "../db/seedCatalog.js";
import { ImageValidationError, validateImage } from "../services/imageValidation.js";
import { InferenceUnavailable, type PredictFn } from "../services/inference.js";
import { createMailerService } from "../services/mailer.js";
import { hashPassword } from "../utils/password.js";

function makeTestConfig(mediaRoot: string): AppConfig {
  return {
    port: 8001,
    host: "127.0.0.1",
    nodeEnv: "test",
    debug: true,
    jwtSecret: "test-secret-only",
    databaseUrl: "",
    postgresHost: "",
    postgresPort: 5432,
    postgresDb: "verdia",
    postgresUser: "verdia",
    postgresPassword: "",
    databaseSsl: "",
    corsAllowedOrigins: ["http://localhost:3000"],
    verdiaWebUrl: "http://localhost:3000",
    mediaRoot,
    maxUploadMb: 10,
    diagnosisConfidenceThreshold: 0.6,
    mlApiUrl: "",
    mlApiKey: "",
    mlApiTimeoutMs: 5000,
    smtpHost: "",
    smtpPort: 587,
    smtpUser: "",
    smtpPassword: "",
    smtpUseTls: true,
    fromEmail: "Verdia <verdia@localhost>",
  };
}

async function createSampleImageBuffer(options: {
  format?: "png" | "jpeg" | "webp" | "gif";
  width?: number;
  height?: number;
  channels?: 3 | 4;
  orientation?: number;
} = {}): Promise<Buffer> {
  const width = options.width ?? 96;
  const height = options.height ?? 80;
  const channels = options.channels ?? 3;
  const format = options.format ?? "png";

  let pipeline = sharp({
    create: {
      width,
      height,
      channels,
      background:
        channels === 4
          ? { r: 120, g: 180, b: 60, alpha: 0.8 }
          : { r: 120, g: 180, b: 60 },
    },
  });

  if (options.orientation) {
    pipeline = pipeline.withMetadata({ orientation: options.orientation });
  }

  if (format === "jpeg") return pipeline.jpeg().toBuffer();
  if (format === "webp") return pipeline.webp().toBuffer();
  if (format === "gif") return pipeline.gif().toBuffer();
  return pipeline.png().toBuffer();
}

describe("Verdia Node.js API", () => {
  let db: DbClient;
  let mediaDir: string;
  let config: AppConfig;

  beforeEach(async () => {
    mediaDir = await fs.mkdtemp(path.join(os.tmpdir(), "verdia-node-media-"));
    config = makeTestConfig(mediaDir);
    db = createDbClient(config, "memory://");
    await runMigrations(db);
  });

  afterEach(async () => {
    await db.close();
    await fs.rm(mediaDir, { recursive: true, force: true });
  });

  async function createUser(
    email: string,
    role: "productor" | "experto" | "admin" = "productor",
    password = "clave-segura-123",
  ) {
    const hash = await hashPassword(password);
    const res = await db.query<{ id: number; email: string; role: string }>(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, $3)
       RETURNING id, email, role`,
      [email, hash, role],
    );
    return res.rows[0];
  }

  async function loginAs(app: ReturnType<typeof createApp>["app"], email: string, password = "clave-segura-123") {
    const res = await request(app).post("/api/v1/auth/login").send({ email, password });
    expect(res.status).toBe(200);
    return res.body as { access: string; refresh: string };
  }

  async function createCondition(label = "apple__healthy", index = 1) {
    const [cropSlug, condSlug] = label.split("__");
    const cropRes = await db.query<{ id: number }>(
      `INSERT INTO crops (slug, name_es) VALUES ($1, $2)
       ON CONFLICT (slug) DO UPDATE SET name_es = EXCLUDED.name_es
       RETURNING id`,
      [cropSlug, cropSlug],
    );
    const condRes = await db.query<{ id: number; unified_label: string }>(
      `INSERT INTO conditions (unified_label, crop_id, condition, is_healthy, model_index)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (unified_label) DO UPDATE SET model_index = EXCLUDED.model_index
       RETURNING id, unified_label`,
      [label, cropRes.rows[0].id, condSlug, condSlug === "healthy", index],
    );
    return condRes.rows[0];
  }

  it("health endpoint responds ok", async () => {
    const { app } = createApp(db, { config });
    const res = await request(app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ok",
      model_configured: false,
      model_loaded: false,
    });
  });

  it("register, login, refresh, me, and admin role permissions", async () => {
    const { app } = createApp(db, { config });

    const reg = await request(app)
      .post("/api/v1/auth/register")
      .send({ email: "new@example.test", password: "clave-segura-123" });
    expect(reg.status).toBe(201);

    const login = await loginAs(app, "new@example.test");
    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${login.access}`);
    expect(me.status).toBe(200);
    expect(me.body.email).toBe("new@example.test");

    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refresh: login.refresh });
    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.access).toBe("string");

    const usersForbidden = await request(app)
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${login.access}`);
    expect(usersForbidden.status).toBe(403);

    await createUser("admin@example.test", "admin", "admin-password");
    const adminTokens = await loginAs(app, "admin@example.test", "admin-password");

    const usersList = await request(app)
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${adminTokens.access}`);
    expect(usersList.status).toBe(200);
    expect(usersList.body.count).toBe(2);

    const patchRole = await request(app)
      .patch(`/api/v1/users/${reg.body.usuario.id}/role`)
      .set("Authorization", `Bearer ${adminTokens.access}`)
      .send({ role: "experto" });
    expect(patchRole.status).toBe(200);
    expect(patchRole.body.usuario.role).toBe("experto");
  });

  it("authentication errors are in Spanish", async () => {
    const { app } = createApp(db, { config });
    const res = await request(app).get("/api/v1/diagnoses");
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ mensaje: "Se requiere autenticación." });
  });

  it("password reset issues single-use link and revokes prior tokens", async () => {
    const mailer = createMailerService(config);
    const { app } = createApp(db, { config, mailer });
    await createUser("productor@example.test");

    const oldTokens = await loginAs(app, "productor@example.test");

    const reqReset = await request(app)
      .post("/api/v1/auth/password-reset")
      .send({ email: "productor@example.test" });
    expect(reqReset.status).toBe(200);
    expect(mailer.outbox).toHaveLength(1);

    const resetLine = mailer.outbox[0].text
      .split("\n")
      .find((line) => line.includes("/reset-password?"));
    expect(resetLine).toBeDefined();
    const url = new URL(resetLine!);
    const payload = {
      uid: url.searchParams.get("uid"),
      token: url.searchParams.get("token"),
      password: "Nueva-segura-9482",
    };

    const confirm1 = await request(app).post("/api/v1/auth/password-reset/confirm").send(payload);
    expect(confirm1.status).toBe(200);

    const confirm2 = await request(app).post("/api/v1/auth/password-reset/confirm").send(payload);
    expect(confirm2.status).toBe(400);

    const oldMe = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${oldTokens.access}`);
    expect(oldMe.status).toBe(401);

    await loginAs(app, "productor@example.test", "Nueva-segura-9482");
  });

  it("recommendations require completed result and active published sources", async () => {
    const { app } = createApp(db, { config });
    const producer = await createUser("prod@example.test");
    await createUser("other@example.test");
    const cond = await createCondition();

    const diagRes = await db.query<{ id: number }>(
      `INSERT INTO diagnoses (user_id, image_path, predicted_condition_id)
       VALUES ($1, 'diagnoses/test.jpg', $2) RETURNING id`,
      [producer.id, cond.id],
    );
    const diagId = diagRes.rows[0].id;

    const recRes = await db.query<{ id: number }>(
      `INSERT INTO recommendations (condition_id, title, guidance, source_title, source_url, active)
       VALUES ($1, 'Ejemplo de orientación', 'Texto de ejemplo.', 'Fuente', 'https://example.test/ref', FALSE)
       RETURNING id`,
      [cond.id],
    );
    const recId = recRes.rows[0].id;

    const tokens = await loginAs(app, "prod@example.test");
    const endpoint = `/api/v1/diagnoses/${diagId}/recommendations`;

    const pending = await request(app).get(endpoint).set("Authorization", `Bearer ${tokens.access}`);
    expect(pending.body).toEqual({ state: "pending_result", items: [] });

    await db.query(`UPDATE diagnoses SET status = 'completed' WHERE id = $1`, [diagId]);
    const unavailable = await request(app).get(endpoint).set("Authorization", `Bearer ${tokens.access}`);
    expect(unavailable.body).toEqual({ state: "unavailable", items: [] });

    await db.query(`UPDATE recommendations SET active = TRUE WHERE id = $1`, [recId]);
    const available = await request(app).get(endpoint).set("Authorization", `Bearer ${tokens.access}`);
    expect(available.body.state).toBe("available");
    expect(available.body.items[0].source_url).toBe("https://example.test/ref");

    const otherTokens = await loginAs(app, "other@example.test");
    const forbidden = await request(app)
      .get(endpoint)
      .set("Authorization", `Bearer ${otherTokens.access}`);
    expect(forbidden.status).toBe(404);
  });

  it("history rejects invalid pagination in Spanish", async () => {
    const { app } = createApp(db, { config });
    await createUser("prod@example.test");
    const tokens = await loginAs(app, "prod@example.test");

    for (const [query, field] of [
      ["page=invalid", "page"],
      ["page=0", "page"],
      ["page=-1", "page"],
      ["page_size=invalid", "page_size"],
      ["page_size=0", "page_size"],
      ["page_size=-1", "page_size"],
    ]) {
      const res = await request(app)
        .get(`/api/v1/diagnoses?${query}`)
        .set("Authorization", `Bearer ${tokens.access}`);
      expect(res.status).toBe(400);
      expect(res.body.mensaje).toBe("Los datos enviados no son válidos.");
      expect(res.body.detalles).toHaveProperty(field);
    }
  });

  it("summarizes complete weeks and keeps producers' figures scoped to their own analyses", async () => {
    const { app } = createApp(db, { config });
    const producer = await createUser("panel@example.test");
    const other = await createUser("otro-panel@example.test");
    const expert = await createUser("revision-panel@example.test", "experto");
    await db.query(
      `INSERT INTO diagnoses (user_id, image_path, status, validation_status, created_at)
       VALUES ($1, 'one.jpg', 'pending_model', 'unreviewed', CURRENT_TIMESTAMP),
              ($1, 'two.jpg', 'needs_review', 'confirmed', CURRENT_TIMESTAMP - interval '1 week'),
              ($1, 'three.jpg', 'needs_review', 'unreviewed', CURRENT_TIMESTAMP - interval '2 weeks'),
              ($1, 'old.jpg', 'failed', 'unreviewed', CURRENT_TIMESTAMP - interval '15 weeks'),
              ($2, 'other.jpg', 'completed', 'unreviewed', CURRENT_TIMESTAMP)`,
      [producer.id, other.id],
    );

    const url = "/api/v1/diagnoses/summary?weeks=4";
    expect((await request(app).get(url)).status).toBe(401);
    const { access } = await loginAs(app, producer.email);
    const summary = await request(app).get(url).set("Authorization", `Bearer ${access}`);
    expect(summary.status).toBe(200);
    expect(summary.body).toMatchObject({ total: 4, completed: 1, pending_model: 1, needs_review: 1, active_weeks: 4 });
    expect(summary.body.weeks.map(({ count }: { count: number }) => count)).toEqual([0, 1, 1, 1]);
    expect(summary.body.weeks.map(({ week }: { week: string }) => week)).toEqual(
      [...summary.body.weeks].map(({ week }: { week: string }) => week).sort(),
    );
    const resolved = await request(app).get("/api/v1/diagnoses?resolved=true").set("Authorization", `Bearer ${access}`);
    expect(resolved.body.count).toBe(1);
    expect(resolved.body.results[0].validation_status).toBe("confirmed");
    const expertAccess = (await loginAs(app, expert.email)).access;
    const expertSummary = await request(app).get(url).set("Authorization", `Bearer ${expertAccess}`);
    expect(expertSummary.body.total).toBe(5);
  });

  it("catalog seeding loads all 93 classes and filters crops/conditions", async () => {
    const { app } = createApp(db, { config });
    const count = await seedCatalog(db, path.join(BACKEND_ROOT, "outputs", "class_mapping.json"));
    expect(count).toBe(93);

    await createUser("cat@example.test");
    const tokens = await loginAs(app, "cat@example.test");

    const tomato = await request(app)
      .get("/api/v1/conditions?crop=tomato")
      .set("Authorization", `Bearer ${tokens.access}`);
    expect(tomato.status).toBe(200);
    expect(tomato.body.count).toBe(10);

    const crops = await request(app)
      .get("/api/v1/crops")
      .set("Authorization", `Bearer ${tokens.access}`);
    expect(crops.status).toBe(200);
    expect(crops.body.count).toBeGreaterThan(1);
  });

  it("farms and plots are scoped to owner", async () => {
    const { app } = createApp(db, { config });
    const producer = await createUser("prod@example.test");
    const other = await createUser("other@example.test");

    const ownFarm = await db.query<{ id: number }>(
      `INSERT INTO farms (owner_id, name) VALUES ($1, 'Mi finca') RETURNING id`,
      [producer.id],
    );
    const otherFarm = await db.query<{ id: number }>(
      `INSERT INTO farms (owner_id, name) VALUES ($1, 'Finca ajena') RETURNING id`,
      [other.id],
    );

    const tokens = await loginAs(app, "prod@example.test");
    const farms = await request(app)
      .get("/api/v1/farms/")
      .set("Authorization", `Bearer ${tokens.access}`);
    expect(farms.status).toBe(200);
    expect(farms.body.count).toBe(1);
    expect(farms.body.results[0].id).toBe(ownFarm.rows[0].id);

    const plot = await request(app)
      .post("/api/v1/plots/")
      .set("Authorization", `Bearer ${tokens.access}`)
      .send({ farm: ownFarm.rows[0].id, name: "Lote 1", area_ha: "2.500" });
    expect(plot.status).toBe(201);

    const otherFarmDetail = await request(app)
      .get(`/api/v1/farms/${otherFarm.rows[0].id}/`)
      .set("Authorization", `Bearer ${tokens.access}`);
    expect(otherFarmDetail.status).toBe(404);
  });

  it("image validation rejects invalid inputs and re-encodes RGBA/EXIF to clean RGB JPEG", async () => {
    await expect(validateImage(Buffer.from("no es imagen"), "bad.jpg")).rejects.toThrow(
      /No se pudo leer/,
    );

    const gif = await createSampleImageBuffer({ format: "gif" });
    await expect(validateImage(gif, "icon.gif")).rejects.toThrow(/Formato no compatible/);

    const tiny = await createSampleImageBuffer({ width: 32, height: 80 });
    await expect(validateImage(tiny, "tiny.png")).rejects.toThrow(/al menos/);

    const valid = await createSampleImageBuffer();
    await expect(validateImage(valid, "big.png", { maxUploadMb: 0 })).rejects.toThrow(
      /supera el límite/,
    );

    const exifJpeg = await createSampleImageBuffer({
      format: "jpeg",
      width: 96,
      height: 80,
      orientation: 6,
    });
    const normalizedJpeg = await validateImage(exifJpeg, "leaf.jpg");
    const jpegMeta = await sharp(normalizedJpeg.buffer).metadata();
    expect(jpegMeta.format).toBe("jpeg");
    expect(jpegMeta.channels).toBe(3);
    expect(jpegMeta.exif).toBeUndefined();
    expect(jpegMeta.width).toBe(80);
    expect(jpegMeta.height).toBe(96);

    const rgbaPng = await createSampleImageBuffer({ format: "png", channels: 4 });
    const normalizedRgba = await validateImage(rgbaPng, "rgba.png");
    const rgbaMeta = await sharp(normalizedRgba.buffer).metadata();
    expect(rgbaMeta.format).toBe("jpeg");
    expect(rgbaMeta.channels).toBe(3);
  });

  it("missing ML model returns 202 pending_model with disclaimer and streams saved image", async () => {
    const unavailablePredictor: PredictFn = async () => {
      throw new InferenceUnavailable("No hay un modelo publicado disponible.");
    };
    const { app } = createApp(db, { config, predictor: unavailablePredictor });
    await createUser("prod@example.test");
    const tokens = await loginAs(app, "prod@example.test");

    const img = await createSampleImageBuffer();
    const res = await request(app)
      .post("/api/v1/diagnoses")
      .set("Authorization", `Bearer ${tokens.access}`)
      .attach("image", img, "leaf.png");

    expect(res.status).toBe(202);
    expect(res.body.status).toBe("pending_model");
    expect(res.body.disclaimer).toMatch(/^Herramienta de apoyo:/);

    const photo = await request(app)
      .get(`/api/v1/diagnoses/${res.body.id}/image`)
      .set("Authorization", `Bearer ${tokens.access}`);
    expect(photo.status).toBe(200);
    expect(photo.headers["content-type"]).toContain("image/jpeg");
  });

  it("prediction statuses, smoke model handling, history filters, feedback, and expert reviews", async () => {
    const predicted = await createCondition("apple__healthy", 2);
    const corrected = await createCondition("apple__scab", 4);

    const smokePredictor: PredictFn = async () => ({
      label: predicted.unified_label,
      confidence: 0.91,
      top_k: [{ label: predicted.unified_label, probability: 0.91 }],
      status: "completed",
      model_run: "smoke-test",
      model_is_smoke: true,
    });

    const { app } = createApp(db, { config, predictor: smokePredictor });
    const producer = await createUser("prod@example.test");
    await createUser("experto@example.test", "experto");
    const other = await createUser("other@example.test");

    const prodTokens = await loginAs(app, "prod@example.test");
    const img = await createSampleImageBuffer();

    const upload = await request(app)
      .post("/api/v1/diagnoses")
      .set("Authorization", `Bearer ${prodTokens.access}`)
      .attach("image", img, "leaf.png");
    expect(upload.status).toBe(201);
    expect(upload.body.status).toBe("needs_review");
    expect(upload.body.model_is_smoke).toBe(true);
    expect(upload.body.predicted_label).toBe(predicted.unified_label);

    const otherDiag = await db.query<{ id: number }>(
      `INSERT INTO diagnoses (user_id, image_path) VALUES ($1, 'diagnoses/other.jpg') RETURNING id`,
      [other.id],
    );

    const history = await request(app)
      .get("/api/v1/diagnoses?status=needs_review&search=apple")
      .set("Authorization", `Bearer ${prodTokens.access}`);
    expect(history.status).toBe(200);
    expect(history.body.count).toBe(1);
    expect(history.body.results[0].id).toBe(upload.body.id);
    expect(history.body.results[0].final_condition).toBeNull();

    const otherDetail = await request(app)
      .get(`/api/v1/diagnoses/${otherDiag.rows[0].id}`)
      .set("Authorization", `Bearer ${prodTokens.access}`);
    expect(otherDetail.status).toBe(404);

    const fb = await request(app)
      .post(`/api/v1/diagnoses/${upload.body.id}/feedback`)
      .set("Authorization", `Bearer ${prodTokens.access}`)
      .send({ is_correct: false, comment: "No coincide" });
    expect(fb.status).toBe(201);

    const fbDup = await request(app)
      .post(`/api/v1/diagnoses/${upload.body.id}/feedback`)
      .set("Authorization", `Bearer ${prodTokens.access}`)
      .send({ is_correct: true });
    expect(fbDup.status).toBe(400);

    const queueForbidden = await request(app)
      .get("/api/v1/expert/queue")
      .set("Authorization", `Bearer ${prodTokens.access}`);
    expect(queueForbidden.status).toBe(403);

    const expertTokens = await loginAs(app, "experto@example.test");
    const queue = await request(app)
      .get("/api/v1/expert/queue")
      .set("Authorization", `Bearer ${expertTokens.access}`);
    expect(queue.status).toBe(200);
    expect(queue.body.count).toBe(1);

    const review = await request(app)
      .post("/api/v1/expert/reviews")
      .set("Authorization", `Bearer ${expertTokens.access}`)
      .send({
        diagnosis: upload.body.id,
        final_condition: corrected.id,
        notes: "Revisado",
      });
    expect(review.status).toBe(201);

    const updated = await request(app)
      .get(`/api/v1/diagnoses/${upload.body.id}`)
      .set("Authorization", `Bearer ${expertTokens.access}`);
    expect(updated.body.validation_status).toBe("corrected");
    expect(updated.body.predicted_condition).toBe(predicted.id);
    expect(updated.body.final_condition).toBe(corrected.id);

    // Also verify confirmed review
    const secondDiag = await db.query<{ id: number }>(
      `INSERT INTO diagnoses (user_id, image_path, status, predicted_condition_id)
       VALUES ($1, 'diagnoses/confirmed.jpg', 'needs_review', $2) RETURNING id`,
      [producer.id, predicted.id],
    );
    const confirmReview = await request(app)
      .post("/api/v1/expert/reviews")
      .set("Authorization", `Bearer ${expertTokens.access}`)
      .send({ diagnosis: secondDiag.rows[0].id, final_condition: predicted.id });
    expect(confirmReview.status).toBe(201);

    const confirmedDetail = await request(app)
      .get(`/api/v1/diagnoses/${secondDiag.rows[0].id}`)
      .set("Authorization", `Bearer ${expertTokens.access}`);
    expect(confirmedDetail.body.validation_status).toBe("confirmed");
    expect(confirmedDetail.body.final_condition).toBe(predicted.id);
  });
});
