import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";
describe("GET /api/v1/health", () => {
  it("returns ok", async () => {
    const res = await request(createApp()).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("ok");
  });
  it("404s consistently", async () => {
    const res = await request(createApp()).get("/nope");
    expect(res.body.error.code).toBe("NOT_FOUND");
  });
});
