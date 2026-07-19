import { 
  useGetArtwork, 
  useGetArtworkMetadata, 
  useGetArtworkEvaluation,
  useDeleteArtwork, 
  useCreateArtworkCheckout,
  useConfirmArtworkPurchase,
  getListArtworksQueryKey, 
  getGetStatsSummaryQueryKey, 
  getGetArtworkQueryKey, 
  getGetArtworkMetadataQueryKey,
  getGetArtworkEvaluationQueryKey,
  getListEvaluationsQueryKey,
  getGetSwarmStateQueryKey
} from "@workspace/api-client-react";
import { useParams, Link, useLocation } from "wouter";
import { ArrowLeft, Copy, Check, Trash2, Code2, Tag, Box, Fingerprint, BrainCircuit, Activity, LineChart, Coins, ShoppingCart } from "lucide-react";
import { useState, useCallback, useEffect } from "react";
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

  const { data: evaluation, isLoading: evaluationLoading } = useGetArtworkEvaluation(artworkId, {
    query: { enabled: !!artworkId, queryKey: getGetArtworkEvaluationQueryKey(artworkId), retry: false }
  });

  const deleteMutation = useDeleteArtwork({
    mutation: {
      onSuccess: () => {
        toast.success("Artwork burned from collection");
        queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSwarmStateQueryKey() });
        setLocation("/");
      },
      onError: () => {
        toast.error("Failed to burn artwork");
      }
    }
  });

  const checkoutMutation = useCreateArtworkCheckout({
    mutation: {
      onSuccess: (session) => {
        // Remember the session so we can verify payment when the buyer returns.
        localStorage.setItem(`whop-checkout-${artworkId}`, session.checkoutConfigId);
        window.location.href = session.checkoutUrl;
      },
      onError: (err) => {
        const detail = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
        toast.error(detail ?? "Could not start checkout");
      },
    },
  });

  const confirmMutation = useConfirmArtworkPurchase({
    mutation: {
      onSuccess: (result) => {
        if (result.status === "sold") {
          localStorage.removeItem(`whop-checkout-${artworkId}`);
          toast.success("Purchase confirmed — this artwork is now yours");
          queryClient.invalidateQueries({ queryKey: getGetArtworkQueryKey(artworkId) });
          queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        }
      },
    },
  });

  // On return from Whop checkout, verify the payment server-side.
  useEffect(() => {
    if (!artworkId || !artwork || artwork.soldAt) return;
    const pending = localStorage.getItem(`whop-checkout-${artworkId}`);
    if (pending) {
      confirmMutation.mutate({ id: artworkId, data: { checkoutConfigId: pending } });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [artworkId, artwork?.soldAt]);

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
          <div className="flex items-center gap-2">
            {artwork.soldAt ? (
              <Badge variant="outline" className="font-mono text-xs text-primary border-primary bg-primary/10 px-3 py-1.5">
                <ShoppingCart className="w-3 h-3 mr-2" />
                Sold
              </Badge>
            ) : (
              <Button
                size="sm"
                onClick={() => checkoutMutation.mutate({ id: artworkId })}
                disabled={checkoutMutation.isPending || confirmMutation.isPending}
                className="font-mono text-xs uppercase tracking-widest"
              >
                <ShoppingCart className="w-3 h-3 mr-2" />
                {checkoutMutation.isPending ? "Opening checkout..." : confirmMutation.isPending ? "Verifying..." : "Buy — $9.99"}
              </Button>
            )}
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
          </div>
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
                <TabsList className="w-full grid grid-cols-3 mb-6 bg-card/50 border border-border">
                  <TabsTrigger value="traits" className="font-mono text-xs uppercase tracking-widest data-[state=active]:bg-background">Traits</TabsTrigger>
                  <TabsTrigger value="swarm" className="font-mono text-xs uppercase tracking-widest data-[state=active]:bg-background">Swarm</TabsTrigger>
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

                <TabsContent value="swarm" className="space-y-6 animate-in fade-in">
                  {evaluationLoading ? (
                    <div className="space-y-4">
                      <Skeleton className="h-24 w-full" />
                      <Skeleton className="h-48 w-full" />
                    </div>
                  ) : evaluation ? (
                    <>
                      {/* Swarm Verdict Header */}
                      <div className="flex flex-col gap-4 bg-card/30 border border-border p-4 rounded-sm">
                        <div className="flex items-center justify-between border-b border-border/50 pb-4">
                          <div className="flex items-center gap-2">
                            <BrainCircuit className="w-5 h-5 text-primary" />
                            <h3 className="font-mono text-sm uppercase tracking-widest text-muted-foreground">Consensus Verdict</h3>
                          </div>
                          <Badge variant="outline" className={`font-mono text-sm px-3 py-1 ${evaluation.consensus === 'SELL' ? 'text-primary border-primary bg-primary/10' : evaluation.consensus === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50 bg-blue-400/10' : 'text-muted-foreground border-border'}`}>
                            {evaluation.consensus.replace('_', ' ')}
                          </Badge>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-4">
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <LineChart className="w-3 h-3" /> Appeal Score
                            </span>
                            <span className="font-mono text-lg">{(evaluation.appealScore * 100).toFixed(1)}%</span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Coins className="w-3 h-3" /> Suggested Price
                            </span>
                            <span className="font-mono text-lg text-primary">{evaluation.suggestedPriceEth.toFixed(3)} ETH</span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Activity className="w-3 h-3" /> Market Cortisol
                            </span>
                            <span className="font-mono text-lg">{evaluation.marketStress.toFixed(1)}</span>
                          </div>
                          <div className="flex flex-col gap-1">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Tag className="w-3 h-3" /> Market Status
                            </span>
                            {evaluation.sold ? (
                              <span className="font-mono text-sm text-primary flex items-center gap-2">SOLD ({evaluation.soldPriceEth?.toFixed(3)} ETH)</span>
                            ) : evaluation.listed ? (
                              <span className="font-mono text-sm text-blue-400">LISTED</span>
                            ) : (
                              <span className="font-mono text-sm text-muted-foreground">HOLDING</span>
                            )}
                          </div>
                        </div>

                        {evaluation.tbaAddress && (
                          <div className="flex flex-col gap-1 pt-2 border-t border-border/30">
                            <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              <Fingerprint className="w-3 h-3" /> Token Bound Account (ERC-6551)
                            </span>
                            <span className="font-mono text-xs break-all text-muted-foreground">{evaluation.tbaAddress}</span>
                          </div>
                        )}
                      </div>

                      {/* Agent Votes */}
                      <div className="flex flex-col gap-3">
                        <h4 className="font-mono text-xs uppercase tracking-widest text-muted-foreground mb-1">Agent Logs</h4>
                        {evaluation.votes.map((vote, idx) => (
                          <div key={idx} className="flex flex-col gap-2 p-3 bg-card/20 border border-border/30 rounded-sm">
                            <div className="flex items-center justify-between">
                              <span className="font-mono text-sm font-medium">{vote.agent}</span>
                              <div className="flex items-center gap-3">
                                <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">Conf: {(vote.confidence * 100).toFixed(0)}%</span>
                                <Badge variant="outline" className={`font-mono text-[10px] ${vote.vote === 'SELL' ? 'text-primary border-primary/50' : vote.vote === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50' : 'text-muted-foreground border-border/50'}`}>
                                  {vote.vote}
                                </Badge>
                              </div>
                            </div>
                            <p className="font-mono text-xs text-muted-foreground/80 leading-relaxed border-l-2 border-border/50 pl-2">
                              {vote.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="text-muted-foreground font-mono text-sm p-8 text-center bg-card/20 border border-dashed border-border/50 rounded-sm">
                      Swarm evaluation not found for this artwork.
                    </div>
                  )}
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
                  {(artwork.imageIpfs || artwork.metadataIpfs) && (
                    <div className="mt-4 flex flex-col gap-2 p-3 bg-card/20 border border-border/30 rounded-sm">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">On IPFS</span>
                      {artwork.imageIpfs && (
                        <a
                          href={`https://gateway.pinata.cloud/ipfs/${artwork.imageIpfs.replace("ipfs://", "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-xs break-all text-primary hover:underline"
                        >
                          Image: {artwork.imageIpfs}
                        </a>
                      )}
                      {artwork.metadataIpfs && (
                        <a
                          href={`https://gateway.pinata.cloud/ipfs/${artwork.metadataIpfs.replace("ipfs://", "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-xs break-all text-primary hover:underline"
                        >
                          tokenURI: {artwork.metadataIpfs}
                        </a>
                      )}
                    </div>
                  )}
                  {(artwork.mintStatus !== "simulated" || artwork.basescanUrl) && (
                    <div className="mt-4 flex flex-col gap-2 p-3 bg-card/20 border border-border/30 rounded-sm">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">On-Chain — Base Sepolia</span>
                      <span className="font-mono text-xs text-foreground/80">Status: {artwork.mintStatus}</span>
                      {artwork.basescanUrl && (
                        <a
                          href={artwork.basescanUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-mono text-xs break-all text-primary hover:underline"
                        >
                          View on BaseScan: {artwork.mintTxHash}
                        </a>
                      )}
                    </div>
                  )}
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
