import tailwind from "@tailwindcss/vite";
export default {
  base: "./",
  plugins: [tailwind()],
  build: {
    target: "safari16",
    rollupOptions: {
      output: {
        manualChunks: {
          math: ["katex"],
          markdown: ["markdown-it", "dompurify"],
          react: ["react", "react-dom"]
        }
      }
    }
  },
};
