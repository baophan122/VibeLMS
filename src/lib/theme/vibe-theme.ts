import { createTheme, defaultDarkModeOverride } from "@aws-amplify/ui-react";

/**
 * Single source of truth for VibeLMS colors, spacing, radii, and typography.
 * Rendered on the server via <ThemeStyle> to prevent hydration theme flashes.
 */
export const vibeTheme = createTheme({
  name: "vibelms-theme",
  overrides: [
    defaultDarkModeOverride,
    {
      colorMode: "dark",
      tokens: {
        colors: {
          background: {
            primary: { value: "#0B1120" },
            secondary: { value: "#111827" },
            tertiary: { value: "#1E293B" },
          },
          font: {
            primary: { value: "#F1F5F9" },
            secondary: { value: "#CBD5E1" },
            tertiary: { value: "#94A3B8" },
            interactive: { value: "#60A5FA" },
          },
          border: {
            primary: { value: "#334155" },
            secondary: { value: "#1E293B" },
            tertiary: { value: "#475569" },
          },
          brand: {
            primary: {
              10: { value: "#172554" },
              20: { value: "#1E3A5F" },
              40: { value: "#2563EB" },
              60: { value: "#3B82F6" },
              80: { value: "#60A5FA" },
              90: { value: "#93C5FD" },
              100: { value: "#DBEAFE" },
            },
          },
        },
      },
    },
  ],
  tokens: {
    fonts: {
      default: {
        variable: { value: "var(--font-sans), 'Plus Jakarta Sans', system-ui, sans-serif" },
        static: { value: "var(--font-sans), 'Plus Jakarta Sans', system-ui, sans-serif" },
      },
    },
    radii: {
      small: { value: "0.375rem" },
      medium: { value: "0.625rem" },
      large: { value: "0.875rem" },
      xl: { value: "1rem" },
    },
    colors: {
      background: {
        primary: { value: "#F8F9FB" },
        secondary: { value: "#FFFFFF" },
        tertiary: { value: "#F1F5F9" },
      },
      font: {
        primary: { value: "#0F172A" },
        secondary: { value: "#475569" },
        tertiary: { value: "#64748B" },
        interactive: { value: "#1D4E89" },
      },
      border: {
        primary: { value: "#CBD5E1" },
        secondary: { value: "#E2E8F0" },
        tertiary: { value: "#94A3B8" },
      },
      brand: {
        primary: {
          10: { value: "#EFF6FF" },
          20: { value: "#DBEAFE" },
          40: { value: "#60A5FA" },
          60: { value: "#2563EB" },
          80: { value: "#1D4E89" },
          90: { value: "#173D6B" },
          100: { value: "#0F2948" },
        },
        secondary: {
          10: { value: "#ECFEFF" },
          20: { value: "#CFFAFE" },
          60: { value: "#0891B2" },
          80: { value: "#0E7490" },
          100: { value: "#164E63" },
        },
      },
    },
    components: {
      button: {
        borderRadius: { value: "0.5rem" },
        fontWeight: { value: "600" },
        primary: {
          backgroundColor: { value: "{colors.brand.primary.80}" },
          _hover: {
            backgroundColor: { value: "{colors.brand.primary.90}" },
          },
          _active: {
            backgroundColor: { value: "{colors.brand.primary.100}" },
          },
        },
      },
      card: {
        borderRadius: { value: "0.875rem" },
        backgroundColor: { value: "{colors.background.secondary}" },
        borderColor: { value: "{colors.border.secondary}" },
      },
      badge: {
        borderRadius: { value: "9999px" },
        fontWeight: { value: "600" },
      },
      tabs: {
        item: {
          fontWeight: { value: "600" },
          _active: {
            color: { value: "{colors.brand.primary.80}" },
            borderColor: { value: "{colors.brand.primary.80}" },
          },
        },
      },
      fieldcontrol: {
        borderRadius: { value: "0.5rem" },
      },
    },
  },
});
