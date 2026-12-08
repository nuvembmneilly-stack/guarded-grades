import { describe, it, expect, beforeEach } from "vitest";
import {
  resolveEffectiveTheme,
  readStoredThemeMode,
  readStoredLightVariant,
  applyThemeToDocument,
  THEME_STORAGE_KEY,
  LIGHT_VARIANT_STORAGE_KEY,
} from "./ThemeContext";

describe("ThemeContext helpers", () => {
  beforeEach(() => {
    window.localStorage.clear();
    document.documentElement.className = "";
    document.documentElement.removeAttribute("data-theme");
  });

  it("resolve corretamente os modos red, blue, dark e auto", () => {
    expect(resolveEffectiveTheme("red", "blue", false)).toBe("red");
    expect(resolveEffectiveTheme("blue", "red", true)).toBe("blue");
    expect(resolveEffectiveTheme("dark", "blue", false)).toBe("dark");
    expect(resolveEffectiveTheme("auto", "blue", true)).toBe("dark");
    expect(resolveEffectiveTheme("auto", "red", false)).toBe("red");
    expect(resolveEffectiveTheme("auto", "blue", false)).toBe("blue");
  });

  it("lê e valida corretamente preferências salvas no localStorage", () => {
    expect(readStoredThemeMode()).toBe("blue");
    window.localStorage.setItem(THEME_STORAGE_KEY, "red");
    expect(readStoredThemeMode()).toBe("red");
    window.localStorage.setItem(THEME_STORAGE_KEY, "invalid-value");
    expect(readStoredThemeMode()).toBe("blue");

    window.localStorage.setItem(LIGHT_VARIANT_STORAGE_KEY, "red");
    expect(readStoredLightVariant()).toBe("red");
  });

  it("aplica data-theme e classe dark no elemento raiz do documento", () => {
    applyThemeToDocument("red");
    expect(document.documentElement.getAttribute("data-theme")).toBe("red");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    applyThemeToDocument("dark");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    applyThemeToDocument("blue");
    expect(document.documentElement.getAttribute("data-theme")).toBe("blue");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});
