import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const store = new Map<string, string>();
const memoryStorage: Storage = {
  get length() { return store.size; },
  clear: () => store.clear(),
  getItem: (k) => store.get(k) ?? null,
  key: (i) => [...store.keys()][i] ?? null,
  removeItem: (k) => { store.delete(k); },
  setItem: (k, v) => { store.set(k, String(v)); },
};

function renderApp() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("Habit RPG Phase 7A Foundation", () => {
  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", memoryStorage);
    document.documentElement.dataset.theme = "dark-fantasy";
  });

  it("renders the Habit RPG brand and design foundation preview", async () => {
    renderApp();
    expect(await screen.findByText("Habit RPG")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Your Life. Your Adventure." })).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Level Progress" })).toBeTruthy();
  });

  it("switches between Dark Fantasy, Light Fantasy, and System themes and persists preference", async () => {
    renderApp();
    const lightBtn = await screen.findByRole("button", { name: "Light Fantasy" });
    fireEvent.click(lightBtn);

    expect(document.documentElement.dataset.theme).toBe("light-fantasy");
    expect(localStorage.getItem("habit_rpg_theme")).toBe("light-fantasy");

    const darkBtn = screen.getByRole("button", { name: "Dark Fantasy" });
    fireEvent.click(darkBtn);

    expect(document.documentElement.dataset.theme).toBe("dark-fantasy");
    expect(localStorage.getItem("habit_rpg_theme")).toBe("dark-fantasy");

    const systemBtn = screen.getByTitle("System Preference");
    fireEvent.click(systemBtn);
    expect(localStorage.getItem("habit_rpg_theme")).toBe("system");
  });
});
