import type { Metadata } from "next";

const title = "Regie: probeer de glass-box demo";
const description =
  "Stuur zelf een bericht als klant en keur het concept-antwoord goed als bedrijfseigenaar. " +
  "Elke stap is een echte, hash-chained ledger-entry, geen mockup.";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return children;
}
