/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // TikTok brand palette — pink/red + cyan on near-black, matching the
        // real app's Creator Studio look.
        tiktok: {
          bg: "#0A0A0A",
          panel: "#161823",
          panel2: "#1E1F22",
          border: "#2F2F32",
          muted: "#86878B",
          text: "#F1F1F2",
        },
        brand: {
          50: "#fff0f3",
          100: "#ffd9e1",
          400: "#ff5c7a",
          500: "#FE2C55",
          600: "#e0173d",
          700: "#b81232",
          900: "#4a0715",
        },
        cyan: {
          400: "#5df7f2",
          500: "#25F4EE",
          600: "#0fd8d2",
        },
      },
      fontFamily: {
        sans: [
          '"Inter"',
          "-apple-system",
          "BlinkMacSystemFont",
          '"Segoe UI"',
          "Roboto",
          '"Helvetica Neue"',
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        glitch: "1px 1px 0 #25F4EE, -1px -1px 0 #FE2C55",
      },
      keyframes: {
        loader: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(300%)" },
        },
        toastIn: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        pageIn: {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
};
