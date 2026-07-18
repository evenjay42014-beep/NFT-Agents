import { useState, useEffect, useRef } from "react";
import { useLocation } from "wouter";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePreviewArtwork, useCreateArtwork, useCreateHyperrealArtwork, useGetArtworkEvaluation, getListArtworksQueryKey, getGetStatsSummaryQueryKey, getListEvaluationsQueryKey, getGetSwarmStateQueryKey, getGetArtworkEvaluationQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Dices, Play, Save, Loader2, Cpu, Fingerprint, Hexagon, BrainCircuit } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";

const ART_STYLES = ["Golden Fractal", "Fractal Universe", "Cosmic Tree", "Julia Orbit", "Neural Galaxy", "Animated Spiral", "Angelic Universe", "Deep Space", "Solar System", "Cosmic PFP", "Realistic PFP"] as const;
type StyleChoice = (typeof ART_STYLES)[number] | "auto";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";

const generateRandomSeed = () => Math.floor(Math.random() * 999999999);

export default function GeneratorPage() {
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  
  const [seedInput, setSeedInput] = useState<string>(generateRandomSeed().toString());
  const [nameInput, setNameInput] = useState<string>("");
  const [styleChoice, setStyleChoice] = useState<StyleChoice>("auto");
  const [zoom, setZoom] = useState<number>(1);
  const [tweaks, setTweaks] = useState({ brightness: 1, starDensity: 1, glow: 1, nebula: 1 });
  const [prompt, setPrompt] = useState<string>("");
  const [animateZoom, setAnimateZoom] = useState<boolean>(false);
  const styleParam = styleChoice === "auto" ? null : styleChoice;
  const ZOOMABLE = ["Fractal Universe", "Angelic Universe", "Deep Space"];
  const zoomEnabled = ZOOMABLE.includes(styleChoice);
  const zoomParam = zoomEnabled ? zoom : null;
  const tweaksEnabled = styleChoice === "Deep Space";
  const promptEnabled = styleChoice === "Deep Space" || styleChoice === "Realistic PFP";
  // Only send slider values the user actually moved, so prompt-derived
  // settings aren't overridden by untouched defaults.
  const pruneTweaks = (t: typeof tweaks) => {
    const entries = Object.entries(t).filter(([, v]) => v !== 1);
    return entries.length ? Object.fromEntries(entries) : null;
  };
  const tweaksParam = tweaksEnabled ? pruneTweaks(tweaks) : null;
  const promptParam = promptEnabled && prompt.trim() !== "" ? prompt.trim() : null;
  const animateZoomParam = tweaksEnabled ? animateZoom : null;
  
  // Track the seed currently being previewed
  const [activeSeed, setActiveSeed] = useState<number | null>(null);
  
  // Track successful mint to show verdict
  const [mintedTokenId, setMintedTokenId] = useState<number | null>(null);
  const [mintedArtworkId, setMintedArtworkId] = useState<number | null>(null);

  const { data: mintedEvaluation, isLoading: evalLoading } = useGetArtworkEvaluation(mintedArtworkId || 0, {
    query: { enabled: !!mintedArtworkId, retry: false, queryKey: getGetArtworkEvaluationQueryKey(mintedArtworkId || 0) }
  });

  const previewMutation = usePreviewArtwork();
  
  const createMutation = useCreateArtwork({
    mutation: {
      onSuccess: (data) => {
        toast.success(`Successfully minted Token #${data.tokenId}`);
        setMintedTokenId(data.tokenId);
        setMintedArtworkId(data.id);
        queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSwarmStateQueryKey() });
      },
      onError: (err: any) => {
        // 409 means seed already exists
        if (err.status === 409 || err.message?.includes("409")) {
          toast.error("Seed Collision", {
            description: "This mathematical seed has already been minted to the collection. Generate a new one."
          });
        } else {
          toast.error("Generation failed", {
            description: err.message || "An unknown error occurred"
          });
        }
      }
    }
  });

  // v3.6 — Hyperreal AI PFP via Replicate (single-shot: generates and mints)
  const [hyperrealPrompt, setHyperrealPrompt] = useState<string>("");
  const [hyperrealStyle, setHyperrealStyle] = useState<"hyperreal" | "cartoon">("hyperreal");
  const [hyperrealCategory, setHyperrealCategory] = useState<"pfp" | "landscape" | "creature" | "scene">("pfp");
  const [hyperrealViral, setHyperrealViral] = useState<boolean>(false);
  const hyperrealMutation = useCreateHyperrealArtwork({
    mutation: {
      onSuccess: (data) => {
        toast.success(`AI PFP minted as Token #${data.tokenId}`);
        setMintedTokenId(data.tokenId);
        setMintedArtworkId(data.id);
        queryClient.invalidateQueries({ queryKey: getListArtworksQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetStatsSummaryQueryKey() });
        queryClient.invalidateQueries({ queryKey: getListEvaluationsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetSwarmStateQueryKey() });
      },
      onError: (err: any) => {
        toast.error("Hyperreal generation failed", {
          description: err.message || "An unknown error occurred",
        });
      },
    },
  });

  const previewData = previewMutation.data;
  const isGenerating = previewMutation.isPending;
  const isMinting = createMutation.isPending;

  // Render preview
  const handleRender = () => {
    const numericSeed = parseInt(seedInput, 10);
    if (isNaN(numericSeed)) {
      toast.error("Invalid Seed", { description: "Seed must be a valid number" });
      return;
    }
    setActiveSeed(numericSeed);
    previewMutation.mutate({ data: { seed: numericSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: promptParam, animateZoom: animateZoomParam } });
  };

  // Render on mount automatically
  const hasInitialRendered = useRef(false);
  useEffect(() => {
    if (!hasInitialRendered.current) {
      handleRender();
      hasInitialRendered.current = true;
    }
  }, []);

  const handleRandomize = () => {
    const newSeed = generateRandomSeed();
    setSeedInput(newSeed.toString());
    setActiveSeed(newSeed);
    previewMutation.mutate({ data: { seed: newSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: promptParam, animateZoom: animateZoomParam } });
  };

  const handleMint = () => {
    if (!activeSeed) return;
    createMutation.mutate({ 
      data: { 
        seed: activeSeed,
        name: nameInput.trim() === "" ? null : nameInput.trim(),
        style: styleParam,
        zoom: zoomParam,
        tweaks: tweaksParam,
        prompt: promptParam,
        animateZoom: animateZoomParam
      } 
    });
  };

  return (
    <div className="flex flex-col gap-8 w-full animate-in fade-in duration-500 max-w-6xl mx-auto">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl md:text-4xl font-light tracking-tight">
          Studio <span className="font-medium text-primary">Generator</span>
        </h1>
        <p className="text-muted-foreground font-mono text-sm max-w-2xl">
          The generation engine uses deterministic algorithms based on golden ratio proportions. 
          Every seed produces a mathematically unique output. Preview the render, then mint it to the collection.
        </p>
      </div>

      <Dialog open={!!mintedTokenId} onOpenChange={(open) => {
        if (!open) {
          setMintedTokenId(null);
          setMintedArtworkId(null);
        }
      }}>
        <DialogContent className="border-primary/20 bg-background/95 backdrop-blur-xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-light text-2xl">Token #{mintedTokenId} Minted</DialogTitle>
            <DialogDescription className="font-mono text-xs">
              The Swarm has evaluated the artwork and reached a consensus.
            </DialogDescription>
          </DialogHeader>
          
          <div className="py-6">
            {evalLoading ? (
              <div className="flex flex-col items-center justify-center gap-4">
                <BrainCircuit className="w-8 h-8 text-primary animate-pulse" />
                <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Agents calculating consensus...</span>
              </div>
            ) : mintedEvaluation ? (
              <div className="flex flex-col gap-6">
                <div className="flex items-center justify-between border-b border-border/50 pb-4">
                  <span className="font-mono text-sm uppercase tracking-widest text-muted-foreground">Verdict</span>
                  <Badge variant="outline" className={`font-mono text-sm px-3 py-1 ${mintedEvaluation.consensus === 'SELL' ? 'text-primary border-primary bg-primary/10' : mintedEvaluation.consensus === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50 bg-blue-400/10' : 'text-muted-foreground border-border'}`}>
                    {mintedEvaluation.consensus.replace('_', ' ')}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Suggested Price</span>
                    <span className="font-mono text-lg text-primary">{mintedEvaluation.suggestedPriceEth.toFixed(3)} ETH</span>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Market Status</span>
                    <span className="font-mono text-lg">{mintedEvaluation.listed ? 'AUTO-LISTED' : 'HELD'}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-center font-mono text-sm text-muted-foreground">
                Evaluation results pending...
              </div>
            )}
          </div>
          
          <DialogFooter className="sm:justify-between">
            <Button 
              variant="outline" 
              onClick={() => {
                setMintedTokenId(null);
                setMintedArtworkId(null);
              }}
              className="font-mono text-xs uppercase tracking-widest"
            >
              Continue Minting
            </Button>
            <Button asChild className="font-mono text-xs uppercase tracking-widest">
              <Link href={`/artwork/${mintedArtworkId}`}>View Details</Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        
        {/* Left Column: Controls */}
        <div className="lg:col-span-4 flex flex-col gap-8">
          
          <Card className="bg-card/50 border-border/50 backdrop-blur">
            <CardContent className="p-6 flex flex-col gap-6">
              <div className="flex items-center gap-2 pb-4 border-b border-border/50">
                <Cpu className="w-4 h-4 text-primary" />
                <h2 className="font-mono text-sm uppercase tracking-widest">Engine Parameters</h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="seed" className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Input Seed</Label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Fingerprint className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                      <Input 
                        id="seed"
                        type="text" 
                        value={seedInput}
                        onChange={(e) => setSeedInput(e.target.value.replace(/\D/g, ''))}
                        className="font-mono pl-9 bg-background/50 border-border/50"
                        placeholder="Numeric seed..."
                      />
                    </div>
                    <Button variant="outline" size="icon" onClick={handleRandomize} title="Random Seed" className="shrink-0 border-border/50 bg-background/50 hover:bg-background hover:text-primary transition-colors">
                      <Dices className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Visual Style</Label>
                  <Select value={styleChoice} onValueChange={(v) => {
                    const choice = v as StyleChoice;
                    setStyleChoice(choice);
                    // Re-render immediately so the preview always matches what will be minted
                    if (activeSeed !== null) {
                      previewMutation.mutate({ data: { seed: activeSeed, style: choice === "auto" ? null : choice, zoom: ["Fractal Universe", "Angelic Universe", "Deep Space"].includes(choice) ? zoom : null, tweaks: choice === "Deep Space" ? pruneTweaks(tweaks) : null, prompt: (choice === "Deep Space" || choice === "Realistic PFP") && prompt.trim() !== "" ? prompt.trim() : null, animateZoom: choice === "Deep Space" ? animateZoom : null } });
                    }
                  }}>
                    <SelectTrigger className="font-mono bg-background/50 border-border/50">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto" className="font-mono">Auto (from seed)</SelectItem>
                      {ART_STYLES.map((s) => (
                        <SelectItem key={s} value={s} className="font-mono">{s}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {zoomEnabled && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Zoom Depth</Label>
                      <span className="font-mono text-xs text-primary">{zoom.toFixed(1)}x</span>
                    </div>
                    <Slider
                      value={[zoom]}
                      min={1}
                      max={5}
                      step={0.5}
                      onValueChange={([v]) => {
                        const nz = v ?? 1;
                        setZoom(nz);
                        if (activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: nz, tweaks: tweaksParam, prompt: promptParam, animateZoom: animateZoomParam } });
                        }
                      }}
                    />
                    <p className="font-mono text-[10px] text-muted-foreground">Deeper zoom magnifies the core and reveals micro-spiral worlds.</p>
                  </div>
                )}

                {promptEnabled && (
                  <div className="space-y-2">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{styleChoice === "Realistic PFP" ? "Describe the Character" : "Describe the Look"}</Label>
                    <Input
                      value={prompt}
                      placeholder={styleChoice === "Realistic PFP" ? 'e.g. "blonde hair, blue eyes, leather jacket"' : 'e.g. "golden nebula with bright diffraction spikes"'}
                      className="font-mono text-xs bg-background/50 border-border/50"
                      onChange={(e) => setPrompt(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: prompt.trim() || null, animateZoom: animateZoomParam } });
                        }
                      }}
                      onBlur={() => {
                        if (activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: prompt.trim() || null, animateZoom: animateZoomParam } });
                        }
                      }}
                    />
                    <p className="font-mono text-[10px] text-muted-foreground">{styleChoice === "Realistic PFP" ? "Words like blonde, black, fair, blue, green, or jacket tune the character's skin, eyes, hair, and clothing." : "Words like golden, blue, dark, starry, nebula, or ethereal shape the capture. Sliders you move override the prompt."}</p>
                  </div>
                )}

                {tweaksEnabled && (
                  <div className="flex items-center justify-between">
                    <div className="space-y-0.5">
                      <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Infinite Zoom</Label>
                      <p className="font-mono text-[10px] text-muted-foreground">Buttery-smooth animated dive into the fractal, looping forever.</p>
                    </div>
                    <Switch
                      checked={animateZoom}
                      onCheckedChange={(checked) => {
                        setAnimateZoom(checked);
                        if (activeSeed !== null) {
                          previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: tweaksParam, prompt: promptParam, animateZoom: checked } });
                        }
                      }}
                    />
                  </div>
                )}

                {tweaksEnabled && (
                  <div className="space-y-3">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Fine-Tuning</Label>
                    {([
                      ["brightness", "Brightness"],
                      ["starDensity", "Star Density"],
                      ["glow", "Glow"],
                      ["nebula", "Nebula"],
                    ] as const).map(([key, label]) => (
                      <div key={key} className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
                          <span className="font-mono text-[10px] text-primary">{tweaks[key].toFixed(1)}x</span>
                        </div>
                        <Slider
                          value={[tweaks[key]]}
                          min={0.5}
                          max={2}
                          step={0.1}
                          onValueChange={([v]) => {
                            const next = { ...tweaks, [key]: v ?? 1 };
                            setTweaks(next);
                            if (activeSeed !== null) {
                              previewMutation.mutate({ data: { seed: activeSeed, style: styleParam, zoom: zoomParam, tweaks: pruneTweaks(next), prompt: promptParam, animateZoom: animateZoomParam } });
                            }
                          }}
                        />
                      </div>
                    ))}
                    <p className="font-mono text-[10px] text-muted-foreground">Tweak the capture before minting — settings are recorded as traits.</p>
                  </div>
                )}

                <Button 
                  className="w-full font-mono text-xs uppercase tracking-widest h-10 group" 
                  variant="secondary"
                  onClick={handleRender}
                  disabled={isGenerating || isMinting}
                >
                  {isGenerating ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Rendering Engine...</>
                  ) : (
                    <><Play className="w-4 h-4 mr-2 group-hover:text-primary transition-colors" /> Run Simulation</>
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className={`bg-card/50 border-primary/20 backdrop-blur transition-opacity duration-500 ${!previewData ? 'opacity-50 pointer-events-none' : 'opacity-100'}`}>
            <CardContent className="p-6 flex flex-col gap-6">
              <div className="flex items-center gap-2 pb-4 border-b border-border/50">
                <Save className="w-4 h-4 text-primary" />
                <h2 className="font-mono text-sm uppercase tracking-widest">Commit to Ledger</h2>
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="name" className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Artwork Name (Optional)</Label>
                  <Input 
                    id="name"
                    type="text" 
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="bg-background/50 border-border/50"
                    placeholder="Auto-generated if empty..."
                  />
                </div>

                <Button 
                  className="w-full font-mono text-sm uppercase tracking-widest h-12 bg-primary text-primary-foreground hover:bg-primary/90 transition-all" 
                  onClick={handleMint}
                  disabled={isMinting || isGenerating || !previewData || activeSeed === null}
                >
                  {isMinting ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Minting...</>
                  ) : (
                    "Mint Artwork"
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="bg-card/50 border-primary/20 backdrop-blur">
            <CardContent className="p-6 flex flex-col gap-4">
              <div className="flex items-center gap-2 pb-4 border-b border-border/50">
                <BrainCircuit className="w-4 h-4 text-primary" />
                <h2 className="font-mono text-sm uppercase tracking-widest">Hyperreal AI PFP</h2>
              </div>
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-2">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Style</Label>
                    <Select value={hyperrealStyle} onValueChange={(v) => setHyperrealStyle(v as "hyperreal" | "cartoon")}>
                      <SelectTrigger className="font-mono text-xs bg-background/50 border-border/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="hyperreal" className="font-mono text-xs">Hyper-Realistic</SelectItem>
                        <SelectItem value="cartoon" className="font-mono text-xs">Cartoonish</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Category</Label>
                    <Select value={hyperrealCategory} onValueChange={(v) => setHyperrealCategory(v as "pfp" | "landscape" | "creature" | "scene")}>
                      <SelectTrigger className="font-mono text-xs bg-background/50 border-border/50">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pfp" className="font-mono text-xs">PFP Portrait</SelectItem>
                        <SelectItem value="landscape" className="font-mono text-xs">Landscape</SelectItem>
                        <SelectItem value="creature" className="font-mono text-xs">Creature</SelectItem>
                        <SelectItem value="scene" className="font-mono text-xs">Full Scene</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex items-center justify-between py-1">
                  <div>
                    <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">Viral Mode</Label>
                    <p className="font-mono text-[10px] text-muted-foreground">Random viral hook + vertical 9:16 format</p>
                  </div>
                  <Switch checked={hyperrealViral} onCheckedChange={setHyperrealViral} />
                </div>
                <Label className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{hyperrealCategory === "pfp" ? "Describe the Portrait" : "Describe the Creation"}</Label>
                <Input
                  value={hyperrealPrompt}
                  onChange={(e) => setHyperrealPrompt(e.target.value)}
                  className="font-mono text-xs bg-background/50 border-border/50"
                  placeholder={
                    hyperrealCategory === "landscape" ? 'e.g. "misty mountain valley, aurora sky, glacial river"'
                    : hyperrealCategory === "creature" ? 'e.g. "bioluminescent dragon, crystal scales, nebula wings"'
                    : hyperrealCategory === "scene" ? 'e.g. "neon-lit cyberpunk market in the rain at night"'
                    : 'e.g. "blonde hair, blue eyes, leather jacket, cosmic background"'
                  }
                />
                <p className="font-mono text-[10px] text-muted-foreground">
                  {hyperrealStyle === "cartoon"
                    ? "Generates a stylized cartoon portrait via Replicate and mints it in one step — no preview. Each generation uses your Replicate credits."
                    : "Generates a photorealistic AI portrait via Replicate and mints it in one step — no preview. Each generation uses your Replicate credits."}
                </p>
              </div>
              <Button
                className="w-full font-mono text-sm uppercase tracking-widest h-12 bg-primary text-primary-foreground hover:bg-primary/90 transition-all"
                disabled={hyperrealMutation.isPending || hyperrealPrompt.trim().length < 3}
                onClick={() => hyperrealMutation.mutate({ data: { prompt: hyperrealPrompt.trim(), name: nameInput.trim() || null, style: hyperrealStyle, category: hyperrealCategory, viral: hyperrealViral } })}
              >
                {hyperrealMutation.isPending ? (
                  <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Generating &amp; Minting...</>
                ) : (
                  "Generate Hyperreal PFP"
                )}
              </Button>
            </CardContent>
          </Card>

        </div>

        {/* Right Column: Visualizer */}
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div className="relative w-full aspect-square bg-card border border-border/50 rounded-sm shadow-2xl overflow-hidden flex items-center justify-center">
            
            {/* Grid background pattern */}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />

            {isGenerating ? (
              <div className="flex flex-col items-center justify-center gap-4 text-primary animate-pulse">
                <Hexagon className="w-12 h-12 animate-spin-slow" style={{ animationDuration: '3s' }} />
                <span className="font-mono text-xs uppercase tracking-widest">Calculating vectors...</span>
              </div>
            ) : previewData ? (
              <div className="absolute inset-0 w-full h-full p-4 md:p-8 animate-in zoom-in duration-700">
                <div 
                  className="w-full h-full [&>svg]:w-full [&>svg]:h-full [&>svg]:drop-shadow-[0_0_15px_rgba(var(--primary),0.2)]"
                  dangerouslySetInnerHTML={{ __html: previewData.svg }}
                />
              </div>
            ) : (
              <div className="text-muted-foreground/50 font-mono text-sm">
                Awaiting input seed...
              </div>
            )}
          </div>

          {/* Extracted Traits Panel */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {isGenerating ? (
               Array(4).fill(0).map((_, i) => (
                 <Skeleton key={i} className="h-16 w-full bg-card/50" />
               ))
            ) : previewData ? (
              <>
                <div className="flex flex-col bg-card/30 border border-border/30 p-3 rounded-sm font-mono text-sm">
                  <span className="text-[10px] text-primary uppercase tracking-wider mb-1">Palette</span>
                  <span className="truncate">{previewData.palette}</span>
                </div>
                {previewData.traits.slice(0, 3).map((trait, idx) => (
                  <div key={idx} className="flex flex-col bg-card/30 border border-border/30 p-3 rounded-sm font-mono text-sm">
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider mb-1">{trait.traitType}</span>
                    <span className="truncate">{trait.value}</span>
                  </div>
                ))}
              </>
            ) : null}
          </div>
        </div>

      </div>
    </div>
  );
}
