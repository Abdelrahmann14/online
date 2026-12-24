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
              color: "#fff",
              background: "var(--color-toast)",
              border: "none",
              padding: "10px 14px",
              fontWeight: 600,
              borderRadius: "var(--radius-buttons)",
              boxShadow: "var(--shadow-pop)",
            },
            success: { iconTheme: { primary: "var(--color-leaf)", secondary: "var(--color-toast)" } },
            error: { style: { background: "#8f1238" }, iconTheme: { primary: "#fff", secondary: "#8f1238" } },
          }}
        />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
