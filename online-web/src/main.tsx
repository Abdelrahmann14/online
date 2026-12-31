import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import { AuthProvider } from "@/auth/AuthContext";
import { queryClient } from "@/lib/queryClient";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <App />
        <Toaster
          position="top-center"
          toastOptions={{
            style: {
              fontFamily: "var(--font-sans)",
              fontSize: "14px",
              color: "var(--color-toast-fg)",
              background: "var(--color-toast)",
              border: "1px solid var(--color-toast-line)",
              padding: "10px 14px",
              fontWeight: 600,
              borderRadius: "var(--radius-buttons)",
              boxShadow: "var(--shadow-pop)",
            },
            success: { iconTheme: { primary: "var(--color-toast-mark)", secondary: "var(--color-toast)" } },
            error: {
              style: { color: "var(--color-toast-danger-fg)", background: "var(--color-toast-danger)", borderColor: "var(--color-toast-danger-line)" },
              iconTheme: { primary: "var(--color-toast-danger-fg)", secondary: "var(--color-toast-danger)" },
            },
          }}
        />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
