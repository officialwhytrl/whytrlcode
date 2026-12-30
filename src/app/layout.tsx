import type { Metadata } from "next";
import "@/styles/globals.css";

export const metadata: Metadata = {
  title: "WHYTRL Code — A WHYTRL product",
  description:
    "WHYTRL Code is a code editor by WHYTRL (Why Technology And Research Labs): file explorer, tabs, syntax highlighting, terminal, FIDARAR AI assistant in বাংলা/English, live preview and more.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
