import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/pharmacies/[id]/manifest/route";

function requestManifest(id: string) {
  return GET(
    new NextRequest(`https://pharmgo.test/api/pharmacies/${id}/manifest`),
    { params: Promise.resolve({ id }) },
  );
}

describe("per-pharmacy PWA manifest", () => {
  it("answers with the shared PharmGo app manifest starting at the pharmacy sign-in", async () => {
    const res = await requestManifest("7");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/manifest+json");
    // A 200 manifest must never carry a Location header: browsers treat it
    // as a redirect and can drop the manifest (so the icon opens in Safari).
    expect(res.headers.get("location")).toBeNull();

    const manifest = (await res.json()) as Record<string, unknown>;
    expect(manifest.name).toBe("PharmGo");
    expect(manifest.short_name).toBe("PharmGo");
    expect(manifest.id).toBe("/");
    expect(manifest.start_url).toBe("/login/7");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.display_override).toBeUndefined();
    expect(manifest.description).toBeUndefined();
  });

  it("rejects non-numeric ids without touching the database", async () => {
    const res = await requestManifest("not-a-pharmacy");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ detail: "Pharmacy not found." });
  });
});
