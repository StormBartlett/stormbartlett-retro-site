import { describe, expect, it } from "vitest";
import { era } from "../eras";
import { eraForYear, fastfetch } from "./terminalCommands";

describe("terminal commands", () => {
  it("lands every year on a generation and refuses the rest", () => {
    for (const [year, id] of [["1", "classic"], ["1984", "classic"], ["2001", "laptop"], ["2026", "rgb"], ["2027", "rgb"], ["2029", "spatial"], ["9999", "spatial"], ["future", "spatial"], ["III", "rgb"]] as const) expect(eraForYear(year)?.id, year).toBe(id);
    for (const bad of ["", "0", "-5", "12.5", "20261", "constructor", "soon"]) expect(eraForYear(bad), bad).toBeNull();
  });
  it("reports the visitor's own numbers", () => {
    const text = fastfetch(era("spatial"), { width: 800, height: 600, threads: 8, uptime: 125_000 });
    expect(text).toContain("800 x 600, 8 threads"); expect(text).toContain("2 min"); expect(text).toContain("Storm Spatial");
  });
});
