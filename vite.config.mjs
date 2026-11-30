import { defineConfig } from "vite";

export default defineConfig(({ mode }) => {
  if (mode !== "student") return {};
  return {
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.endsWith("/data/student-vocabulary.json"))
              return "class-vocabulary";
          },
        },
      },
    },
  };
});
