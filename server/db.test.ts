import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it, vi } from "vitest";
import { getDatabaseErrorCode, retryRead } from "./db";

const connectionError = (code: string) =>
  Object.assign(new Error("Connection interrupted"), { code });
const wrappedError = (cause: Error) =>
  new DrizzleQueryError("select 1", [], cause);

describe("safe database error code extraction", () => {
  it("returns the deepest sanitized driver code", () => {
    const error = Object.assign(new Error("Wrapper details"), {
      code: "DRIZZLE_QUERY_ERROR",
      cause: wrappedError(connectionError("ER_ACCESS_DENIED_ERROR")),
    });

    expect(getDatabaseErrorCode(error)).toBe("ER_ACCESS_DENIED_ERROR");
  });

  it("rejects unsafe codes and never returns error text", () => {
    const unrecognized = Object.assign(new Error("private connection details"), {
      code: "SAFE_BUT_NOT_A_DRIVER_CODE",
    });
    const error = Object.assign(new Error("private connection details"), {
      code: "ER_ACCESS_DENIED_ERROR\nprivate details",
    });

    expect(getDatabaseErrorCode(unrecognized)).toBe("UNKNOWN");
    expect(getDatabaseErrorCode(error)).toBe("UNKNOWN");
  });

  it("returns UNKNOWN when there is no driver code", () => {
    expect(getDatabaseErrorCode(new Error("private connection details"))).toBe(
      "UNKNOWN"
    );
  });
});

// These tests never initialize a pool or connect to the shared database.
describe("read-only connection retry", () => {
  it.each([
    "ECONNRESET",
    "ECONNREFUSED",
    "ETIMEDOUT",
    "EPIPE",
    "PROTOCOL_CONNECTION_LOST",
    "ER_SERVER_SHUTDOWN",
  ])("retries a raw %s error exactly once", async code => {
    const read = vi
      .fn()
      .mockRejectedValueOnce(connectionError(code))
      .mockResolvedValueOnce("ready");
    await expect(retryRead(read)).resolves.toBe("ready");
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each(["ECONNRESET", "PROTOCOL_CONNECTION_LOST", "ETIMEDOUT"])(
    "retries a Drizzle-wrapped %s error exactly once",
    async code => {
      const read = vi
        .fn()
        .mockRejectedValueOnce(wrappedError(connectionError(code)))
        .mockResolvedValueOnce("ready");
      await expect(retryRead(read)).resolves.toBe("ready");
      expect(read).toHaveBeenCalledTimes(2);
    }
  );

  it("finds connection errors inside nested causes", async () => {
    const error = new Error("Read failed", {
      cause: wrappedError(connectionError("ECONNRESET")),
    });
    const read = vi.fn().mockRejectedValueOnce(error).mockResolvedValueOnce(1);
    await expect(retryRead(read)).resolves.toBe(1);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("propagates a second connection failure without further retries", async () => {
    const error = wrappedError(connectionError("ECONNRESET"));
    const read = vi.fn().mockRejectedValue(error);
    await expect(retryRead(read)).rejects.toBe(error);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it.each(["ER_PARSE_ERROR", "ER_DUP_ENTRY", "ER_LOCK_DEADLOCK"])(
    "does not retry a wrapped non-connection %s error",
    async code => {
      const error = wrappedError(connectionError(code));
      const read = vi.fn().mockRejectedValue(error);
      await expect(retryRead(read)).rejects.toBe(error);
      expect(read).toHaveBeenCalledTimes(1);
    }
  );

  it("terminates on a cyclic cause chain without retrying", async () => {
    const error = new Error("Unknown failure") as Error & { cause?: unknown };
    error.cause = error;
    const read = vi.fn().mockRejectedValue(error);
    await expect(retryRead(read)).rejects.toBe(error);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("bounds cause traversal even for unusually deep wrappers", async () => {
    let error: Error = connectionError("ECONNRESET");
    for (let depth = 0; depth < 10; depth++) {
      error = new Error("Read failed", { cause: error });
    }
    const read = vi.fn().mockRejectedValue(error);
    await expect(retryRead(read)).rejects.toBe(error);
    expect(read).toHaveBeenCalledTimes(1);
  });
});
