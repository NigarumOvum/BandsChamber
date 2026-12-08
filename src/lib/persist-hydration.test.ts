import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ThemeProvider, useTheme } from "@/components/theme-provider";
import { usePersistentState } from "@/lib/persist";

function StoredLocale() {
  const [locale] = usePersistentState("app_locale", "en");
  return createElement("span", null, locale);
}

function StoredTheme() {
  const { theme } = useTheme();
  return createElement("span", null, theme);
}

describe("hydration-safe preferences", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses the same initial markup when browser preferences differ", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) =>
          key === "music-tool-theme"
            ? "dark"
            : key === "app_locale"
              ? JSON.stringify("es")
              : null,
      },
      matchMedia: () => ({ matches: true }),
    });

    expect(renderToStaticMarkup(createElement(StoredLocale))).toBe("<span>en</span>");
    expect(
      renderToStaticMarkup(
        createElement(ThemeProvider, null, createElement(StoredTheme)),
      ),
    ).toBe("<span>light</span>");
  });
});
