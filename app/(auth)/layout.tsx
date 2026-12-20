export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative isolate flex min-h-full flex-1 overflow-clip bg-[#0b1630]">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(37,99,235,0.35),transparent_42%),linear-gradient(135deg,rgba(15,23,42,0.98),rgba(30,41,59,0.92))]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[url('/auth-campus.svg')] bg-cover bg-center opacity-45 mix-blend-screen"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-20 bg-[linear-gradient(rgba(148,163,184,0.16)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.16)_1px,transparent_1px)] bg-size-[36px_36px] mask-[linear-gradient(to_bottom,black,transparent_80%)]"
      />
      <div className="relative z-10 flex w-full flex-1">{children}</div>
    </div>
  );
}