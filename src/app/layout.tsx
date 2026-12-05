import type { Metadata } from "next";
import { Toaster } from "sonner";
import { brandVersions } from "@/features/settings/service";
import "./globals.css";

/** Browser tab icon = Settings → Logo → Small icon (the built-in heart until one is uploaded). */
export async function generateMetadata(): Promise<Metadata> {
  const { icon } = await brandVersions();
  const href = `/api/settings/logo?kind=icon${icon ? `&v=${icon}` : ""}`;
  return { title: "CareLink", description: "CareLink · caregiver booking system", icons: { icon: href, apple: href } };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="app-bg antialiased">
        {children}
        <Toaster position="bottom-right" richColors closeButton />
      </body>
    </html>
  );
}
