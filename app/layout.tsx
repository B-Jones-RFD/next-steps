import type { Metadata } from "next";
import "./styles/base.css";
import "./styles/theme-card.css";

export const metadata: Metadata = {
  title: "Todos",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
