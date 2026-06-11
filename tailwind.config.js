/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        charcoal: "#1C1C1C",
        gold: "#C9A96E",
        "gold-light": "#E8D5B0",
        cream: "#FAF7F2",
        blush: "#F0E6E0",
        stone: "#8A8378",
      },
      fontFamily: {
        sans: ["DMSans_400Regular"],
        "sans-medium": ["DMSans_500Medium"],
        serif: ["CormorantGaramond_300Light"],
      },
    },
  },
  plugins: [],
};
