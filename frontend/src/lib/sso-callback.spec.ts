import { describe, expect, it } from "vitest";
import { readSsoAnswer } from "./sso-callback";

const REFUSED = { problem: "Invalid OAuth state parameter. Please start sign-in again." };

describe("the answer of the sign-in service", () => {
  it("is refused when the state is missing on either side, or differs", () => {
    expect(readSsoAnswer("?code=c&state=s", "", null)).toEqual(REFUSED);
    expect(readSsoAnswer("?code=c", "", "s")).toEqual(REFUSED);
    expect(readSsoAnswer("?code=c", "", null)).toEqual(REFUSED);
    expect(readSsoAnswer("?code=c&state=", "", "")).toEqual(REFUSED);
    expect(readSsoAnswer("?code=c&state=x", "", "s")).toEqual(REFUSED);
    expect(readSsoAnswer("", "#access_token=t", null)).toEqual(REFUSED);
  });

  it("is used when both states are the same", () => {
    expect(readSsoAnswer("?code=c&state=s", "", "s")).toEqual({ code: "c", token: undefined });
    expect(readSsoAnswer("", "#access_token=t&state=s", "s")).toEqual({ code: undefined, token: "t" });
  });

  it("never takes a token from the query, and knows when nobody was sent here", () => {
    expect(readSsoAnswer("?access_token=t&state=s", "", "s")).toBeNull();
    expect(readSsoAnswer("", "", null)).toBeNull();
    expect(readSsoAnswer("?error=denied", "", null)).toEqual({ problem: "Keycloak error: denied" });
  });
});
