import { describe, it, expect } from "vitest";
import { errorKind } from "../errors";

describe("errorKind", () => {
  it("names each bucket friendlyError knows", () => {
    expect(errorKind(new Error("Network request failed"))).toBe("network");
    expect(errorKind({ message: "canceling statement due to statement timeout 57014" })).toBe("busy");
    expect(errorKind("new row violates row-level security policy")).toBe("permission");
    expect(errorKind("Payload too large")).toBe("too_large");
    expect(errorKind("PGRST116")).toBe("not_found");
  });

  it("never passes the message through", () => {
    expect(errorKind(new Error('duplicate key value violates unique constraint "moments_pkey" Key (id)=(x)'))).toBe("other");
    expect(errorKind(undefined)).toBe("other");
  });
});
