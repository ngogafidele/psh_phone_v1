import { Mail, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { defaultLandingPath, getCurrentUser } from "@/lib/authz";
import { APP_NAME, COMPANY_NAME } from "@/lib/constants";
import { FEATURES } from "@/lib/features";

export const metadata: Metadata = {
  title: "Sign in",
};

/** The company's details, as printed on the Service Agreement letterhead. */
const COMPANY_ADDRESS = "Kigali, Kacyiru";
const COMPANY_PHONE_DISPLAY = "0787 442 652";
const COMPANY_PHONE_TEL = "+250787442652";
const COMPANY_EMAIL = "info@primeschoolhub.com";

/** Only built features are described: the page states what schools get today. */
const BUILT_FEATURES = FEATURES.filter((feature) => feature.enabled);

function LogoTile({ className }: { className?: string }) {
  return (
    // The logo file carries its own wordmark under the book, unreadable at tile
    // size, so the tile shows the book alone; the name is set beside it.
    <span
      className={`relative shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-foreground/10 ${className ?? ""}`}
    >
      <Image
        src="/images/prime-school-hub-logo.svg"
        alt=""
        width={512}
        height={512}
        unoptimized
        priority
        // Frames the book's 308-unit box at (102, 66) of the 512 canvas.
        className="absolute top-[-21.4%] left-[-33.1%] w-[166.2%] max-w-none"
      />
    </span>
  );
}

export default async function LoginPage(props: PageProps<"/login">) {
  const user = await getCurrentUser();

  if (user) {
    // A school user with no membership has nowhere to land; "/" explains that
    // rather than bouncing back here.
    redirect((await defaultLandingPath(user)) ?? "/");
  }

  const { callbackUrl } = await props.searchParams;

  // Only same-origin paths are honoured, so `?callbackUrl=https://elsewhere`
  // cannot turn the login page into an open redirect.
  const target =
    typeof callbackUrl === "string" && callbackUrl.startsWith("/")
      ? callbackUrl
      : "/";

  return (
    // Covers the auth layout's own background: the campus photo sits behind
    // the form, and the white panel beside it carries navy text.
    <main id="main" tabIndex={-1} className="relative z-10 grid flex-1 grid-rows-[auto_1fr] bg-background selection:bg-primary/20 lg:grid-cols-2 lg:grid-rows-1">
      {/* The form comes first in the document, so phones and screen readers
          reach it before the description; on large screens it sits right. */}
      <section
        aria-labelledby="sign-in-heading"
        className="relative isolate flex flex-col justify-center overflow-hidden bg-card px-4 py-10 sm:px-6 lg:sticky lg:top-0 lg:h-svh lg:bg-linear-to-b lg:from-card lg:to-blue-100 lg:px-12 lg:py-16"
      >
        {/* The campus photo behind the form, set in from the edges with
            rounded corners so the panel's background shows around it;
            darkened so the text over it stays readable. The white card
            carries the form itself. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 overflow-hidden rounded-3xl lg:rounded-none lg:rounded-l-[2.5rem]"
        >
          {/* A 44 KB copy on phones, the full photo from lg (decision D3);
              the dark fill shows first, so the form reads before it arrives. */}
          <div className="absolute inset-0 bg-slate-900 bg-[url('/images/background-720.webp')] bg-cover bg-center lg:bg-[url('/images/background.webp')]" />
          <div className="absolute inset-0 bg-linear-to-b from-slate-950/75 via-slate-950/60 to-slate-950/80" />
        </div>

        <div className="mx-auto w-full max-w-sm space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <LogoTile className="size-11" />
            <p className="text-base font-semibold tracking-tight text-white">
              {APP_NAME}
            </p>
          </div>

          <div className="space-y-1.5">
            <h1
              id="sign-in-heading"
              className="text-2xl font-semibold tracking-tight text-white"
            >
              Sign in
            </h1>
            <p className="text-sm text-white">
              Use the username or email you chose when you set your password.
            </p>
          </div>

          <div className="rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:p-6">
            <LoginForm
              callbackUrl={target}
              helpPhone={{ display: COMPANY_PHONE_DISPLAY, tel: COMPANY_PHONE_TEL }}
            />
          </div>

          <p className="text-sm text-white">
            Forgotten your password? Ask your school administrator, or{" "}
            <a
              href="#contact"
              className="rounded-sm font-medium text-white underline underline-offset-4 outline-none hover:text-slate-200 focus-visible:ring-3 focus-visible:ring-white/60"
            >
              {COMPANY_NAME}
            </a>
            , for a new sign-in link.
          </p>
        </div>
      </section>

      <aside
        aria-labelledby="about-heading"
        className="bg-linear-to-b from-card to-blue-100 px-4 py-10 text-foreground sm:px-6 lg:order-first lg:flex lg:flex-col lg:px-12 lg:py-8"
      >
        <div className="mx-auto w-full max-w-md space-y-6 lg:mx-0 xl:max-w-xl lg:flex lg:flex-1 lg:flex-col lg:justify-center lg:space-y-5">
          <div className="hidden items-center gap-3 lg:flex">
            <LogoTile className="size-11" />
            <p className="text-base font-semibold tracking-tight text-foreground">
              {APP_NAME}
            </p>
          </div>

          <h2
            id="about-heading"
            className="text-2xl font-semibold tracking-tight text-balance text-foreground"
          >
            Your school&rsquo;s register, kept in one place.
          </h2>

          {/* Ruled like register lines: a rule above every row, one closing the
              list. Two columns on wide screens keep the panel within a
              laptop's height. */}
          <ul className="grid border-b border-border xl:grid-cols-2 xl:gap-x-6">
            {BUILT_FEATURES.map((feature) => (
              <li
                key={feature.key}
                className="flex gap-3 border-t border-border py-2.5 lg:py-2"
              >
                <feature.Icon
                  aria-hidden
                  className="mt-0.5 size-4 shrink-0 text-primary"
                />
                <div className="space-y-0.5 text-sm">
                  <p className="font-medium text-foreground">
                    {feature.name}
                  </p>
                  <p>{feature.description}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">
              Built around how your school runs
            </h3>
            <p className="text-sm leading-relaxed">
              Your own terms, levels and classes, from nursery to secondary and
              technical schools, with SMS to parents in the language you write.
            </p>
          </div>

          <div
            id="contact"
            className="scroll-mt-4 space-y-3 border-t border-border pt-5"
          >
            <p className="text-sm">
              <span className="font-semibold text-foreground">
                Run by {COMPANY_NAME}.
              </span>{" "}
              Your school&rsquo;s access is set up and supported by our team.
            </p>
            <ul className="flex flex-col gap-2 text-sm sm:flex-row sm:flex-wrap sm:gap-x-6">
              <li className="flex items-center gap-2">
                <MapPin aria-hidden className="size-4 shrink-0 text-primary" />
                {COMPANY_ADDRESS}
              </li>
              <li>
                <a
                  href={`tel:${COMPANY_PHONE_TEL}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-sm text-foreground tabular-nums underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 lg:min-h-6"
                >
                  <Phone aria-hidden className="size-4 shrink-0 text-primary" />
                  Tel {COMPANY_PHONE_DISPLAY}
                </a>
              </li>
              <li>
                <a
                  href={`mailto:${COMPANY_EMAIL}`}
                  className="inline-flex min-h-11 items-center gap-2 rounded-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 lg:min-h-6"
                >
                  <Mail aria-hidden className="size-4 shrink-0 text-primary" />
                  {COMPANY_EMAIL}
                </a>
              </li>
            </ul>
            <p className="text-xs text-foreground/80">
              © {new Date().getFullYear()} {COMPANY_NAME}
            </p>
          </div>
        </div>
      </aside>
    </main>
  );
}
