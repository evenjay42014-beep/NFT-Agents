import { Link, useLocation } from "wouter";
import { Hexagon, Sparkles } from "lucide-react";

export function Layout({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();

  return (
    <div className="min-h-[100dvh] flex flex-col w-full bg-background text-foreground font-sans overflow-x-hidden">
      <header className="sticky top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md">
        <div className="container mx-auto max-w-7xl h-16 px-4 md:px-6 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 group outline-none">
            <div className="relative flex items-center justify-center h-8 w-8 rounded-sm bg-primary/10 border border-primary/20 group-hover:border-primary/50 transition-colors">
              <Hexagon className="h-5 w-5 text-primary" />
            </div>
            <span className="font-mono font-bold tracking-tight text-lg">
              NFT<span className="text-primary opacity-80 font-normal">AGENTS</span>
            </span>
          </Link>
          <nav className="flex items-center gap-6 text-xs font-mono uppercase tracking-widest">
            <Link href="/" className={`${location === "/" ? "text-primary" : "text-muted-foreground hover:text-foreground"} transition-colors py-2 outline-none`}>
              Gallery
            </Link>
            <Link href="/swarm" className={`${location === "/swarm" ? "text-primary" : "text-muted-foreground hover:text-foreground"} transition-colors py-2 outline-none`}>
              Swarm
            </Link>
            <Link href="/generate" className={`${location === "/generate" ? "text-primary" : "text-muted-foreground hover:text-foreground"} transition-colors py-2 outline-none flex items-center gap-2`}>
              <Sparkles className="h-3 w-3" />
              Studio
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1 flex flex-col w-full relative z-0">
        <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/5 via-background to-background -z-10" />
        <div className="container mx-auto max-w-7xl px-4 md:px-6 py-8 md:py-12 flex-1 flex flex-col">
          {children}
        </div>
      </main>
      <footer className="w-full border-t border-border py-6 mt-auto">
        <div className="container mx-auto max-w-7xl px-4 md:px-6 flex items-center justify-between text-xs font-mono text-muted-foreground">
          <span>{new Date().getFullYear()} STUDIO</span>
          <span>AUTONOMOUS ART GENERATION</span>
        </div>
      </footer>
    </div>
  );
}
