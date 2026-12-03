import { describe, expect, it } from "vitest";
import { setSystemDarkMode } from "./test/setup";
import { setTheme } from "./theme";

const theme = () => document.documentElement.dataset.theme;

describe("appearance", () => {
  it("Auto follows the Windows setting, also when it changes", () => {
    setTheme("auto");
    setSystemDarkMode(false);
    expect(theme()).toBe("light");
    setSystemDarkMode(true);
    expect(theme()).toBe("dark");
    expect(localStorage.getItem("syswatch-theme")).toBeNull();
  });

  it("a manual choice wins over the Windows setting and is remembered", () => {
    setSystemDarkMode(true);
    setTheme("light");
    expect(theme()).toBe("light");
    expect(localStorage.getItem("syswatch-theme")).toBe("light");
    setTheme("dark");
    setSystemDarkMode(false);
    expect(theme()).toBe("dark");
  });
});
