import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { buildApi } from "../src/app.js"

// Fixture standing in for https://opencode.ai/zen/go/v1/models so the test does not
// depend on whichever models OpenCode happens to list today.
const GO_MODELS_FIXTURE = {
  object: "list",
  data: [{ id: "glm-5.2" }, { id: "deepseek-v4-flash" }, { id: "qwen3.7-plus" }],
}

const realFetch = globalThis.fetch
let opencodeFetchCalls: string[] = []

beforeEach(() => {
  opencodeFetchCalls = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      if (url === "https://opencode.ai/zen/go/v1/models") {
        opencodeFetchCalls.push(url)
        return new Response(JSON.stringify(GO_MODELS_FIXTURE), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      }
      if (url.startsWith("https://opencode.ai/")) {
        throw new Error(`Unexpected OpenCode request in test: ${url}`)
      }
      return realFetch(input, init)
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("opencode admin routes", () => {
  it("returns the Go model catalog for authenticated admins", async () => {
    const app = await buildApi({ logger: false, staticAssets: { enabled: false } })

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/admin/ai/opencode/models?plan=go&refresh=1",
    })

    expect(response.statusCode).toBe(200)
    const body = response.json()
    expect(opencodeFetchCalls).toEqual(["https://opencode.ai/zen/go/v1/models"])
    expect(body.plan).toBe("go")
    expect(body.source).toBe("live")
    expect(body.baseUrl).toBe("https://opencode.ai/zen/go/v1")
    expect(body.models.map((entry: { model: string }) => entry.model)).toEqual([
      "glm-5.2",
      "deepseek-v4-flash",
      "qwen3.7-plus",
    ])
    expect(body.models[0]).toMatchObject({ model: "glm-5.2", supported: true, recommended: true })
    expect(body.models.find((entry: { model: string }) => entry.model === "qwen3.7-plus")).toMatchObject({
      supported: false,
    })

    await app.close()
  })

  it("rejects unknown plan values", async () => {
    const app = await buildApi({ logger: false, staticAssets: { enabled: false } })

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/admin/ai/opencode/models?plan=invalid",
    })

    expect(response.statusCode).toBe(400)
    await app.close()
  })
})
