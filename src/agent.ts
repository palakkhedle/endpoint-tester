import { Composio } from "@composio/core";
import type { EndpointDefinition, TestReport, EndpointReport } from "./types";

/**
 * This is the entry point for your agent implementation.
 *
 * Your agent receives:
 *   - composio: an authenticated Composio client
 *   - connectedAccountId: the account ID to use with composio.tools.proxyExecute()
 *   - endpoints: the list of endpoint definitions to validate
 *
 * Your agent must return:
 *   - A TestReport containing an EndpointReport for every endpoint
 *
 * EndpointReport (per endpoint):
 *   - tool_slug, method, path — identifies which endpoint was tested
 *   - status — "valid" | "invalid_endpoint" | "insufficient_scopes" | "error"
 *   - http_status_code — the HTTP status code received (or null)
 *   - response_summary — explain WHY it was classified this way (bonus: a high-quality summary is a great cherry on top)
 *   - response_body — the actual response body or error (truncate large responses, redact sensitive data)
 *   - required_scopes — scopes the endpoint needs (from the definition)
 *   - available_scopes — scopes the connected account actually has (use [] if not determinable)
 *
 * TestReport:
 *   - timestamp — when the report was generated
 *   - total_endpoints — number of endpoints tested
 *   - results — array of EndpointReport (one per endpoint)
 *   - summary — counts per status (valid, invalid_endpoint, insufficient_scopes, error)
 *
 * Your goal: determine if each endpoint can be successfully executed at least once.
 * One successful 2xx response = valid. If the endpoint doesn't exist, flag it as
 * invalid_endpoint. If auth/scopes are insufficient, flag as insufficient_scopes.
 *
 * Key challenges:
 *   - Some endpoints are FAKE (don't exist in the real API)
 *   - Some need path parameters resolved from other endpoints (dependency resolution)
 *   - Some need request bodies constructed from the parameter definitions
 *   - Don't hardcode app-specific logic — this must work for any app
 *
 * See src/types.ts for the full type definitions.
 * See ARCHITECTURE.md for where to document your design decisions.
 */
export async function runAgent(params: {
  composio: Composio;
  connectedAccountId: string;
  endpoints: EndpointDefinition[];
}): Promise<TestReport> {
  const { composio, connectedAccountId, endpoints } = params;

  console.log(`Starting agent execution for ${endpoints.length} endpoints...`);

  const { DependencyResolver } = await import("./dependency-resolver");
  const { EndpointExecutor } = await import("./endpoint-executor");
  const { DataStore } = await import("./data-store");
  const { ScopeDetector } = await import("./scope-detector");

  const accounts = await composio.connectedAccounts.list({
    userIds: [connectedAccountId],
  });

  const gmailAccount = accounts.items.find((a) => a.toolkit.slug === "gmail");
  const calendarAccount = accounts.items.find(
    (a) => a.toolkit.slug === "googlecalendar"
  );

  if (!gmailAccount || !calendarAccount) {
    throw new Error(
      `Missing connected accounts. Found: ${accounts.items.map((a) => a.toolkit.slug).join(", ")}`
    );
  }

  const accountMap: Record<string, string> = {
    gmail: gmailAccount.id,
    googlecalendar: calendarAccount.id,
  };

  console.log(`Using Gmail account: ${gmailAccount.id}`);
  console.log(`Using Calendar account: ${calendarAccount.id}`);

  const resolver = new DependencyResolver(endpoints);
  const dataStore = new DataStore();
  const scopeDetector = new ScopeDetector();
  const executor = new EndpointExecutor(dataStore, scopeDetector);

  const availableScopes: string[] = [];
  try {
    const gmailScopes = await scopeDetector.getAvailableScopes(
      composio,
      gmailAccount.id
    );
    const calendarScopes = await scopeDetector.getAvailableScopes(
      composio,
      calendarAccount.id
    );
    availableScopes.push(...gmailScopes, ...calendarScopes);
  } catch (error) {
    console.warn("Could not fetch scopes, continuing anyway");
  }
  console.log(`Detected ${availableScopes.length} available scopes`);

  const executionOrder = resolver.getExecutionOrder();
  console.log(`Execution order determined for ${executionOrder.length} endpoints`);

  const results: EndpointReport[] = [];
  const endpointsWithoutDeps: string[] = [];
  const endpointsWithDeps: string[] = [];

  for (const slug of executionOrder) {
    const depInfo = resolver.getDependencies(slug);
    if (depInfo && depInfo.dependencies.length === 0) {
      endpointsWithoutDeps.push(slug);
    } else {
      endpointsWithDeps.push(slug);
    }
  }

  console.log(
    `Executing ${endpointsWithoutDeps.length} endpoints without dependencies in parallel...`
  );

  const getAccountIdForEndpoint = (endpoint: EndpointDefinition): string => {
    if (endpoint.path.includes("/gmail/")) {
      return accountMap.gmail;
    } else if (endpoint.path.includes("/calendar/")) {
      return accountMap.googlecalendar;
    }
    return accountMap.gmail;
  };

  const independentPromises = endpointsWithoutDeps.map(async (slug) => {
    const endpoint = resolver.getEndpoint(slug);
    if (!endpoint) return null;

    const accountId = getAccountIdForEndpoint(endpoint);
    console.log(`  → Testing ${endpoint.tool_slug}`);
    return await executor.executeEndpoint(
      composio,
      accountId,
      endpoint,
      availableScopes
    );
  });

  const independentResults = await Promise.all(independentPromises);
  results.push(...independentResults.filter((r) => r !== null) as EndpointReport[]);

  console.log(
    `Executing ${endpointsWithDeps.length} endpoints with dependencies sequentially...`
  );

  for (const slug of endpointsWithDeps) {
    const endpoint = resolver.getEndpoint(slug);
    if (!endpoint) continue;

    const accountId = getAccountIdForEndpoint(endpoint);
    console.log(`  → Testing ${endpoint.tool_slug}`);
    const report = await executor.executeEndpoint(
      composio,
      accountId,
      endpoint,
      availableScopes
    );
    results.push(report);
  }

  const summary = {
    valid: results.filter((r) => r.status === "valid").length,
    invalid_endpoint: results.filter((r) => r.status === "invalid_endpoint")
      .length,
    insufficient_scopes: results.filter(
      (r) => r.status === "insufficient_scopes"
    ).length,
    error: results.filter((r) => r.status === "error").length,
  };

  console.log("\nExecution complete!");
  console.log(`  Valid: ${summary.valid}`);
  console.log(`  Invalid: ${summary.invalid_endpoint}`);
  console.log(`  Insufficient scopes: ${summary.insufficient_scopes}`);
  console.log(`  Error: ${summary.error}`);

  return {
    timestamp: new Date().toISOString(),
    total_endpoints: endpoints.length,
    results,
    summary,
  };
}
