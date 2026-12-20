import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ADMIN_AREAS } from "@/lib/adminAreas";

const auth = vi.hoisted(() => ({ value: { user: { id: "u1" } as unknown, userRole: "user" as string | null, loading: false, isAdmin: false, isProductOwner: false } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => auth.value }));
vi.mock("@/hooks/usePageFavicon", () => ({ usePageFavicon: () => {} }));
vi.mock("@/lib/router-compat", () => ({
  Navigate: ({ to }: { to: string }) => <div data-testid="redirect">{to}</div>,
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

import AdminPanel from "@/pages/AdminPanel";

describe("super admin guard", () => {
  for (const a of ADMIN_AREAS) {
    it(`${a.id}: a signed-in non-admin is sent to the dashboard and sees nothing`, () => {
      auth.value = { user: { id: "u1" }, userRole: "user", loading: false, isAdmin: false, isProductOwner: false };
      render(<AdminPanel area={a.id} />);
      expect(screen.getByTestId("redirect").textContent).toBe("/dashboard");
      expect(screen.queryByText(a.line)).toBeNull();
    });
    it(`${a.id}: a signed-out visitor is sent to sign in`, () => {
      auth.value = { user: null, userRole: null, loading: false, isAdmin: false, isProductOwner: false };
      render(<AdminPanel area={a.id} />);
      expect(screen.getByTestId("redirect").textContent).toBe("/auth?mode=signin");
    });
  }
});
