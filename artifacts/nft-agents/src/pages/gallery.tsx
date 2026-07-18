import { useListArtworks, useGetStatsSummary, getGetStatsSummaryQueryKey, getListArtworksQueryKey } from "@workspace/api-client-react";
import { Link } from "wouter";
import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Hexagon, Filter, BarChart3, Database } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";

export default function GalleryPage() {
  const [selectedPalette, setSelectedPalette] = useState<string | null>(null);

  const { data: artworks, isLoading: artworksLoading } = useListArtworks(
    selectedPalette ? { palette: selectedPalette } : undefined,
    { query: { enabled: true, queryKey: getListArtworksQueryKey(selectedPalette ? { palette: selectedPalette } : undefined) } }
  );

  const { data: stats, isLoading: statsLoading } = useGetStatsSummary({
    query: { enabled: true, queryKey: getGetStatsSummaryQueryKey() }
  });

  const uniquePalettes = useMemo(() => {
    if (!stats?.paletteBreakdown) return [];
    return stats.paletteBreakdown.map(p => p.palette).sort();
  }, [stats]);

  return (
    <div className="flex flex-col gap-10 md:gap-16 w-full animate-in fade-in duration-700">
      
      {/* Header & Stats section */}
      <section className="flex flex-col md:flex-row gap-8 items-start justify-between">
        <div className="flex flex-col gap-3 max-w-2xl">
          <h1 className="text-4xl md:text-5xl font-light tracking-tight">
            The <span className="font-medium text-primary">Collection</span>
          </h1>
          <p className="text-muted-foreground text-sm md:text-base font-mono leading-relaxed">
            Mathematical perfection minted to the ledger. Every piece is deterministically rendered by autonomous agents using Fibonacci sequences and phyllotaxis patterns.
          </p>
        </div>

        {/* Mini stats dashboard */}
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 w-full md:w-auto shrink-0 font-mono">
          <Card className="bg-card/50 backdrop-blur border-border/50">
            <CardContent className="p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <Database className="w-3 h-3" />
                <span className="text-[10px] uppercase tracking-wider">Total Mints</span>
              </div>
              {statsLoading ? <Skeleton className="h-6 w-16" /> : <div className="text-xl text-foreground">{stats?.totalArtworks || 0}</div>}
            </CardContent>
          </Card>
          <Card className="bg-card/50 backdrop-blur border-border/50">
            <CardContent className="p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <Hexagon className="w-3 h-3" />
                <span className="text-[10px] uppercase tracking-wider">Unique Seeds</span>
              </div>
              {statsLoading ? <Skeleton className="h-6 w-16" /> : <div className="text-xl text-foreground">{stats?.uniqueSeeds || 0}</div>}
            </CardContent>
          </Card>
          <Card className="bg-card/50 backdrop-blur border-border/50 col-span-2 md:col-span-1">
            <CardContent className="p-4 flex flex-col gap-1">
              <div className="flex items-center gap-2 text-muted-foreground mb-1">
                <BarChart3 className="w-3 h-3" />
                <span className="text-[10px] uppercase tracking-wider">Latest Token</span>
              </div>
              {statsLoading ? <Skeleton className="h-6 w-16" /> : <div className="text-xl text-primary">{stats?.latestTokenId !== null ? `#${stats?.latestTokenId}` : '--'}</div>}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Filters */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-3 text-sm font-mono text-muted-foreground">
          <Filter className="w-4 h-4" />
          <span className="uppercase tracking-widest text-[11px]">Filter by Palette</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button 
            variant={selectedPalette === null ? "default" : "outline"}
            size="sm"
            className="rounded-full font-mono text-xs px-4"
            onClick={() => setSelectedPalette(null)}
          >
            All
          </Button>
          {statsLoading ? (
            <>
              <Skeleton className="h-8 w-20 rounded-full" />
              <Skeleton className="h-8 w-24 rounded-full" />
              <Skeleton className="h-8 w-16 rounded-full" />
            </>
          ) : (
            uniquePalettes.map(palette => (
              <Button
                key={palette}
                variant={selectedPalette === palette ? "default" : "outline"}
                size="sm"
                className="rounded-full font-mono text-xs px-4 border-border/50 bg-card/50 backdrop-blur"
                onClick={() => setSelectedPalette(palette === selectedPalette ? null : palette)}
              >
                {palette}
                <span className="ml-2 opacity-50">
                  ({stats?.paletteBreakdown.find(p => p.palette === palette)?.count || 0})
                </span>
              </Button>
            ))
          )}
        </div>
      </section>

      {/* Gallery Grid */}
      <section>
        {artworksLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
              <div key={i} className="flex flex-col gap-3">
                <Skeleton className="aspect-square w-full rounded-sm" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            ))}
          </div>
        ) : artworks?.length === 0 ? (
          <div className="w-full h-64 border border-dashed border-border/50 rounded-sm flex flex-col items-center justify-center gap-4 text-muted-foreground">
            <Hexagon className="w-8 h-8 opacity-20" />
            <p className="font-mono text-sm">No artworks minted yet.</p>
            <Link href="/generate" className="text-primary hover:underline font-mono text-xs uppercase tracking-widest mt-2">
              Generate the first piece
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-10">
            {artworks?.map((artwork) => (
              <Link key={artwork.id} href={`/artwork/${artwork.id}`} className="group outline-none flex flex-col gap-4">
                <div className="relative aspect-square w-full bg-card overflow-hidden rounded-sm border border-border/40 group-hover:border-primary/50 transition-colors duration-500">
                  {/* Artwork Container */}
                  <div 
                    className="absolute inset-0 w-full h-full [&>svg]:w-full [&>svg]:h-full transition-transform duration-700 group-hover:scale-105"
                    dangerouslySetInnerHTML={{ __html: artwork.svg }}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-background/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
                  
                  {/* Hover Overlay */}
                  <div className="absolute bottom-0 left-0 w-full p-4 translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300 font-mono text-xs">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="bg-background/80 backdrop-blur text-[10px] uppercase border-primary/30 text-primary">
                        {artwork.palette}
                      </Badge>
                      <span className="text-muted-foreground ml-auto bg-background/80 backdrop-blur px-2 py-0.5 rounded-sm">
                        SEED {artwork.seed}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 px-1">
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium truncate group-hover:text-primary transition-colors">
                      {artwork.name}
                    </h3>
                    <span className="font-mono text-xs text-muted-foreground shrink-0">
                      #{artwork.tokenId}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-muted-foreground/70 uppercase tracking-wider">
                    {format(new Date(artwork.createdAt), 'MMM dd, yyyy')}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
