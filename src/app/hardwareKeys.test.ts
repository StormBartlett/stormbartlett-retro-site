import { beforeEach, describe, expect, it, vi } from "vitest";
import { rememberField, typeHardwareKey } from "./hardwareKeys";

const type = (text: string) => [...text].map(typeHardwareKey);
const input = (selector: string) => document.querySelector<HTMLInputElement>(selector)!;

describe("keys pressed on the models", () => {
  beforeEach(() => { document.body.innerHTML = `<div class="window"><input id="behind"></div><div class="window" data-front><input type="checkbox"><form><input id="front"></form></div>`; });
  it("types into the front window without a click first, and never into one behind it", () => {
    input("#behind").focus(); rememberField({ target: input("#behind") } as unknown as Event); input("#behind").blur();
    type("ls"); expect(input("#front").value).toBe("ls"); expect(input("#behind").value).toBe("");
    typeHardwareKey("Backspace"); expect(input("#front").value).toBe("l");
  });
  it("keeps the caret, and submits a form on Enter unless the field handles the key itself", () => {
    const field = input("#front"), submit = vi.fn(event => event.preventDefault()); field.form!.addEventListener("submit", submit);
    type("ac"); field.setSelectionRange(1, 1); type("b"); expect(field.value).toBe("abc");
    typeHardwareKey("Enter"); expect(submit).toHaveBeenCalledTimes(1);
    field.addEventListener("keydown", event => event.preventDefault()); typeHardwareKey("Enter"); expect(submit).toHaveBeenCalledTimes(1);
  });
  it("prefers the open search box", () => {
    document.body.insertAdjacentHTML("beforeend", `<div class="launcher-backdrop"><input id="search"></div>`);
    type("t"); expect(input("#search").value).toBe("t"); expect(input("#front").value).toBe("");
  });
  it("leaves a letter to the caller when nothing takes it, and ignores Shift on its own", () => {
    document.body.innerHTML = ""; expect(typeHardwareKey("a")).toBe(false); expect(typeHardwareKey("Shift")).toBe(true);
  });
});
