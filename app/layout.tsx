import "./globals.css";
import type { ReactNode } from "react";

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="container">
          <header className="header">
            <h1>Healthcare API Assessment</h1>
            <p className="subtle">DemoMed Healthcare API (TypeScript + React)</p>
          </header>
          {children}
        </div>
      </body>
    </html>
  );
}
