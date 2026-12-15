import { describe, expect, it } from "vitest";
import { familyFor } from "./fonts";

describe("tipografía de la landing", () => {
  it("títulos grandes en Bricolage, cifras enormes en ExtraBold", () => {
    expect(familyFor("700", 26)).toBe("BricolageGrotesque_700Bold");
    expect(familyFor("700", 40)).toBe("BricolageGrotesque_800ExtraBold");
  });
  it("texto en Hanken según el peso", () => {
    expect(familyFor(undefined, 16)).toBe("HankenGrotesk_400Regular");
    expect(familyFor("500", 15)).toBe("HankenGrotesk_500Medium");
    expect(familyFor("600", 15)).toBe("HankenGrotesk_600SemiBold");
    expect(familyFor("bold", 14)).toBe("HankenGrotesk_600SemiBold");
  });
  it("lo grande sin negritas no es título", () => {
    expect(familyFor("400", 30)).toBe("HankenGrotesk_400Regular");
  });
});
