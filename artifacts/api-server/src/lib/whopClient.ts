import Whop from "@whop/sdk";

let clientPromise: Promise<Whop> | null = null;

async function initWhopClient(): Promise<Whop> {
  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? "repl " + process.env.REPL_IDENTITY
    : process.env.WEB_REPL_RENEWAL
      ? "depl " + process.env.WEB_REPL_RENEWAL
      : null;

  if (!hostname || !xReplitToken) {
    throw new Error(
      "Missing Replit environment variables. " +
        "Ensure the Whop integration is connected via the Integrations tab.",
    );
  }

  // Note: the connector_names filter is unreliable (returns 0 items for this
  // connection), so fetch all connections and pick the whop one explicitly.
  const resp = await fetch(
    `https://${hostname}/api/v2/connection?include_secrets=true`,
    {
      headers: { Accept: "application/json", X_REPLIT_TOKEN: xReplitToken },
      signal: AbortSignal.timeout(10_000),
    },
  );

  if (!resp.ok) {
    throw new Error(
      `Failed to fetch Whop credentials: ${resp.status} ${resp.statusText}`,
    );
  }

  const data = (await resp.json()) as {
    items?: { connector_name?: string; settings?: { api_key?: string } }[];
  };
  const item = data.items?.find((i) => i.connector_name === "whop");
  const settings = item?.settings;

  if (!settings?.api_key) {
    throw new Error(
      "Whop integration not connected or missing credentials. " +
        "Connect Whop via the Integrations tab first.",
    );
  }

  return new Whop({ apiKey: settings.api_key });
}

export function getWhopClient(): Promise<Whop> {
  if (!clientPromise) {
    clientPromise = initWhopClient().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }

  return clientPromise;
}

export function whopConfigured(): boolean {
  return !!(process.env.WHOP_COMPANY_ID && process.env.WHOP_PLAN_ID);
}
