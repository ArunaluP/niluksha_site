import carelinkLogo from "@/assets/brand/carelink-logo.png";
import cyberspaceMark from "@/assets/brand/cyberspace-mark.png";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in · CareLink" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, ended } = await searchParams;

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden px-4 py-10">
      {/* extra soft blobs behind the card */}
      <div className="pointer-events-none absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-sky-300/40 blur-3xl" />
      <div className="pointer-events-none absolute -right-16 bottom-10 h-80 w-80 rounded-full bg-violet-300/40 blur-3xl" />
      <div className="pointer-events-none absolute right-1/4 top-10 h-40 w-40 rounded-full bg-orange-200/50 blur-3xl" />

      <div className="glass-strong relative w-full max-w-[400px] px-8 pt-10 pb-8 sm:px-10">
        {/* CYBERSPACE SOLUTIONS mark, then the CareLink logo (in place of the old heart + "Welcome back") */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cyberspaceMark.src} alt="CYBERSPACE SOLUTIONS" width={64} height={64} className="mx-auto mb-4 h-16 w-16 object-contain" />
        <h1 className="mb-7">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={carelinkLogo.src} alt="CareLink — sign in" className="mx-auto h-auto w-full max-w-[175px] object-contain" />
        </h1>
        {ended && (
          <p className="-mt-3 mb-5 rounded-xl bg-amber-50/80 px-3 py-2 text-center text-xs text-amber-800">
            Your session has ended (signed out, or the account or its role was disabled). Please sign in again.
          </p>
        )}
        <LoginForm next={typeof next === "string" ? next : undefined} />
      </div>
    </main>
  );
}
