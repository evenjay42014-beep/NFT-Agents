import { useGetSwarmState, getGetSwarmStateQueryKey } from "@workspace/api-client-react";
import { Link } from "wouter";
import { 
  Activity, 
  BrainCircuit, 
  LineChart, 
  ListPlus, 
  Coins, 
  Scale, 
  Tags,
  Users
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

export default function SwarmPage() {
  const { data: state, isLoading } = useGetSwarmState({
    query: { enabled: true, queryKey: getGetSwarmStateQueryKey() }
  });

  return (
    <div className="flex flex-col gap-10 md:gap-16 w-full animate-in fade-in duration-700">
      <section className="flex flex-col gap-3 max-w-3xl">
        <h1 className="text-4xl md:text-5xl font-light tracking-tight">
          Agent <span className="font-medium text-primary">Swarm</span>
        </h1>
        <p className="text-muted-foreground text-sm md:text-base font-mono leading-relaxed">
          The autonomous evaluation network. Five distinct agents analyze generated artwork, 
          negotiate consensus, and execute market operations based on real-time physiology and learned trait weights.
        </p>
      </section>

      {/* Top Stats */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <BrainCircuit className="w-4 h-4" />
              <span className="font-mono text-[10px] uppercase tracking-wider">Evaluations</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-mono text-foreground">{state?.totalEvaluations || 0}</div>}
          </CardContent>
        </Card>
        
        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <ListPlus className="w-4 h-4" />
              <span className="font-mono text-[10px] uppercase tracking-wider">Total Listed</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-mono text-foreground">{state?.totalListed || 0}</div>}
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Tags className="w-4 h-4" />
              <span className="font-mono text-[10px] uppercase tracking-wider">Total Sold</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-16" /> : <div className="text-2xl font-mono text-foreground">{state?.totalSold || 0}</div>}
          </CardContent>
        </Card>

        <Card className="bg-card/50 backdrop-blur border-border/50">
          <CardContent className="p-5 flex flex-col gap-2">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Coins className="w-4 h-4 text-primary" />
              <span className="font-mono text-[10px] uppercase tracking-wider text-primary">Volume (ETH)</span>
            </div>
            {isLoading ? <Skeleton className="h-8 w-24" /> : <div className="text-2xl font-mono text-primary">{state?.totalVolumeEth.toFixed(4) || "0.0000"}</div>}
          </CardContent>
        </Card>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        {/* Left Col: Physiology & Learning */}
        <div className="lg:col-span-8 flex flex-col gap-8">
          {/* Physiology */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Activity className="w-4 h-4" />
                Network Physiology
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                Aggregate market stress levels influencing agent consensus. Lower cortisol (8-15) indicates calm analysis.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-2 w-full" /></div>
              ) : state ? (
                <div className="flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xl tracking-tight">Market Cortisol</span>
                    <span className="font-mono text-2xl text-primary">{state.marketStress.toFixed(1)}</span>
                  </div>
                  <div className="relative h-2 bg-muted rounded-full overflow-hidden">
                    <div 
                      className="absolute top-0 left-0 h-full bg-gradient-to-r from-primary to-destructive transition-all duration-1000"
                      style={{ width: `${Math.min(100, Math.max(0, ((state.marketStress - 8) / (35 - 8)) * 100))}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] font-mono uppercase tracking-widest text-muted-foreground">
                    <span>Calm (8.0)</span>
                    <span>Stressed (35.0)</span>
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Learning Weights */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Scale className="w-4 h-4" />
                Trait Weight Learning
              </CardTitle>
              <CardDescription className="font-mono text-xs">
                Physiology Agent's evolved weights based on successful market operations (Max: 0.95).
              </CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="space-y-4">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-full" />
                </div>
              ) : state ? (
                <div className="flex flex-col gap-4">
                  {state.traitWeights.sort((a, b) => b.weight - a.weight).map(tw => (
                    <div key={tw.trait} className="flex flex-col gap-2">
                      <div className="flex justify-between font-mono text-xs">
                        <span className="uppercase">{tw.trait}</span>
                        <span className="text-primary">{tw.weight.toFixed(3)}</span>
                      </div>
                      <Progress value={(tw.weight / 0.95) * 100} className="h-1 bg-muted [&>div]:bg-primary" />
                    </div>
                  ))}
                  {state.traitWeights.length === 0 && (
                    <div className="text-muted-foreground font-mono text-xs">No learning data accumulated yet.</div>
                  )}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        {/* Right Col: Operations */}
        <div className="lg:col-span-4 flex flex-col gap-8">
          {/* Active Agents */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Users className="w-4 h-4" />
                Active Agents
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : state ? (
                <div className="flex flex-wrap gap-2">
                  {state.agents.map(agent => (
                    <Badge key={agent} variant="outline" className="bg-background/50 font-mono text-[10px] border-primary/20 text-foreground">
                      {agent}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Consensus Breakdown */}
          <Card className="bg-card/30 border-border/50">
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <LineChart className="w-4 h-4" />
                Consensus Records
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-32 w-full" />
              ) : state ? (
                <div className="flex flex-col gap-3">
                  {['SELL', 'LIST_HIGH', 'HOLD'].map(status => {
                    const count = state.consensusBreakdown.find(c => c.consensus === status)?.count || 0;
                    return (
                      <div key={status} className="flex justify-between items-center p-2 rounded bg-background/50 border border-border/30">
                        <Badge variant="outline" className={`font-mono text-[10px] ${status === 'SELL' ? 'text-primary border-primary' : status === 'LIST_HIGH' ? 'text-blue-400 border-blue-400/50' : 'text-muted-foreground border-border'}`}>
                          {status.replace('_', ' ')}
                        </Badge>
                        <span className="font-mono text-sm">{count}</span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* Recent Sales Feed */}
          <Card className="bg-card/30 border-border/50 overflow-hidden flex flex-col h-full max-h-[400px]">
            <CardHeader className="pb-4 shrink-0">
              <CardTitle className="flex items-center gap-2 font-mono text-sm uppercase tracking-widest text-muted-foreground">
                <Activity className="w-4 h-4" />
                Live Market Feed
              </CardTitle>
            </CardHeader>
            <CardContent className="overflow-y-auto pr-2 pb-4">
              {isLoading ? (
                <div className="space-y-4"><Skeleton className="h-12 w-full" /><Skeleton className="h-12 w-full" /></div>
              ) : state?.recentSales && state.recentSales.length > 0 ? (
                <div className="flex flex-col gap-3">
                  {state.recentSales.map((sale, i) => (
                    <div key={i} className="flex items-center justify-between p-3 bg-background/50 rounded border border-border/30">
                      <Link href={`/artwork/${sale.artworkId}`} className="font-mono text-sm hover:text-primary transition-colors outline-none">
                        #{sale.tokenId}
                      </Link>
                      <div className="flex items-center gap-3">
                        <Badge variant="outline" className={`font-mono text-[10px] uppercase ${sale.status === 'sold' ? 'bg-primary/10 text-primary border-primary/30' : 'text-muted-foreground'}`}>
                          {sale.status}
                        </Badge>
                        <span className="font-mono text-sm text-foreground">{sale.priceEth.toFixed(3)} ETH</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-muted-foreground font-mono text-xs p-4 text-center bg-background/30 rounded border border-border/20">
                  No recent market activity
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}