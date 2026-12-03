import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DashboardAccess } from "./Access";

function fakeServer(login: { status: number; body: unknown }) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/v1/auth/status")) {
      return new Response(JSON.stringify({ setup_required: false, setup_token_required: false, authenticated: false, user: null }), { status: 200 });
    }
    if (url.endsWith("/v1/auth/login")) return new Response(JSON.stringify(login.body), { status: login.status });
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe("sign in", () => {
  it("shows the sign-in form when nobody is signed in", async () => {
    fakeServer({ status: 401, body: {} });
    render(<DashboardAccess />);
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Sign in to dashboard/ })).toBeTruthy();
  });

  it("explains a wrong password instead of failing silently", async () => {
    const fetchMock = fakeServer({ status: 401, body: { detail: "Invalid username or password" } });
    render(<DashboardAccess />);
    fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "lab-owner" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "wrong-password" } });
    fireEvent.click(screen.getByRole("button", { name: /Sign in to dashboard/ }));

    expect(await screen.findByText("Invalid username or password")).toBeTruthy();
    const loginCall = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/v1/auth/login"));
    expect(JSON.parse(String(loginCall?.[1]?.body))).toEqual({ username: "lab-owner", password: "wrong-password" });
  });
});
