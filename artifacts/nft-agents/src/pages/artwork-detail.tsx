import { useGetArtwork, useGetArtworkMetadata, useDeleteArtwork, getListArtworksQueryKey, getGetStatsSummaryQueryKey, getGetArtworkQueryKey, getGetArtworkMetadataQueryKey } from "@workspace/api-client-react";
import { useParams, Link, useLocation } from "wouter";
import { ArrowLeft, Copy, Check, Trash2, Code2, Tag, Box, Fingerprint } from "lucide-react";
import { useState, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function ArtworkDetailPage() {
  const { id } = useParams();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const artworkId = id ? parseInt(id, 10) : 0;

  const { data: artwork, isLoading, error } = useGetArtwork(artworkId, {
    query: { enabled: !!artworkId, queryKey: getGetArtworkQueryKey(artworkId) }
  });

  const { data: metadata, isLoading: metadataLoading } = useGetArtworkMetadata(artworkId, {
    query: { enabled: !!artworkId, queryKey: getGetArtworkMetadataQueryKey(artworkId) }
  });

  const deleteMutation = useDeleteArtwork({
    mutation: {
      onSuccess: () => {
        toast.success("Artwork burned from collection");
        queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey() });
        setLocation("/");
      },
      onError: () => {
        toast.error("Failed to burn artwork");
      }
    }
  });

  const handleCopyMetadata = useCallback(() => {
    if (!metadata) return;
    navigator.clipboard.writeText(JSON.stringify(metadata, null, 2));
    setCopied(true);
    toast.success("Metadata JSON copied to clipboard");
    setTimeout(() => setCopied(false), 2000);
  }, [metadata]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] gap-6 text-center animate-in fade-in">
        <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center text-destructive mb-4">
          <Trash2 className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-2xl font-light">Artwork Not Found</h2>
          <p className="text-muted-foreground font-mono text-sm">The requested token does not exist or has been burned.</p>
        </div>
        <Button asChild variant="outline" className="font-mono mt-4">
          <Link href="/">Return to Gallery</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col w-full animate-in fade-in duration-500">
      <div className="flex items-center justify-between mb-8">
        <Button asChild variant="ghost" size="sm" className="font-mono text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground">
          <Link href="/" className="flex items-center gap-2">
            <ArrowLeft className="w-3 h-3" />
            Back
          </Link>
        </Button>

        {artwork && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive hover:bg-destructive/10 font-mono text-xs">
                <Trash2 className="w-3 h-3 mr-2" />
                Burn Token
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent className="border-destructive/20 bg-background/95 backdrop-blur-lg">
              <AlertDialogHeader>
                <AlertDialogTitle className="font-light">Burn this artwork?</AlertDialogTitle>
                <AlertDialogDescription className="font-mono text-xs text-muted-foreground">
                  This action is irreversible. The piece will be permanently deleted from the studio collection.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="font-mono text-xs uppercase">Cancel</AlertDialogCancel>
                <AlertDialogAction 
                  onClick={() => deleteMutation.mutate({ id: artworkId })}
                  className="bg-destructive hover:bg-destructive/90 text-destructive-foreground font-mono text-xs uppercase"
                  disabled={deleteMutation.isPending}
                >
                  {deleteMutation.isPending ? "Burning..." : "Confirm Burn"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Column: Artwork Display */}
        <div className="lg:col-span-7 flex flex-col gap-6">
          {isLoading ? (
            <Skeleton className="w-full aspect-square rounded-sm bg-card/50" />
          ) : artwork ? (
            <div className="relative aspect-square w-full bg-card rounded-sm border border-border overflow-hidden shadow-2xl">
              <div 
                className="absolute inset-0 w-full h-full [&>svg]:w-full [&>svg]:h-full"
                dangerouslySetInnerHTML={{ __html: artwork.svg }}
              />
            </div>
          ) : null}
        </div>

        {/* Right Column: Details & Metadata */}
        <div className="lg:col-span-5 flex flex-col gap-8">
          {isLoading ? (
            <div className="space-y-6">
              <Skeleton className="h-10 w-3/4" />
              <Skeleton className="h-4 w-1/4" />
              <Skeleton className="h-24 w-full mt-6" />
            </div>
          ) : artwork ? (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-3 font-mono text-sm text-primary mb-2">
                  <Box className="w-4 h-4" />
                  <span>TOKEN #{artwork.tokenId}</span>
                </div>
                <h1 className="text-3xl lg:text-4xl font-light tracking-tight">{artwork.name}</h1>
                <p className="text-muted-foreground mt-4 font-mono text-sm leading-relaxed">
                  {artwork.description}
                </p>
                <div className="text-xs font-mono text-muted-foreground/60 uppercase mt-2">
                  Minted on {format(new Date(artwork.createdAt), 'MMMM dd, yyyy HH:mm:ss')}
                </div>
              </div>

              <Tabs defaultValue="traits" className="w-full mt-4">
                <TabsList className="w-full grid grid-cols-2 mb-6 bg-card/50 border border-border">
                  <TabsTrigger value="traits" className="font-mono text-xs uppercase tracking-widest data-[state=active]:bg-background">Traits</TabsTrigger>
                  <TabsTrigger value="metadata" className="font-mono text-xs uppercase tracking-widest data-[state=active]:bg-background">Metadata</TabsTrigger>
                </TabsList>
                
                <TabsContent value="traits" className="space-y-4 animate-in fade-in">
                  <div className="grid grid-cols-2 gap-3">
                    <Card className="bg-card/30 border-border/50 shadow-none">
                      <CardContent className="p-4 flex flex-col gap-1">
                        <div className="flex items-center gap-2 text-muted-foreground/70 mb-1">
                          <Fingerprint className="w-3 h-3" />
                          <span className="font-mono text-[10px] uppercase tracking-wider">Seed</span>
                        </div>
                        <div className="font-mono text-lg">{artwork.seed}</div>
                      </CardContent>
                    </Card>
                    <Card className="bg-card/30 border-border/50 shadow-none">
                      <CardContent className="p-4 flex flex-col gap-1">
                        <div className="flex items-center gap-2 text-primary/70 mb-1">
                          <Tag className="w-3 h-3" />
                          <span className="font-mono text-[10px] uppercase tracking-wider">Palette</span>
                        </div>
                        <div className="font-mono text-lg text-primary">{artwork.palette}</div>
                      </CardContent>
                    </Card>
                  </div>

                  <Separator className="bg-border/50 my-6" />
                  
                  <h3 className="font-mono text-xs text-muted-foreground uppercase tracking-widest mb-4">Algorithm Properties</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {artwork.traits.filter(t => t.traitType !== 'Palette').map((trait, idx) => (
                      <div key={idx} className="flex flex-col bg-card/20 border border-border/30 p-3 rounded-sm font-mono text-sm">
                        <span className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">{trait.traitType}</span>
                        <span>{trait.value}</span>
                      </div>
                    ))}
                  </div>
                </TabsContent>

                <TabsContent value="metadata" className="animate-in fade-in">
                  <div className="relative group">
                    <div className="absolute right-3 top-3 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button 
                        size="icon" 
                        variant="secondary" 
                        className="h-8 w-8 bg-background/80 hover:bg-background backdrop-blur border border-border"
                        onClick={handleCopyMetadata}
                      >
                        {copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4" />}
                      </Button>
                    </div>
                    {metadataLoading ? (
                      <Skeleton className="w-full h-[400px] rounded-sm bg-card/50" />
                    ) : metadata ? (
                      <ScrollArea className="h-[400px] w-full rounded-sm border border-border/50 bg-card/30">
                        <div className="p-4">
                          <pre className="font-mono text-[11px] leading-relaxed text-muted-foreground overflow-x-auto">
                            <code className="text-primary/80">{"{"}</code>{'\n'}
                            <span className="pl-4">"name": <span className="text-foreground">"{metadata.name}"</span>,</span>{'\n'}
                            <span className="pl-4">"description": <span className="text-foreground">"{metadata.description}"</span>,</span>{'\n'}
                            <span className="pl-4">"image": <span className="text-muted-foreground/50 truncate inline-block max-w-[200px] align-bottom">"{metadata.image.substring(0, 50)}..."</span>,</span>{'\n'}
                            <span className="pl-4">"attributes": [</span>{'\n'}
                            {metadata.attributes.map((attr, i) => (
                              <span key={i} className="pl-8 block">
                                <span>{"{"}</span>
                                <span className="pl-2">"trait_type": <span className="text-foreground">"{attr.trait_type}"</span>,</span>
                                <span className="pl-2">"value": <span className="text-foreground">"{attr.value}"</span></span>
                                <span>{"}"}{i < metadata.attributes.length - 1 ? ',' : ''}</span>
                              </span>
                            ))}
                            <span className="pl-4">]</span>{'\n'}
                            <code className="text-primary/80">{"}"}</code>
                          </pre>
                        </div>
                      </ScrollArea>
                    ) : null}
                  </div>
                  <div className="mt-4 flex items-center gap-2 text-muted-foreground/60">
                    <Code2 className="w-4 h-4" />
                    <span className="font-mono text-[10px] uppercase tracking-widest">ERC-721 Compatible Format</span>
                  </div>
                </TabsContent>
              </Tabs>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
