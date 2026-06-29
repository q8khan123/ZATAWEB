/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        base: {
          900: "#0a0e17",
          800: "#0f1420",
          700: "#161c2c",
          600: "#1e2638",
          500: "#2a3349",
        },
        accent: {
          call: "#ef4444", // red - call writers / resistance
          put: "#22c55e", // green - put writers / support
          up: "#26a69a",
          down: "#ef5350",
          gold: "#f5b301",
          info: "#38bdf8",
        },
      },
      fontFamily: {
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      keyframes: {
        pulseglow: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.45" },
        },
        slidein: {
          from: { transform: "translateX(110%)", opacity: "0" },
          to: { transform: "translateX(0)", opacity: "1" },
        },
      },
      animation: {
        pulseglow: "pulseglow 1.6s ease-in-out infinite",
        slidein: "slidein 0.25s ease-out",
      },
    },
  },
  plugins: [],
};
