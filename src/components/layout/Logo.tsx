interface LogoProps {
  formattedDate: string;
}

export default function Logo({ formattedDate }: LogoProps) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-emerald-500/30 bg-slate-900 shadow-md">
        <img
          src="/logo-mark.jpg"
          alt="App Logo"
          className="h-full w-full object-cover"
        />
      </div>
      <div>
        <p className="text-sm font-extrabold tracking-tight text-text">Soccer Stats</p>
        <p className="text-xs text-muted hidden sm:block" suppressHydrationWarning>
          {formattedDate}
        </p>
      </div>
    </div>
  );
}